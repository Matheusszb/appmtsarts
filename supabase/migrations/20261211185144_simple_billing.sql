begin;
-- Upgrade only. No existing business table, record, payment or file is dropped.
alter table public.subscriptions drop constraint if exists billing_day_valid;
alter table public.subscriptions add constraint billing_day_valid check(not(details?'billing_day') or details->>'billing_day' is null or case when details->>'billing_day' ~ '^\d{1,2}$' then (details->>'billing_day')::int between 1 and 31 else false end);

create table public.one_off_charges (like public.accounts_receivable including defaults including constraints including indexes);
alter table public.one_off_charges add foreign key(organization_id) references public.organizations(id);
alter table public.one_off_charges add foreign key(client_id,organization_id) references public.clients(id,organization_id);
create table public.billing_documents (like public.accounts_receivable including defaults including constraints including indexes);
alter table public.billing_documents add foreign key(organization_id) references public.organizations(id);
alter table public.billing_documents add foreign key(client_id,organization_id) references public.clients(id,organization_id);
create index on public.billing_documents(organization_id,created_at desc);
create index on public.one_off_charges(organization_id,created_at desc);
create index if not exists receivables_source_idx on public.accounts_receivable(organization_id,source_id);

create table private.billing_commands(organization_id uuid not null references public.organizations(id),request_id uuid not null,result_id uuid not null,operation text not null,primary key(organization_id,request_id));
create table private.document_counters(organization_id uuid references public.organizations(id),year int,kind text,number int not null,primary key(organization_id,year,kind));
alter table private.billing_commands enable row level security;
alter table private.document_counters enable row level security;

create table public.billing_notification_settings(
 organization_id uuid primary key references public.organizations(id),enabled boolean not null default true,push_enabled boolean not null default false,
 time_local time not null default '09:00',offsets int[] not null default array[3,1,0,-1,-3,-7],
 check(cardinality(offsets) between 1 and 12),check(array_position(offsets,null) is null),check(31>=all(offsets) and -31<=all(offsets))
);
create table public.web_push_subscriptions(
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null check(length(endpoint)<2048),subscription jsonb not null,enabled boolean not null default true,created_at timestamptz not null default now(),unique(user_id,endpoint)
);
create table public.notification_deliveries(
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id),notification_id uuid not null,
 subscription_id uuid not null references public.web_push_subscriptions(id) on delete cascade,status text not null default 'pending' check(status in ('pending','processing','sent','failed','cancelled')),
 attempts int not null default 0,next_attempt_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(notification_id,subscription_id),foreign key(notification_id,organization_id) references public.notifications(id,organization_id)
);
create index on public.notification_deliveries(status,next_attempt_at);
do $$declare t text;begin
 foreach t in array array['one_off_charges','billing_documents','billing_notification_settings','web_push_subscriptions','notification_deliveries'] loop
 execute format('alter table public.%I enable row level security',t);execute format('revoke all privileges on public.%I from public,anon,authenticated',t);execute format('grant all on public.%I to service_role',t);
 end loop;
 foreach t in array array['one_off_charges','billing_documents'] loop
 execute format('create policy read_org on public.%I for select to authenticated using(private.allowed(organization_id,array[''admin'',''finance'']))',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create trigger touch before update on public.%I for each row execute function private.touch_and_validate()',t);
 execute format('create trigger audit after insert or update on public.%I for each row execute function private.audit()',t);
 end loop;
end $$;
create policy read_settings on public.billing_notification_settings for select to authenticated using(private.allowed(organization_id,array['admin','finance']));
create policy write_settings on public.billing_notification_settings for all to authenticated using(private.allowed(organization_id,array['admin'])) with check(private.allowed(organization_id,array['admin']));
grant select,insert,update on public.billing_notification_settings to authenticated;
create policy own_push on public.web_push_subscriptions for select to authenticated using(user_id=(select auth.uid()) and private.allowed(organization_id));
grant select on public.web_push_subscriptions to authenticated;
create policy delivery_read on public.notification_deliveries for select to authenticated using(private.allowed(organization_id,array['admin']));
grant select on public.notification_deliveries to authenticated;

create function private.billing_due_date(p_day int,p_month date) returns date language plpgsql immutable set search_path='' as $$
declare first_day date=date_trunc('month',p_month)::date;last_day date=(date_trunc('month',p_month)+interval '1 month - 1 day')::date;
begin if p_day is null or p_day not between 1 and 31 then raise exception 'Escolha um dia entre 1 e 31';end if;return first_day+least(p_day,extract(day from last_day)::int)-1;end $$;

create function private.billing_issue_month(p_org uuid,p_month date) returns int language plpgsql security definer set search_path='' as $$
declare s public.subscriptions;due date;n int=0;affected int;
begin
 if p_month<>date_trunc('month',p_month)::date then raise exception 'Informe o primeiro dia da competência';end if;
 for s in select * from public.subscriptions where organization_id=p_org and deleted_at is null and status in ('Ativa','Atrasada') and (due_date is null or due_date<p_month+interval '1 month') loop
 due=case when s.due_date is not null and date_trunc('month',s.due_date)::date=p_month then s.due_date else private.billing_due_date(coalesce((s.details->>'billing_day')::int,extract(day from s.due_date)::int,10),p_month) end;
 insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key,details)
 values(p_org,s.client_id,s.name,'Pendente',s.amount_cents,due,s.id,'subscription:'||s.id||':'||p_month,jsonb_build_object('competence',p_month,'service_type',s.category))
 on conflict(organization_id,source_key) do nothing;get diagnostics affected=row_count;n=n+affected;
 insert into public.subscription_invoices(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key,details)
 values(p_org,s.client_id,s.name,'Gerada',s.amount_cents,due,s.id,'subscription:'||s.id||':'||p_month,jsonb_build_object('competence',p_month)) on conflict(organization_id,source_key) do nothing;
 end loop;return n;
end $$;
create or replace function private.generate_invoices(p_org uuid,p_month date) returns integer language plpgsql security definer set search_path='' as $$
begin if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado';end if;return private.billing_issue_month(p_org,p_month);end $$;

create function private.billing_sync(p_org uuid) returns int language plpgsql security definer set search_path='' as $$
declare month_start date;last_month date=(date_trunc('month',now() at time zone 'America/Sao_Paulo')+interval '1 month')::date;n int=0;
begin
 select least(coalesce(min(date_trunc('month',due_date)::date),(date_trunc('month',now() at time zone 'America/Sao_Paulo'))::date),last_month) into month_start from public.subscriptions where organization_id=p_org and status in ('Ativa','Atrasada') and deleted_at is null;
 while month_start<=last_month loop n=n+private.billing_issue_month(p_org,month_start);month_start=(month_start+interval '1 month')::date;end loop;
 return n;
end $$;
create function private.billing_sync_authorized(p_org uuid) returns int language plpgsql security definer set search_path='' as $$begin if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado';end if;return private.billing_sync(p_org);end $$;
create function public.sync_billing(p_org uuid) returns int language sql security invoker set search_path='' as $$select private.billing_sync_authorized(p_org)$$;

create function private.billing_save_monthly(p_org uuid,p_id uuid,p_record jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare sid uuid;day_value int;client_value uuid;amount bigint;kind text;
begin
 if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado';end if;
 day_value=(p_record->'details'->>'billing_day')::int;client_value=nullif(p_record->>'client_id','')::uuid;amount=(p_record->>'amount_cents')::bigint;kind=p_record->>'category';
 if day_value is null or day_value not between 1 and 31 or amount is null or amount<=0 or client_value is null or nullif(trim(p_record->>'name'),'') is null then raise exception 'Preencha cliente, serviço, valor e dia de vencimento';end if;
 if p_record->>'due_date' is null then raise exception 'Informe o primeiro vencimento';end if;
 if kind is null or kind not in ('Site','Hospedagem','Domínio','Tráfego pago','Gestão de Instagram','Google Meu Negócio','Manutenção de sistemas','Outros') then raise exception 'Categoria inválida';end if;
 if coalesce(p_record->>'status','') not in ('Ativa','Pausada','Cancelada','Atrasada','Suspensa','Encerrada') then raise exception 'Status inválido';end if;
 if kind='Tráfego pago' and coalesce(p_record->'details'->>'ad_platform','') not in ('Google Ads','Meta Ads','Ambos') then raise exception 'Selecione a plataforma dos anúncios';end if;
 if kind='Outros' and nullif(trim(p_record->'details'->>'custom_category'),'') is null then raise exception 'Informe a categoria personalizada';end if;
 if p_id is null then
 insert into public.subscriptions(organization_id,client_id,name,status,amount_cents,due_date,category,description,details,source_key) values(p_org,client_value,trim(p_record->>'name'),p_record->>'status',amount,(p_record->>'due_date')::date,kind,p_record->>'description',p_record->'details',case when p_record->'details'->>'creation_key' is not null then 'monthly:'||(p_record->'details'->>'creation_key')::uuid else null end) on conflict(organization_id,source_key) do nothing returning id into sid;
 if sid is null then select id into sid from public.subscriptions where organization_id=p_org and source_key='monthly:'||(p_record->'details'->>'creation_key');end if;
 else
 select id into sid from public.subscriptions where id=p_id and organization_id=p_org for update;if sid is null then raise exception 'Mensalidade indisponível';end if;
 update public.subscriptions set client_id=client_value,name=trim(p_record->>'name'),status=p_record->>'status',amount_cents=amount,due_date=(p_record->>'due_date')::date,category=kind,description=p_record->>'description',details=details||coalesce(p_record->'details','{}'::jsonb) where id=sid;
 end if;
 if p_record->>'status'='Cancelada' then update public.accounts_receivable set status='Cancelado' where organization_id=p_org and source_id=sid and due_date>=(now() at time zone 'America/Sao_Paulo')::date and paid_cents=0 and status<>'Cancelado';end if;
 perform private.billing_sync(p_org);return sid;
end $$;
create function public.save_monthly_charge(p_org uuid,p_id uuid,p_record jsonb) returns uuid language sql security invoker set search_path='' as $$select private.billing_save_monthly(p_org,p_id,p_record)$$;

create function private.billing_save_oneoff(p_org uuid,p_id uuid,p_record jsonb,p_plan jsonb,p_request uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare rid uuid;existing public.one_off_charges;part jsonb;sum_cents bigint=0;amount bigint;i int=0;
begin
 if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado';end if;
 perform 1 from public.organizations where id=p_org for update;
 select result_id into rid from private.billing_commands where organization_id=p_org and request_id=p_request and operation='oneoff';if rid is not null then return rid;end if;
 amount=(p_record->>'amount_cents')::bigint;
 if amount is null or amount<=0 or nullif(trim(p_record->>'name'),'') is null or nullif(p_record->>'client_id','') is null then raise exception 'Preencha cliente, serviço e valor';end if;
 if p_plan is null or jsonb_typeof(p_plan)<>'array' or jsonb_array_length(p_plan) not between 1 and 36 then raise exception 'Informe de 1 a 36 parcelas';end if;
 for part in select * from jsonb_array_elements(p_plan) loop
 if (part->>'amount_cents')::bigint<=0 or (part->>'amount_cents') is null or nullif(part->>'due_date','') is null then raise exception 'Parcela sem valor ou vencimento';end if;
 perform (part->>'due_date')::date;sum_cents=sum_cents+(part->>'amount_cents')::bigint;
 end loop;
 if sum_cents<>amount then raise exception 'A soma das parcelas deve ser igual ao total';end if;
 if p_id is not null then
 select * into existing from public.one_off_charges where id=p_id and organization_id=p_org for update;
 if existing.id is null then raise exception 'Cobrança indisponível';end if;
 if exists(select 1 from public.accounts_receivable where organization_id=p_org and source_id=p_id and paid_cents>0) then raise exception 'Esta cobrança já tem pagamentos. Edite apenas observações ou os vencimentos das parcelas em aberto';end if;
 rid=p_id;update public.one_off_charges set name=trim(p_record->>'name'),client_id=(p_record->>'client_id')::uuid,amount_cents=amount,due_date=(p_plan->0->>'due_date')::date,description=p_record->>'description',details=details||coalesce(p_record->'details','{}'::jsonb) where id=rid;
 update public.accounts_receivable set status='Cancelado' where organization_id=p_org and source_id=rid and status<>'Cancelado';
 else
 insert into public.one_off_charges(organization_id,client_id,name,status,amount_cents,due_date,description,details) values(p_org,(p_record->>'client_id')::uuid,trim(p_record->>'name'),'Ativa',amount,(p_plan->0->>'due_date')::date,p_record->>'description',coalesce(p_record->'details','{}'::jsonb)) returning id into rid;
 end if;
 for part in select * from jsonb_array_elements(p_plan) loop i=i+1;
 insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key,details) values(p_org,(p_record->>'client_id')::uuid,trim(p_record->>'name')||case when jsonb_array_length(p_plan)>1 then ' · '||i||'/'||jsonb_array_length(p_plan) else '' end,'Pendente',(part->>'amount_cents')::bigint,(part->>'due_date')::date,rid,'oneoff:'||p_request||':'||i,jsonb_build_object('installment',i,'total_installments',jsonb_array_length(p_plan),'label',part->>'label'));
 end loop;
 insert into private.billing_commands values(p_org,p_request,rid,'oneoff');return rid;
end $$;
create function public.save_oneoff_charge(p_org uuid,p_id uuid,p_record jsonb,p_plan jsonb,p_request uuid) returns uuid language sql security invoker set search_path='' as $$select private.billing_save_oneoff(p_org,p_id,p_record,p_plan,p_request)$$;

create function private.billing_save_document(p_org uuid,p_id uuid,p_record jsonb,p_items jsonb,p_request uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare rid uuid;item jsonb;kind text=p_record->'details'->>'kind';total bigint=0;discount bigint=coalesce((p_record->'details'->>'discount_cents')::bigint,0);qty bigint;unit_value bigint;seq int;num text;details_value jsonb=coalesce(p_record->'details','{}'::jsonb);client_value uuid=nullif(p_record->>'client_id','')::uuid;payment public.payments;snapshot jsonb;year_value int=extract(year from now() at time zone 'America/Sao_Paulo');
begin
 if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado';end if;
 if kind is null or kind not in ('Orçamento','Proposta comercial','Contrato','Recibo','Relatório financeiro') then raise exception 'Tipo de documento inválido';end if;
 perform 1 from public.organizations where id=p_org for update;
 select result_id into rid from private.billing_commands where organization_id=p_org and request_id=p_request and operation='document';if rid is not null then return rid;end if;
 if nullif(trim(p_record->>'name'),'') is null then raise exception 'Informe um título';end if;
 if kind='Recibo' then
 select * into payment from public.payments where id=nullif(p_record->>'source_id','')::uuid and organization_id=p_org and details->>'direction'='income';if payment.id is null then raise exception 'Selecione um pagamento confirmado';end if;
 select id into rid from public.billing_documents where organization_id=p_org and source_key='receipt:'||payment.id;if rid is not null then return rid;end if;
 total=payment.amount_cents;client_value=payment.client_id;p_items=jsonb_build_array(jsonb_build_object('name',payment.name,'quantity',1,'unit_cents',total));discount=0;
 details_value=details_value||jsonb_build_object('payment_date',payment.due_date,'method',payment.details->>'method');
 elsif kind='Relatório financeiro' then
 if nullif(details_value->>'report_from','') is null or nullif(details_value->>'report_to','') is null or (details_value->>'report_from')::date>(details_value->>'report_to')::date then raise exception 'Informe um período válido';end if;
 select coalesce(jsonb_agg(jsonb_build_object('name',name,'amount_cents',amount_cents,'date',due_date,'direction',details->>'direction') order by due_date), '[]'::jsonb) into snapshot from public.payments where organization_id=p_org and deleted_at is null and due_date between (details_value->>'report_from')::date and (details_value->>'report_to')::date;
 select coalesce(sum((value->>'amount_cents')::bigint) filter(where value->>'direction'='income'),0) into total from jsonb_array_elements(snapshot);
 details_value=details_value||jsonb_build_object('report_json',snapshot::text);p_items='[]'::jsonb;discount=0;
 else
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 50 then raise exception 'Adicione ao menos um serviço';end if;
 for item in select * from jsonb_array_elements(p_items) loop
 qty=(item->>'quantity')::bigint;unit_value=(item->>'unit_cents')::bigint;
 if qty is null or qty not between 1 and 10000 or unit_value is null or unit_value<0 or nullif(trim(item->>'name'),'') is null then raise exception 'Item inválido';end if;total=total+qty*unit_value;
 end loop;
 end if;
 if discount<0 or discount>total or total-discount>10000000000 then raise exception 'Desconto ou valor inválido';end if;
 if client_value is not null then select to_jsonb(c) into snapshot from public.clients c where id=client_value and organization_id=p_org;if snapshot is null then raise exception 'Cliente inválido';end if;details_value=details_value||jsonb_build_object('client_json',snapshot::text);end if;
 select to_jsonb(c) into snapshot from public.company_settings c where organization_id=p_org and deleted_at is null order by created_at desc,id desc limit 1;details_value=details_value||jsonb_build_object('company_json',coalesce(snapshot,'{}'::jsonb)::text,'items_json',p_items::text);
 if p_id is not null then
 select id,details->>'number' into rid,num from public.billing_documents where id=p_id and organization_id=p_org for update;
 if rid is null then raise exception 'Documento indisponível';end if;
 if exists(select 1 from public.billing_documents where id=rid and details->>'kind'='Recibo') then raise exception 'O recibo preserva os dados do pagamento e não pode ser alterado';end if;
 else
 insert into private.document_counters values(p_org,year_value,kind,1) on conflict on constraint document_counters_pkey do update set number=document_counters.number+1 returning number into seq;
 num=case kind when 'Orçamento' then 'ORC' when 'Proposta comercial' then 'PRO' when 'Contrato' then 'CTR' when 'Recibo' then 'REC' else 'REL' end||'-'||year_value||'-'||lpad(seq::text,5,'0');rid=gen_random_uuid();
 end if;
 details_value=details_value||jsonb_build_object('number',num);
 insert into public.billing_documents(id,organization_id,client_id,name,status,amount_cents,due_date,description,details,source_id,source_key)
 values(rid,p_org,client_value,trim(p_record->>'name'),coalesce(p_record->>'status','Rascunho'),total-discount,nullif(p_record->>'due_date','')::date,p_record->>'description',details_value,payment.id,case when payment.id is not null then 'receipt:'||payment.id else 'document:'||rid end)
 on conflict(id) do update set client_id=excluded.client_id,name=excluded.name,status=excluded.status,amount_cents=excluded.amount_cents,due_date=excluded.due_date,description=excluded.description,details=excluded.details;
 insert into private.billing_commands values(p_org,p_request,rid,'document');return rid;
end $$;
create function public.save_billing_document(p_org uuid,p_id uuid,p_record jsonb,p_items jsonb,p_request uuid) returns uuid language sql security invoker set search_path='' as $$select private.billing_save_document(p_org,p_id,p_record,p_items,p_request)$$;

create function private.billing_record_payment(p_account uuid,p_amount bigint,p_method text,p_date date,p_key uuid,p_proof text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare a public.accounts_receivable;pid uuid;existing public.payments;
begin
 select * into a from public.accounts_receivable where id=p_account for update;
 if a.id is null or not private.allowed(a.organization_id,array['admin','finance']) then raise exception 'Acesso negado';end if;
 if p_date is null or p_date>(now() at time zone 'America/Sao_Paulo')::date then raise exception 'Informe a data de um pagamento já realizado';end if;
 if coalesce(p_method,'') not in ('Pix','Dinheiro','Transferência','Cartão','Boleto','Outro') then raise exception 'Forma de pagamento inválida';end if;
 select * into existing from public.payments where organization_id=a.organization_id and source_key=p_key::text;
 if existing.id is not null then if existing.source_id<>a.id or existing.amount_cents<>p_amount or existing.due_date<>p_date or existing.details->>'method'<>p_method then raise exception 'Esta confirmação já foi utilizada em outro pagamento';end if;return existing.id;end if;
 if p_proof is not null and (p_proof not like a.organization_id::text||'/payments/%' or not exists(select 1 from storage.objects where bucket_id='mts-private' and name=p_proof)) then raise exception 'Comprovante inválido';end if;
 pid=private.record_payment(p_account,'income',p_amount,p_method,p_key);
 update public.payments set due_date=p_date,details=details||jsonb_build_object('proof_path',p_proof) where id=pid;
 update public.financial_transactions set due_date=p_date where source_id=pid and organization_id=a.organization_id;
 perform private.billing_save_document(a.organization_id,null,jsonb_build_object('name','Recibo · '||a.name,'status','Emitido','source_id',pid,'details',jsonb_build_object('kind','Recibo')),'[]'::jsonb,p_key);
 return pid;
end $$;
create function public.record_billing_payment(p_account uuid,p_amount bigint,p_method text,p_date date,p_key uuid,p_proof text default null) returns uuid language sql security invoker set search_path='' as $$select private.billing_record_payment(p_account,p_amount,p_method,p_date,p_key,p_proof)$$;

create function private.billing_log_whatsapp(p_account uuid,p_message text) returns uuid language plpgsql security definer set search_path='' as $$
declare a public.accounts_receivable;rid uuid;
begin
 select * into a from public.accounts_receivable where id=p_account;
 if a.id is null or not private.allowed(a.organization_id,array['admin','finance']) then raise exception 'Acesso negado';end if;
 if p_message is null or length(p_message)>10000 then raise exception 'Mensagem inválida';end if;
 insert into public.lead_activities(organization_id,client_id,name,status,source_id,details) values(a.organization_id,a.client_id,'Conversa de cobrança aberta','Aberta',a.id,jsonb_build_object('kind','whatsapp_open','message',p_message)) returning id into rid;return rid;
end $$;
create function public.log_billing_whatsapp(p_account uuid,p_message text) returns uuid language sql security invoker set search_path='' as $$select private.billing_log_whatsapp(p_account,p_message)$$;
-- Finance can read the billing communication history without gaining CRM writes.
create policy billing_activity_read on public.lead_activities for select to authenticated using(private.allowed(organization_id,array['admin','finance']) and details->>'kind'='whatsapp_open');

create function private.billing_cancel_account(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare a public.accounts_receivable;
begin select * into a from public.accounts_receivable where id=p_id for update;if a.id is null or not private.allowed(a.organization_id,array['admin','finance']) then raise exception 'Acesso negado';end if;if a.paid_cents>0 then raise exception 'Cobranças com pagamento devem preservar o histórico';end if;update public.accounts_receivable set status='Cancelado' where id=p_id;end $$;
create function public.cancel_billing_account(p_id uuid) returns void language sql security invoker set search_path='' as $$select private.billing_cancel_account(p_id)$$;

create function private.billing_queue_notifications(p_now timestamptz default now()) returns int language plpgsql security definer set search_path='' as $$
declare preferences record;d date=(p_now at time zone 'America/Sao_Paulo')::date;n int=0;changed int;
begin
 for preferences in select o.id,coalesce(s.enabled,true) as enabled,coalesce(s.time_local,'09:00'::time) as time_local,coalesce(s.offsets,array[3,1,0,-1,-3,-7]) as offsets from public.organizations o left join public.billing_notification_settings s on s.organization_id=o.id loop
 perform private.billing_sync(preferences.id);
 if not preferences.enabled or (p_now at time zone 'America/Sao_Paulo')::time<preferences.time_local then continue;end if;
 insert into public.notifications(organization_id,client_id,name,status,due_date,source_id,source_key,details)
 select a.organization_id,a.client_id,case when a.due_date=d then 'Vence hoje: ' when a.due_date<d then 'Em atraso: ' else 'Próximo vencimento: ' end||a.name,'Não lida',a.due_date,a.id,'billing:'||a.id||':'||d,
 jsonb_build_object('kind','billing_reminder','url',case when s.id is not null then '/cobrancas-mensais?cobranca=' else '/cobrancas-avulsas?cobranca=' end||a.id,'amount_cents',a.amount_cents-a.paid_cents)
 from public.accounts_receivable a left join public.subscriptions s on s.id=a.source_id and s.organization_id=a.organization_id
 where a.organization_id=preferences.id and a.deleted_at is null and a.status<>'Cancelado' and a.paid_cents<a.amount_cents and a.due_date-d=any(preferences.offsets) and (s.id is null or s.status in ('Ativa','Atrasada') and s.deleted_at is null)
 on conflict(organization_id,source_key) do nothing;get diagnostics changed=row_count;n=n+changed;
 end loop;
 insert into public.notification_deliveries(organization_id,notification_id,subscription_id)
 select n.organization_id,n.id,p.id from public.notifications n join public.web_push_subscriptions p on p.organization_id=n.organization_id and p.enabled join public.organization_members m on m.organization_id=p.organization_id and m.user_id=p.user_id and m.role in ('admin','finance')
 join public.billing_notification_settings settings on settings.organization_id=n.organization_id and settings.push_enabled and settings.enabled
 where n.details->>'kind'='billing_reminder' and (n.created_at at time zone 'America/Sao_Paulo')::date=d on conflict(notification_id,subscription_id) do nothing;
 return n;
end $$;
create or replace function private.daily_automation() returns jsonb language plpgsql security definer set search_path='' as $$declare n int;begin n=private.billing_queue_notifications(now());return jsonb_build_object('notifications_created',n);end $$;

create function public.claim_billing_push(p_limit int default 25) returns table(delivery_id uuid,organization_id uuid,notification_id uuid,subscription_id uuid,subscription jsonb,title text,body text,url text) language plpgsql security definer set search_path='' as $$
begin
 update public.notification_deliveries q set status='cancelled',updated_at=now() where q.status in ('pending','processing','failed') and not exists(
 select 1 from public.notifications n join public.accounts_receivable a on a.id=n.source_id and a.organization_id=n.organization_id left join public.subscriptions s on s.id=a.source_id and s.organization_id=a.organization_id where n.id=q.notification_id and a.status<>'Cancelado' and a.deleted_at is null and a.paid_cents<a.amount_cents and (s.id is null or s.status in ('Ativa','Atrasada') and s.deleted_at is null));
 return query with picked as (select q.id from public.notification_deliveries q join public.web_push_subscriptions p on p.id=q.subscription_id and p.enabled join public.billing_notification_settings b on b.organization_id=q.organization_id and b.enabled and b.push_enabled join public.organization_members m on m.organization_id=p.organization_id and m.user_id=p.user_id and m.role in ('admin','finance') where (q.status in ('pending','failed') and q.next_attempt_at<=now() or q.status='processing' and q.updated_at<now()-interval '10 minutes') and q.attempts<5 order by q.next_attempt_at for update of q skip locked limit least(greatest(p_limit,1),100)),claimed as(update public.notification_deliveries q set status='processing',attempts=q.attempts+1,updated_at=now() from picked where q.id=picked.id returning q.*)
 select q.id,q.organization_id,n.id,p.id,p.subscription,n.name,'Abra o MTS Control para acompanhar esta cobrança.',coalesce(n.details->>'url','/notificacoes') from claimed q join public.web_push_subscriptions p on p.id=q.subscription_id join public.notifications n on n.id=q.notification_id;
end $$;

-- Explicit grants: previous automatic Data API grants must not open new RPCs.
do $$declare r record;begin
 for r in select p.oid::regprocedure as signature,n.nspname,p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='private' and p.proname like 'billing_%' loop execute format('revoke all on function %s from public,anon,authenticated',r.signature);end loop;
end $$;
grant execute on function private.billing_due_date(int,date),private.billing_sync_authorized(uuid),private.billing_save_monthly(uuid,uuid,jsonb),private.billing_save_oneoff(uuid,uuid,jsonb,jsonb,uuid),private.billing_save_document(uuid,uuid,jsonb,jsonb,uuid),private.billing_record_payment(uuid,bigint,text,date,uuid,text),private.billing_log_whatsapp(uuid,text),private.billing_cancel_account(uuid) to authenticated;
revoke all on function public.sync_billing(uuid),public.save_monthly_charge(uuid,uuid,jsonb),public.save_oneoff_charge(uuid,uuid,jsonb,jsonb,uuid),public.save_billing_document(uuid,uuid,jsonb,jsonb,uuid),public.record_billing_payment(uuid,bigint,text,date,uuid,text),public.log_billing_whatsapp(uuid,text),public.cancel_billing_account(uuid),public.claim_billing_push(int) from public,anon,authenticated;
grant execute on function public.sync_billing(uuid),public.save_monthly_charge(uuid,uuid,jsonb),public.save_oneoff_charge(uuid,uuid,jsonb,jsonb,uuid),public.save_billing_document(uuid,uuid,jsonb,jsonb,uuid),public.record_billing_payment(uuid,bigint,text,date,uuid,text),public.log_billing_whatsapp(uuid,text),public.cancel_billing_account(uuid) to authenticated;
grant execute on function public.claim_billing_push(int) to service_role;
revoke all on function private.daily_automation() from public,anon,authenticated;
-- Documents can be archived without deleting their contents or source payments.
create policy archive_document on public.billing_documents for update to authenticated using(private.allowed(organization_id,array['admin','finance'])) with check(private.allowed(organization_id,array['admin','finance']));
grant update(deleted_at) on public.billing_documents to authenticated;

create table private.billing_push_limits(user_id uuid references auth.users(id),window_start timestamptz,requests int not null,primary key(user_id,window_start));
alter table private.billing_push_limits enable row level security;
create function public.consume_billing_push_quota(p_user uuid,p_org uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare n int;begin
 if not exists(select 1 from public.organization_members where organization_id=p_org and user_id=p_user and role in ('admin','finance')) then return false;end if;
 insert into private.billing_push_limits values(p_user,date_trunc('hour',now()),1) on conflict(user_id,window_start) do update set requests=billing_push_limits.requests+1 returning requests into n;
 delete from private.billing_push_limits where window_start<now()-interval '2 days';return n<=5;
end $$;
revoke all on function public.consume_billing_push_quota(uuid,uuid) from public,anon,authenticated;
grant execute on function public.consume_billing_push_quota(uuid,uuid) to service_role;
-- Payment totals can only change through the atomic payment RPC.
revoke update on public.accounts_receivable from authenticated;
grant update(name,status,client_id,amount_cents,due_date,category,email,phone,description,details,deleted_at) on public.accounts_receivable to authenticated;

create function public.can_manage_billing(p_org uuid) returns boolean language sql security invoker set search_path='' as $$select private.allowed(p_org,array['admin','finance'])$$;
revoke all on function public.can_manage_billing(uuid) from public,anon,authenticated;
grant execute on function public.can_manage_billing(uuid) to authenticated;

commit;
