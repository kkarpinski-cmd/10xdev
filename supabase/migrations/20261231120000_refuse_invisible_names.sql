-- A name made only of characters that nobody sees would leave a blank row on the list of people.
-- The app checks the same set in src/lib/services/profiles.ts.

alter table public.profiles drop constraint profiles_name_check;

alter table public.profiles add constraint profiles_name_check check (
  name = btrim(name)
  and char_length(name) between 1 and 40
  -- Asks for one character outside blanks, control characters, and those that Unicode tells programs not to draw.
  and name ~ E'[^[:space:]\u0001-\u001F\u007F-\u00A0\u00AD\u034F\u061C\u1680\u115F\u1160\u17B4\u17B5\u180B-\u180F\u2000-\u200F\u2028-\u202F\u205F-\u206F\u2800\u3000\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]'
);
