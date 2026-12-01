import { Collapsible as BaseCollapsible } from "@base-ui/react/collapsible";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

export function Collapsible({ className, ...props }: ComponentProps<typeof BaseCollapsible.Root>) {
  return <BaseCollapsible.Root className={cn("drawer", className)} {...props} />;
}

export function CollapsibleTrigger({
  className,
  ...props
}: ComponentProps<typeof BaseCollapsible.Trigger>) {
  return <BaseCollapsible.Trigger className={cn("drawer-summary", className)} {...props} />;
}

export function CollapsibleContent({
  className,
  ...props
}: ComponentProps<typeof BaseCollapsible.Panel>) {
  return <BaseCollapsible.Panel className={cn("drawer-panel", className)} {...props} />;
}
