import type { RoundSong, VotingProgress } from "@/types";

export interface QueuedRating {
  songId: string;
  score: number;
}

export interface RateSongsState extends VotingProgress {
  /** `myRating` is the last saved rating. Use `shownRating` for the one on the screen. */
  songs: RoundSong[];
  /** Unsaved ratings. The first one is being sent, so it is never changed or moved. */
  queue: QueuedRating[];
  /** Reasons of failed saves by song id. */
  errors: Record<string, string>;
  /** Songs whose last save failed. The server may still have stored it, so their `myRating` can be out of date. */
  uncertain: string[];
  /** `setlist` is the result, after a rating that ended the round. */
  view: "rating" | "summary" | "setlist";
  index: number;
  /** The side the current card came from: 1 next, -1 previous, 0 when it was there from the start. */
  direction: 1 | -1 | 0;
  /** The last missing song, once it has been rated. The summary opens when everything is saved. */
  completingSongId: string | null;
  ended: boolean;
}

export type RateSongsAction =
  | { type: "rate"; songId: string; score: number }
  /** `setlistReady` says that this rating ended the round. Both numbers are then `null`. */
  | ({ type: "saved"; setlistReady: boolean } & VotingProgress)
  | { type: "failed"; message: string }
  | { type: "ended" }
  | { type: "signedOut" }
  | { type: "step"; direction: 1 | -1 }
  | { type: "open"; index: number }
  | { type: "openSummary" };

export function initialRateSongsState({
  songs,
  votedCount,
  memberCount,
}: { songs: RoundSong[] } & VotingProgress): RateSongsState {
  const firstUnrated = songs.findIndex((song) => song.myRating === null);
  return {
    songs,
    votedCount,
    memberCount,
    queue: [],
    errors: {},
    uncertain: [],
    view: firstUnrated === -1 ? "summary" : "rating",
    index: Math.max(firstUnrated, 0),
    direction: 0,
    completingSongId: null,
    ended: false,
  };
}

/** The newest click wins over the saved rating. When its save fails, the saved rating is back by itself. */
export function shownRating(state: RateSongsState, song: RoundSong): number | null {
  return state.queue.findLast((rating) => rating.songId === song.id)?.score ?? song.myRating;
}

export function allSaved(state: RateSongsState): boolean {
  return state.songs.every((song) => song.myRating !== null);
}

function withoutError(errors: Record<string, string>, songId: string): Record<string, string> {
  return Object.fromEntries(Object.entries(errors).filter(([id]) => id !== songId));
}

/**
 * Replaces the unsent rating of the same song. A new one goes before the unsent ratings of songs without a saved one,
 * because the last of those can end the round, and the server refuses everything sent after it.
 */
function enqueue(state: RateSongsState, rating: QueuedRating): QueuedRating[] {
  const [sending, ...unsent] = state.queue;
  if (state.queue.length === 0) return [rating];
  if (unsent.some(({ songId }) => songId === rating.songId)) {
    return [sending, ...unsent.map((other) => (other.songId === rating.songId ? rating : other))];
  }
  const missingIds = state.songs.filter((song) => song.myRating === null).map(({ id }) => id);
  const missing = unsent.filter(({ songId }) => missingIds.includes(songId));
  const changes = unsent.filter(({ songId }) => !missingIds.includes(songId));
  return [sending, ...changes, rating, ...missing];
}

/** Opens the summary after the last save, unless the person has moved on or something was not saved. */
function settle(state: RateSongsState): RateSongsState {
  if (state.queue.length > 0) return state;
  const completed =
    state.view === "rating" &&
    state.songs[state.index].id === state.completingSongId &&
    allSaved(state) &&
    Object.keys(state.errors).length === 0;
  return { ...state, completingSongId: null, view: completed ? "summary" : state.view };
}

function openSong(state: RateSongsState, index: number, direction: 1 | -1): RateSongsState {
  if (state.view === "summary") return { ...state, view: "rating", index, direction: 0 };
  if (index === state.index) return state;
  // The error was next to the scale of the song that is being left, so it has been seen.
  return { ...state, index, direction, errors: withoutError(state.errors, state.songs[state.index].id) };
}

export function rateSongsReducer(state: RateSongsState, action: RateSongsAction): RateSongsState {
  switch (action.type) {
    case "rate": {
      const { songId, score } = action;
      const errors = withoutError(state.errors, songId);
      const song = state.songs.find(({ id }) => id === songId);
      if (!song || state.ended || state.view === "setlist") return state;
      const waiting = state.queue.some((rating) => rating.songId === songId);
      const known = waiting || !state.uncertain.includes(songId);
      if (known && shownRating(state, song) === score) return { ...state, errors };
      const missing = state.songs.filter((other) => shownRating(state, other) === null);
      const completes = missing.length === 1 && missing[0].id === songId;
      return {
        ...state,
        errors,
        queue: enqueue(state, { songId, score }),
        completingSongId: completes ? songId : state.completingSongId,
      };
    }
    case "saved": {
      const [saved, ...queue] = state.queue;
      const next: RateSongsState = {
        ...state,
        queue,
        uncertain: state.uncertain.filter((id) => id !== saved.songId),
        songs: state.songs.map((song) => (song.id === saved.songId ? { ...song, myRating: saved.score } : song)),
        votedCount: action.votedCount,
        memberCount: action.memberCount,
      };
      // The round is over, so the server would refuse the ratings that are still waiting.
      return action.setlistReady ? { ...next, queue: [], completingSongId: null, view: "setlist" } : settle(next);
    }
    case "failed": {
      const [failed, ...queue] = state.queue;
      // A newer click on the same song is still waiting, and its own result will count.
      const replaced = queue.some((rating) => rating.songId === failed.songId);
      const errors = replaced ? state.errors : { ...state.errors, [failed.songId]: action.message };
      const uncertain = [...state.uncertain.filter((id) => id !== failed.songId), failed.songId];
      return settle({ ...state, queue, errors, uncertain });
    }
    case "ended":
      return { ...state, queue: [], ended: true };
    case "signedOut":
      return { ...state, queue: [], completingSongId: null };
    case "step": {
      const count = state.songs.length;
      return openSong(state, (state.index + action.direction + count) % count, action.direction);
    }
    case "open":
      return openSong(state, action.index, action.index > state.index ? 1 : -1);
    case "openSummary":
      return { ...state, view: "summary", completingSongId: null };
  }
}
