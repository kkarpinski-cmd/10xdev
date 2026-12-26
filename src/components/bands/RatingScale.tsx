import React, { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

const SCORES = [1, 2, 3, 4, 5];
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
        {SCORES.map((score) => (
          <Button
            key={score}
            type="button"
            role="radio"
            variant={value === score ? "default" : "outline"}
            className="h-14 min-w-0 rounded-lg px-0 text-xl font-bold lg:h-16"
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
      <div aria-hidden="true" className="text-muted-foreground mt-2 flex justify-between gap-3 text-sm">
        <span>{LOWEST_LABEL}</span>
        <span>{HIGHEST_LABEL}</span>
      </div>
    </div>
  );
}
