-- Hardened authorization, lead conversion, durable rate limits and public proposals.
create or replace function private.allowed(org uuid, roles text[] default array['admin','finance','sales','designer','developer','member']) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.organization_members m where m.organization_id=org and m.user_id=auth.uid() and m.role=any(roles))
 and (coalesce(auth.jwt()->>'aal','aal1')='aal2' or not exists(select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified'));
$$;
create or replace function private.touch_and_validate() returns trigger language plpgsql set search_path='' as $$
begin
 if TG_OP='UPDATE' and (old.organization_id<>new.organization_id or old.id<>new.id) then raise exception 'Organização e identidade são imutáveis'; end if;
 if TG_TABLE_NAME in ('accounts_receivable','accounts_payable') then
   if new.amount_cents<=0 then raise exception 'A conta deve ter valor positivo'; end if;
   if (new.status='Pago' and new.paid_cents<>new.amount_cents) or (new.status='Parcialmente pago' and (new.paid_cents=0 or new.paid_cents=new.amount_cents)) then raise exception 'Confirme o pagamento pela operação de baixa'; end if;
   if TG_OP='UPDATE' and old.paid_cents>0 and (old.amount_cents<>new.amount_cents or new.deleted_at is not null or new.status='Cancelado') then raise exception 'Uma conta com pagamento não pode ser alterada, cancelada ou excluída'; end if;
 end if;
 new.updated_at=now(); return new;
end $$;
create trigger validate_insert before insert on public.accounts_receivable for each row execute function private.touch_and_validate();
create trigger validate_insert before insert on public.accounts_payable for each row execute function private.touch_and_validate();
create unique index one_company_setting on public.company_settings(organization_id) where deleted_at is null;
drop policy read_org on public.company_settings;
create policy read_org on public.company_settings for select to authenticated using(private.allowed(organization_id));
alter table public.subscriptions add constraint billing_day_valid check(not(details?'billing_day') or details->>'billing_day' is null or case when details->>'billing_day' ~ '^\d{1,2}$' then (details->>'billing_day')::int between 1 and 28 else false end);
alter table public.subscriptions add constraint subscription_positive check(amount_cents>0);
alter table public.automation_rules add constraint automation_days_valid check(not(details?'days') or details->>'days' is null or case when details->>'days' ~ '^-?\d{1,3}$' then (details->>'days')::int between -365 and 365 else false end);

create function private.convert_lead(p_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare l public.leads; cid uuid;
begin
 select * into l from public.leads where id=p_id for update;
 if l.id is null or not private.allowed(l.organization_id,array['admin','sales']) or l.deleted_at is not null then raise exception 'Acesso negado'; end if;
 if l.client_id is not null then return l.client_id; end if;
 insert into public.clients(organization_id,name,status,email,phone,description,details,source_id,source_key) values(l.organization_id,l.name,'Ativo',l.email,l.phone,l.description,l.details,l.id,'lead:'||l.id) on conflict(organization_id,source_key) do update set name=excluded.name returning id into cid;
 update public.leads set client_id=cid,status='Venda realizada' where id=l.id;return cid;
end $$;
revoke all on function private.convert_lead(uuid) from public;
grant execute on function private.convert_lead(uuid) to authenticated;
create function public.convert_lead(p_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.convert_lead(p_id) $$;
revoke all on function public.convert_lead(uuid) from public;
grant execute on function public.convert_lead(uuid) to authenticated;

create table private.api_rate_limits(user_id uuid not null references auth.users(id) on delete cascade, window_start timestamptz not null, requests int not null,primary key(user_id,window_start));
alter table private.api_rate_limits enable row level security;
create function private.consume_ai_quota() returns boolean language plpgsql security definer set search_path='' as $$
declare n int;
begin
 if auth.uid() is null then raise exception 'Não autenticado'; end if;
 insert into private.api_rate_limits values(auth.uid(),date_trunc('hour',now()),1) on conflict(user_id,window_start) do update set requests=api_rate_limits.requests+1 returning requests into n;
 return n<=30;
end $$;
revoke all on function private.consume_ai_quota() from public;
grant execute on function private.consume_ai_quota() to authenticated;
create function public.consume_ai_quota() returns boolean language sql security invoker set search_path='' as $$ select private.consume_ai_quota() $$;
revoke all on function public.consume_ai_quota() from public;
grant execute on function public.consume_ai_quota() to authenticated;

create table public.proposal_links(id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),proposal_id uuid not null,token_hash text unique not null check(length(token_hash)=64),expires_at timestamptz not null,revoked_at timestamptz,approved_at timestamptz,created_at timestamptz not null default now(),foreign key(proposal_id,organization_id) references public.proposals(id,organization_id));
alter table public.proposal_links enable row level security;
revoke all privileges on public.proposal_links from anon,authenticated;
create policy links_read on public.proposal_links for select to authenticated using(private.allowed(organization_id,array['admin','sales']));
grant select(id,organization_id,proposal_id,expires_at,revoked_at,approved_at,created_at) on public.proposal_links to authenticated;
create function private.approve_shared(p_hash text) returns uuid language plpgsql security definer set search_path='' as $$
declare l public.proposal_links; p public.proposals;
begin
 select * into l from public.proposal_links where token_hash=p_hash for update;
 if l.id is null or l.revoked_at is not null or l.expires_at<now() then raise exception 'Link indisponível ou expirado'; end if;
 select * into p from public.proposals where id=l.proposal_id for update;
 if p.deleted_at is not null or p.status in ('Recusado','Expirado') then raise exception 'Proposta indisponível'; end if;
 if l.approved_at is not null then return p.id; end if;
 update public.proposals set status='Aprovado' where id=p.id;
 update public.proposal_links set approved_at=now() where id=l.id;
 insert into public.proposal_approvals(organization_id,name,status,source_id,source_key,details) values(l.organization_id,'Aprovação comercial','Aprovado',p.id,'link:'||l.id,jsonb_build_object('link_id',l.id,'approved_at',now())) on conflict(organization_id,source_key) do nothing;
 return p.id;
end $$;
revoke all on function private.approve_shared(text) from public;
create function public.approve_shared(p_hash text) returns uuid language sql security invoker set search_path='' as $$ select private.approve_shared(p_hash) $$;
revoke all on function public.approve_shared(text) from public;
grant execute on function private.approve_shared(text) to service_role;
grant execute on function public.approve_shared(text) to service_role;
grant usage on schema private to service_role;

-- Creating a standalone project issues a 40/60 schedule in the same transaction.
create function private.project_billing() returns trigger language plpgsql security definer set search_path='' as $$
declare pct numeric; deposit bigint;
begin
 if new.source_key is not null or new.amount_cents=0 then return new; end if;
 pct=coalesce((new.details->>'deposit_percent')::numeric,40);if pct<0 or pct>100 then raise exception 'Percentual inválido'; end if;deposit=round(new.amount_cents*pct/100);
 if deposit>0 then insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key) values(new.organization_id,new.client_id,new.name||' — entrada','Pendente',deposit,(now() at time zone 'America/Sao_Paulo')::date,new.id,'project:'||new.id||':deposit');end if;
 if new.amount_cents-deposit>0 then insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key) values(new.organization_id,new.client_id,new.name||' — conclusão','Pendente',new.amount_cents-deposit,new.due_date,new.id,'project:'||new.id||':final');end if;return new;
end $$;
revoke all on function private.project_billing() from public;
create trigger bill_project after insert on public.projects for each row execute function private.project_billing();

create function private.split_account(p_id uuid,p_count int) returns int language plpgsql security definer set search_path='' as $$
declare a public.accounts_receivable; i int; cents bigint;
begin
 select * into a from public.accounts_receivable where id=p_id for update;
 if a.id is null or not private.allowed(a.organization_id,array['admin','finance']) then raise exception 'Acesso negado';end if;
 if p_count<2 or p_count>36 or p_count>a.amount_cents then raise exception 'Escolha entre 2 e 36 parcelas com valor mínimo de um centavo';end if;
 if a.status='Cancelado' and exists(select 1 from public.accounts_receivable where source_key='installment:'||a.id||':1') then return p_count;end if;
 if a.paid_cents>0 or a.deleted_at is not null or a.status='Cancelado' then raise exception 'Somente contas sem pagamentos podem ser parceladas';end if;
 update public.accounts_receivable set status='Cancelado' where id=a.id;
 for i in 1..p_count loop
 cents=a.amount_cents/p_count+case when i=p_count then a.amount_cents%p_count else 0 end;
 insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key,details) values(a.organization_id,a.client_id,a.name||' — '||i||'/'||p_count,'Pendente',cents,(coalesce(a.due_date,current_date)+(i-1)*interval '1 month')::date,a.id,'installment:'||a.id||':'||i,jsonb_build_object('installment',i,'total_installments',p_count));
 end loop;return p_count;
end $$;
revoke all on function private.split_account(uuid,int) from public;
grant execute on function private.split_account(uuid,int) to authenticated;
create function public.split_account(p_id uuid,p_count int) returns int language sql security invoker set search_path='' as $$select private.split_account(p_id,p_count)$$;
revoke all on function public.split_account(uuid,int) from public;
grant execute on function public.split_account(uuid,int) to authenticated;

create function private.install_catalog(p_org uuid) returns int language plpgsql security definer set search_path='' as $$
declare item record;n int=0;changed int;
begin
 if not private.allowed(p_org,array['admin','sales']) then raise exception 'Acesso negado';end if;
 for item in select * from (values
 ('Design gráfico','Criação de logotipos'),('Design gráfico','Identidade visual'),('Design gráfico','Cartões de visita'),('Design gráfico','Banners'),('Design gráfico','Panfletos'),('Design gráfico','Uniformes'),('Design gráfico','Mascotes'),('Design gráfico','Figurinhas para WhatsApp'),('Design gráfico','Capas de destaques'),('Design gráfico','Artes para redes sociais'),('Design gráfico','Apresentação de logotipos'),('Design gráfico','Marcas d’água'),('Design gráfico','QR Codes'),
 ('Desenvolvimento web','Landing pages'),('Desenvolvimento web','Sites institucionais'),('Desenvolvimento web','Catálogos online'),('Desenvolvimento web','E-commerce'),('Desenvolvimento web','Sistemas de agendamento'),('Desenvolvimento web','Sistemas administrativos'),('Desenvolvimento web','Web apps'),('Desenvolvimento web','Aplicações SaaS'),('Desenvolvimento web','Hospedagem'),('Desenvolvimento web','Manutenção de sites'),('Desenvolvimento web','Registro de domínios'),
 ('Marketing digital','Gestão de Meta Ads'),('Marketing digital','Gestão de Google Ads'),('Marketing digital','Gestão de Instagram'),('Marketing digital','Edição de vídeos'),('Marketing digital','Criação de campanhas'),('Marketing digital','SEO'),('Marketing digital','GEO'),('Marketing digital','Google Search Console'),('Marketing digital','Bing Webmaster Tools'),
 ('Google Meu Negócio','Cadastro de empresas'),('Google Meu Negócio','Otimização de perfis'),('Google Meu Negócio','Recuperação de perfis'),('Google Meu Negócio','Gerenciamento de perfis'),('Google Meu Negócio','Placas NFC para avaliações'),('Google Meu Negócio','QR Codes de avaliação')
 ) as v(category,name) loop
 insert into public.services(organization_id,name,status,category,description,source_key) values(p_org,item.name,'Ativo',item.category,'Preço a definir pela MTS ARTS.','catalog:'||item.name) on conflict(organization_id,source_key) do nothing;get diagnostics changed=row_count;n=n+changed;
 end loop;return n;
end $$;
revoke all on function private.install_catalog(uuid) from public;
grant execute on function private.install_catalog(uuid) to authenticated;
create function public.install_catalog(p_org uuid) returns int language sql security invoker set search_path='' as $$select private.install_catalog(p_org)$$;
revoke all on function public.install_catalog(uuid) from public;
grant execute on function public.install_catalog(uuid) to authenticated;

alter table public.project_tasks add column project_id uuid;
alter table public.project_tasks add foreign key(project_id,organization_id) references public.projects(id,organization_id);
create index on public.project_tasks(organization_id,project_id);
alter table public.project_time_entries add column project_id uuid;
alter table public.project_time_entries add foreign key(project_id,organization_id) references public.projects(id,organization_id);
create index on public.project_time_entries(organization_id,project_id);

-- Runs only through the database scheduler. Never callable by frontend roles.
create function private.daily_automation() returns jsonb language plpgsql security definer set search_path='' as $$
declare d date=(now() at time zone 'America/Sao_Paulo')::date; month_start date; invoices int; alerts int; r record; source_table text;
begin
 month_start=date_trunc('month',d)::date;
 insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key)
 select s.organization_id,s.client_id,s.name,'Pendente',s.amount_cents,month_start+(least(28,greatest(1,coalesce((s.details->>'billing_day')::int,10)))-1),s.id,'subscription:'||s.id||':'||month_start
 from public.subscriptions s where s.status in ('Ativa','Atrasada') and s.deleted_at is null and s.amount_cents>0 and (s.due_date is null or s.due_date<month_start+interval '1 month')
 on conflict(organization_id,source_key) do nothing;
 get diagnostics invoices=row_count;
 insert into public.subscription_invoices(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key)
 select a.organization_id,a.client_id,a.name,'Gerada',a.amount_cents,a.due_date,a.source_id,a.source_key from public.accounts_receivable a where a.source_key like 'subscription:%' and a.deleted_at is null
 on conflict(organization_id,source_key) do nothing;
 update public.accounts_receivable set status='Atrasado' where deleted_at is null and status not in ('Cancelado','Pago','Atrasado') and due_date<d and paid_cents<amount_cents;
 update public.accounts_payable set status='Atrasado' where deleted_at is null and status not in ('Cancelado','Pago','Atrasado') and due_date<d and paid_cents<amount_cents;
 update public.subscriptions s set status=case when exists(select 1 from public.accounts_receivable a where a.organization_id=s.organization_id and a.source_id=s.id and a.deleted_at is null and a.status<>'Cancelado' and a.due_date<d and a.paid_cents<a.amount_cents) then 'Atrasada' else 'Ativa' end where s.status in ('Ativa','Atrasada') and s.deleted_at is null;
 alerts=0;
 for r in select * from public.automation_rules where status='Ativa' and deleted_at is null loop
 source_table=case r.details->>'kind' when 'Projeto atrasado' then 'projects' when 'Renovação de domínio' then 'domains' when 'Follow-up comercial' then 'leads' else 'accounts_receivable' end;
 execute format('insert into public.notifications(organization_id,name,status,due_date,source_id,source_key,details) select organization_id,name,''Não lida'',due_date,id,$1||id||'':''||$2,jsonb_build_object(''kind'',$3) from public.%I where organization_id=$4 and deleted_at is null and due_date=$2::date+$5::int and status not in (''Pago'',''Cancelado'',''Finalizado'',''Venda realizada'',''Venda perdida'') on conflict(organization_id,source_key) do nothing',source_table)
 using 'rule:'||r.id||':',d::text,r.details->>'kind',r.organization_id,coalesce((r.details->>'days')::int,3);
 end loop;
 select count(*) into alerts from public.notifications where created_at::date=d;
 delete from private.api_rate_limits where window_start<now()-interval '2 days';
 return jsonb_build_object('invoices_created',invoices,'notifications_today',alerts,'date',d);
end $$;
revoke all on function private.daily_automation() from public,anon,authenticated;

create function private.set_member_role(p_org uuid,p_user uuid,p_role text) returns void language plpgsql security definer set search_path='' as $$
declare member_role text;
begin
 if not private.allowed(p_org,array['admin']) then raise exception 'Acesso negado';end if;
 perform 1 from public.organizations where id=p_org for update;
 select role into member_role from public.organization_members where organization_id=p_org and user_id=p_user;
 if member_role is null then raise exception 'Membro não encontrado';end if;
 if p_role not in ('admin','finance','sales','designer','developer','member','remove') then raise exception 'Perfil inválido';end if;
 if member_role='admin' and p_role<>'admin' and (select count(*) from public.organization_members where organization_id=p_org and role='admin')<=1 then raise exception 'A organização precisa manter ao menos um administrador';end if;
 if p_role='remove' then delete from public.organization_members where organization_id=p_org and user_id=p_user;else update public.organization_members set role=p_role where organization_id=p_org and user_id=p_user;end if;
 insert into public.audit_logs(organization_id,user_id,action,entity,entity_id) values(p_org,auth.uid(),'ROLE:'||p_role,'organization_members',p_user);
end $$;
revoke all on function private.set_member_role(uuid,uuid,text) from public;
grant execute on function private.set_member_role(uuid,uuid,text) to authenticated;
create function public.set_member_role(p_org uuid,p_user uuid,p_role text) returns void language sql security invoker set search_path='' as $$select private.set_member_role(p_org,p_user,p_role)$$;
revoke all on function public.set_member_role(uuid,uuid,text) from public;
grant execute on function public.set_member_role(uuid,uuid,text) to authenticated;
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;

alter table public.proposal_items add foreign key(source_id,organization_id) references public.proposals(id,organization_id);
create index on public.proposal_items(organization_id,source_id);
create function private.save_proposal(p_org uuid,p_id uuid,p_record jsonb,p_items jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare pid uuid;item jsonb;qty bigint;price bigint;total bigint=0;discount bigint;item_name text;status_value text;pct numeric;position_value int=0;
begin
 if not private.allowed(p_org,array['admin','sales']) then raise exception 'Acesso negado';end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Informe de 1 a 50 serviços';end if;
 status_value=p_record->>'status';if status_value not in ('Rascunho','Enviado','Em negociação','Aprovado','Recusado','Expirado') then raise exception 'Status inválido';end if;
 pct=coalesce((p_record->'details'->>'deposit_percent')::numeric,40);if pct<0 or pct>100 then raise exception 'Percentual inválido';end if;
 for item in select * from jsonb_array_elements(p_items) loop
 qty=(item->>'quantity')::bigint;price=(item->>'unit_cents')::bigint;item_name=item->>'name';
 if qty is null or qty not between 1 and 10000 or price is null or price not between 0 and 10000000000 or item_name is null or length(item_name) not between 1 and 300 then raise exception 'Item inválido';end if;
 total=total+qty*price;
 end loop;
 discount=coalesce((p_record->'details'->>'discount_cents')::bigint,0);if discount<0 or discount>total or total-discount>10000000000 then raise exception 'Desconto ou total inválido';end if;
 if p_id is not null then
 perform 1 from public.proposals where id=p_id and organization_id=p_org and deleted_at is null for update;if not found then raise exception 'Proposta indisponível';end if;
 if exists(select 1 from public.projects where organization_id=p_org and source_key='proposal:'||p_id) then raise exception 'Proposta já convertida. Duplique para criar uma nova versão';end if;
 pid=p_id;
 update public.proposals set name=p_record->>'name',status=status_value,client_id=nullif(p_record->>'client_id','')::uuid,amount_cents=total-discount,due_date=nullif(p_record->>'due_date','')::date,description=p_record->>'description',details=coalesce(p_record->'details','{}'::jsonb) where id=pid;
 update public.proposal_items set deleted_at=now() where source_id=pid and organization_id=p_org and deleted_at is null;
 else
 insert into public.proposals(organization_id,name,status,client_id,amount_cents,due_date,description,details) values(p_org,p_record->>'name',status_value,nullif(p_record->>'client_id','')::uuid,total-discount,nullif(p_record->>'due_date','')::date,p_record->>'description',coalesce(p_record->'details','{}'::jsonb)) returning id into pid;
 end if;
 for item in select * from jsonb_array_elements(p_items) loop
 insert into public.proposal_items(organization_id,name,status,amount_cents,source_id,details) values(p_org,item->>'name','Ativo',(item->>'quantity')::bigint*(item->>'unit_cents')::bigint,pid,jsonb_build_object('quantity',(item->>'quantity')::bigint,'unit_cents',(item->>'unit_cents')::bigint,'position',position_value));position_value=position_value+1;
 end loop;return pid;
end $$;
revoke all on function private.save_proposal(uuid,uuid,jsonb,jsonb) from public;
grant execute on function private.save_proposal(uuid,uuid,jsonb,jsonb) to authenticated;
create function public.save_proposal(p_org uuid,p_id uuid,p_record jsonb,p_items jsonb) returns uuid language sql security invoker set search_path='' as $$select private.save_proposal(p_org,p_id,p_record,p_items)$$;
revoke all on function public.save_proposal(uuid,uuid,jsonb,jsonb) from public;
grant execute on function public.save_proposal(uuid,uuid,jsonb,jsonb) to authenticated;
create function private.duplicate_proposal(p_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare p public.proposals;items jsonb;
begin
 select * into p from public.proposals where id=p_id;if p.id is null or not private.allowed(p.organization_id,array['admin','sales']) then raise exception 'Acesso negado';end if;
 select jsonb_agg(jsonb_build_object('name',name,'quantity',coalesce((details->>'quantity')::int,1),'unit_cents',coalesce((details->>'unit_cents')::bigint,amount_cents)) order by coalesce((details->>'position')::int,0),created_at) into items from public.proposal_items where source_id=p_id and deleted_at is null;
 if items is null then items=jsonb_build_array(jsonb_build_object('name',coalesce(p.details->>'service',p.name),'quantity',coalesce((p.details->>'quantity')::int,1),'unit_cents',coalesce((p.details->>'unit_cents')::bigint,p.amount_cents)));end if;
 return private.save_proposal(p.organization_id,null,to_jsonb(p)||jsonb_build_object('name',p.name||' (cópia)','status','Rascunho'),items);
end $$;
revoke all on function private.duplicate_proposal(uuid) from public;
grant execute on function private.duplicate_proposal(uuid) to authenticated;
create function public.duplicate_proposal(p_id uuid) returns uuid language sql security invoker set search_path='' as $$select private.duplicate_proposal(p_id)$$;
revoke all on function public.duplicate_proposal(uuid) from public;
grant execute on function public.duplicate_proposal(uuid) to authenticated;
revoke insert,update on public.proposals from authenticated;
-- Remove the column UPDATE privileges granted by the foundation as well.
revoke update(name,status,client_id,amount_cents,due_date,category,email,phone,description,details,deleted_at) on public.proposals from authenticated;
grant update(deleted_at) on public.proposals to authenticated;
revoke insert,update on public.proposal_items from authenticated;
revoke update(name,status,client_id,amount_cents,due_date,category,email,phone,description,details,deleted_at) on public.proposal_items from authenticated;
