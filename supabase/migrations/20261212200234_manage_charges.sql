begin;

alter table public.subscriptions add constraint monthly_cost_valid check (
  not (details ? 'cost_cents') or
  case when jsonb_typeof(details->'cost_cents') = 'number' and details->>'cost_cents' ~ '^[0-9]{1,11}$'
    then (details->>'cost_cents')::bigint <= 10000000000 else false end
);

-- Receipts and payments stay immutable. Only the billing RPCs can change
-- a receivable's total, client or archive flag once money has been received.
create or replace function private.touch_and_validate() returns trigger
language plpgsql set search_path='' as $$
begin
  if TG_OP='UPDATE' and (old.organization_id<>new.organization_id or old.id<>new.id) then
    raise exception 'Organização e identidade são imutáveis';
  end if;
  if TG_TABLE_NAME in ('accounts_receivable','accounts_payable') then
    if new.amount_cents<=0 then raise exception 'A conta deve ter valor positivo'; end if;
    if (new.status='Pago' and new.paid_cents<>new.amount_cents) or
       (new.status='Parcialmente pago' and (new.paid_cents=0 or new.paid_cents=new.amount_cents)) then
      raise exception 'Confirme o pagamento pela operação de baixa';
    end if;
    if TG_OP='UPDATE' and old.paid_cents>0 then
      if new.status='Cancelado' or
         (TG_TABLE_NAME='accounts_receivable' and old.client_id is distinct from new.client_id) or
         ((TG_TABLE_NAME='accounts_payable' or current_user in ('authenticated','anon')) and
          (old.amount_cents<>new.amount_cents or new.deleted_at is not null)) then
        raise exception 'Preserve o cliente e os pagamentos já registrados';
      end if;
    end if;
  end if;
  new.updated_at=now();
  return new;
end $$;

-- A removed month keeps its unique source_key, so sync cannot reissue it.
create function private.billing_update_links() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.source_key like 'subscription:%' then
    update public.subscription_invoices set name=new.name,client_id=new.client_id,
      amount_cents=new.amount_cents,due_date=new.due_date,deleted_at=new.deleted_at
    where organization_id=new.organization_id and source_key=new.source_key;
  end if;
  if new.deleted_at is not null or new.status='Cancelado' or new.paid_cents=new.amount_cents
     or new.due_date is distinct from old.due_date then
    update public.notifications set deleted_at=now()
    where organization_id=new.organization_id and source_id=new.id
      and details->>'kind'='billing_reminder' and deleted_at is null;
    update public.notification_deliveries d set status='cancelled',updated_at=now()
    from public.notifications n where d.notification_id=n.id and n.organization_id=new.organization_id
      and n.source_id=new.id and n.details->>'kind'='billing_reminder'
      and d.status in ('pending','processing','failed');
  end if;
  return new;
end $$;
revoke all on function private.billing_update_links() from public,anon,authenticated;
create trigger update_billing_links after update of name,client_id,amount_cents,due_date,deleted_at,status
  on public.accounts_receivable for each row execute function private.billing_update_links();

create function private.billing_retotal(p_org uuid,p_id uuid) returns void
language plpgsql set search_path='' as $$
declare total bigint; first_due date;
begin
  select sum(amount_cents),min(due_date) into total,first_due
    from public.accounts_receivable where organization_id=p_org and source_id=p_id
    and deleted_at is null and status<>'Cancelado';
  update public.one_off_charges set amount_cents=coalesce(total,amount_cents),
    due_date=coalesce(first_due,due_date),deleted_at=case when total is null then now() end
    where id=p_id and organization_id=p_org and deleted_at is null;
end $$;
revoke all on function private.billing_retotal(uuid,uuid) from public,anon,authenticated;

create function private.billing_edit_charge(p_org uuid,p_id uuid,p_record jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare
  a public.accounts_receivable;
  amount bigint=(p_record->>'amount_cents')::bigint;
  client uuid=nullif(p_record->>'client_id','')::uuid;
  due date=(p_record->>'due_date')::date;
  title text=trim(p_record->>'name');
  parent uuid;
begin
  if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado';end if;
  select o.id into parent from public.one_off_charges o
    join public.accounts_receivable r on r.source_id=o.id and r.organization_id=o.organization_id
    where r.id=p_id and o.organization_id=p_org and o.deleted_at is null for update of o;
  select * into a from public.accounts_receivable
    where id=p_id and organization_id=p_org and deleted_at is null for update;
  if not found then raise exception 'Cobrança indisponível';end if;
  if amount is null or amount<=0 or amount<a.paid_cents or due is null or nullif(title,'') is null then
    raise exception 'Verifique o serviço, o vencimento e o valor já recebido';
  end if;
  if a.client_id is not null and client is null then raise exception 'Informe o cliente';end if;
  if parent is not null and a.status<>'Cancelado' then
    if exists(select 1 from public.accounts_receivable where organization_id=p_org
       and source_id=parent and id<>p_id and deleted_at is null and status<>'Cancelado') then
      if client is distinct from a.client_id then raise exception 'Altere o cliente pelo serviço avulso';end if;
    else
      update public.one_off_charges set name=title,client_id=client where id=parent;
    end if;
  end if;
  update public.accounts_receivable set name=title,client_id=client,
    amount_cents=amount,due_date=due,description=p_record->>'description',
    status=case when a.status='Cancelado' then 'Cancelado' when amount=a.paid_cents then 'Pago'
      when a.paid_cents>0 then 'Parcialmente pago' else 'Pendente' end
    where id=p_id;
  if parent is not null and a.status<>'Cancelado' then perform private.billing_retotal(p_org,parent);end if;
end $$;

create function private.billing_delete_charge(p_org uuid,p_scope text,p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare parent uuid; previous_status text;
begin
  if not private.allowed(p_org,array['admin','finance']) then raise exception 'Acesso negado';end if;
  if p_scope='account' then
    select o.id into parent from public.one_off_charges o
      join public.accounts_receivable r on r.source_id=o.id and r.organization_id=o.organization_id
      where r.id=p_id and o.organization_id=p_org and o.deleted_at is null for update of o;
    update public.accounts_receivable set deleted_at=now()
      where organization_id=p_org and id=p_id and deleted_at is null returning status into previous_status;
    if not found then raise exception 'Cobrança indisponível';end if;
    if parent is not null and previous_status<>'Cancelado' then perform private.billing_retotal(p_org,parent);end if;
    return;
  elsif p_scope='monthly' then
    update public.subscriptions set deleted_at=now()
      where organization_id=p_org and id=p_id and deleted_at is null;
  elsif p_scope='oneoff' then
    update public.one_off_charges set deleted_at=now()
      where organization_id=p_org and id=p_id and deleted_at is null;
  else raise exception 'Tipo de cobrança inválido';
  end if;
  if not found then raise exception 'Serviço indisponível';end if;
  update public.accounts_receivable set deleted_at=now()
    where organization_id=p_org and source_id=p_id and deleted_at is null;
end $$;

create function public.edit_billing_charge(p_org uuid,p_id uuid,p_record jsonb) returns void
language sql security invoker set search_path='' as $$select private.billing_edit_charge(p_org,p_id,p_record)$$;
create function public.delete_billing_charge(p_org uuid,p_scope text,p_id uuid) returns void
language sql security invoker set search_path='' as $$select private.billing_delete_charge(p_org,p_scope,p_id)$$;

revoke all on function private.billing_edit_charge(uuid,uuid,jsonb), private.billing_delete_charge(uuid,text,uuid),
  public.edit_billing_charge(uuid,uuid,jsonb),public.delete_billing_charge(uuid,text,uuid) from public,anon,authenticated;
grant execute on function private.billing_edit_charge(uuid,uuid,jsonb), private.billing_delete_charge(uuid,text,uuid),
  public.edit_billing_charge(uuid,uuid,jsonb),public.delete_billing_charge(uuid,text,uuid) to authenticated;


-- Retain installment IDs so confirmed payments never lose their original link.
create or replace function private.billing_save_oneoff(
  p_org uuid,p_id uuid,p_record jsonb,p_plan jsonb,p_request uuid
) returns uuid language plpgsql security definer set search_path='' as $$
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
  if amount is null or amount<=0 or nullif(title,'') is null or client is null then
    raise exception 'Preencha cliente, serviço e valor';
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
      where id=p_id and organization_id=p_org and deleted_at is null returning id into rid;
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

commit;
