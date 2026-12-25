import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/** The registry version reads the theme from next-themes; this app is dark only. */
function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="bottom-center"
      visibleToasts={1}
      style={{ "--width": "22.5rem" } as CSSProperties}
      {...props}
    />
  );
}

export { Toaster };
