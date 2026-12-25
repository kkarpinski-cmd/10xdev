-- How many top-rated songs from a voting round make the setlist. Direct writes to bands stay denied; the function below changes it.

alter table public.bands
  add column setlist_size integer not null default 3,
  add constraint bands_setlist_size_check check (setlist_size between 1 and 10);

create function public.set_setlist_size(target_band_id uuid, new_size integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid;
begin
  caller_id := auth.uid();

  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  -- One sentence for a member, a stranger, and a missing band, so ids cannot be probed.
  if not exists (
    select 1
    from public.band_members
    where band_members.band_id = target_band_id
      and band_members.user_id = caller_id
      and band_members.role = 'owner'
  )
  then
    raise exception 'Only the owner can change the setlist size';
  end if;

  -- A comparison with null is null, which would skip the refusal.
  if new_size is null or new_size not between 1 and 10 then
    raise exception 'Setlist size must be 1–10 songs';
  end if;

  update public.bands
  set setlist_size = new_size
  where bands.id = target_band_id;
end;
$$;

revoke execute on function public.set_setlist_size(uuid, integer) from public;
revoke execute on function public.set_setlist_size(uuid, integer) from anon;
revoke execute on function public.set_setlist_size(uuid, integer) from service_role;
grant execute on function public.set_setlist_size(uuid, integer) to authenticated;
