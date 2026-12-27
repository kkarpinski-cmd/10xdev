import type { ReactNode } from "react";
import { CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const inputBase =
  "h-11 w-full rounded-md border bg-background px-3 pl-10 text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring";

interface FormFieldProps {
  id: string;
  name?: string;
  label: string;
  /** Leaves the label only to screen readers, for a field with its name right next to it. */
  hideLabel?: boolean;
  type?: string;
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  placeholder?: string;
  error?: string;
  hint?: ReactNode;
  icon: ReactNode;
  endContent?: ReactNode;
}

export function FormField({
  id,
  name,
  label,
  hideLabel = false,
  type = "text",
  value,
  onChange,
  readOnly = false,
  placeholder,
  error,
  hint,
  icon,
  endContent,
}: FormFieldProps) {
  return (
    <div>
      <label htmlFor={id} className={cn("text-muted-foreground mb-1 block text-sm", hideLabel && "sr-only")}>
        {label}
      </label>
      <div className="relative">
        <span
          className={cn(
            "absolute top-1/2 left-3 size-4 -translate-y-1/2",
            error ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {icon}
        </span>
        <input
          id={id}
          name={name ?? id}
          type={type}
          value={value}
          onChange={(e) => {
            onChange?.(e.target.value);
          }}
          readOnly={readOnly}
          placeholder={placeholder}
          className={cn(
            inputBase,
            endContent && "pr-11",
            error
              ? "border-destructive text-destructive ring-destructive focus-visible:border-destructive focus-visible:ring-destructive"
              : "border-input",
          )}
        />
        {endContent}
      </div>
      {error ? (
        <p className="text-destructive mt-1 flex items-center gap-1 text-xs">
          <CircleAlert className="size-3 shrink-0" />
          {error}
        </p>
      ) : (
        hint
      )}
    </div>
  );
}
