-- Run once in the Fleet Core SQL Editor. Safe to run again.
begin;
create schema if not exists ike_order_files;
revoke all on schema ike_order_files from public;
grant usage on schema ike_order_files to anon, authenticated;
create table if not exists ike_order_files.proofs (
  id text primary key check (id ~ '^[0-9a-f]{64}$'),
  body bytea not null,
  size_bytes integer not null check (size_bytes between 29 and 20971548),
  created_at timestamptz not null default now()
);
alter table ike_order_files.proofs enable row level security;
revoke all on ike_order_files.proofs from public, anon, authenticated;
create index if not exists ike_proofs_created on ike_order_files.proofs(created_at);

create or replace function ike_order_files.save_proof(p_id text, p_data text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  payload bytea;
  active_bytes bigint;
begin
  if p_id is null or p_id !~ '^[0-9a-f]{64}$' or p_data is null or
     octet_length(p_data) not between 40 and 27962064 then
    raise exception 'Invalid proof';
  end if;
  payload := decode(p_data,'base64');
  if octet_length(payload) not between 29 and 20971548 or
     encode(sha256(payload),'hex') <> p_id then raise exception 'Invalid proof'; end if;
  perform pg_advisory_xact_lock(761043, 1);
  delete from ike_order_files.proofs where created_at < now() - interval '30 days';
  if exists(select 1 from ike_order_files.proofs where id = p_id) then return p_id; end if;
  select coalesce(sum(size_bytes),0) into active_bytes from ike_order_files.proofs;
  -- Bound only Ike's temporary proof space in the shared database.
  if active_bytes + octet_length(payload) > 209715200 or
     (select count(*) from ike_order_files.proofs where created_at > now() - interval '1 hour') >= 120 then
    raise exception 'Shop proof storage is full. Contact the shop.';
  end if;
  insert into ike_order_files.proofs (id, body, size_bytes) values (p_id, payload, octet_length(payload));
  return p_id;
end $$;

create or replace function ike_order_files.open_proof(p_id text)
returns text language sql stable security definer set search_path = '' as $$
  select encode(body,'base64') from ike_order_files.proofs
    where id = p_id and created_at >= now() - interval '30 days'
$$;
create or replace function public.ike_save_order_proof(p_id text, p_data text)
returns text language sql security invoker set search_path='' as $$
  select ike_order_files.save_proof(p_id, p_data)
$$;
create or replace function public.ike_open_order_proof(p_id text)
returns text language sql stable security invoker set search_path='' as $$
  select ike_order_files.open_proof(p_id)
$$;
revoke all on function ike_order_files.save_proof(text,text), ike_order_files.open_proof(text),
  public.ike_save_order_proof(text,text), public.ike_open_order_proof(text) from public;
grant execute on function ike_order_files.save_proof(text,text), ike_order_files.open_proof(text),
  public.ike_save_order_proof(text,text), public.ike_open_order_proof(text) to anon, authenticated;
-- The storefront uses the owner-saved publication for Ike's counter.
-- Kiosk enrollment is a separate switch. Only the customer price list is returned.
create or replace function ike_order_files.shop_rates()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  rates jsonb;
begin
  if to_regclass('fleet_private.cc_publications') is not null then
    select p.settings->'rates' into rates from fleet_private.cc_publications p
      where p.scope = '{"projectId":"ikes-wood-signs","backend":"https://sjgqqtnuttnkwsoebbqf.supabase.co","environment":"staging","site":"https://jdaniel318-ctrl.github.io/-ikes-wood-signs/","deploymentId":"countercraft-pilot-1","mode":"live"}'::jsonb;
  end if;
  if rates is null then return null; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('species',r->>'species','centsPerFoot',r->'centsPerFoot')),'[]'::jsonb)
    from jsonb_array_elements(rates) r where jsonb_typeof(r->'centsPerFoot')='number');
end $$;
create or replace function public.ike_order_shop_rates()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select ike_order_files.shop_rates()
$$;
revoke all on function ike_order_files.shop_rates(), public.ike_order_shop_rates() from public;
grant execute on function ike_order_files.shop_rates(), public.ike_order_shop_rates() to anon, authenticated;
notify pgrst, 'reload schema';
commit;
