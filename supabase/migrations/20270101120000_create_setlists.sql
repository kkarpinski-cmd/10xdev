-- The setlist for the next rehearsal: the top songs of the band's last finished voting round.
-- A round ends when everyone who votes in it has rated every song. It is then deleted with its ratings, so a stored round
-- is still a running one. Direct writes are denied; close_finished_round stores a setlist.

create table public.setlists (
  band_id uuid primary key references public.bands (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- A copy of the songs, so removing one from the pool does not change the setlist.
create table public.setlist_songs (
  band_id uuid not null references public.setlists (band_id) on delete cascade,
  position integer not null,
  title text not null,
  artist text not null,
  url text not null,
  primary key (band_id, position),
  constraint setlist_songs_position_check check (position between 1 and 10)
);

alter table public.setlists enable row level security;
alter table public.setlist_songs enable row level security;

create policy setlists_select_member
  on public.setlists
  for select
  using (
    exists (
      select 1
      from public.band_members
      where band_members.band_id = setlists.band_id
        and band_members.user_id = auth.uid()
    )
  );

create policy setlists_insert_denied
  on public.setlists
  for insert
  with check (false);

create policy setlists_update_denied
  on public.setlists
  for update
  using (false)
  with check (false);

create policy setlists_delete_denied
  on public.setlists
  for delete
  using (false);

create policy setlist_songs_select_member
  on public.setlist_songs
  for select
  using (
    exists (
      select 1
      from public.band_members
      where band_members.band_id = setlist_songs.band_id
        and band_members.user_id = auth.uid()
    )
  );

create policy setlist_songs_insert_denied
  on public.setlist_songs
  for insert
  with check (false);

create policy setlist_songs_update_denied
  on public.setlist_songs
  for update
  using (false)
  with check (false);

create policy setlist_songs_delete_denied
  on public.setlist_songs
  for delete
  using (false);

grant select on public.setlists, public.setlist_songs to authenticated;

-- For the functions below only: it does not check who is asking, and the caller must hold the lock on the band.
-- Returns true when it ended the round.
create function public.close_finished_round(target_round_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  target_band_id uuid;
  voter_ids uuid[];
begin
  select voting_rounds.band_id
  into target_band_id
  from public.voting_rounds
  where voting_rounds.id = target_round_id;

  select array_agg(band_members.user_id)
  into voter_ids
  from public.band_members
  where band_members.band_id = target_band_id
    and not exists (
      select 1
      from public.voting_round_skips
      where voting_round_skips.round_id = target_round_id
        and voting_round_skips.user_id = band_members.user_id
    );

  if voter_ids is null
    or exists (
      select 1
      from unnest(voter_ids) as voter (id)
      where not public.has_rated_whole_round(target_round_id, voter.id)
    )
  then
    return false;
  end if;

  delete from public.setlists where setlists.band_id = target_band_id;
  insert into public.setlists (band_id) values (target_band_id);

  -- Every voter rated every song, so the sum gives the same order as the average, without rounding.
  -- On a tie more fives win, then the song that has been in the pool longer.
  insert into public.setlist_songs (band_id, position, title, artist, url)
  select target_band_id, ranked.position, ranked.title, ranked.artist, ranked.url
  from (
    select
      songs.title,
      songs.artist,
      songs.url,
      row_number() over (
        order by
          sum(song_ratings.score) desc,
          count(*) filter (where song_ratings.score = 5) desc,
          songs.created_at,
          songs.id
      ) as position
    from public.song_ratings
    join public.songs on songs.id = song_ratings.song_id
    where song_ratings.round_id = target_round_id
      and song_ratings.user_id = any (voter_ids)
    group by songs.id
  ) as ranked
  where ranked.position <= (select bands.setlist_size from public.bands where bands.id = target_band_id);

  -- Only now: the ratings go with the round.
  delete from public.voting_rounds where voting_rounds.id = target_round_id;

  return true;
end;
$$;

-- A new return type needs a new function. True when this rating ended the round.
drop function public.rate_song(uuid, uuid, uuid, integer);

create function public.rate_song(
  target_band_id uuid,
  target_round_id uuid,
  target_song_id uuid,
  new_score integer
)
returns boolean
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

  -- One sentence for a stranger and a missing band, so ids cannot be probed.
  if not exists (
    select 1
    from public.band_members
    where band_members.band_id = target_band_id
      and band_members.user_id = caller_id
  )
  then
    raise exception 'Only band members can rate songs';
  end if;

  -- A comparison with null is null, which would skip the refusal.
  if new_score is null or new_score not between 1 and 5 then
    raise exception 'Rating must be 1–5';
  end if;

  perform 1 from public.bands where bands.id = target_band_id for no key update;

  if not exists (
    select 1
    from public.voting_rounds
    where voting_rounds.id = target_round_id
      and voting_rounds.band_id = target_band_id
  )
  then
    raise exception 'This voting round has already ended';
  end if;

  -- Their earlier ratings stay, but they have to come back to the round first.
  if exists (
    select 1
    from public.voting_round_skips
    where voting_round_skips.round_id = target_round_id
      and voting_round_skips.user_id = caller_id
  )
  then
    raise exception 'You are not voting in this round';
  end if;

  if not exists (
    select 1
    from public.voting_round_songs
    where voting_round_songs.round_id = target_round_id
      and voting_round_songs.song_id = target_song_id
  )
  then
    raise exception 'This song is not in the voting round';
  end if;

  -- Storing a rating locks the row of the rated song, and any member can read that mark in the system column xmax.
  -- Locking every song of the round the same way gives them all the same mark.
  perform 1 from public.voting_round_songs where voting_round_songs.round_id = target_round_id for key share;

  insert into public.song_ratings (round_id, song_id, user_id, score)
  values (target_round_id, target_song_id, caller_id, new_score)
  on conflict (round_id, song_id, user_id) do update set score = excluded.score;

  return public.close_finished_round(target_round_id);
end;
$$;

create or replace function public.skip_round_member(target_band_id uuid, target_round_id uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid;
  caller_role text;
begin
  caller_id := auth.uid();

  if caller_id is null then
    raise exception 'Not authenticated';
  end if;

  select band_members.role
  into caller_role
  from public.band_members
  where band_members.band_id = target_band_id
    and band_members.user_id = caller_id;

  -- One sentence for a stranger and a missing band, so ids cannot be probed.
  if caller_role is null then
    raise exception 'Only band members can skip a voting round';
  end if;

  if target_user_id is distinct from caller_id and caller_role <> 'owner' then
    raise exception 'Only the owner can skip someone else';
  end if;

  perform 1 from public.bands where bands.id = target_band_id for no key update;

  if not exists (
    select 1
    from public.voting_rounds
    where voting_rounds.id = target_round_id
      and voting_rounds.band_id = target_band_id
  )
  then
    raise exception 'This voting round has already ended';
  end if;

  if not exists (
    select 1
    from public.band_members
    where band_members.band_id = target_band_id
      and band_members.user_id = target_user_id
  )
  then
    raise exception 'This person is not in the band';
  end if;

  if public.has_rated_whole_round(target_round_id, target_user_id) then
    raise exception 'This person has already voted';
  end if;

  if not exists (
    select 1
    from public.band_members
    where band_members.band_id = target_band_id
      and band_members.user_id <> target_user_id
      and not exists (
        select 1
        from public.voting_round_skips
        where voting_round_skips.round_id = target_round_id
          and voting_round_skips.user_id = band_members.user_id
      )
  )
  then
    raise exception 'Someone has to vote in this round';
  end if;

  insert into public.voting_round_skips (round_id, user_id)
  values (target_round_id, target_user_id)
  on conflict do nothing;

  -- They may have been the last one the round was waiting for.
  perform public.close_finished_round(target_round_id);
end;
$$;

revoke execute on function public.close_finished_round(uuid) from public;
revoke execute on function public.close_finished_round(uuid) from anon;
revoke execute on function public.close_finished_round(uuid) from authenticated;
revoke execute on function public.close_finished_round(uuid) from service_role;

revoke execute on function public.rate_song(uuid, uuid, uuid, integer) from public;
revoke execute on function public.rate_song(uuid, uuid, uuid, integer) from anon;
revoke execute on function public.rate_song(uuid, uuid, uuid, integer) from service_role;
grant execute on function public.rate_song(uuid, uuid, uuid, integer) to authenticated;

-- Rounds in which everyone has already voted would wait forever, because nothing more happens in them.
do $$
declare
  running_round_id uuid;
begin
  perform 1
  from public.bands
  where bands.id in (select voting_rounds.band_id from public.voting_rounds)
  order by bands.id
  for no key update;

  for running_round_id in select voting_rounds.id from public.voting_rounds loop
    perform public.close_finished_round(running_round_id);
  end loop;
end;
$$;
