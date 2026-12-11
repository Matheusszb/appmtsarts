-- Expected result: no exposed business table without RLS.
select schemaname,tablename from pg_tables where schemaname='public' and not rowsecurity;
-- Review policies and privileges without reading any business records.
select schemaname,tablename,policyname,roles,cmd from pg_policies where schemaname in ('public','storage') order by tablename;
select routine_schema,routine_name,grantee,privilege_type from information_schema.routine_privileges where routine_schema in ('public','private') and grantee in ('PUBLIC','anon','authenticated') order by routine_name;
