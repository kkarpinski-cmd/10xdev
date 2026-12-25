import { useEffect } from "react";
import { CircleCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Toaster } from "@/components/ui/sonner";

interface Props {
  message: string;
  /** The query parameter that asked for this toast. It is removed, so a reload does not repeat the message. */
  param: string;
}

/** Confirms a form that was saved with a redirect. Errors stay next to their form, because a toast disappears. */
export default function FlashToast({ message, param }: Props) {
  useEffect(() => {
    toast.custom(
      (id) => (
        <div className="border-accent-foreground/50 bg-accent text-foreground flex w-full items-center gap-3 rounded-xl border py-1.5 pr-1.5 pl-4 shadow-lg sm:w-90">
          <CircleCheck className="text-accent-foreground size-5 shrink-0" />
          <p className="min-w-0 flex-1 text-sm font-medium">{message}</p>
          <button
            type="button"
            aria-label="Close"
            className="text-accent-foreground hover:text-foreground focus-visible:ring-ring flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors outline-none focus-visible:ring-2"
            onClick={() => {
              toast.dismiss(id);
            }}
          >
            <X className="size-4" />
          </button>
        </div>
      ),
      { id: param },
    );

    const url = new URL(window.location.href);
    url.searchParams.delete(param);
    window.history.replaceState(window.history.state, "", url);
  }, [message, param]);

  return <Toaster style={{ "--width": "22.5rem" } as React.CSSProperties} />;
}
