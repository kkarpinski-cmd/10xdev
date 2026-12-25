-- Song pool of a band. Direct writes are denied; the functions below add and remove songs.

-- btrim alone strips only spaces. This strips the same characters as String.prototype.trim().
create function public.trim_song_field(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(
    value,
    E' \t\n\r\f\x0B\u00A0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF'
  );
$$;

create table public.songs (
  id uuid primary key default gen_random_uuid(),
  band_id uuid not null references public.bands (id) on delete cascade,
  title text not null,
  artist text not null,
  url text not null,
  added_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  constraint songs_title_check check (
    title = public.trim_song_field(title)
    and char_length(title) between 1 and 200
  ),
  constraint songs_artist_check check (
    artist = public.trim_song_field(artist)
    and char_length(artist) between 1 and 200
  ),
  -- The link is rendered as an href, so only http(s) addresses may be stored.
  constraint songs_url_check check (
    url ~* '^https?://[^\s/?#]\S*$'
    and char_length(url) <= 2048
  )
);

create unique index songs_one_title_and_artist_per_band
  on public.songs (band_id, lower(title), lower(artist));

alter table public.songs enable row level security;

create policy songs_select_member
  on public.songs
  for select
  using (
    exists (
      select 1
      from public.band_members
      where band_members.band_id = songs.band_id
        and band_members.user_id = auth.uid()
    )
  );

create policy songs_insert_denied
  on public.songs
  for insert
  with check (false);

create policy songs_update_denied
  on public.songs
  for update
  using (false)
  with check (false);

create policy songs_delete_denied
  on public.songs
  for delete
  using (false);

create function public.add_song_to_pool(
  target_band_id uuid,
  song_title text,
  song_artist text,
  song_url text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid;
  trimmed_title text;
  trimmed_artist text;
  trimmed_url text;
  new_song_id uuid;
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
    raise exception 'Only band members can add songs';
  end if;

  trimmed_title := public.trim_song_field(song_title);
  trimmed_artist := public.trim_song_field(song_artist);
  trimmed_url := public.trim_song_field(song_url);

  if trimmed_title is null
    or char_length(trimmed_title) < 1
    or char_length(trimmed_title) > 200
  then
    raise exception 'Title must be 1–200 characters';
  end if;

  if trimmed_artist is null
    or char_length(trimmed_artist) < 1
    or char_length(trimmed_artist) > 200
  then
    raise exception 'Artist must be 1–200 characters';
  end if;

  if trimmed_url is null
    or trimmed_url !~* '^https?://[^\s/?#]\S*$'
    or char_length(trimmed_url) > 2048
  then
    raise exception 'Link must be an http:// or https:// address without spaces, up to 2048 characters';
  end if;

  begin
    insert into public.songs (band_id, title, artist, url, added_by)
    values (target_band_id, trimmed_title, trimmed_artist, trimmed_url, caller_id)
    returning songs.id into new_song_id;
  exception
    when unique_violation then
      raise exception 'This song is already in the pool';
  end;

  return new_song_id;
end;
$$;

create function public.remove_song_from_pool(target_band_id uuid, target_song_id uuid)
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

  delete from public.songs
  where songs.id = target_song_id
    and songs.band_id = target_band_id
    and songs.added_by = caller_id
    and exists (
      select 1
      from public.band_members
      where band_members.band_id = target_band_id
        and band_members.user_id = caller_id
    );

  -- One sentence for a missing song and someone else's song, so ids cannot be probed.
  if not found then
    raise exception 'You can only remove songs you added';
  end if;
end;
$$;

-- service_role keeps execute here: the table constraints call this function as the writing role.
revoke execute on function public.trim_song_field(text) from public;
revoke execute on function public.trim_song_field(text) from anon;
revoke execute on function public.trim_song_field(text) from authenticated;
grant execute on function public.trim_song_field(text) to service_role;

revoke execute on function public.add_song_to_pool(uuid, text, text, text) from public;
revoke execute on function public.add_song_to_pool(uuid, text, text, text) from anon;
revoke execute on function public.add_song_to_pool(uuid, text, text, text) from service_role;
grant execute on function public.add_song_to_pool(uuid, text, text, text) to authenticated;

revoke execute on function public.remove_song_from_pool(uuid, uuid) from public;
revoke execute on function public.remove_song_from_pool(uuid, uuid) from anon;
revoke execute on function public.remove_song_from_pool(uuid, uuid) from service_role;
grant execute on function public.remove_song_from_pool(uuid, uuid) to authenticated;
