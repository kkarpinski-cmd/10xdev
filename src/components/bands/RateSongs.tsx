import { useEffect, useReducer, useRef, type Ref } from "react";
import { ChevronRight, ExternalLink } from "lucide-react";
import BackToBandLink from "@/components/bands/BackToBandLink";
import NoVotingRound from "@/components/bands/NoVotingRound";
import RatingScale from "@/components/bands/RatingScale";
import SetlistReady from "@/components/bands/SetlistReady";
import { ServerError } from "@/components/forms/ServerError";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  allSaved,
  initialRateSongsState,
  type QueuedRating,
  type RateSongsAction,
  rateSongsReducer,
  type RateSongsState,
  shownRating,
} from "@/lib/rate-songs-state";
import { RATING_SKIPPED_ERROR } from "@/lib/services/song-ratings";
import { VOTING_ROUND_ENDED_ERROR } from "@/lib/services/voting-rounds";
import { siteName } from "@/lib/site-name";
import { useSwipe } from "@/lib/use-swipe";
import { cn } from "@/lib/utils";
import type { RoundSong, VotingProgress } from "@/types";

interface Props extends VotingProgress {
  bandId: string;
  bandName: string;
  roundId: string;
  /** In the person's own order. At least one. */
  songs: RoundSong[];
}

interface ViewProps {
  state: RateSongsState;
  dispatch: (action: RateSongsAction) => void;
  titleRef: Ref<HTMLHeadingElement>;
}

function warnBeforeLeaving(event: BeforeUnloadEvent) {
  event.preventDefault();
}

/** `keepalive` lets the request finish when the person leaves the page. */
async function sendRating(
  action: string,
  roundId: string,
  { songId, score }: QueuedRating,
): Promise<Extract<RateSongsAction, { type: "saved" | "failed" | "ended" | "signedOut" }>> {
  try {
    const response = await fetch(action, {
      method: "POST",
      body: new URLSearchParams({ roundId, songId, score: String(score) }),
      keepalive: true,
    });
    if (response.status === 401) return { type: "signedOut" };
    if (response.status === 409) return { type: "ended" };
    // A saved rating with an unreadable answer is still saved.
    const body = (await response.json().catch(() => null)) as
      (Partial<VotingProgress> & { setlistReady?: boolean; error?: string }) | null;
    if (!response.ok) return { type: "failed", message: body?.error ?? "Could not save the rating" };
    return {
      type: "saved",
      votedCount: body?.votedCount ?? null,
      memberCount: body?.memberCount ?? null,
      setlistReady: body?.setlistReady ?? false,
    };
  } catch {
    return { type: "failed", message: "Could not reach the server. Try again" };
  }
}

export default function RateSongs({ bandId, bandName, roundId, songs, votedCount, memberCount }: Props) {
  const action = `/api/bands/${encodeURIComponent(bandId)}/voting-round/rate`;
  const [state, dispatch] = useReducer(rateSongsReducer, { songs, votedCount, memberCount }, initialRateSongsState);
  const titleRef = useRef<HTMLHeadingElement>(null);

  // Only the first rating in the queue is sent, so an older click cannot arrive last and replace a newer one.
  const sending = state.queue.at(0);
  useEffect(() => {
    if (!sending) return;
    void sendRating(action, roundId, sending).then((result) => {
      // The page then shows that the person is not voting, with the button to come back.
      if (result.type === "failed" && result.message === RATING_SKIPPED_ERROR) {
        window.removeEventListener("beforeunload", warnBeforeLeaving);
        window.location.reload();
        return;
      }
      dispatch(result);
      if (result.type === "signedOut") {
        window.removeEventListener("beforeunload", warnBeforeLeaving);
        window.location.assign("/auth/signin");
      }
    });
  }, [action, roundId, sending]);

  const unfinished = state.queue.length > 0;
  useEffect(() => {
    if (!unfinished) return;
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeLeaving);
    };
  }, [unfinished]);

  // The pressed button disappears with its view, so the keyboard would start again from the top of the page.
  const screen = state.ended ? "ended" : state.view;
  const focusedScreen = useRef(screen);
  useEffect(() => {
    if (focusedScreen.current === screen) return;
    focusedScreen.current = screen;
    titleRef.current?.focus();
  }, [screen]);

  if (screen === "ended") {
    return <NoVotingRound title={VOTING_ROUND_ENDED_ERROR} bandId={bandId} bandName={bandName} titleRef={titleRef} />;
  }
  if (screen === "setlist") {
    return <SetlistReady bandId={bandId} unsavedChanges={state.uncertain.length > 0} titleRef={titleRef} />;
  }
  if (screen === "summary") {
    return <Summary state={state} dispatch={dispatch} titleRef={titleRef} bandId={bandId} bandName={bandName} />;
  }
  return <Rating state={state} dispatch={dispatch} titleRef={titleRef} />;
}

/** Exported for the gallery of states, which cannot rate a song to show a rated one. */
export function Rating({ state, dispatch, titleRef }: ViewProps) {
  const { songs, index, direction } = state;
  const song = songs[index];
  const rating = shownRating(state, song);
  const position = `Song ${index + 1} of ${songs.length}`;
  const site = siteName(song.url);
  const listenText = site ? `Listen on ${site}` : "Open link";
  const { offset, handlers } = useSwipe((swiped) => {
    dispatch({ type: "step", direction: swiped });
  });

  return (
    <div className="lg:flex lg:items-start lg:gap-10">
      <div className="min-w-0 lg:flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight lg:text-3xl">Rate songs</h1>
          <SongsLeft state={state} dispatch={dispatch} />
        </div>
        <p role="status" className="sr-only">
          {position}: {song.title} by {song.artist}
        </p>

        {/* The buttons fill the space around the thin bars, so a finger can hit them. Tab skips them: Previous, Next song,
            and the list lead to the same songs. */}
        <div role="group" aria-label="Songs in this round" className="-mx-0.75 -mb-6 flex lg:mt-1">
          {songs.map((other, otherIndex) => {
            const otherRating = shownRating(state, other);
            const isCurrent = other.id === song.id;
            return (
              <button
                key={other.id}
                type="button"
                tabIndex={-1}
                aria-label={`Song ${otherIndex + 1}: ${other.title}, ${otherRating === null ? "not rated" : `your rating: ${otherRating}`}`}
                aria-current={isCurrent ? "true" : undefined}
                className="group min-w-0 flex-1 cursor-pointer px-0.75 pt-3.5 pb-6 outline-none"
                onClick={() => {
                  dispatch({ type: "open", index: otherIndex });
                }}
              >
                {/* The current bar is also thicker, so it does not depend on the color. */}
                <span
                  className={cn(
                    "group-hover:bg-foreground block rounded-full transition-colors",
                    isCurrent ? "-my-0.5 h-2.5" : "h-1.5",
                    isCurrent ? "bg-foreground" : otherRating === null ? "bg-border" : "bg-muted-foreground",
                  )}
                />
              </button>
            );
          })}
        </div>

        {/* Reaches the edges of a phone, so a moving card is cut off there and does not widen the page. */}
        <div className="-mx-4 mt-6 touch-pan-y touch-pinch-zoom overflow-x-clip px-4 lg:mx-0 lg:px-0" {...handlers}>
          <div
            key={song.id}
            className={cn(
              "bg-accent flex flex-col gap-10 rounded-2xl px-5 py-6 duration-200 lg:gap-14 lg:p-10",
              offset === 0 && "motion-safe:transition-transform",
              direction !== 0 && "motion-safe:animate-in motion-safe:fade-in",
              direction === 1 && "motion-safe:slide-in-from-right-8",
              direction === -1 && "motion-safe:slide-in-from-left-8",
            )}
            style={offset === 0 ? undefined : { transform: `translateX(${offset}px)` }}
          >
            <div className="flex flex-col items-start gap-4.5 lg:gap-6">
              <p aria-hidden="true" className="text-accent-muted-foreground text-sm lg:text-base">
                {position}
              </p>
              <div className="max-w-full">
                <h2
                  ref={titleRef}
                  tabIndex={-1}
                  className="lg:text-display-lg text-4xl leading-10 font-bold tracking-tight wrap-anywhere outline-none lg:leading-15"
                >
                  {song.title}
                </h2>
                <p className="text-accent-muted-foreground mt-2 text-lg wrap-anywhere lg:text-xl">{song.artist}</p>
              </div>
              <a
                href={song.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${listenText}: ${song.title} by ${song.artist} (opens in a new tab)`}
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "hover:text-foreground h-11 max-w-full has-[>svg]:px-4",
                )}
              >
                <ExternalLink className="size-3.5" />
                <span className="truncate">{listenText}</span>
              </a>
            </div>
            <div>
              <RatingScale
                label={`Rate ${song.title} from 1 to 5`}
                value={rating}
                onRate={(score) => {
                  dispatch({ type: "rate", songId: song.id, score });
                }}
              />
              <SaveErrors state={state} currentSongId={song.id} />
            </div>
          </div>
        </div>

        {/* A phone has only the swipe. The buttons stay there for a screen reader and show up for a keyboard. */}
        {songs.length > 1 && (
          <>
            <p
              aria-hidden="true"
              className="text-muted-foreground mt-5 hidden text-center text-sm max-lg:pointer-coarse:block"
            >
              Swipe to move between songs
            </p>
            <div className="mt-5 flex items-center justify-between gap-3 lg:mt-6 max-lg:pointer-coarse:not-focus-within:sr-only">
              <Button
                type="button"
                variant="outline"
                className="h-11 px-4.5"
                onClick={() => {
                  dispatch({ type: "step", direction: -1 });
                }}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant={rating === null ? "outline" : "default"}
                className="h-12 px-7 text-base font-semibold"
                onClick={() => {
                  dispatch({ type: "step", direction: 1 });
                }}
              >
                Next song
              </Button>
            </div>
          </>
        )}
      </div>

      <section className="hidden lg:flex lg:w-65 lg:shrink-0 lg:flex-col lg:gap-3">
        <h2 className="text-lg font-semibold">Your ratings</h2>
        <ul>
          {songs.map((other, otherIndex) => (
            <li key={other.id}>
              <button
                type="button"
                aria-current={other.id === song.id ? "true" : undefined}
                className={cn(
                  "hover:bg-muted focus-visible:ring-ring flex min-h-14 w-full items-center gap-3 rounded-md px-3 py-1.5 text-left transition-colors outline-none focus-visible:ring-2",
                  other.id === song.id && "bg-muted",
                )}
                onClick={() => {
                  dispatch({ type: "open", index: otherIndex });
                }}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{other.title}</span>{" "}
                  <span className="text-muted-foreground block truncate text-sm">{other.artist}</span>
                </span>{" "}
                <RatingValue rating={shownRating(state, other)} />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function SongsLeft({ state, dispatch }: Omit<ViewProps, "titleRef">) {
  const left = state.songs.filter((song) => shownRating(state, song) === null).length;
  if (left === 0 && allSaved(state)) {
    return (
      <Button
        type="button"
        variant="outline"
        className="-mt-1.5 mb-1 h-11 self-center lg:-mt-1"
        onClick={() => {
          dispatch({ type: "openSummary" });
        }}
      >
        See your ratings
      </Button>
    );
  }
  return (
    <p className="text-muted-foreground text-sm lg:text-base">
      {left === 0 ? "Saving..." : `${left} ${left === 1 ? "song" : "songs"} left to rate`}
    </p>
  );
}

function RatingValue({ rating }: { rating: number | null }) {
  if (rating === null) return <span className="text-muted-foreground shrink-0 text-sm">Not rated</span>;
  return (
    <span className="shrink-0 text-lg font-bold tabular-nums">
      <span className="sr-only">Your rating: </span>
      {rating}
    </span>
  );
}

/** A save can fail after the person has moved on, so an error of any other song carries its title. */
function SaveErrors({ state, currentSongId }: { state: RateSongsState; currentSongId?: string }) {
  const failed = state.songs.filter((song) => song.id in state.errors);
  return (
    <div role="alert">
      {failed.length > 0 && (
        <div className="mt-4 flex flex-col gap-2 wrap-anywhere">
          {failed.map((song) => (
            <ServerError
              key={song.id}
              message={
                song.id === currentSongId
                  ? state.errors[song.id]
                  : `Rating of “${song.title}”: ${state.errors[song.id]}`
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

function waitingText({ votedCount, memberCount }: VotingProgress): string {
  if (votedCount === null || memberCount === null) return "";
  const waitingFor = memberCount - votedCount;
  return `Waiting for ${waitingFor} more ${waitingFor === 1 ? "person" : "people"}. `;
}

function Summary({ state, dispatch, titleRef, bandId, bandName }: ViewProps & { bandId: string; bandName: string }) {
  return (
    <div className="max-w-2xl">
      <h1 ref={titleRef} tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none lg:text-3xl">
        All songs rated
      </h1>
      <p className="text-muted-foreground mt-1">
        {waitingText(state)}You can change your ratings until the round ends.
      </p>
      <SaveErrors state={state} />

      <ul className="mt-6 divide-y border-y">
        {state.songs.map((song, index) => (
          <li key={song.id}>
            <button
              type="button"
              className="group focus-visible:ring-ring flex w-full items-center gap-1 rounded-md py-2.5 text-left outline-none focus-visible:ring-2"
              onClick={() => {
                dispatch({ type: "open", index });
              }}
            >
              <span className="min-w-0 flex-1 pr-2">
                <span className="block font-semibold wrap-anywhere">{song.title}</span>{" "}
                <span className="text-muted-foreground block text-sm wrap-anywhere">{song.artist}</span>
              </span>{" "}
              <RatingValue rating={shownRating(state, song)} />
              <span className="text-muted-foreground group-hover:text-foreground flex size-11 shrink-0 items-center justify-center transition-colors">
                <ChevronRight className="size-4" />
              </span>
            </button>
          </li>
        ))}
      </ul>

      <BackToBandLink bandId={bandId} bandName={bandName} className="mt-5 max-lg:w-full" />
    </div>
  );
}
