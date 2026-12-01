import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import { createContext, useContext, useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "../../lib/utils.ts";

interface TooltipToggleContextValue {
  toggleOnClick: () => void;
}

const TooltipToggleContext = createContext<TooltipToggleContextValue | null>(null);

export function TooltipProvider({
  delay = 200,
  closeDelay = 100,
  ...props
}: ComponentProps<typeof BaseTooltip.Provider>) {
  return <BaseTooltip.Provider delay={delay} closeDelay={closeDelay} {...props} />;
}

export interface TooltipProps extends Omit<
  ComponentProps<typeof BaseTooltip.Root>,
  "open" | "onOpenChange"
> {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

export function Tooltip({
  open: controlledOpen,
  onOpenChange,
  defaultOpen = false,
  children,
  ...props
}: TooltipProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = (next: boolean) => {
    if (!isControlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  return (
    <TooltipToggleContext.Provider value={{ toggleOnClick: () => setOpen(!open) }}>
      <BaseTooltip.Root
        open={open}
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
        }}
        {...props}
      >
        {children}
      </BaseTooltip.Root>
    </TooltipToggleContext.Provider>
  );
}

export function TooltipTrigger({
  className,
  onClick,
  ...props
}: ComponentProps<typeof BaseTooltip.Trigger>) {
  const ctx = useContext(TooltipToggleContext);
  return (
    <BaseTooltip.Trigger
      className={cn(className)}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) {
          ctx?.toggleOnClick();
        }
      }}
      {...props}
    />
  );
}

export interface TooltipContentProps extends ComponentProps<typeof BaseTooltip.Popup> {
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  sideOffset?: number;
}

export function TooltipContent({
  className,
  side = "bottom",
  align = "start",
  sideOffset = 6,
  children,
  ...props
}: TooltipContentProps) {
  return (
    <BaseTooltip.Portal>
      <BaseTooltip.Positioner
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
      >
        <BaseTooltip.Popup role="tooltip" className={cn("tip-popover", className)} {...props}>
          {children}
        </BaseTooltip.Popup>
      </BaseTooltip.Positioner>
    </BaseTooltip.Portal>
  );
}
