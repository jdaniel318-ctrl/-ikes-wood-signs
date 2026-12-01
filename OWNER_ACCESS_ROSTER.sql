-- The public Data API wrapper uses the caller's role. The private reader
-- checks current Admiral authority before reading any identity information.
create function fleet_private.admiral_read_owner_roster()
returns jsonb language plpgsql stable security definer set search_path = ''
as $roster$
begin
  if not exists (
    select from public.fleet_global_authorities a
    where a.user_id = (select auth.uid()) and a.authority_role = 'admiral'
      and a.active and a.revoked_at is null
  ) then
    raise insufficient_privilege using message = 'Current Admiral authority required';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'project_id', v.project_id, 'vessel', v.display_name, 'owner_state', v.owner_state,
      'owners', coalesce((
        select jsonb_agg(jsonb_build_object(
          'email', u.email, 'confirmed', u.email_confirmed_at is not null,
          'primary', m.user_id = v.primary_owner_user_id
        ) order by (m.user_id = v.primary_owner_user_id) desc nulls last, u.email)
        from public.fleet_memberships m join auth.users u on u.id = m.user_id
        where m.vessel_id = v.id and m.role = 'project_owner' and m.active and m.revoked_at is null
      ), '[]'::jsonb),
      'invitation_state', (
        select t.status from public.fleet_ownership_transfers t
        where t.vessel_id = v.id order by t.created_at desc, t.id desc limit 1
      )
    ) order by v.display_name, v.project_id) from public.fleet_vessels v
  ), '[]'::jsonb);
end
$roster$;

revoke all on function fleet_private.admiral_read_owner_roster() from public, anon, authenticated;
grant execute on function fleet_private.admiral_read_owner_roster() to authenticated;

create function public.admiral_read_owner_roster()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select fleet_private.admiral_read_owner_roster() $$;

revoke all on function public.admiral_read_owner_roster() from public, anon, authenticated;
grant execute on function public.admiral_read_owner_roster() to authenticated;
