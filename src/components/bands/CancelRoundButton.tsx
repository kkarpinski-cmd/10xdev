import { useState } from "react";
import { ServerError } from "@/components/forms/ServerError";
import { formButtonClass } from "@/components/forms/form-button";
import { showSavedToast } from "@/components/SavedToast";
import { Button } from "@/components/ui/button";
import { changeVotingRound } from "@/lib/change-voting-round";

interface Props {
  bandId: string;
  roundId: string;
}

export default function CancelRoundButton({ bandId, roundId }: Props) {
  const action = `/api/bands/${encodeURIComponent(bandId)}/voting-round/cancel`;
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCancel() {
    if (!window.confirm("Cancel this voting round? The songs stay in the pool, and you can start a new round.")) return;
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
      <Button type="button" variant="outline" className={formButtonClass} disabled={cancelling} onClick={handleCancel}>
        {cancelling ? "Cancelling..." : "Cancel round"}
      </Button>
      <ServerError message={error} />
    </div>
  );
}
