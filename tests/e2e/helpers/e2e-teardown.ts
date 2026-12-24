import { createClient } from "@supabase/supabase-js";
import { expect } from "@playwright/test";
import { requireLocalSupabaseUrl } from "../../../test/helpers/local-supabase-url";

function requiredEnv(name: "SUPABASE_SERVICE_ROLE_KEY"): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required for E2E teardown`);
  }
  return value;
}

async function userIdsForEmails(url: string, emails: readonly string[]): Promise<string[]> {
  if (emails.length === 0) {
    return [];
  }
  const admin = createClient(url, requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const wanted = new Set(emails);
  const ids: string[] = [];
  const perPage = 200;
  for (let page = 1; page <= 50 && wanted.size > 0; page += 1) {
    const listed = await admin.auth.admin.listUsers({ page, perPage });
    if (listed.error) {
      throw new Error(listed.error.message);
    }
    for (const user of listed.data.users) {
      if (user.email !== undefined && wanted.has(user.email)) {
        ids.push(user.id);
        wanted.delete(user.email);
      }
    }
    if (listed.data.users.length < perPage) {
      break;
    }
  }
  if (wanted.size > 0) {
    throw new Error("E2E teardown: signed-up user id is required");
  }
  return ids;
}

export async function removeE2eBandAndOwner(created: {
  bandIds: readonly string[];
  ownerEmails: readonly string[];
}): Promise<void> {
  const url = requireLocalSupabaseUrl();
  const admin = createClient(url, requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  const bandIds = [...new Set(created.bandIds)];
  const userIds = await userIdsForEmails(url, created.ownerEmails);

  if (bandIds.length > 0) {
    const deletedMembers = await admin.from("band_members").delete().in("band_id", bandIds);
    if (deletedMembers.error) {
      throw new Error(deletedMembers.error.message);
    }
    const deletedBands = await admin.from("bands").delete().in("id", bandIds);
    if (deletedBands.error) {
      throw new Error(deletedBands.error.message);
    }
    const remainingBands = await admin.from("bands").select("id").in("id", bandIds);
    if (remainingBands.error) {
      throw new Error(remainingBands.error.message);
    }
    expect(remainingBands.data).toEqual([]);
  }

  for (const userId of userIds) {
    const deletedUser = await admin.auth.admin.deleteUser(userId);
    if (deletedUser.error) {
      throw new Error(deletedUser.error.message);
    }
    const lookedUp = await admin.auth.admin.getUserById(userId);
    expect(lookedUp.data.user).toBeNull();
  }
}
