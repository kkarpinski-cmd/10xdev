import { useState } from "react";
import type { SubmitEvent } from "react";
import { BAND_NAME_ERROR } from "@/lib/services/bands";

/** The name field of a form that creates a band. */
export function useBandName() {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  // The page stays until the server answers, and every submit until then would create one more band.
  const [submitting, setSubmitting] = useState(false);

  function changeName(value: string) {
    setName(value);
    setError(undefined);
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    if (submitting) {
      event.preventDefault();
      return;
    }
    const length = name.trim().length;
    if (length < 1 || length > 80) {
      event.preventDefault();
      setError(BAND_NAME_ERROR);
      return;
    }
    setSubmitting(true);
  }

  return { name, error, submitting, changeName, handleSubmit };
}
