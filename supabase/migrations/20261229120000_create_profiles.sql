-- The name of an account, the same in every band. Direct writes are denied; set_my_name stores it.
-- Other people's names are not readable here. A function decides who sees them.

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  -- btrim removes only plain spaces, so the pattern also asks for one character that is not blank.
  constraint profiles_name_check check (
    name = btrim(name)
    and char_length(name) between 1 and 40
    and name ~ E'[^[:space:]\u00A0]'
  )
);

alter table public.profiles enable row level security;

create policy profiles_select_own
  on public.profiles
  for select
  using (user_id = auth.uid());

create policy profiles_insert_denied
  on public.profiles
  for insert
  with check (false);

create policy profiles_update_denied
  on public.profiles
  for update
  using (false)
  with check (false);

create policy profiles_delete_denied
  on public.profiles
  for delete
  using (false);

grant select on public.profiles to authenticated;

-- Sign-up sends the name with the account, because there is no session before the email is confirmed.
-- An error here would block the sign-up, so a wrong or missing name is left out and the app asks for it later.
create function public.store_name_from_sign_up()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, name)
  values (new.id, btrim(new.raw_user_meta_data ->> 'name'));
  return new;
exception
  when check_violation or not_null_violation then
    return new;
end;
$$;

create trigger store_name_from_sign_up
  after insert on auth.users
  for each row
  execute function public.store_name_from_sign_up();

create function public.set_my_name(new_name text)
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

  insert into public.profiles (user_id, name)
  values (caller_id, btrim(new_name))
  on conflict (user_id) do update set name = excluded.name;
exception
  when check_violation or not_null_violation then
    raise exception 'Name must be 1–40 characters';
end;
$$;

revoke execute on function public.store_name_from_sign_up() from public;
revoke execute on function public.store_name_from_sign_up() from anon;
revoke execute on function public.store_name_from_sign_up() from authenticated;
revoke execute on function public.store_name_from_sign_up() from service_role;

revoke execute on function public.set_my_name(text) from public;
revoke execute on function public.set_my_name(text) from anon;
revoke execute on function public.set_my_name(text) from service_role;
grant execute on function public.set_my_name(text) to authenticated;
