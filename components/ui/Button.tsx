import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "sm";

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

const SIZE: Record<Size, string> = {
  md: "h-9 px-3.5 text-sm",
  sm: "h-8 gap-1.5 px-2.5 text-xs",
};

// The danger variant signals with its border and an icon at the call site, not with red text:
// the red token is too dark to read as text on the dark theme's surfaces.
const VARIANT: Record<Variant, string> = {
  primary: "bg-accent text-on-accent shadow-sm hover:opacity-90",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-wash",
  ghost: "text-ink-2 hover:bg-wash hover:text-ink",
  danger: "border border-critical bg-surface text-ink hover:bg-wash",
};

/** The same look for a `<Link>` or `<a>` that should read as a button. */
export function buttonClasses(variant: Variant = "secondary", size: Size = "md"): string {
  return `${BASE} ${SIZE[size]} ${VARIANT[variant]}`;
}

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return <button type={type} className={`${buttonClasses(variant, size)} ${className}`} {...props} />;
}
