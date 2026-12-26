-- Since 2026-10-30 hosted Supabase gives the API roles no access to new tables in public, so it has to be granted here.
-- The policies still decide which rows a person sees. Direct writes stay closed: the app writes through functions.

grant select on
  public.bands,
  public.band_members,
  public.band_invites,
  public.songs,
  public.voting_rounds,
  public.voting_round_songs,
  public.song_ratings
to authenticated;

-- Only the teardown of local tests uses this role.
grant select, delete on public.bands, public.band_members to service_role;
