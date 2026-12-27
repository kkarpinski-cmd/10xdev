import React, { useState } from "react";
import { Link } from "lucide-react";
import { FormField } from "@/components/forms/FormField";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ROTATE_WARNING = "Generate a new link? The old link will stop working.";

const COPY_MESSAGES = {
  idle: "",
  copied: "Link copied",
  failed: "Could not copy. Select the link and copy it manually.",
};

const buttonClass = "h-11 w-full px-4.5";

interface Props {
  bandId: string;
  inviteUrl: string | null;
  serverError?: string | null;
}

export default function InviteLink({ bandId, inviteUrl, serverError }: Props) {
  const [copyStatus, setCopyStatus] = useState<keyof typeof COPY_MESSAGES>("idle");
  const action = `/api/bands/${encodeURIComponent(bandId)}/invite`;

  async function handleCopy(url: string) {
    // Clearing the message first makes screen readers announce a repeated copy.
    setCopyStatus("idle");
    try {
      // Outside a secure context `navigator.clipboard` is missing, and this line throws.
      await navigator.clipboard.writeText(url);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  }

  function handleRotate(event: React.MouseEvent<HTMLButtonElement>) {
    if (window.confirm(ROTATE_WARNING)) {
      event.currentTarget.form?.requestSubmit();
    }
  }

  if (!inviteUrl) {
    return (
      <form method="POST" action={action} className="flex flex-col gap-3 lg:shrink-0">
        <ServerError message={serverError} />
        <SubmitButton pendingText="Creating link..." variant="outline" icon={<Link className="size-4" />}>
          Create invite link
        </SubmitButton>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-3 lg:shrink-0 lg:items-end">
      <div className="grid grid-cols-2 gap-2 lg:flex">
        <div className="col-span-2 min-w-0 lg:w-68">
          <FormField
            id="invite-link"
            label="Invite link"
            hideLabel
            value={inviteUrl}
            readOnly
            icon={<Link className="size-4" />}
          />
        </div>

        <Button
          type="button"
          variant="outline"
          className={cn(buttonClass, "lg:w-auto")}
          onClick={() => handleCopy(inviteUrl)}
        >
          Copy
        </Button>

        <form method="POST" action={action}>
          <input type="hidden" name="replace" value="1" />
          {/* Not a submit button: before hydration it must not rotate the link without the confirmation. */}
          <Button type="button" variant="outline" className={buttonClass} onClick={handleRotate}>
            New link
          </Button>
        </form>
      </div>

      <p
        role="status"
        aria-live="polite"
        className={cn(
          "text-sm",
          copyStatus === "idle" && "sr-only",
          copyStatus === "failed" ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {COPY_MESSAGES[copyStatus]}
      </p>

      <ServerError message={serverError} />
    </div>
  );
}
