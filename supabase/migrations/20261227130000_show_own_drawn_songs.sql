-- The author of a drawn song sees that it was drawn, so the page can explain up front why it cannot be removed.
-- remove_song_from_pool already tells the author the same. Everyone else, also the owner, still sees nothing.
-- The subquery runs under the policies of songs, so it finds a song only for a member of its band.

drop policy voting_round_songs_select_denied on public.voting_round_songs;

create policy voting_round_songs_select_author
  on public.voting_round_songs
  for select
  using (
    exists (
      select 1
      from public.songs
      where songs.id = voting_round_songs.song_id
        and songs.added_by = auth.uid()
    )
  );
