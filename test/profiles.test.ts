import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { databaseClient } from "@/lib/services/bands";
import { getMyName, isValidName, NAME_ERROR, setMyName } from "@/lib/services/profiles";
import { removeRowsThisRunCreated } from "./helpers/remove-created-rows";
import { signedOutClient, signInFreshUser } from "./helpers/sign-in";

const PASSWORD = "Profiles-Passw0rd!";
const EMAIL_PREFIX = "profiles-";
const TIMEOUT_MS = 30_000;

// Blank, never drawn, or both. The sets in the app and in the database must agree on each.
const INVISIBLE_NAMES = ["\u00A0", "\u200B", "\u2060\uFEFF", "\u3164", "\u2800", "\u0007", "\u{E0041}"];

const createdUserIds: string[] = [];

afterEach(async () => {
  await removeRowsThisRunCreated({ bandIds: [], userIds: createdUserIds.splice(0) });
}, 20_000);

/** Signs up with raw metadata, as anyone can do without the app's form. */
async function nameAfterSignUp(metadata: Record<string, unknown>): Promise<string | null> {
  const client = signedOutClient();
  const { data, error } = await client.auth.signUp({
    email: `${EMAIL_PREFIX}${randomUUID()}@example.com`,
    password: PASSWORD,
    options: { data: metadata },
  });
  expect(error).toBeNull();
  if (!data.user) throw new Error("user is required");
  createdUserIds.push(data.user.id);
  await new Promise((resolve) => setTimeout(resolve, 1_100));
  return getMyName(client);
}

describe("profiles", { timeout: TIMEOUT_MS }, () => {
  it("stores the name given at sign-up", async () => {
    expect(await nameAfterSignUp({ name: "  Kasia  " })).toBe("Kasia");
    expect(await nameAfterSignUp({ name: "A" })).toBe("A");
    expect(await nameAfterSignUp({ name: "ż".repeat(40) })).toBe("ż".repeat(40));
  });

  it("creates the account without a name when the given one is wrong or missing", async () => {
    expect(await nameAfterSignUp({})).toBeNull();
    expect(await nameAfterSignUp({ name: "" })).toBeNull();
    expect(await nameAfterSignUp({ name: "\u200B" })).toBeNull();
    expect(await nameAfterSignUp({ name: "a".repeat(41) })).toBeNull();
  });

  it("lets a person set a name of 1 to 40 characters", async () => {
    const user = await signInFreshUser(EMAIL_PREFIX, PASSWORD, createdUserIds);
    expect(await getMyName(user)).toBeNull();

    for (const wrong of ["", "   ", ...INVISIBLE_NAMES, "a".repeat(41)]) {
      expect(isValidName(wrong)).toBe(false);
      await expect(setMyName(user, wrong)).rejects.toThrow(NAME_ERROR);
    }
    expect(await getMyName(user)).toBeNull();

    await setMyName(user, "A");
    expect(await getMyName(user)).toBe("A");
    // An emoji joined with an invisible character is still visible.
    for (const visible of ["👩\u200D🎤", "李", "a".repeat(40)]) {
      expect(isValidName(visible)).toBe(true);
      await setMyName(user, visible);
      expect(await getMyName(user)).toBe(visible);
    }
    await expect(setMyName(signedOutClient(), "Anna")).rejects.toThrow();
  });

  it("keeps names from other people and ignores direct writes", async () => {
    const [userA, userB] = [
      await signInFreshUser(EMAIL_PREFIX, PASSWORD, createdUserIds),
      await signInFreshUser(EMAIL_PREFIX, PASSWORD, createdUserIds),
    ];
    await setMyName(userA, "Anna");
    const [userAId, userBId] = createdUserIds;

    const read = await databaseClient(userB).from("profiles").select("name");
    expect(read.data).toEqual([]);

    await databaseClient(userB).from("profiles").insert({ user_id: userBId, name: "Direct" });
    await databaseClient(userB).from("profiles").update({ name: "Direct" }).eq("user_id", userAId);
    await databaseClient(userA).from("profiles").update({ name: "Direct" }).eq("user_id", userAId);
    await databaseClient(userA).from("profiles").delete().eq("user_id", userAId);
    expect(await getMyName(userA)).toBe("Anna");
    expect(await getMyName(userB)).toBeNull();
  });
});
