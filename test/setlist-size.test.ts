import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createBand, getMyBand, listMyBands, setSetlistSize } from "@/lib/services/bands";
import { joinBandByInvite, rotateBandInvite } from "@/lib/services/invites";
import { withJwtSkewRetry } from "./helpers/jwt-skew-retry";
import { removeRowsThisRunCreated } from "./helpers/remove-created-rows";
import { signedOutClient, signInFreshUser } from "./helpers/sign-in";

const EMAIL_PREFIX = "setlist-size-";
const PASSWORD = "Setlist-Size-Passw0rd!";
const RANGE_ERROR = "Setlist size must be 1–10 songs";
const OWNER_ONLY_ERROR = "Only the owner can change the setlist size";
// Each signed-in user waits 1.1 s, and a skewed JWT can add up to 5 s of retries.
const TIMEOUT_MS = 30_000;
const createdUserIds: string[] = [];
const createdBandIds: string[] = [];

afterEach(async () => {
  const bandIds = createdBandIds.splice(0);
  const userIds = createdUserIds.splice(0);
  await removeRowsThisRunCreated({ bandIds, userIds });
});

type SignedInClient = Parameters<typeof listMyBands>[0];

function signIn(): Promise<SignedInClient> {
  return signInFreshUser(EMAIL_PREFIX, PASSWORD, createdUserIds);
}

async function createTrackedBand(owner: SignedInClient, name: string): Promise<string> {
  const bandId = await withJwtSkewRetry(() => createBand(owner, name));
  createdBandIds.push(bandId);
  return bandId;
}

async function joinAsMember(owner: SignedInClient, bandId: string): Promise<SignedInClient> {
  const token = await rotateBandInvite(owner, bandId);
  const member = await signIn();
  expect(await withJwtSkewRetry(() => joinBandByInvite(member, token))).toBe(bandId);
  return member;
}

async function sizeSeenBy(client: SignedInClient, bandId: string): Promise<number | undefined> {
  return (await getMyBand(client, bandId))?.setlistSize;
}

describe("setlist size", { timeout: TIMEOUT_MS }, () => {
  it("starts at 3 and shows the owner's change to a member", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Size Default");
    const member = await joinAsMember(owner, bandId);
    expect(await sizeSeenBy(owner, bandId)).toBe(3);
    expect(await sizeSeenBy(member, bandId)).toBe(3);

    await setSetlistSize(owner, bandId, 5);

    expect(await sizeSeenBy(owner, bandId)).toBe(5);
    expect(await sizeSeenBy(member, bandId)).toBe(5);
  });

  it("accepts 1 and 10, and rejects anything outside them", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Size Range");

    await setSetlistSize(owner, bandId, 1);
    expect(await sizeSeenBy(owner, bandId)).toBe(1);
    await setSetlistSize(owner, bandId, 10);
    expect(await sizeSeenBy(owner, bandId)).toBe(10);

    for (const size of [0, 11, -1]) {
      await expect(setSetlistSize(owner, bandId, size)).rejects.toThrow(RANGE_ERROR);
    }
    const missing = await owner.rpc("set_setlist_size", { target_band_id: bandId, new_size: null });
    expect(missing.error?.message).toBe(RANGE_ERROR);

    expect(await sizeSeenBy(owner, bandId)).toBe(10);
  });

  it("refuses a member, a stranger, and a missing band with the same sentence", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Size Private");
    const member = await joinAsMember(owner, bandId);
    const stranger = await signIn();

    await expect(setSetlistSize(member, bandId, 7)).rejects.toThrow(OWNER_ONLY_ERROR);
    await expect(withJwtSkewRetry(() => setSetlistSize(stranger, bandId, 7))).rejects.toThrow(OWNER_ONLY_ERROR);
    await expect(setSetlistSize(owner, randomUUID(), 7)).rejects.toThrow(OWNER_ONLY_ERROR);

    expect(await getMyBand(stranger, bandId)).toBeNull();
    expect(await sizeSeenBy(owner, bandId)).toBe(3);
  });

  it("changes only the chosen band of the same owner", async () => {
    const owner = await signIn();
    const changedBandId = await createTrackedBand(owner, "Size Changed");
    const otherBandId = await createTrackedBand(owner, "Size Other");

    await setSetlistSize(owner, changedBandId, 8);

    expect(await sizeSeenBy(owner, changedBandId)).toBe(8);
    expect(await sizeSeenBy(owner, otherBandId)).toBe(3);
  });

  it("ignores a direct update of the band, even from the owner", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Size Direct");

    await owner.from("bands").update({ setlist_size: 9 }).eq("id", bandId);

    expect(await sizeSeenBy(owner, bandId)).toBe(3);
  });

  it("does not let a signed-out client change the size", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Size Signed Out");

    await expect(setSetlistSize(signedOutClient(), bandId, 4)).rejects.toThrow();

    expect(await sizeSeenBy(owner, bandId)).toBe(3);
  });
});
