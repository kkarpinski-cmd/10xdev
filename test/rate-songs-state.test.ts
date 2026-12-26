import { describe, expect, it } from "vitest";
import { initialRateSongsState, type RateSongsAction, rateSongsReducer, shownRating } from "@/lib/rate-songs-state";
import type { RoundSong } from "@/types";

const VOTES = { votedCount: 0, memberCount: 2 };
const FAILED: RateSongsAction = { type: "failed", message: "Could not reach the server. Try again" };
const SAVED: RateSongsAction = { type: "saved", ...VOTES };

function song(id: string, myRating: number | null): RoundSong {
  return { id, title: id, artist: "Band", url: "https://example.com/song", myRating };
}

function rate(score: number): RateSongsAction {
  return { type: "rate", songId: "first", score };
}

/** Starts on "first", which has a saved rating of 3. */
function after(...actions: RateSongsAction[]) {
  const start = initialRateSongsState({ songs: [song("first", 3), song("second", null)], ...VOTES });
  return [{ type: "open", index: 0 } as const, ...actions].reduce(rateSongsReducer, start);
}

describe("rating a song after a failed save", () => {
  it("sends the rating that is already on the screen, because the server may hold the failed one", () => {
    const failed = after(rate(5), FAILED);
    expect(shownRating(failed, failed.songs[0])).toBe(3);

    expect(after(rate(5), FAILED, rate(3)).queue).toEqual([{ songId: "first", score: 3 }]);
  });

  it("still sends it after the person left the song and came back", () => {
    const state = after(rate(5), FAILED, { type: "step", direction: 1 }, { type: "step", direction: -1 }, rate(3));
    expect(state.queue).toEqual([{ songId: "first", score: 3 }]);
  });

  it("does not send an unchanged rating once a save went through, or while the same one is waiting", () => {
    expect(after(rate(3)).queue).toEqual([]);
    expect(after(rate(5), FAILED, rate(3), rate(3)).queue).toHaveLength(1);
    expect(after(rate(5), FAILED, rate(3), SAVED, rate(3)).queue).toEqual([]);
  });
});
