import React, { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Check, Minus, Plus } from "lucide-react";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { showSavedToast } from "@/components/SavedToast";
import { Button } from "@/components/ui/button";
import { postInPlace } from "@/lib/post-in-place";
import { SETLIST_SIZE_MAX, SETLIST_SIZE_MIN } from "@/lib/services/bands";

// aria-disabled keeps the keyboard focus on a button that reaches its limit; `disabled` would drop it.
const stepClass = "size-11 aria-disabled:pointer-events-none aria-disabled:opacity-50";

const UNEXPECTED_ERROR = "Could not save the setlist size";

interface Props {
  bandId: string;
  setlistSize: number;
  serverError?: string | null;
}

export default function SetlistSizeForm({ bandId, setlistSize, serverError }: Props) {
  const action = `/api/bands/${encodeURIComponent(bandId)}/setlist-size`;
  const [size, setSize] = useState(setlistSize);
  const [savedSize, setSavedSize] = useState(setlistSize);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(serverError);
  /** The − or + pressed last. */
  const lastStep = useRef<HTMLButtonElement>(null);

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const result = await postInPlace(action, { size: String(size) }, bandId, "sizeError");
    // Both results make the size equal to the saved one, so "Save" disappears together with the focus on it.
    flushSync(() => {
      if (result.status === "saved") {
        setSavedSize(size);
      } else {
        setError(result.message ?? UNEXPECTED_ERROR);
        setSize(savedSize);
      }
      setSaving(false);
    });
    if (document.activeElement === document.body) lastStep.current?.focus({ preventScroll: true });
    if (result.status === "saved") showSavedToast(`Setlist size saved: ${size} ${size === 1 ? "song" : "songs"}`);
  }

  function changeBy(step: number, button: HTMLButtonElement) {
    lastStep.current = button;
    setError(null);
    setSize((current) => Math.min(SETLIST_SIZE_MAX, Math.max(SETLIST_SIZE_MIN, current + step)));
  }

  return (
    <form
      method="POST"
      action={action}
      className="flex flex-col gap-3 lg:shrink-0 lg:items-end noscript:hidden"
      onSubmit={handleSubmit}
    >
      <input type="hidden" name="size" value={size} />

      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          className={stepClass}
          aria-label="Fewer songs"
          aria-disabled={size <= SETLIST_SIZE_MIN}
          onClick={(event) => {
            changeBy(-1, event.currentTarget);
          }}
        >
          <Minus className="size-4" />
        </Button>
        <p aria-live="polite" aria-atomic="true" className="min-w-18 text-center font-semibold tabular-nums">
          {size} {size === 1 ? "song" : "songs"}
        </p>
        <Button
          type="button"
          variant="outline"
          className={stepClass}
          aria-label="More songs"
          aria-disabled={size >= SETLIST_SIZE_MAX}
          onClick={(event) => {
            changeBy(1, event.currentTarget);
          }}
        >
          <Plus className="size-4" />
        </Button>
        {/* On the free side of the row at each width, so − and + do not move when it appears. */}
        {size !== savedSize && (
          <div className="lg:order-first">
            <SubmitButton
              pendingText="Saving..."
              forcedPending={saving}
              variant="outline"
              icon={<Check className="size-4" />}
            >
              Save
            </SubmitButton>
          </div>
        )}
      </div>

      <ServerError message={error} />
    </form>
  );
}
