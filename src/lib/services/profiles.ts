import { databaseClient, type ServerSupabase } from "@/lib/services/bands";

export const NAME_MAX_LENGTH = 40;
// The same sentence is raised by the database function.
export const NAME_ERROR = `Name must be 1–${NAME_MAX_LENGTH} characters`;

// The same set as in the database: anything but blanks, control characters, and characters that are never drawn.
const VISIBLE_CHARACTER = /[^\s\p{Cc}\p{Default_Ignorable_Code_Point}\u2800]/u;

/** Counts characters like the database does, so an emoji is one. */
export function isValidName(name: string): boolean {
  const { length } = Array.from(name.trim());
  return length >= 1 && length <= NAME_MAX_LENGTH && VISIBLE_CHARACTER.test(name);
}

/** `null` when the signed-in user has not given a name yet. */
export async function getMyName(supabase: ServerSupabase): Promise<string | null> {
  const { data, error } = await databaseClient(supabase).from("profiles").select("name").maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return data?.name ?? null;
}

export async function setMyName(supabase: ServerSupabase, name: string): Promise<void> {
  const { error } = await databaseClient(supabase).rpc("set_my_name", { new_name: name.trim() });
  if (error) {
    throw new Error(error.message);
  }
}
