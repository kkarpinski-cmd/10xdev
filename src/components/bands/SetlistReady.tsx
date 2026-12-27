import type { Ref } from "react";
import { ListMusic } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Props {
  bandId: string;
  /** The last save of some rating failed, so the setlist may count an older one. */
  unsavedChanges?: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
}

/** For the person whose rating ended the round. */
export default function SetlistReady({ bandId, unsavedChanges = false, titleRef }: Props) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-4 py-32 text-center lg:py-60">
      <span className="bg-primary text-primary-foreground flex size-11 shrink-0 items-center justify-center rounded-full">
        <ListMusic className="size-5" />
      </span>
      <h1 ref={titleRef} tabIndex={-1} className="text-3xl font-bold tracking-tight text-balance outline-none">
        The setlist is ready
      </h1>
      <p className="text-muted-foreground text-balance">Everyone has voted, so the voting round is over.</p>
      {unsavedChanges && (
        <p className="text-balance">Some of your changes may not have been saved before the round ended.</p>
      )}
      <a
        href={`/bands/${encodeURIComponent(bandId)}#setlist`}
        className={cn(buttonVariants(), "h-11 px-5 text-base font-semibold")}
      >
        See the setlist
      </a>
    </div>
  );
}
