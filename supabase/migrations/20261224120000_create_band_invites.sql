-- One reusable invite token per band. Direct writes are denied; the functions below create, read, and use it.

create table public.band_invites (
  band_id uuid primary key references public.bands (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

alter table public.band_invites enable row level security;

create policy band_invites_select_owner
  on public.band_invites
  for select
  using (
    exists (
      select 1
      from public.band_members
      where band_members.band_id = band_invites.band_id
        and band_members.user_id = auth.uid()
        and band_members.role = 'owner'
    )
  );

create policy band_invites_insert_denied
  on public.band_invites
  for insert
  with check (false);

create policy band_invites_update_denied
  on public.band_invites
  for update
  using (false)
  with check (false);

create policy band_invites_delete_denied
  on public.band_invites
  for delete
  using (false);

create function public.rotate_band_invite(target_band_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid;
  new_token uuid;
begin
  caller_id := auth.uid();

  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  if not exists (
    select 1
    from public.band_members
    where band_members.band_id = target_band_id
      and band_members.user_id = caller_id
      and band_members.role = 'owner'
  )
  then
    raise exception 'Only the owner can manage the invite';
  end if;

  insert into public.band_invites (band_id)
  values (target_band_id)
  on conflict (band_id) do update
    set token = excluded.token,
        created_at = excluded.created_at
  returning band_invites.token into new_token;

  return new_token;
end;
$$;

create function public.get_invited_band(invite_token uuid)
returns table (band_id uuid, band_name text)
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  return query
    select bands.id, bands.name
    from public.band_invites
    join public.bands on bands.id = band_invites.band_id
    where band_invites.token = invite_token;
end;
$$;

create function public.join_band_by_invite(invite_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid;
  invited_band_id uuid;
begin
  caller_id := auth.uid();

  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select band_invites.band_id
  into invited_band_id
  from public.band_invites
  where band_invites.token = invite_token;

  if invited_band_id is null then
    return null;
  end if;

  -- An existing membership keeps its role, so the owner stays the owner.
  insert into public.band_members (band_id, user_id, role)
  values (invited_band_id, caller_id, 'member')
  on conflict do nothing;

  return invited_band_id;
end;
$$;

revoke execute on function public.rotate_band_invite(uuid) from public;
revoke execute on function public.rotate_band_invite(uuid) from anon;
revoke execute on function public.rotate_band_invite(uuid) from service_role;
grant execute on function public.rotate_band_invite(uuid) to authenticated;

revoke execute on function public.get_invited_band(uuid) from public;
revoke execute on function public.get_invited_band(uuid) from anon;
revoke execute on function public.get_invited_band(uuid) from service_role;
grant execute on function public.get_invited_band(uuid) to authenticated;

revoke execute on function public.join_band_by_invite(uuid) from public;
revoke execute on function public.join_band_by_invite(uuid) from anon;
revoke execute on function public.join_band_by_invite(uuid) from service_role;
grant execute on function public.join_band_by_invite(uuid) to authenticated;
