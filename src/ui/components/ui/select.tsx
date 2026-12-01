import { Select as BaseSelect } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/utils.ts";

export type SelectItemOption<V extends string = string> = {
  value: V;
  label: string;
};

export function Select<V extends string>(props: ComponentProps<typeof BaseSelect.Root<V, false>>) {
  return <BaseSelect.Root {...props} />;
}

export function SelectTrigger({
  className,
  children,
  ...props
}: ComponentProps<typeof BaseSelect.Trigger>) {
  return (
    <BaseSelect.Trigger className={cn("cm-select-trigger", className)} {...props}>
      {children}
      <BaseSelect.Icon className="cm-select-icon">
        <ChevronDown aria-hidden="true" />
      </BaseSelect.Icon>
    </BaseSelect.Trigger>
  );
}

export function SelectValue({ className, ...props }: ComponentProps<typeof BaseSelect.Value>) {
  return <BaseSelect.Value className={cn("cm-select-value", className)} {...props} />;
}

export function SelectContent({
  className,
  children,
  alignItemWithTrigger = false,
}: {
  className?: string;
  children: ReactNode;
  alignItemWithTrigger?: boolean;
}) {
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner alignItemWithTrigger={alignItemWithTrigger} sideOffset={4}>
        <BaseSelect.Popup className={cn("cm-select-popup", className)}>
          <BaseSelect.List>{children}</BaseSelect.List>
        </BaseSelect.Popup>
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}

export function SelectGroup(props: ComponentProps<typeof BaseSelect.Group>) {
  return <BaseSelect.Group {...props} />;
}

export function SelectItem({
  className,
  children,
  ...props
}: ComponentProps<typeof BaseSelect.Item>) {
  return (
    <BaseSelect.Item className={cn("cm-select-item", className)} {...props}>
      <BaseSelect.ItemText>{children}</BaseSelect.ItemText>
      <BaseSelect.ItemIndicator>
        <Check className="size-3.5 shrink-0" aria-hidden="true" />
      </BaseSelect.ItemIndicator>
    </BaseSelect.Item>
  );
}
