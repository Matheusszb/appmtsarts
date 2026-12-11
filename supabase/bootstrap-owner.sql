-- First create/invite the owner in Supabase Auth and retrieve the UUID.
-- Run in the selected project's SQL Editor; replace the explicit UUID below.
-- The Auth user must already exist. This file never creates a fixed password.
begin;
do $$
declare owner_id uuid='00000000-0000-0000-0000-000000000000';org uuid;
begin
 if not exists(select 1 from auth.users where id=owner_id) then raise exception 'Substitua owner_id pelo UUID real do usuário Auth.';end if;
 if exists(select 1 from public.organization_members where user_id=owner_id) then raise exception 'Este usuário já está vinculado. Confira a organização antes de repetir.';end if;
 insert into public.organizations(name) values('MTS ARTS') returning id into org;
 insert into public.organization_members(organization_id,user_id,role) values(org,owner_id,'admin');
 insert into public.profiles(id,full_name) values(owner_id,'Matheus de Souza Carvalho') on conflict(id) do nothing;
 insert into public.company_settings(organization_id,name,status,details) values(org,'MTS ARTS','Ativo','{"website":"https://mtsarts.com.br","deposit_percent":40}');
end $$;
commit;
