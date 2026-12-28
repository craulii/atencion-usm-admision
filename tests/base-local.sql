-- Imita lo mínimo de Supabase (roles, auth.users, auth.uid) para correr el mismo
-- esquema dentro de PGlite en los tests. NO se usa en producción.
create role anon; create role authenticated; create role service_role;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, clave text,
  encrypted_password text generated always as (clave) stored);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
