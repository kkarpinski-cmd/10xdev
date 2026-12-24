import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createBand, getMyBand, listMyBands } from "@/lib/services/bands";
import {
  getBandInviteToken,
  getInvitedBand,
  isInviteToken,
  joinBandByInvite,
  rotateBandInvite,
} from "@/lib/services/invites";
import { withJwtSkewRetry } from "./helpers/jwt-skew-retry";
import { removeRowsThisRunCreated } from "./helpers/remove-created-rows";
import { signedOutClient, signInFreshUser } from "./helpers/sign-in";

const EMAIL_PREFIX = "band-invite-";
const PASSWORD = "Band-Invite-Passw0rd!";
const OWNER_ONLY_ERROR = "Only the owner can manage the invite";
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

async function listedBandIds(client: SignedInClient): Promise<string[]> {
  return (await withJwtSkewRetry(() => listMyBands(client))).map((band) => band.id);
}

describe("band invite", { timeout: TIMEOUT_MS }, () => {
  it("joins only the invited band, as a member", async () => {
    const owner = await signIn();
    const bandAId = await createTrackedBand(owner, "Invite A");
    const bandBId = await createTrackedBand(owner, "Invite B");
    const tokenA = await rotateBandInvite(owner, bandAId);
    const tokenB = await rotateBandInvite(owner, bandBId);
    expect(tokenA).not.toBe(tokenB);

    const joiner = await signIn();
    expect(await withJwtSkewRetry(() => getInvitedBand(joiner, tokenA))).toEqual({ id: bandAId, name: "Invite A" });
    expect(await listedBandIds(joiner)).toEqual([]);

    expect(await joinBandByInvite(joiner, tokenA)).toBe(bandAId);

    expect((await getMyBand(joiner, bandAId))?.role).toBe("member");
    expect(await getMyBand(joiner, bandBId)).toBeNull();
    expect(await listedBandIds(joiner)).toEqual([bandAId]);
  });

  it("lets two people use the same token", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Invite Shared");
    const token = await rotateBandInvite(owner, bandId);

    const first = await signIn();
    const second = await signIn();
    expect(await withJwtSkewRetry(() => joinBandByInvite(first, token))).toBe(bandId);
    expect(await withJwtSkewRetry(() => joinBandByInvite(second, token))).toBe(bandId);

    expect((await getMyBand(first, bandId))?.role).toBe("member");
    expect((await getMyBand(second, bandId))?.role).toBe("member");
  });

  it("returns null for unknown and malformed tokens and joins nothing", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Invite Guess");
    const token = await rotateBandInvite(owner, bandId);
    expect(isInviteToken(token)).toBe(true);

    const stranger = await signIn();
    const unknownToken = randomUUID();
    expect(isInviteToken(unknownToken)).toBe(true);
    expect(await withJwtSkewRetry(() => getInvitedBand(stranger, unknownToken))).toBeNull();
    expect(await joinBandByInvite(stranger, unknownToken)).toBeNull();

    for (const malformed of ["", "not-a-token", `${token}0`, ` ${token}`, token.slice(1)]) {
      expect(isInviteToken(malformed)).toBe(false);
      expect(await getInvitedBand(stranger, malformed)).toBeNull();
      expect(await joinBandByInvite(stranger, malformed)).toBeNull();
    }

    expect(await listedBandIds(stranger)).toEqual([]);
  });

  it("stops the old token after rotation and keeps the earlier member", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Invite Rotated");
    const oldToken = await rotateBandInvite(owner, bandId);

    const earlierMember = await signIn();
    expect(await withJwtSkewRetry(() => joinBandByInvite(earlierMember, oldToken))).toBe(bandId);

    const newToken = await rotateBandInvite(owner, bandId);
    expect(newToken).not.toBe(oldToken);
    expect(await getBandInviteToken(owner, bandId)).toBe(newToken);

    const latecomer = await signIn();
    expect(await withJwtSkewRetry(() => getInvitedBand(latecomer, oldToken))).toBeNull();
    expect(await joinBandByInvite(latecomer, oldToken)).toBeNull();
    expect(await listedBandIds(latecomer)).toEqual([]);

    expect(await joinBandByInvite(latecomer, newToken)).toBe(bandId);
    expect((await getMyBand(earlierMember, bandId))?.role).toBe("member");
  });

  it("does not let a stranger or a member read or rotate the token", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Invite Private");
    const token = await rotateBandInvite(owner, bandId);

    const stranger = await signIn();
    expect(await withJwtSkewRetry(() => getBandInviteToken(stranger, bandId))).toBeNull();
    await expect(rotateBandInvite(stranger, bandId)).rejects.toThrow(OWNER_ONLY_ERROR);
    await expect(rotateBandInvite(stranger, randomUUID())).rejects.toThrow(OWNER_ONLY_ERROR);

    const member = await signIn();
    expect(await withJwtSkewRetry(() => joinBandByInvite(member, token))).toBe(bandId);
    expect(await getBandInviteToken(member, bandId)).toBeNull();
    await expect(rotateBandInvite(member, bandId)).rejects.toThrow(OWNER_ONLY_ERROR);

    expect(await getBandInviteToken(owner, bandId)).toBe(token);
  });

  it("ignores direct writes to band_invites, even from the owner", async () => {
    const owner = await signIn();
    const invitedBandId = await createTrackedBand(owner, "Invite Direct");
    const uninvitedBandId = await createTrackedBand(owner, "Invite None");
    const token = await rotateBandInvite(owner, invitedBandId);

    await owner.from("band_invites").insert({ band_id: uninvitedBandId, token: randomUUID() });
    await owner.from("band_invites").update({ token: randomUUID() }).eq("band_id", invitedBandId);
    expect(await getBandInviteToken(owner, uninvitedBandId)).toBeNull();
    expect(await getBandInviteToken(owner, invitedBandId)).toBe(token);

    await owner.from("band_invites").delete().eq("band_id", invitedBandId);
    expect(await getBandInviteToken(owner, invitedBandId)).toBe(token);
  });

  it("keeps the owner role when the owner uses their own invite", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Invite Self");
    const token = await rotateBandInvite(owner, bandId);

    expect(await joinBandByInvite(owner, token)).toBe(bandId);

    expect((await getMyBand(owner, bandId))?.role).toBe("owner");
    expect(await listedBandIds(owner)).toEqual([bandId]);
  });

  it("does not let a signed-out client preview or join", async () => {
    const owner = await signIn();
    const bandId = await createTrackedBand(owner, "Invite Signed Out");
    const token = await rotateBandInvite(owner, bandId);

    const signedOut = signedOutClient();
    await expect(getInvitedBand(signedOut, token)).rejects.toThrow();
    await expect(joinBandByInvite(signedOut, token)).rejects.toThrow();
    expect(await listedBandIds(signedOut)).toEqual([]);

    // The refusal came from the missing session, not from a dead token.
    expect(await getInvitedBand(owner, token)).toEqual({ id: bandId, name: "Invite Signed Out" });
  });
});
