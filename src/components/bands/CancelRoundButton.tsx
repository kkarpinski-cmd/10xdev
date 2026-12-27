import { useState } from "react";
import { ServerError } from "@/components/forms/ServerError";
import { showSavedToast } from "@/components/SavedToast";
import { Button } from "@/components/ui/button";
import { changeVotingRound } from "@/lib/change-voting-round";

const CONFIRMATION =
  "Cancel this voting round? All ratings will be deleted. The songs stay in the pool, and you can start a new round.";

interface Props {
  bandId: string;
  roundId: string;
}

export default function CancelRoundButton({ bandId, roundId }: Props) {
  const action = `/api/bands/${encodeURIComponent(bandId)}/voting-round/cancel`;
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCancel() {
    if (!window.confirm(CONFIRMATION)) return;
    setCancelling(true);
    setError(null);
    setError(
      await changeVotingRound(action, { roundId }, bandId, () => {
        showSavedToast("Voting round cancelled");
      }),
    );
    setCancelling(false);
  }

  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full px-4.5 lg:w-auto lg:self-start"
        disabled={cancelling}
        onClick={handleCancel}
      >
        {cancelling ? "Cancelling..." : "Cancel round"}
      </Button>
      <ServerError message={error} />
    </div>
  );
}
