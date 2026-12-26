import { User } from "lucide-react";
import { FormField } from "@/components/forms/FormField";

interface Props {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export default function NameField({ value, onChange, error }: Props) {
  return (
    <FormField
      id="name"
      label="Name"
      value={value}
      onChange={onChange}
      placeholder="Alex"
      error={error}
      hint={<p className="text-muted-foreground mt-1 text-xs">Your bands will see this name</p>}
      icon={<User className="size-4" />}
    />
  );
}
