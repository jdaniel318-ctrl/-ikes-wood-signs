-- Install once in Fleet Core. No PIN is seeded. The Admiral sets it in the deck.
-- Only the two public RPCs are exposed through the Data API.
create schema bf_harbor;
revoke all on schema bf_harbor from public, anon, authenticated;
grant usage on schema bf_harbor to anon, authenticated;

create table bf_harbor.pin_state (
  singleton boolean primary key default true check (singleton),
  pin_hash text,
  changed_at timestamptz,
  changed_by uuid
);
insert into bf_harbor.pin_state (singleton) values (true);

-- The sequence stores when the fleet's budget of failed guesses fully refills.
-- setval is deliberately independent of transaction success; an aborted HTTP
-- response cannot refund a failed attempt. The singleton row serializes callers.
create sequence bf_harbor.refill_at_epoch as bigint start with 1 cache 1;

create table bf_harbor.listings (
  vessel_id uuid primary key references public.fleet_vessels(id),
  position integer not null unique check (position > 0),
  art_path text not null check (art_path ~ '^assets/[a-zA-Z0-9/_-]+[.](jpg|jpeg|png|webp|avif)$')
);
insert into bf_harbor.listings (vessel_id, position, art_path)
select (select v.id from public.fleet_vessels v where v.project_id = listed.project_id),
       listed.position, listed.art_path
from (values
  ('ikes-wood-signs', 1, 'assets/ike_logo.jpg'),
  ('bf-p-f92f87e8ec44', 2, 'assets/legacy_plumbing_canonical_logo.jpeg'),
  ('bor-north-richmond', 3, 'assets/signal_restoration_logo.png')
) as listed(project_id, position, art_path);

alter table bf_harbor.pin_state enable row level security;
alter table bf_harbor.listings enable row level security;
revoke all on all tables in schema bf_harbor from public, anon, authenticated;
revoke all on sequence bf_harbor.refill_at_epoch from public, anon, authenticated;

create function bf_harbor.set_pin(p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $function$
declare
  actor uuid := (select auth.uid());
begin
  if actor is null or not exists (
    select from public.fleet_global_authorities a
    where a.user_id = actor and a.authority_role = 'admiral'
      and a.active and a.revoked_at is null
  ) then
    raise insufficient_privilege using message = 'Current Admiral authority required';
  end if;
  if p_pin is null or octet_length(p_pin) <> 4 or p_pin !~ '^[0-9]{4}$' then
    raise invalid_parameter_value using message = 'Enter a four-digit Harbor PIN';
  end if;

  update bf_harbor.pin_state
     set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 10)),
         changed_at = clock_timestamp(), changed_by = actor
   where singleton;
  if not found then
    raise exception 'Harbor configuration unavailable';
  end if;
  return jsonb_build_object('status', 'saved');
end
$function$;
revoke all on function bf_harbor.set_pin(text) from public, anon, authenticated;
grant execute on function bf_harbor.set_pin(text) to authenticated;

create function bf_harbor.open_directory(p_pin text)
returns jsonb language plpgsql volatile security definer set search_path = ''
as $function$
declare
  stored_hash text;
  now_epoch bigint;
  refill_at bigint;
  attempt_seconds constant integer := 180;
  capacity constant integer := 5;
  vessels jsonb;
begin
  if p_pin is null or octet_length(p_pin) <> 4 or p_pin !~ '^[0-9]{4}$' then
    return jsonb_build_object('status', 'locked');
  end if;
  select s.pin_hash into stored_hash from bf_harbor.pin_state s where s.singleton for update;
  if stored_hash is null then
    return jsonb_build_object('status', 'unavailable');
  end if;

  now_epoch := floor(extract(epoch from clock_timestamp()))::bigint;
  select last_value into refill_at from bf_harbor.refill_at_epoch;
  if refill_at > now_epoch + (capacity - 1) * attempt_seconds then
    return jsonb_build_object('status', 'limited');
  end if;
  if extensions.crypt(p_pin, stored_hash) is distinct from stored_hash then
    refill_at := greatest(refill_at, now_epoch) + attempt_seconds;
    perform pg_catalog.setval('bf_harbor.refill_at_epoch'::regclass, refill_at, true);
    if refill_at > now_epoch + (capacity - 1) * attempt_seconds then
      return jsonb_build_object('status', 'limited');
    end if;
    return jsonb_build_object('status', 'locked');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'project_id', v.project_id, 'display_name', v.display_name, 'art_path', l.art_path
         ) order by l.position), '[]'::jsonb)
    into vessels from bf_harbor.listings l join public.fleet_vessels v on v.id = l.vessel_id;
  return jsonb_build_object('status', 'open', 'vessels', vessels);
end
$function$;
revoke all on function bf_harbor.open_directory(text) from public, anon, authenticated;
grant execute on function bf_harbor.open_directory(text) to anon, authenticated;

create function public.open_fleet_harbor(p_pin text)
returns jsonb language sql volatile security invoker set search_path = ''
as $$ select bf_harbor.open_directory(p_pin) $$;
revoke all on function public.open_fleet_harbor(text) from public, anon, authenticated;
grant execute on function public.open_fleet_harbor(text) to anon, authenticated;

create function public.admiral_set_harbor_pin(p_pin text)
returns jsonb language sql volatile security invoker set search_path = ''
as $$ select bf_harbor.set_pin(p_pin) $$;
revoke all on function public.admiral_set_harbor_pin(text) from public, anon, authenticated;
grant execute on function public.admiral_set_harbor_pin(text) to authenticated;
