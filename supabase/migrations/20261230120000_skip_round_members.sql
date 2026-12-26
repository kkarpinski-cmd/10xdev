-- People who do not vote in a running round. Their earlier ratings stay, but the round does not wait for them.
-- Direct access is denied; the functions below skip a person, bring them back, and list who has voted.
-- A skip belongs to one round, so everyone votes again in the next one.

create table public.voting_round_skips (
  round_id uuid not null references public.voting_rounds (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (round_id, user_id)
);

alter table public.voting_round_skips enable row level security;

create policy voting_round_skips_select_denied
  on public.voting_round_skips
  for select
  using (false);

create policy voting_round_skips_insert_denied
  on public.voting_round_skips
  for insert
  with check (false);

create policy voting_round_skips_update_denied
  on public.voting_round_skips
  for update
  using (false)
  with check (false);

create policy voting_round_skips_delete_denied
  on public.voting_round_skips
  for delete
  using (false);

-- For the functions below only: it does not check who is asking.
create function public.has_rated_whole_round(target_round_id uuid, target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1
    from public.voting_round_songs
    where voting_round_songs.round_id = target_round_id
      and not exists (
        select 1
        from public.song_ratings
        where song_ratings.round_id = voting_round_songs.round_id
          and song_ratings.song_id = voting_round_songs.song_id
          and song_ratings.user_id = target_user_id
      )
  );
$$;

create function public.skip_round_member(target_band_id uuid, target_round_id uuid, target_user_id uuid)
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
end;
$$;

-- Only the person can come back, also when the owner skipped them.
create function public.return_to_round(target_band_id uuid, target_round_id uuid)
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
  )
  then
    raise exception 'Only band members can vote in this round';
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

  delete from public.voting_round_skips
  where voting_round_skips.round_id = target_round_id
    and voting_round_skips.user_id = caller_id;
end;
$$;

create or replace function public.rate_song(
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
end;
$$;

-- Who the round waits for, without any ratings. Empty for anyone outside the band and for a round that has ended.
-- The name is null for an account that has not given one yet.
create function public.list_round_members(target_round_id uuid)
returns table (user_id uuid, name text, role text, status text, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    band_members.user_id,
    profiles.name,
    band_members.role,
    case
      when voting_round_skips.user_id is not null then 'skipped'
      when public.has_rated_whole_round(target_round_id, band_members.user_id) then 'voted'
      else 'waiting'
    end,
    band_members.user_id = auth.uid()
  from public.voting_rounds
  join public.band_members on band_members.band_id = voting_rounds.band_id
  left join public.profiles on profiles.user_id = band_members.user_id
  left join public.voting_round_skips
    on voting_round_skips.round_id = voting_rounds.id
    and voting_round_skips.user_id = band_members.user_id
  where voting_rounds.id = target_round_id
    and exists (
      select 1
      from public.band_members as caller
      where caller.band_id = voting_rounds.band_id
        and caller.user_id = auth.uid()
    )
  order by band_members.role = 'owner' desc, band_members.created_at, band_members.user_id;
$$;

-- The app counts the votes from the list above, so the numbers and the list cannot differ.
drop function public.count_round_voters(uuid);

revoke execute on function public.has_rated_whole_round(uuid, uuid) from public;
revoke execute on function public.has_rated_whole_round(uuid, uuid) from anon;
revoke execute on function public.has_rated_whole_round(uuid, uuid) from authenticated;
revoke execute on function public.has_rated_whole_round(uuid, uuid) from service_role;

revoke execute on function public.skip_round_member(uuid, uuid, uuid) from public;
revoke execute on function public.skip_round_member(uuid, uuid, uuid) from anon;
revoke execute on function public.skip_round_member(uuid, uuid, uuid) from service_role;
grant execute on function public.skip_round_member(uuid, uuid, uuid) to authenticated;

revoke execute on function public.return_to_round(uuid, uuid) from public;
revoke execute on function public.return_to_round(uuid, uuid) from anon;
revoke execute on function public.return_to_round(uuid, uuid) from service_role;
grant execute on function public.return_to_round(uuid, uuid) to authenticated;

revoke execute on function public.list_round_members(uuid) from public;
revoke execute on function public.list_round_members(uuid) from anon;
revoke execute on function public.list_round_members(uuid) from service_role;
grant execute on function public.list_round_members(uuid) to authenticated;
