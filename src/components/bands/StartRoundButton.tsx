import React, { useState } from "react";
import { Vote } from "lucide-react";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { showSavedToast } from "@/components/SavedToast";
import { changeVotingRound } from "@/lib/change-voting-round";

interface Props {
  bandId: string;
  disabled: boolean;
}

/** The size the round uses. The form can show another one that was not saved. */
function setlistRule(): string {
  const size = document.getElementById("setlist-size")?.dataset.size;
  return size === "1" ? "the top song makes the setlist" : `top ${size} songs make the setlist`;
}

export default function StartRoundButton({ bandId, disabled }: Props) {
  const action = `/api/bands/${encodeURIComponent(bandId)}/voting-round`;
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (starting) return;
    setStarting(true);
    setError(null);
    setError(
      await changeVotingRound(action, {}, bandId, () => {
        showSavedToast(`Voting round started: ${setlistRule()}`);
      }),
    );
    setStarting(false);
  }

  return (
    <form method="POST" action={action} className="flex flex-col gap-3" onSubmit={handleSubmit}>
      <SubmitButton
        pendingText="Starting..."
        forcedPending={starting}
        disabled={disabled}
        className="h-12 px-6"
        icon={<Vote className="size-4" />}
      >
        Start voting round
      </SubmitButton>
      <ServerError message={error} />
    </form>
  );
}
