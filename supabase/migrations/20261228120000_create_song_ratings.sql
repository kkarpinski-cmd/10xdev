-- Ratings of the songs in a running voting round: one score from 1 to 5 per person and song.
-- Members read the drawn songs, but only their own ratings. Direct writes are denied; rate_song stores a rating.
-- Cancelling a round deletes its songs, and with them the ratings.

create table public.song_ratings (
  round_id uuid not null,
  song_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  score integer not null,
  primary key (round_id, song_id, user_id),
  constraint song_ratings_round_song_fkey foreign key (round_id, song_id)
    references public.voting_round_songs (round_id, song_id) on delete cascade,
  constraint song_ratings_score_check check (score between 1 and 5)
);

alter table public.song_ratings enable row level security;

create policy song_ratings_select_own
  on public.song_ratings
  for select
  using (
    user_id = auth.uid()
    and exists (
      select 1
      from public.voting_rounds
      join public.band_members on band_members.band_id = voting_rounds.band_id
      where voting_rounds.id = song_ratings.round_id
        and band_members.user_id = auth.uid()
    )
  );

create policy song_ratings_insert_denied
  on public.song_ratings
  for insert
  with check (false);

create policy song_ratings_update_denied
  on public.song_ratings
  for update
  using (false)
  with check (false);

create policy song_ratings_delete_denied
  on public.song_ratings
  for delete
  using (false);

-- Members have to see the drawn songs to rate them.
drop policy voting_round_songs_select_author on public.voting_round_songs;

create policy voting_round_songs_select_member
  on public.voting_round_songs
  for select
  using (
    exists (
      select 1
      from public.voting_rounds
      join public.band_members on band_members.band_id = voting_rounds.band_id
      where voting_rounds.id = voting_round_songs.round_id
        and band_members.user_id = auth.uid()
    )
  );

-- Runs under the policies of the tables, so anyone outside the band gets no rows.
-- The hash gives each person their own random order, which stays the same for the whole round.
create function public.list_round_songs(target_round_id uuid)
returns table (id uuid, title text, artist text, url text, my_rating integer)
language sql
stable
security invoker
set search_path = public
as $$
  select songs.id, songs.title, songs.artist, songs.url, song_ratings.score
  from public.voting_round_songs
  join public.songs on songs.id = voting_round_songs.song_id
  left join public.song_ratings
    on song_ratings.round_id = voting_round_songs.round_id
    and song_ratings.song_id = voting_round_songs.song_id
    and song_ratings.user_id = auth.uid()
  where voting_round_songs.round_id = target_round_id
  order by md5(target_round_id::text || auth.uid()::text || songs.id::text);
$$;

create function public.rate_song(
  target_band_id uuid,
  target_round_id uuid,
  target_song_id uuid,
  new_score integer
)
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
end;
$$;

-- How many current members have rated every song of the round. Members cannot read each other's ratings, so the page
-- asks for the number. Null for anyone outside the band and for a round that has ended.
create function public.count_round_voters(target_round_id uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select (
    count(*) filter (
      where not exists (
        select 1
        from public.voting_round_songs
        where voting_round_songs.round_id = target_round_id
          and not exists (
            select 1
            from public.song_ratings
            where song_ratings.round_id = voting_round_songs.round_id
              and song_ratings.song_id = voting_round_songs.song_id
              and song_ratings.user_id = band_members.user_id
          )
      )
    )
  )::integer
  from public.voting_rounds
  join public.band_members on band_members.band_id = voting_rounds.band_id
  where voting_rounds.id = target_round_id
  having bool_or(band_members.user_id = auth.uid());
$$;

revoke execute on function public.list_round_songs(uuid) from public;
revoke execute on function public.list_round_songs(uuid) from anon;
revoke execute on function public.list_round_songs(uuid) from service_role;
grant execute on function public.list_round_songs(uuid) to authenticated;

revoke execute on function public.rate_song(uuid, uuid, uuid, integer) from public;
revoke execute on function public.rate_song(uuid, uuid, uuid, integer) from anon;
revoke execute on function public.rate_song(uuid, uuid, uuid, integer) from service_role;
grant execute on function public.rate_song(uuid, uuid, uuid, integer) to authenticated;

revoke execute on function public.count_round_voters(uuid) from public;
revoke execute on function public.count_round_voters(uuid) from anon;
revoke execute on function public.count_round_voters(uuid) from service_role;
grant execute on function public.count_round_voters(uuid) to authenticated;
