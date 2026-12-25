import { CircleCheck, X } from "lucide-react";
import { toast } from "sonner";

/** Confirms a save. Needs a `Toaster` on the page. Errors stay next to their form, because a toast disappears. */
export function showSavedToast(message: string) {
  toast.custom((id) => (
    <div className="border-accent-foreground/50 bg-accent text-foreground flex w-full items-center gap-3 rounded-xl border py-1.5 pr-1.5 pl-4 shadow-lg sm:w-90">
      <CircleCheck className="text-accent-foreground size-5 shrink-0" />
      <p className="line-clamp-2 min-w-0 flex-1 text-sm font-medium wrap-anywhere">{message}</p>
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
  ));
}
