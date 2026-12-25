import { useEffect, useRef, useState } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { Button } from "@/components/ui/button";
import { SETLIST_SIZE_MAX, SETLIST_SIZE_MIN } from "@/lib/services/bands";

// aria-disabled keeps the keyboard focus on a button that reaches its limit; `disabled` would drop it.
const stepClass = "size-11 aria-disabled:pointer-events-none aria-disabled:opacity-50";

interface Props {
  bandId: string;
  setlistSize: number;
  serverError?: string | null;
}

export default function SetlistSizeForm({ bandId, setlistSize, serverError }: Props) {
  const [size, setSize] = useState(setlistSize);
  const [submitted, setSubmitted] = useState(false);
  const sentRef = useRef(false);

  useEffect(() => {
    // The Back button can restore this page with a saved size that is no longer current.
    // Without a save from this page, a reload would only clear what was typed in the song form.
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted && sentRef.current) window.location.reload();
    }
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
    };
  }, []);

  function changeBy(step: number) {
    setSize((current) => Math.min(SETLIST_SIZE_MAX, Math.max(SETLIST_SIZE_MIN, current + step)));
  }

  return (
    <form
      method="POST"
      action={`/api/bands/${encodeURIComponent(bandId)}/setlist-size`}
      className="flex flex-col gap-4 noscript:hidden"
      onSubmit={() => {
        sentRef.current = true;
        setSubmitted(true);
      }}
    >
      <p className="text-muted-foreground text-sm">How many top-rated songs from each round make the setlist</p>
      <input type="hidden" name="size" value={size} />

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="outline"
          className={stepClass}
          aria-label="Fewer songs"
          aria-disabled={size <= SETLIST_SIZE_MIN}
          onClick={() => {
            changeBy(-1);
          }}
        >
          <Minus className="size-4" />
        </Button>
        <p aria-live="polite" aria-atomic="true">
          <span className="text-2xl font-bold tabular-nums">{size}</span>{" "}
          <span className="text-muted-foreground text-sm">{size === 1 ? "song" : "songs"}</span>
        </p>
        <Button
          type="button"
          variant="outline"
          className={stepClass}
          aria-label="More songs"
          aria-disabled={size >= SETLIST_SIZE_MAX}
          onClick={() => {
            changeBy(1);
          }}
        >
          <Plus className="size-4" />
        </Button>
      </div>

      <ServerError message={serverError} />

      <SubmitButton
        pendingText="Saving..."
        forcedPending={submitted}
        disabled={size === setlistSize}
        icon={<Check className="size-4" />}
      >
        Save
      </SubmitButton>
    </form>
  );
}
