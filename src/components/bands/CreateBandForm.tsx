import React, { useState } from "react";
import { Music, Plus } from "lucide-react";
import { FormField } from "@/components/forms/FormField";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { BAND_NAME_ERROR } from "@/lib/services/bands";

interface Props {
  serverError?: string | null;
  /** False when the page already has a main action. */
  primary?: boolean;
}

export default function CreateBandForm({ serverError, primary = true }: Props) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();

  function validate() {
    const length = name.trim().length;
    if (length < 1 || length > 80) {
      setError(BAND_NAME_ERROR);
      return false;
    }
    setError(undefined);
    return true;
  }

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    if (!validate()) {
      event.preventDefault();
    }
  }

  return (
    <form method="POST" action="/api/bands" className="space-y-4" onSubmit={handleSubmit} noValidate>
      <FormField
        id="name"
        label="Band name"
        value={name}
        onChange={(value) => {
          setName(value);
          if (error) setError(undefined);
        }}
        placeholder="Night Shift"
        error={error}
        icon={<Music className="size-4" />}
      />

      <ServerError message={serverError} />

      <SubmitButton
        pendingText="Creating band..."
        icon={<Plus className="size-4" />}
        variant={primary ? "default" : "outline"}
      >
        Create a band
      </SubmitButton>
    </form>
  );
}
