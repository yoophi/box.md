import type { ComponentProps } from "react";
import { Button as SharedButton } from "@yoophi/ui/components/button";
import { cn } from "@yoophi/ui/lib/utils";

export function Button({ className, ...props }: ComponentProps<typeof SharedButton>) {
  return <SharedButton className={cn("box-button", className)} {...props} />;
}
