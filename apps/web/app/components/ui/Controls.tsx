/** @deprecated Astryx v2 Stage 1 — legacy custom Button/Select/buttonClass escape hatches retained only for unrefactored Stage 2 pages; replace with @astryxdesign/core/Button and @astryxdesign/core/Selector in Stage 3. */
import { forwardRef, type ButtonHTMLAttributes, type SelectHTMLAttributes } from "react";
import { IconChevronDown } from "../icons";

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-accent-contrast hover:opacity-88 disabled:opacity-45",
  secondary: "border border-line-strong bg-surface text-ink-2 hover:bg-surface-2 hover:border-ink-4 hover:text-ink disabled:opacity-50",
  ghost: "text-ink-3 hover:bg-bg-sunk hover:text-ink disabled:opacity-50",
  danger: "bg-hot text-[var(--color-on-error,#ffffff)] hover:opacity-90 disabled:opacity-45",
};

type Size = "sm" | "md" | "lg";
const SIZES: Record<Size, string> = {
  sm: "min-h-11 px-4 text-[15px] md:min-h-9 md:px-3 md:text-[12.5px]",
  md: "min-h-11 px-5 text-[16px] md:min-h-10 md:px-4 md:text-[13.5px]",
  lg: "min-h-11 px-5 text-[16px] md:min-h-11 md:px-5 md:text-[14.5px]",
};

/** The pill button's classes, for links that look like buttons. */
export function buttonClass(variant: Variant = "secondary", size: Size = "md"): string {
  return `inline-flex w-full md:w-auto items-center justify-center gap-1.5 rounded-full font-medium transition-[transform,opacity] duration-150 active:scale-[0.96] ${SIZES[size]} ${VARIANTS[variant]}`;
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }>(function Button(
  { variant = "secondary", size = "md", className = "", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      className={`${buttonClass(variant, size)} ${className}`}
      {...rest}
    />
  );
});

/** Native select as a pill, like the site's other controls. */
export function Select({ className = "", children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={`relative inline-flex ${className}`}>
      <select
        className="min-h-11 w-full cursor-pointer appearance-none rounded-full border border-line-strong bg-surface py-0 pl-4 pr-8 text-[16px] text-ink-2 outline-none hover:border-ink-4 focus-visible:border-[var(--info)] md:min-h-9 md:text-[12.5px]"
        {...rest}
      >
        {children}
      </select>
      <IconChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-4" />
    </span>
  );
}
