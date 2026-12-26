-- A voting round of a band: up to 10 random songs from its pool. A stored round is a running one; cancelling deletes it.
-- Direct writes are denied; the functions below start and cancel a round.

create table public.voting_rounds (
  id uuid primary key default gen_random_uuid(),
  band_id uuid not null references public.bands (id) on delete cascade,
  song_count integer not null,
  started_at timestamptz not null default now(),
  constraint voting_rounds_one_per_band unique (band_id),
  constraint voting_rounds_song_count_check check (song_count between 2 and 10)
);

create table public.voting_round_songs (
  round_id uuid not null references public.voting_rounds (id) on delete cascade,
  -- Deleting a band deletes its songs before its round, so this must cascade too.
  -- remove_song_from_pool is what keeps a drawn song in the pool.
  song_id uuid not null references public.songs (id) on delete cascade,
  primary key (round_id, song_id)
);

create index voting_round_songs_song_id on public.voting_round_songs (song_id);

alter table public.voting_rounds enable row level security;
alter table public.voting_round_songs enable row level security;

create policy voting_rounds_select_member
  on public.voting_rounds
  for select
  using (
    exists (
      select 1
      from public.band_members
      where band_members.band_id = voting_rounds.band_id
        and band_members.user_id = auth.uid()
    )
  );

create policy voting_rounds_insert_denied
  on public.voting_rounds
  for insert
  with check (false);

create policy voting_rounds_update_denied
  on public.voting_rounds
  for update
  using (false)
  with check (false);

create policy voting_rounds_delete_denied
  on public.voting_rounds
  for delete
  using (false);

-- The drawn songs stay hidden, also from the owner, until members can rate them.
create policy voting_round_songs_select_denied
  on public.voting_round_songs
  for select
  using (false);

create policy voting_round_songs_insert_denied
  on public.voting_round_songs
  for insert
  with check (false);

create policy voting_round_songs_update_denied
  on public.voting_round_songs
  for update
  using (false)
  with check (false);

create policy voting_round_songs_delete_denied
  on public.voting_round_songs
  for delete
  using (false);

create function public.start_voting_round(target_band_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid;
  drawn_song_ids uuid[];
  new_round_id uuid;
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
    raise exception 'Only the owner can start a voting round';
  end if;

  -- Every function that depends on the round takes this lock first, so they run one after another.
  -- `for update` would also hold up adding songs.
  perform 1 from public.bands where bands.id = target_band_id for no key update;

  if exists (select 1 from public.voting_rounds where voting_rounds.band_id = target_band_id) then
    raise exception 'A voting round is already on';
  end if;

  select array_agg(drawn.id)
  into drawn_song_ids
  from (
    select songs.id
    from public.songs
    where songs.band_id = target_band_id
    order by random()
    limit 10
  ) as drawn;

  if coalesce(cardinality(drawn_song_ids), 0) < 2
    or (select count(*) from public.band_members where band_members.band_id = target_band_id) < 2
  then
    raise exception 'To start, the pool needs at least 2 songs and the band at least 2 people';
  end if;

  -- Storing a drawn song locks its row, and any member can read that mark in the system column xmax.
  -- Locking the whole pool the same way gives every song the same mark.
  perform 1 from public.songs where songs.band_id = target_band_id for key share;

  insert into public.voting_rounds (band_id, song_count)
  values (target_band_id, cardinality(drawn_song_ids))
  returning voting_rounds.id into new_round_id;

  insert into public.voting_round_songs (round_id, song_id)
  select new_round_id, unnest(drawn_song_ids);

  return new_round_id;
end;
$$;

-- The round id keeps an outdated page from cancelling a newer round.
create function public.cancel_voting_round(target_band_id uuid, target_round_id uuid)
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

  if not exists (
    select 1
    from public.band_members
    where band_members.band_id = target_band_id
      and band_members.user_id = caller_id
      and band_members.role = 'owner'
  )
  then
    raise exception 'Only the owner can cancel the voting round';
  end if;

  perform 1 from public.bands where bands.id = target_band_id for no key update;

  delete from public.voting_rounds
  where voting_rounds.id = target_round_id
    and voting_rounds.band_id = target_band_id;

  if not found then
    raise exception 'This voting round has already ended';
  end if;
end;
$$;

-- Members can read only their own membership, so the owner's page asks for the number. Null for anyone outside the band.
create function public.count_band_members(target_band_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
  from public.band_members
  where band_members.band_id = target_band_id
  having bool_or(band_members.user_id = auth.uid());
$$;

create or replace function public.set_setlist_size(target_band_id uuid, new_size integer)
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

  perform 1 from public.bands where bands.id = target_band_id for no key update;

  if exists (select 1 from public.voting_rounds where voting_rounds.band_id = target_band_id) then
    raise exception 'Setlist size cannot change during a voting round';
  end if;

  update public.bands
  set setlist_size = new_size
  where bands.id = target_band_id;
end;
$$;

create or replace function public.remove_song_from_pool(target_band_id uuid, target_song_id uuid)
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

  -- One sentence for a missing song and someone else's song, so neither ids nor the draw can be probed.
  if not exists (
    select 1
    from public.songs
    join public.band_members on band_members.band_id = songs.band_id
    where songs.id = target_song_id
      and songs.band_id = target_band_id
      and songs.added_by = caller_id
      and band_members.user_id = caller_id
  )
  then
    raise exception 'You can only remove songs you added';
  end if;

  perform 1 from public.bands where bands.id = target_band_id for no key update;

  if exists (select 1 from public.voting_round_songs where voting_round_songs.song_id = target_song_id) then
    raise exception 'This song is in the voting round. You can remove it when the round ends';
  end if;

  delete from public.songs where songs.id = target_song_id;

  -- A second request can get here after the first one has already removed the song.
  if not found then
    raise exception 'You can only remove songs you added';
  end if;
end;
$$;

revoke execute on function public.start_voting_round(uuid) from public;
revoke execute on function public.start_voting_round(uuid) from anon;
revoke execute on function public.start_voting_round(uuid) from service_role;
grant execute on function public.start_voting_round(uuid) to authenticated;

revoke execute on function public.cancel_voting_round(uuid, uuid) from public;
revoke execute on function public.cancel_voting_round(uuid, uuid) from anon;
revoke execute on function public.cancel_voting_round(uuid, uuid) from service_role;
grant execute on function public.cancel_voting_round(uuid, uuid) to authenticated;

revoke execute on function public.count_band_members(uuid) from public;
revoke execute on function public.count_band_members(uuid) from anon;
revoke execute on function public.count_band_members(uuid) from service_role;
grant execute on function public.count_band_members(uuid) to authenticated;
