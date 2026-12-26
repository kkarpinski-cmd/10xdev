import { useState } from "react";
import { ServerError } from "@/components/forms/ServerError";
import { showSavedToast } from "@/components/SavedToast";
import { Button } from "@/components/ui/button";
import { changeVotingRound } from "@/lib/change-voting-round";
import { cn } from "@/lib/utils";

interface Props {
  bandId: string;
  roundId: string;
  /** `skip` is for the owner, `leave` and `return` are for the person themselves. */
  kind: "skip" | "leave" | "return";
  /** The person to skip. Not needed to return, because everyone returns only themselves. */
  member?: { id: string; name: string | null };
}

const LABELS = { skip: "Skip", leave: "I'm not voting", return: "Vote in this round" };

/** Changes whether a person votes in the round. The strip is then replaced, together with this button. */
export default function RoundMemberButton({ bandId, roundId, kind, member }: Props) {
  const endpoint = kind === "return" ? "return" : "skip";
  const action = `/api/bands/${encodeURIComponent(bandId)}/voting-round/${endpoint}`;
  const person = member?.name ?? "this person";
  const saved = {
    skip: `The round no longer waits for ${person}`,
    leave: "You're not voting in this round",
    return: "You're voting in this round again",
  }[kind];
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    const question = `Skip ${person} in this round? The round won't wait for them. They can come back until it ends.`;
    if (kind === "skip" && !window.confirm(question)) return;
    setSaving(true);
    setError(null);
    setError(
      await changeVotingRound(action, { roundId, ...(member ? { userId: member.id } : {}) }, bandId, () => {
        showSavedToast(saved);
      }),
    );
    setSaving(false);
  }

  return (
    <div className={cn("flex flex-col gap-3", kind !== "return" && "items-end")}>
      <Button
        type="button"
        variant={kind === "return" ? "default" : "outline"}
        className={cn("h-11 px-4", kind === "return" && "w-full px-5 text-base font-semibold lg:w-auto")}
        aria-label={kind === "skip" ? `Skip ${person}` : undefined}
        disabled={saving}
        onClick={handleClick}
      >
        {saving ? "Saving..." : LABELS[kind]}
      </Button>
      <ServerError message={error} />
    </div>
  );
}
