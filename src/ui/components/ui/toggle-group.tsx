import { Toggle as BaseToggle } from "@base-ui/react/toggle";
import { ToggleGroup as BaseToggleGroup } from "@base-ui/react/toggle-group";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

export function ToggleGroup<Value extends string>({
  className,
  ...props
}: ComponentProps<typeof BaseToggleGroup<Value>>) {
  return <BaseToggleGroup className={cn("rail-chips", className)} {...props} />;
}

export function ToggleGroupItem({ className, ...props }: ComponentProps<typeof BaseToggle>) {
  return <BaseToggle className={cn("chip-btn", className)} {...props} />;
}
