-- MTS CONTROL. Integer centavos; no demonstration business records.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.organizations (id uuid primary key default gen_random_uuid(), name text not null, created_at timestamptz not null default now());
create table public.profiles (id uuid primary key references auth.users(id) on delete cascade, full_name text not null, created_at timestamptz not null default now());
create table public.organization_members (organization_id uuid references public.organizations(id), user_id uuid references auth.users(id), role text not null check (role in ('admin','finance','sales','designer','developer','member')), primary key(organization_id,user_id));
create table public.audit_logs (id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id), user_id uuid, action text not null, entity text not null, entity_id uuid, created_at timestamptz not null default now());
create index on public.organization_members(user_id);
create index on public.audit_logs(organization_id,created_at desc);
revoke all privileges on public.organizations,public.profiles,public.organization_members,public.audit_logs from anon,authenticated;

create function private.allowed(org uuid, roles text[] default array['admin','finance','sales','designer','developer','member']) returns boolean language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(select 1 from public.organization_members m where m.organization_id=org and m.user_id=auth.uid() and m.role=any(roles));
$$;
revoke all on function private.allowed(uuid,text[]) from public;
grant execute on function private.allowed(uuid,text[]) to authenticated;

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
alter table public.audit_logs enable row level security;
create policy org_read on public.organizations for select to authenticated using(private.allowed(id));
create policy member_read on public.organization_members for select to authenticated using(private.allowed(organization_id));
create policy member_manage on public.organization_members for all to authenticated using(private.allowed(organization_id,array['admin'])) with check(private.allowed(organization_id,array['admin']));
create policy profile_read on public.profiles for select to authenticated using(id=(select auth.uid()));
create policy profile_edit on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy audit_read on public.audit_logs for select to authenticated using(private.allowed(organization_id,array['admin']));
grant select on public.organizations,public.organization_members,public.audit_logs to authenticated;
grant select,update on public.profiles to authenticated;
-- Membership creation/role changes use a protected admin backend, not browser grants.

do $$
declare t text;
begin
 foreach t in array array['clients','services','service_categories','leads','lead_activities','projects','project_tasks','project_activities','project_time_entries','financial_transactions','accounts_receivable','accounts_payable','payments','payment_installments','expense_categories','subscriptions','subscription_invoices','proposals','proposal_items','proposal_approvals','contracts','receipts','websites','domains','website_monitoring','seo_checks','ad_campaigns','ad_metrics','business_profiles','appointments','tasks','files','notifications','push_subscriptions','automation_rules','automation_logs','goals','company_settings','message_templates'] loop
 execute format('create table public.%I (
 id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
 name text not null check(length(name) between 1 and 300), status text not null default ''Ativo'',
 client_id uuid, amount_cents bigint not null default 0 check(amount_cents between 0 and 10000000000),
 paid_cents bigint not null default 0 check(paid_cents>=0 and paid_cents<=amount_cents), due_date date,
 category text, email text, phone text, description text, details jsonb not null default ''{}''::jsonb,
 source_id uuid, source_key text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz,
 unique(id,organization_id), unique(organization_id,source_key), check(jsonb_typeof(details)=''object'')
 )',t);
 execute format('revoke all privileges on public.%I from anon,authenticated',t);
 execute format('create index on public.%I(organization_id,created_at desc)',t);
 execute format('create index on public.%I(organization_id,due_date) where deleted_at is null',t);
 execute format('alter table public.%I enable row level security',t);
 end loop;
end $$;

create function private.touch_and_validate() returns trigger language plpgsql set search_path='' as $$
begin
 if TG_OP='UPDATE' and (old.organization_id<>new.organization_id or old.id<>new.id) then raise exception 'Organização e identidade são imutáveis'; end if;
 if TG_TABLE_NAME in ('accounts_receivable','accounts_payable') and TG_OP='UPDATE' and old.paid_cents>0 and (old.amount_cents<>new.amount_cents or new.deleted_at is not null or new.status='Cancelado') then raise exception 'Uma conta com pagamento não pode ser alterada, cancelada ou excluída'; end if;
 new.updated_at=now(); return new;
end $$;
create function private.audit() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.audit_logs(organization_id,user_id,action,entity,entity_id) values(new.organization_id,auth.uid(),TG_OP,TG_TABLE_NAME,new.id); return new;
end $$;
revoke all on function private.audit() from public;

do $$
declare t text; roles text[];
begin
 foreach t in array array['clients','services','service_categories','leads','lead_activities','projects','project_tasks','project_activities','project_time_entries','financial_transactions','accounts_receivable','accounts_payable','payments','payment_installments','expense_categories','subscriptions','subscription_invoices','proposals','proposal_items','proposal_approvals','contracts','receipts','websites','domains','website_monitoring','seo_checks','ad_campaigns','ad_metrics','business_profiles','appointments','tasks','files','notifications','push_subscriptions','automation_rules','automation_logs','goals','company_settings','message_templates'] loop
 roles=case when t in ('financial_transactions','accounts_receivable','accounts_payable','payments','payment_installments','expense_categories','subscriptions','subscription_invoices','receipts','goals') then array['admin','finance'] when t in ('proposals','proposal_items','proposal_approvals','services','service_categories','leads','lead_activities') then array['admin','sales'] when t='contracts' then array['admin','sales','finance'] when t in ('company_settings','automation_rules','automation_logs','message_templates') then array['admin'] else array['admin','finance','sales','designer','developer','member'] end;
 execute format('alter table public.%I add foreign key(client_id,organization_id) references public.clients(id,organization_id)',t);
 execute format('create policy read_org on public.%I for select to authenticated using(private.allowed(organization_id,%L::text[]))',t,roles);
 execute format('grant select on public.%I to authenticated',t);
 if t not in ('payments','financial_transactions','receipts','subscription_invoices','proposal_approvals','automation_logs') then
 execute format('create policy insert_org on public.%I for insert to authenticated with check(private.allowed(organization_id,%L::text[]) and paid_cents=0)',t,roles);
 execute format('create policy update_org on public.%I for update to authenticated using(private.allowed(organization_id,%L::text[])) with check(private.allowed(organization_id,%L::text[]))',t,roles,roles);
 execute format('grant insert on public.%I to authenticated',t);
 execute format('grant update(name,status,client_id,amount_cents,due_date,category,email,phone,description,details,deleted_at) on public.%I to authenticated',t);
 end if;
 execute format('create trigger touch before update on public.%I for each row execute function private.touch_and_validate()',t);
 execute format('create trigger audit after insert or update on public.%I for each row execute function private.audit()',t);
 end loop;
end $$;

-- Confirming payment is atomic and idempotent. Row lock prevents overpayment races.
create function private.record_payment(p_account uuid,p_direction text,p_amount bigint,p_method text,p_key uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare a record; existing uuid; payment_id uuid; tbl text;
begin
 if auth.uid() is null then raise exception 'Não autenticado'; end if;
 if p_direction not in ('income','expense') or p_method not in ('Pix','Cartão de crédito','Cartão de débito','Dinheiro','Boleto','Transferência bancária') or p_amount<=0 then raise exception 'Pagamento inválido'; end if;
 tbl=case when p_direction='income' then 'accounts_receivable' else 'accounts_payable' end;
 execute format('select * from public.%I where id=$1 for update',tbl) into a using p_account;
 if a.id is null or not private.allowed(a.organization_id,array['admin','finance']) then raise exception 'Acesso negado'; end if;
 select id into existing from public.payments where organization_id=a.organization_id and source_key=p_key::text;
 if existing is not null then return existing; end if;
 if a.deleted_at is not null or a.status='Cancelado' or p_amount>a.amount_cents-a.paid_cents then raise exception 'Pagamento excede o saldo ou a conta está inativa'; end if;
 insert into public.payments(organization_id,client_id,name,status,amount_cents,paid_cents,due_date,source_id,source_key,details) values(a.organization_id,a.client_id,a.name,'Confirmado',p_amount,p_amount,(now() at time zone 'America/Sao_Paulo')::date,a.id,p_key::text,jsonb_build_object('method',p_method,'direction',p_direction)) returning id into payment_id;
 insert into public.financial_transactions(organization_id,client_id,name,status,amount_cents,paid_cents,due_date,source_id,source_key,details) values(a.organization_id,a.client_id,a.name,'Confirmado',p_amount,p_amount,(now() at time zone 'America/Sao_Paulo')::date,payment_id,payment_id::text,jsonb_build_object('direction',p_direction));
 insert into public.receipts(organization_id,client_id,name,status,amount_cents,source_id,source_key,details) values(a.organization_id,a.client_id,'REC-'||left(payment_id::text,8),'Emitido',p_amount,payment_id,payment_id::text,jsonb_build_object('method',p_method,'direction',p_direction));
 execute format('update public.%I set paid_cents=paid_cents+$1,status=case when paid_cents+$1=amount_cents then ''Pago'' else ''Parcialmente pago'' end where id=$2',tbl) using p_amount,a.id;
 return payment_id;
end $$;
revoke all on function private.record_payment(uuid,text,bigint,text,uuid) from public;
grant execute on function private.record_payment(uuid,text,bigint,text,uuid) to authenticated;
create function public.record_payment(p_account uuid,p_direction text,p_amount bigint,p_method text,p_key uuid) returns uuid language sql security invoker set search_path='' as $$ select private.record_payment(p_account,p_direction,p_amount,p_method,p_key) $$;
revoke all on function public.record_payment(uuid,text,bigint,text,uuid) from public;
grant execute on function public.record_payment(uuid,text,bigint,text,uuid) to authenticated;

create function private.convert_proposal(p_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare p public.proposals; project_id uuid; deposit bigint; pct numeric;
begin
 select * into p from public.proposals where id=p_id for update;
 if p.id is null or not private.allowed(p.organization_id,array['admin','sales']) then raise exception 'Acesso negado'; end if;
 if p.status<>'Aprovado' or p.deleted_at is not null then raise exception 'A proposta precisa estar aprovada'; end if;
 select id into project_id from public.projects where organization_id=p.organization_id and source_key='proposal:'||p.id;
 if project_id is not null then return project_id; end if;
 pct=coalesce((p.details->>'deposit_percent')::numeric,40);
 if pct<0 or pct>100 then raise exception 'Percentual inválido'; end if;
 deposit=round(p.amount_cents*pct/100);
 insert into public.projects(organization_id,client_id,name,status,amount_cents,due_date,description,details,source_id,source_key) values(p.organization_id,p.client_id,p.name,'Aguardando entrada',p.amount_cents,p.due_date,p.description,p.details,p.id,'proposal:'||p.id) returning id into project_id;
 if deposit>0 then insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key) values(p.organization_id,p.client_id,p.name||' — entrada','Pendente',deposit,(now() at time zone 'America/Sao_Paulo')::date,project_id,'proposal:'||p.id||':deposit'); end if;
 if p.amount_cents-deposit>0 then insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key) values(p.organization_id,p.client_id,p.name||' — conclusão','Pendente',p.amount_cents-deposit,p.due_date,project_id,'proposal:'||p.id||':final'); end if;
 if coalesce((p.details->>'recurring_cents')::bigint,0)>0 then insert into public.subscriptions(organization_id,client_id,name,status,amount_cents,due_date,details,source_id,source_key) values(p.organization_id,p.client_id,p.name||' — manutenção','Ativa',(p.details->>'recurring_cents')::bigint,coalesce(p.due_date,current_date)+interval '1 month','{"billing_day":10}'::jsonb,p.id,'proposal:'||p.id); end if;
 return project_id;
end $$;
revoke all on function private.convert_proposal(uuid) from public;
grant execute on function private.convert_proposal(uuid) to authenticated;
create function public.convert_proposal(p_id uuid) returns uuid language sql security invoker set search_path='' as $$ select private.convert_proposal(p_id) $$;
revoke all on function public.convert_proposal(uuid) from public;
grant execute on function public.convert_proposal(uuid) to authenticated;

create function private.generate_invoices(p_org uuid,p_month date) returns integer language plpgsql security definer set search_path='' as $$
declare s record; d date; n integer=0; affected integer;
begin
 if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado'; end if;
 if p_month<>date_trunc('month',p_month)::date then raise exception 'Informe o primeiro dia do mês'; end if;
 for s in select * from public.subscriptions where organization_id=p_org and status in ('Ativa','Atrasada') and deleted_at is null and (due_date is null or due_date<p_month+interval '1 month') loop
 d=p_month+(least(28,greatest(1,coalesce((s.details->>'billing_day')::int,10)))-1);
 insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key) values(p_org,s.client_id,s.name,'Pendente',s.amount_cents,d,s.id,'subscription:'||s.id||':'||p_month) on conflict(organization_id,source_key) do nothing;
 get diagnostics affected = row_count; n=n+affected;
 insert into public.subscription_invoices(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key) values(p_org,s.client_id,s.name,'Gerada',s.amount_cents,d,s.id,'subscription:'||s.id||':'||p_month) on conflict(organization_id,source_key) do nothing;
 end loop; return n;
end $$;
revoke all on function private.generate_invoices(uuid,date) from public;
grant execute on function private.generate_invoices(uuid,date) to authenticated;
create function public.generate_invoices(p_org uuid,p_month date) returns integer language sql security invoker set search_path='' as $$ select private.generate_invoices(p_org,p_month) $$;
revoke all on function public.generate_invoices(uuid,date) from public;
grant execute on function public.generate_invoices(uuid,date) to authenticated;

-- Read model; invoker preserves the caller's table privileges and RLS.
create view public.cash_flow with(security_invoker=true) as select organization_id,date_trunc('month',created_at at time zone 'America/Sao_Paulo')::date as month, coalesce(sum(amount_cents) filter(where details->>'direction'='income'),0) as income_cents, coalesce(sum(amount_cents) filter(where details->>'direction'='expense'),0) as expense_cents from public.payments where deleted_at is null group by 1,2;
grant select on public.cash_flow to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('mts-private','mts-private',false,20971520,array['image/png','image/jpeg','image/webp','image/svg+xml','application/pdf','application/zip','text/plain']) on conflict(id) do nothing;
create policy mts_files_read on storage.objects for select to authenticated using(bucket_id='mts-private' and private.allowed((storage.foldername(name))[1]::uuid));
create policy mts_files_insert on storage.objects for insert to authenticated with check(bucket_id='mts-private' and private.allowed((storage.foldername(name))[1]::uuid));
create policy mts_files_delete on storage.objects for delete to authenticated using(bucket_id='mts-private' and private.allowed((storage.foldername(name))[1]::uuid,array['admin']));
