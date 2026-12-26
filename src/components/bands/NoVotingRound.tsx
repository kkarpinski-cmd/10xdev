import type { Ref } from "react";
import BackToBandLink from "@/components/bands/BackToBandLink";

interface Props {
  title: string;
  bandId: string;
  bandName: string;
  titleRef?: Ref<HTMLHeadingElement>;
}

export default function NoVotingRound({ title, bandId, bandName, titleRef }: Props) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-4 py-32 text-center lg:py-60">
      <h1 ref={titleRef} tabIndex={-1} className="text-3xl font-bold tracking-tight text-balance outline-none">
        {title}
      </h1>
      <BackToBandLink bandId={bandId} bandName={bandName} />
    </div>
  );
}
