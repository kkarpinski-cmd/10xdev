import { Music, Plus } from "lucide-react";
import { useBandName } from "@/components/bands/useBandName";
import { FormField } from "@/components/forms/FormField";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";

interface Props {
  serverError?: string | null;
}

export default function CreateBandForm({ serverError }: Props) {
  const { name, error, submitting, changeName, handleSubmit } = useBandName();

  return (
    <form method="POST" action="/api/bands" className="space-y-4" onSubmit={handleSubmit} noValidate>
      <FormField
        id="name"
        label="Band name"
        value={name}
        onChange={changeName}
        placeholder="Night Shift"
        error={error}
        icon={<Music className="size-4" />}
      />

      <ServerError message={serverError} />

      <SubmitButton pendingText="Creating band..." forcedPending={submitting} icon={<Plus className="size-4" />}>
        Create a band
      </SubmitButton>
    </form>
  );
}
