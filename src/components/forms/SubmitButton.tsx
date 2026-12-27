import type { ComponentProps, ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { formButtonClass } from "@/components/forms/form-button";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SubmitButtonProps {
  pendingText: string;
  icon: ReactNode;
  children: ReactNode;
  forcedPending?: boolean;
  disabled?: boolean;
  variant?: ComponentProps<typeof Button>["variant"];
}

export function SubmitButton({
  pendingText,
  icon,
  children,
  forcedPending = false,
  disabled = false,
  variant,
}: SubmitButtonProps) {
  const { pending } = useFormStatus();
  const isPending = pending || forcedPending;

  return (
    <Button
      type="submit"
      variant={variant}
      disabled={disabled || isPending}
      className={cn(formButtonClass, "font-semibold")}
    >
      {isPending ? (
        <span className="flex items-center gap-2">
          <span className="border-primary-foreground/30 border-t-primary-foreground size-4 animate-spin rounded-full border-2" />
          {pendingText}
        </span>
      ) : (
        <span className="flex items-center gap-2">
          {icon}
          {children}
        </span>
      )}
    </Button>
  );
}
