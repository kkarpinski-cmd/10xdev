import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Music, Plus, X } from "lucide-react";
import { useBandName } from "@/components/bands/useBandName";
import { FormField } from "@/components/forms/FormField";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const FORM_ID = "new-band-form";
const NAME_ID = "name";

interface Props {
  serverError?: string | null;
  /** False when the page already has a main action. */
  primary?: boolean;
  /** True when the list of bands follows right below, so the row becomes its first one. */
  joinsList?: boolean;
}

/** The "New band" button in the corner of the page header, and the row with the form that it opens below the header. */
export default function NewBandRow({ serverError, primary = true, joinsList = false }: Props) {
  const { name, error, submitting, changeName, handleSubmit } = useBandName();
  const [open, setOpen] = useState(Boolean(serverError));
  const [refusal, setRefusal] = useState(serverError);
  const openButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (serverError) document.getElementById(NAME_ID)?.focus();
  }, [serverError]);

  function show() {
    // A hidden field cannot take the focus, and a phone shows its keyboard only for a focus inside the tap itself.
    flushSync(() => {
      setOpen(true);
    });
    document.getElementById(NAME_ID)?.focus();
  }

  function close() {
    flushSync(() => {
      changeName("");
      setRefusal(null);
      setOpen(false);
    });
    openButton.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent) {
    // Escape also cancels a word being composed on some keyboards.
    if (event.key === "Escape" && !submitting && !event.nativeEvent.isComposing) close();
  }

  return (
    <>
      <Button
        ref={openButton}
        type="button"
        variant="outline"
        className={cn("absolute top-0 right-0 h-11 px-4 has-[>svg]:px-4 noscript:hidden", open && "hidden")}
        aria-expanded={open}
        aria-controls={FORM_ID}
        onClick={show}
      >
        <Plus className="size-4" />
        New band
      </Button>

      <form
        id={FORM_ID}
        method="POST"
        action="/api/bands"
        aria-label="New band"
        // Aligned to the top, so an error under the field does not move the buttons.
        className={cn(
          "mt-6 flex items-start gap-3 border-t py-4 lg:mt-8 lg:gap-6 lg:py-3.5",
          // Takes back the gap of the page, so the top line of the list closes the row.
          joinsList ? "-mb-6 lg:-mb-8" : "border-b",
          !open && "hidden noscript:flex",
        )}
        onSubmit={handleSubmit}
        onKeyDown={handleKeyDown}
        noValidate
      >
        <div className="min-w-0 flex-1">
          <FormField
            id={NAME_ID}
            label="Band name"
            hideLabel
            value={name}
            onChange={(value) => {
              changeName(value);
              setRefusal(null);
            }}
            placeholder="Band name"
            error={error ?? refusal ?? undefined}
            icon={<Music className="size-4" />}
          />
        </div>
        {/* From lg the padding is the width of the role and the arrow in a band's row with the gaps around them. It makes
            the field exactly as wide as the column with the names. */}
        <div className="flex shrink-0 items-center lg:flex-1 lg:justify-end lg:gap-2 lg:pl-36.5">
          <Button
            type="button"
            variant="ghost"
            className="h-11 px-5 text-base max-lg:hidden noscript:hidden"
            disabled={submitting}
            onClick={close}
          >
            Cancel
          </Button>
          <SubmitButton
            pendingText="Creating..."
            forcedPending={submitting}
            icon={null}
            variant={primary ? "default" : "outline"}
            className="w-auto px-4 lg:px-5"
          >
            Create
          </SubmitButton>
          {/* The negative margin puts the icon in line with the arrows of the list. */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-muted-foreground -mr-3 size-11 lg:hidden noscript:hidden"
            aria-label="Cancel"
            disabled={submitting}
            onClick={close}
          >
            <X className="size-4.5" />
          </Button>
        </div>
      </form>
    </>
  );
}
