import { describe, expect, it } from "vitest";
import { initialRateSongsState, type RateSongsAction, rateSongsReducer, shownRating } from "@/lib/rate-songs-state";
import type { RoundSong } from "@/types";

const VOTES = { votedCount: 0, memberCount: 2 };
const FAILED: RateSongsAction = { type: "failed", message: "Could not reach the server. Try again" };
const SAVED: RateSongsAction = { type: "saved", ...VOTES, setlistReady: false };
const SAVED_LAST: RateSongsAction = { type: "saved", votedCount: null, memberCount: null, setlistReady: true };

function song(id: string, myRating: number | null): RoundSong {
  return { id, title: id, artist: "Band", url: "https://example.com/song", myRating };
}

function rate(score: number, songId = "first"): RateSongsAction {
  return { type: "rate", songId, score };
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

describe("the last missing rating", () => {
  /** Opens on "third", the only song without a rating. */
  function afterLast(...actions: RateSongsAction[]) {
    const songs = [song("first", 3), song("second", 2), song("third", null)];
    return actions.reduce(rateSongsReducer, initialRateSongsState({ songs, ...VOTES }));
  }

  it("opens the result and drops the waiting ratings when it ended the round", () => {
    const state = afterLast(rate(4, "third"), rate(5), SAVED_LAST);
    expect(state.view).toBe("setlist");
    expect(state.queue).toEqual([]);
    expect(rateSongsReducer(state, rate(1)).queue).toEqual([]);
  });

  it("opens the summary when someone else still votes", () => {
    const state = afterLast(rate(4, "third"), { ...SAVED, votedCount: 1 });
    expect(state).toMatchObject({ view: "summary", queue: [], votedCount: 1, memberCount: 2 });
  });

  it("is sent once, with its newest score, when it was changed before sending", () => {
    const state = afterLast(rate(5), rate(4, "third"), rate(1, "third"));
    expect(state.queue).toEqual([
      { songId: "first", score: 5 },
      { songId: "third", score: 1 },
    ]);
  });

  it("waits for changes of other songs, also of the one that is being sent", () => {
    const state = afterLast(rate(5), rate(4, "third"), rate(4, "second"), rate(2), rate(1));
    expect(state.queue).toEqual([
      { songId: "first", score: 5 },
      { songId: "second", score: 4 },
      { songId: "first", score: 1 },
      { songId: "third", score: 4 },
    ]);
  });

  it("waits for changes also when an earlier song failed and was rated again", () => {
    const songs = [song("first", null), song("second", null), song("third", 2), song("fourth", 2)];
    const state = [rate(3), rate(5, "third"), rate(4, "second"), FAILED, rate(3), SAVED, rate(1, "fourth")].reduce(
      rateSongsReducer,
      initialRateSongsState({ songs, ...VOTES }),
    );
    expect(state.queue).toEqual([
      { songId: "first", score: 3 },
      { songId: "fourth", score: 1 },
      { songId: "second", score: 4 },
    ]);
  });

  it("remembers a change that failed before the round ended", () => {
    expect(afterLast(rate(5), rate(4, "third"), FAILED, SAVED_LAST)).toMatchObject({
      view: "setlist",
      uncertain: ["first"],
    });
    expect(afterLast(rate(5), rate(4, "third"), SAVED, SAVED_LAST).uncertain).toEqual([]);
  });

  it("stays first when it is already being sent", () => {
    const state = afterLast(rate(4, "third"), rate(1, "third"), rate(5));
    expect(state.queue).toEqual([
      { songId: "third", score: 4 },
      { songId: "first", score: 5 },
      { songId: "third", score: 1 },
    ]);
  });
});
