import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Props {
  bandId: string;
  bandName: string;
  className?: string;
}

export default function BackToBandLink({ bandId, bandName, className }: Props) {
  return (
    <a
      href={`/bands/${encodeURIComponent(bandId)}`}
      className={cn(buttonVariants({ variant: "outline" }), "h-11 max-w-full px-5", className)}
    >
      <span className="truncate">Back to {bandName}</span>
    </a>
  );
}
