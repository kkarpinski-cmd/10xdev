import React, { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { SONG_IN_ROUND_ERROR } from "@/lib/services/songs";
import { cn } from "@/lib/utils";

const buttonClass = "text-muted-foreground h-11 lg:h-8";

interface Props {
  bandId: string;
  songId: string;
  title: string;
  artist: string;
  inRound: boolean;
}

export default function RemoveSongButton({ bandId, songId, title, artist, inRound }: Props) {
  const [submitted, setSubmitted] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const reasonId = useId();

  function handleRemove(event: React.MouseEvent<HTMLButtonElement>) {
    if (window.confirm(`Remove “${title}” by ${artist} from the pool? This cannot be undone.`)) {
      event.currentTarget.form?.requestSubmit();
      setSubmitted(true);
    }
  }

  if (inRound) {
    return (
      <TooltipProvider disableHoverableContent>
        <Tooltip open={reasonOpen} onOpenChange={setReasonOpen}>
          <TooltipTrigger asChild>
            {/* aria-disabled, because a disabled button gets no hover and no keyboard focus, so it could not explain itself. */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={cn(
                buttonClass,
                "hover:text-muted-foreground cursor-default opacity-50 hover:bg-transparent dark:hover:bg-transparent",
              )}
              aria-label={`Remove ${title} by ${artist}`}
              aria-disabled="true"
              aria-describedby={reasonId}
              // A press would close the tooltip. On a phone there is no hover, so a tap has to open it.
              onPointerDown={(event) => {
                event.preventDefault();
              }}
              onClick={(event) => {
                event.preventDefault();
                setReasonOpen(true);
              }}
            >
              <Trash2 className="size-4" />
              Remove
            </Button>
          </TooltipTrigger>
          <TooltipContent className="max-w-64" collisionPadding={16}>
            {SONG_IN_ROUND_ERROR}
          </TooltipContent>
        </Tooltip>
        {/* The tooltip exists only while it is open, and a screen reader can read the button without opening it. */}
        <span id={reasonId} className="sr-only">
          {SONG_IN_ROUND_ERROR}
        </span>
      </TooltipProvider>
    );
  }

  return (
    <form method="POST" action={`/api/bands/${encodeURIComponent(bandId)}/songs/remove`} className="shrink-0">
      <input type="hidden" name="songId" value={songId} />
      {/* Not a submit button: before hydration it must not remove the song without the confirmation. */}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={buttonClass}
        aria-label={`Remove ${title} by ${artist}`}
        disabled={submitted}
        onClick={handleRemove}
      >
        <Trash2 className="size-4" />
        Remove
      </Button>
    </form>
  );
}
