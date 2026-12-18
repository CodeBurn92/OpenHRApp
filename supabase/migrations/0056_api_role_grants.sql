-- ============================================================
-- OpenHRApp — API role grants
-- 0056_api_role_grants.sql
-- ============================================================

-- PostgREST switches to these roles for anonymous and authenticated
-- requests. Row Level Security still controls which rows they can see.
grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;

-- Keep grants on tables and sequences created by later migrations.
alter default privileges for role postgres in schema public
  grant all on tables to anon, authenticated;
alter default privileges for role postgres in schema public
  grant all on sequences to anon, authenticated;
