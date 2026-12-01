import { Button as BaseButton } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../../lib/utils.ts";

export const buttonVariants = cva("", {
  variants: {
    variant: {
      default: "pill-btn",
      quiet: "pill-btn pill-btn-quiet",
      icon: "icon-btn",
      "icon-quiet": "icon-btn icon-btn-quiet",
      "open-file": "open-file-btn",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export type ButtonProps = ComponentProps<typeof BaseButton> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, type = "button", ...props }: ButtonProps) {
  return (
    <BaseButton type={type} className={cn(buttonVariants({ variant }), className)} {...props} />
  );
}
