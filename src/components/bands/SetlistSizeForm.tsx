import React, { useState } from "react";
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

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    const result = await postInPlace(action, { size: String(size) }, bandId, "sizeError");
    if (result.status === "saved") {
      setSavedSize(size);
      showSavedToast(`Setlist size saved: ${size} ${size === 1 ? "song" : "songs"}`);
    } else {
      setError(result.message ?? UNEXPECTED_ERROR);
      setSize(savedSize);
    }
    setSaving(false);
  }

  function changeBy(step: number) {
    setError(null);
    setSize((current) => Math.min(SETLIST_SIZE_MAX, Math.max(SETLIST_SIZE_MIN, current + step)));
  }

  return (
    <form method="POST" action={action} className="flex flex-col gap-4 noscript:hidden" onSubmit={handleSubmit}>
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

      <ServerError message={error} />

      <SubmitButton
        pendingText="Saving..."
        forcedPending={saving}
        disabled={size === savedSize}
        icon={<Check className="size-4" />}
      >
        Save
      </SubmitButton>
    </form>
  );
}
