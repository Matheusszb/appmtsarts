begin;

-- Delivery is independent of the collection schedule. Only the finance RPC
-- can set this date. Unfinished historical orders keep a null date.
alter table public.one_off_charges add column finalized_on date;

-- Accept the same methods as billing_record_payment, retaining legacy methods.
create or replace function private.record_payment(p_account uuid,p_direction text,p_amount bigint,p_method text,p_key uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare a record; existing uuid; payment_id uuid; tbl text;
begin
 if auth.uid() is null then raise exception 'Não autenticado'; end if;
 if p_key is null or p_amount is null or p_direction is null or p_method is null or p_direction not in ('income','expense') or p_method not in ('Pix','Cartão de crédito','Cartão de débito','Dinheiro','Boleto','Transferência bancária','Transferência','Cartão','Outro') or p_amount<=0 then raise exception 'Pagamento inválido'; end if;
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

-- A closed order and its installments must keep their original totals.
create function private.protect_finalized_order() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_table_name='one_off_charges' then
    if old.finalized_on is null then return new; end if;
  elsif not exists (
    select 1 from public.one_off_charges
    where id=new.source_id and organization_id=new.organization_id and finalized_on is not null
  ) then
    return new;
  end if;
  raise exception 'Este pedido já foi finalizado. O histórico foi preservado.';
end $$;
revoke all on function private.protect_finalized_order() from public,anon,authenticated;
create trigger protect_finalized before update on public.one_off_charges
  for each row execute function private.protect_finalized_order();
create trigger protect_finalized before insert or update on public.accounts_receivable
  for each row when (new.source_id is not null) execute function private.protect_finalized_order();

create function private.finance_entry(p_org uuid,p_request uuid,p_action text,p_record jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  command text='finance:'||p_action||':'||md5(p_record::text);
  previous private.billing_commands;
  result uuid;
  account uuid;
  client uuid;
  service public.one_off_charges;
  part public.accounts_receivable;
  amount bigint=(p_record->>'amount_cents')::bigint;
  total bigint;
  paid bigint;
  portion bigint;
  entry_date date=(p_record->>'date')::date;
  method text=p_record->>'method';
  title text=trim(p_record->>'name');
begin
  if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado'; end if;
  if p_request is null or command is null or p_action not in ('ad','create','receive','finish') then
    raise exception 'Operação inválida';
  end if;
  perform 1 from public.organizations where id=p_org for update;
  select * into previous from private.billing_commands where organization_id=p_org and request_id=p_request;
  if found then
    if previous.operation<>command then raise exception 'Esta confirmação já foi usada. Atualize a tela.'; end if;
    return previous.result_id;
  end if;
  if entry_date is null or not isfinite(entry_date) or entry_date>(now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data deve ser de hoje ou anterior';
  end if;
  if amount is null or amount not between 0 and 10000000000 or (amount=0 and p_action in ('ad','receive')) then
    raise exception 'Valor inválido';
  end if;

  if p_action='ad' then
    if nullif(title,'') is null or length(title)>250 then raise exception 'Informe a plataforma do anúncio'; end if;
    insert into public.accounts_payable(organization_id,name,category,amount_cents,due_date,status)
      values(p_org,'Anúncio · '||title,'Anúncios',amount,entry_date,'Pendente') returning id into account;
    result=private.record_payment(account,'expense',amount,method,gen_random_uuid());
    update public.payments set due_date=entry_date,category='Anúncios',
      details=details||jsonb_build_object('kind','ad','platform',title)
      where id=result and organization_id=p_org;
    update public.financial_transactions set due_date=entry_date,category='Anúncios'
      where source_id=result and organization_id=p_org;
  else
    if p_action='create' then
      client=(p_record->>'client_id')::uuid;
      if not exists (select 1 from public.clients where id=client and organization_id=p_org and deleted_at is null)
        then raise exception 'Selecione um cliente ativo'; end if;
      total=(p_record->>'total_cents')::bigint;
      result=private.billing_save_oneoff(p_org,null,
        jsonb_build_object('client_id',client,'name',title,'amount_cents',total,'details',jsonb_build_object('condition','Integral')),
        jsonb_build_array(jsonb_build_object('amount_cents',total,'due_date',p_record->>'due_date')),gen_random_uuid());
    else
      result=(p_record->>'order_id')::uuid;
    end if;
    select * into service from public.one_off_charges where id=result and organization_id=p_org
      and deleted_at is null and finalized_on is null for update;
    if not found then raise exception 'Pedido indisponível ou já finalizado'; end if;

    -- Lock the schedule, including installments previously paid on other screens.
    select sum(amount_cents),sum(paid_cents) into total,paid from (
      select amount_cents,paid_cents from public.accounts_receivable
        where organization_id=p_org and source_id=result and deleted_at is null and status<>'Cancelado'
        order by id for update
    ) locked;
    if total is null or total<>service.amount_cents or amount>total-paid
       or (p_action<>'create' and paid is distinct from (p_record->>'expected_paid')::bigint) then
      raise exception 'Confira o saldo e as parcelas do pedido. Atualize a tela.';
    end if;
    if p_action='finish' then
      if amount<>total-paid then raise exception 'Receba o saldo integral para finalizar'; end if;
      if exists (select 1 from public.payments p join public.accounts_receivable a
          on a.id=p.source_id and a.organization_id=p.organization_id
          where a.organization_id=p_org and a.source_id=result and a.deleted_at is null
            and p.deleted_at is null and p.due_date>entry_date) then
        raise exception 'A finalização não pode ser anterior ao último pagamento';
      end if;
    end if;
    -- Each portion reuses the same payment, receipt and reminder logic as Cobranças.
    for part in select * from public.accounts_receivable where organization_id=p_org and source_id=result
      and deleted_at is null and status<>'Cancelado' and paid_cents<amount_cents order by due_date,id
    loop
      exit when amount=0;
      portion=least(amount,part.amount_cents-part.paid_cents);
      perform private.billing_record_payment(part.id,portion,method,entry_date,gen_random_uuid());
      amount=amount-portion;
    end loop;
    if amount<>0 then raise exception 'Confira o saldo do pedido'; end if;
    if p_action='finish' then
      update public.one_off_charges set finalized_on=entry_date,status='Finalizado'
        where id=result and organization_id=p_org;
    end if;
  end if;
  insert into private.billing_commands values(p_org,p_request,result,command);
  return result;
end $$;
create function public.finance_entry(p_org uuid,p_request uuid,p_action text,p_record jsonb)
returns uuid language sql security invoker set search_path='' as $$
  select private.finance_entry(p_org,p_request,p_action,p_record)
$$;
revoke all on function private.finance_entry(uuid,uuid,text,jsonb),public.finance_entry(uuid,uuid,text,jsonb)
  from public,anon,authenticated;
grant execute on function private.finance_entry(uuid,uuid,text,jsonb),public.finance_entry(uuid,uuid,text,jsonb)
  to authenticated;

commit;
