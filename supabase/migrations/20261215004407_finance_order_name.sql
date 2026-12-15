begin;

-- Share the existing installment logic. Only Financeiro can create an
-- unlinked order. Editing its schedule must not require a new client.
create or replace function private.billing_write_oneoff(
  p_org uuid,p_id uuid,p_record jsonb,p_plan jsonb,p_request uuid,p_from_finance boolean
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
  rid uuid; part jsonb; part_id uuid; kept uuid[]='{}'; i int=0; count_parts int;
  amount bigint=(p_record->>'amount_cents')::bigint;
  client uuid=nullif(p_record->>'client_id','')::uuid;
  title text=trim(p_record->>'name');
  part_name text; part_amount bigint; due date; part_details jsonb; sum_cents bigint=0;
begin
  if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado';end if;
  perform 1 from public.organizations where id=p_org for update;
  select result_id into rid from private.billing_commands where organization_id=p_org
    and request_id=p_request and operation='oneoff';
  if found then return rid;end if;
  if amount is null or amount<=0 or nullif(title,'') is null then
    raise exception 'Informe o nome e o valor';
  end if;
  if client is null and p_id is null and not p_from_finance then
    raise exception 'Informe o cliente';
  end if;
  if p_plan is null or jsonb_typeof(p_plan)<>'array' or jsonb_array_length(p_plan) not between 1 and 36 then
    raise exception 'Informe de 1 a 36 parcelas';
  end if;
  count_parts=jsonb_array_length(p_plan);
  if p_id is null then
    insert into public.one_off_charges(organization_id,client_id,name,status,amount_cents,due_date,description,details)
      values(p_org,client,title,'Ativa',amount,(p_plan->0->>'due_date')::date,p_record->>'description',
        coalesce(p_record->'details','{}'::jsonb)) returning id into rid;
  else
    update public.one_off_charges set name=title,client_id=client,amount_cents=amount,
      due_date=(p_plan->0->>'due_date')::date,description=p_record->>'description',
      details=details||coalesce(p_record->'details','{}'::jsonb)
      where id=p_id and organization_id=p_org and deleted_at is null
        and (client is not null or client_id is null) returning id into rid;
    if not found then raise exception 'Cobrança indisponível';end if;
    perform 1 from public.accounts_receivable where organization_id=p_org and source_id=rid
      and deleted_at is null and status<>'Cancelado' for update;
  end if;

  for part in select * from jsonb_array_elements(p_plan) loop
    i=i+1;
    part_id=(part->>'id')::uuid;
    part_amount=(part->>'amount_cents')::bigint;
    due=(part->>'due_date')::date;
    if part_amount is null or part_amount<=0 or due is null then raise exception 'Parcela sem valor ou vencimento';end if;
    sum_cents=sum_cents+part_amount;
    part_name=title||case when count_parts>1 then ' · '||i||'/'||count_parts else '' end;
    part_details=jsonb_build_object('installment',i,'total_installments',count_parts,'label',part->>'label');
    if part_id is null then
      insert into public.accounts_receivable(organization_id,client_id,name,status,amount_cents,due_date,source_id,source_key,details)
      values(p_org,client,part_name,'Pendente',part_amount,due,rid,'oneoff:'||p_request||':'||i,part_details)
      returning id into part_id;
    else
      if part_id=any(kept) then raise exception 'Parcela repetida';end if;
      update public.accounts_receivable set name=part_name,client_id=client,amount_cents=part_amount,
        due_date=due,details=details||part_details,
        status=case when paid_cents=part_amount then 'Pago' when paid_cents>0 then 'Parcialmente pago' else 'Pendente' end
        where organization_id=p_org and source_id=rid and id=part_id and status<>'Cancelado'
          and deleted_at is null and paid_cents<=part_amount;
      if not found then raise exception 'Verifique a parcela e o valor já recebido';end if;
    end if;
    kept=array_append(kept,part_id);
  end loop;
  if sum_cents<>amount then raise exception 'A soma das parcelas deve ser igual ao total';end if;
  if p_id is not null then
    if exists(select 1 from public.accounts_receivable where organization_id=p_org and source_id=rid
      and deleted_at is null and paid_cents>0 and not(id=any(kept))) then
      raise exception 'Mantenha as parcelas com pagamentos ou exclua a parcela individualmente';
    end if;
    update public.accounts_receivable set deleted_at=now() where organization_id=p_org and source_id=rid
      and deleted_at is null and status<>'Cancelado' and not(id=any(kept));
  end if;
  insert into private.billing_commands values(p_org,p_request,rid,'oneoff');
  return rid;
end $$;
revoke all on function private.billing_write_oneoff(uuid,uuid,jsonb,jsonb,uuid,boolean)
  from public,anon,authenticated;

create or replace function private.billing_save_oneoff(
  p_org uuid,p_id uuid,p_record jsonb,p_plan jsonb,p_request uuid
) returns uuid language sql security definer set search_path='' as $$
  select private.billing_write_oneoff(p_org,p_id,p_record,p_plan,p_request,false)
$$;

create or replace function private.finance_entry(p_org uuid,p_request uuid,p_action text,p_record jsonb)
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
      if title is null or title !~ '[^[:space:]]' or length(title)>250 then
        raise exception 'Informe o nome do pedido com até 250 caracteres';
      end if;
      client=nullif(p_record->>'client_id','')::uuid;
      if client is not null and not exists (select 1 from public.clients where id=client and organization_id=p_org and deleted_at is null)
        then raise exception 'Selecione um cliente ativo'; end if;
      total=(p_record->>'total_cents')::bigint;
      result=private.billing_write_oneoff(p_org,null,
        jsonb_build_object('client_id',client,'name',title,'amount_cents',total,'details',jsonb_build_object('condition','Integral')),
        jsonb_build_array(jsonb_build_object('amount_cents',total,'due_date',p_record->>'due_date')),gen_random_uuid(),true);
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

commit;
