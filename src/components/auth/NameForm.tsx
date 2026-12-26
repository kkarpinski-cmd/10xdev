import React, { useState } from "react";
import { ArrowRight } from "lucide-react";
import NameField from "@/components/auth/NameField";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { isValidName, NAME_ERROR } from "@/lib/services/profiles";

interface Props {
  /** Where to go after saving. */
  next: string;
  serverError?: string | null;
}

export default function NameForm({ next, serverError }: Props) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    if (isValidName(name)) return;
    event.preventDefault();
    setError(NAME_ERROR);
  }

  return (
    <form method="POST" action="/api/account/name" className="space-y-4" onSubmit={handleSubmit} noValidate>
      <input type="hidden" name="next" value={next} />
      <NameField
        value={name}
        onChange={(value) => {
          setName(value);
          setError(undefined);
        }}
        error={error}
      />

      <ServerError message={serverError} />

      <SubmitButton pendingText="Saving..." icon={<ArrowRight className="size-4" />}>
        Continue
      </SubmitButton>
    </form>
  );
}
