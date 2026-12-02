-- Release material belongs to the fleet. Client accounts have no table privileges.
create table fleet_private.fg_screening_keys (
  release_id text primary key,
  content_key bytea not null check (octet_length(content_key) = 32),
  enabled boolean not null default true
);
alter table fleet_private.fg_screening_keys enable row level security;
revoke all on fleet_private.fg_screening_keys from public, anon, authenticated;
insert into fleet_private.fg_screening_keys (release_id, content_key)
values ('fg-186', extensions.gen_random_bytes(32));

create function public.fg_open_private_trial(p_release text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  content bytea;
begin
  perform fleet_private.require_commissioning_admiral();
  select content_key into content from fleet_private.fg_screening_keys
    where release_id=p_release and enabled;
  if content is null then
    raise exception 'Screening release unavailable' using errcode='42501';
  end if;
  return jsonb_build_object('release', p_release, 'key', encode(content, 'base64'));
end;
$$;
revoke all on function public.fg_open_private_trial(text) from public, anon;
grant execute on function public.fg_open_private_trial(text) to authenticated;
