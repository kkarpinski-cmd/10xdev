import { Toaster as Sonner, type ToasterProps } from "sonner";

/** The registry version reads the theme from next-themes; this app is dark only. */
function Toaster(props: ToasterProps) {
  return <Sonner theme="dark" position="bottom-center" {...props} />;
}

export { Toaster };
