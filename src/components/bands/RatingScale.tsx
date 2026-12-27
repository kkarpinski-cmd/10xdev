import React, { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const SCORES = [
  { score: 1, shade: "bg-rating-1 hover:bg-rating-1" },
  { score: 2, shade: "bg-rating-2 hover:bg-rating-2" },
  { score: 3, shade: "bg-rating-3 hover:bg-rating-3" },
  { score: 4, shade: "bg-rating-4 hover:bg-rating-4" },
  { score: 5, shade: "bg-rating-5 hover:bg-rating-5" },
];
const LOWEST_LABEL = "Not this time";
const HIGHEST_LABEL = "Let's play it";

interface Props {
  /** Names the group for a screen reader. */
  label: string;
  value: number | null;
  onRate: (score: number) => void;
}

function scoreLabel(score: number): string {
  if (score === 1) return `1, ${LOWEST_LABEL}`;
  if (score === 5) return `5, ${HIGHEST_LABEL}`;
  return String(score);
}

/** Every rating is saved at once, so arrow keys only move the focus. Enter, Space, or a click rates. */
export default function RatingScale({ label, value, onRate }: Props) {
  const groupRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState<number | null>(null);
  const tabStop = focused ?? value ?? 1;

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, score: number) {
    const targets: Partial<Record<string, number>> = {
      ArrowLeft: score === 1 ? 5 : score - 1,
      ArrowUp: score === 1 ? 5 : score - 1,
      ArrowRight: score === 5 ? 1 : score + 1,
      ArrowDown: score === 5 ? 1 : score + 1,
      Home: 1,
      End: 5,
    };
    const target = targets[event.key];
    if (target === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    groupRef.current?.querySelector<HTMLButtonElement>(`[data-score="${target}"]`)?.focus();
  }

  return (
    <div>
      <div ref={groupRef} role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-2 lg:gap-3">
        {SCORES.map(({ score, shade }) => (
          <Button
            key={score}
            type="button"
            role="radio"
            // The frame is an outline and the focus is a ring under it, so a focused choice shows both: the ring fills the
            // gap inside the frame and goes around it.
            className={cn(
              "focus-visible:ring-ring h-15 min-w-0 rounded-lg px-0 text-2xl font-bold lg:h-19",
              shade,
              value === score
                ? "outline-foreground outline-3 outline-offset-3 outline-solid focus-visible:ring-8"
                : "hover:outline-foreground/50 focus-visible:ring-offset-accent hover:outline-2 hover:outline-offset-2 hover:outline-solid focus-visible:ring-4 focus-visible:ring-offset-2",
            )}
            data-score={score}
            aria-checked={value === score}
            aria-label={scoreLabel(score)}
            tabIndex={tabStop === score ? 0 : -1}
            onFocus={() => {
              setFocused(score);
            }}
            onBlur={() => {
              setFocused(null);
            }}
            onKeyDown={(event) => {
              handleKeyDown(event, score);
            }}
            onClick={() => {
              onRate(score);
            }}
          >
            {score}
          </Button>
        ))}
      </div>
      <div
        aria-hidden="true"
        className="text-accent-muted-foreground mt-3 flex justify-between gap-3 text-sm lg:text-base"
      >
        <span>{LOWEST_LABEL}</span>
        <span>{HIGHEST_LABEL}</span>
      </div>
    </div>
  );
}
