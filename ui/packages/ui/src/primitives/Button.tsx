import { Button as BaseButton } from "@base-ui/react/button";
import type { ComponentPropsWithoutRef } from "react";
import { cx } from "../utils";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export interface ButtonProps
  extends Omit<ComponentPropsWithoutRef<typeof BaseButton>, "className"> {
  variant?: ButtonVariant;
  className?: string;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-(--accent-primary) text-(--accent-fg) border-(--accent-primary) hover:opacity-90",
  secondary:
    "bg-(--bg-surface) text-(--fg-primary) border-(--border-strong) hover:bg-(--bg-elevated)",
  ghost:
    "bg-transparent text-(--fg-secondary) border-transparent hover:bg-(--bg-elevated) hover:text-(--fg-primary)",
  danger:
    "bg-(--signal-crit) text-(--accent-fg) border-(--signal-crit) hover:opacity-90",
};

export function Button({
  variant = "secondary",
  className,
  type = "button",
  ...props
}: ButtonProps) {
  return (
    <BaseButton
      type={type}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 border px-2.5 font-medium transition-colors",
        "min-h-[max(24px,var(--density-control-h))] min-w-6 rounded-xs",
        "text-(length:--text-sm) leading-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
        VARIANT_CLASSES[variant],
        className,
      )}
      {...props}
    />
  );
}
