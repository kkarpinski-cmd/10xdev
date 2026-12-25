import React, { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  bandId: string;
  songId: string;
  title: string;
  artist: string;
}

export default function RemoveSongButton({ bandId, songId, title, artist }: Props) {
  const [submitted, setSubmitted] = useState(false);

  function handleRemove(event: React.MouseEvent<HTMLButtonElement>) {
    if (window.confirm(`Remove “${title}” by ${artist} from the pool? This cannot be undone.`)) {
      event.currentTarget.form?.requestSubmit();
      setSubmitted(true);
    }
  }

  return (
    <form method="POST" action={`/api/bands/${encodeURIComponent(bandId)}/songs/remove`} className="shrink-0">
      <input type="hidden" name="songId" value={songId} />
      {/* Not a submit button: before hydration it must not remove the song without the confirmation. */}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground -mr-2.5 h-11 lg:h-8"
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
