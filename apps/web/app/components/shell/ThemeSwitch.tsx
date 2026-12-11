/** @deprecated Astryx v2 Stage 1 — legacy hand-rolled theme radiogroup retained only for unrefactored Stage 2 shell; replace with @astryxdesign/core controls in Stage 3. */
import { useEffect, useState, type ReactNode } from "react";
import { IconMonitor, IconMoon, IconSun } from "../icons";
import { applyDocumentTheme, resolvedTheme, setThemePreference, useThemePreference } from "../../lib/local-state";

type Choice = "dark" | "system" | "light";

const OPTIONS: Array<{ key: Choice; label: string; icon: ReactNode }> = [
  { key: "dark", label: "深色", icon: <IconMoon size={14} /> },
  { key: "system", label: "跟随系统", icon: <IconMonitor size={14} /> },
  { key: "light", label: "浅色", icon: <IconSun size={14} /> },
];

/** Three-way appearance switch (dark / follow the system / light) with a sliding thumb. */
export function ThemeSwitch({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const pref = useThemePreference();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const current: Choice = !mounted ? "light" : (pref ?? "light");
  const index = OPTIONS.findIndex((o) => o.key === current);

  const choose = (key: Choice) => {
    const apply = () => {
      setThemePreference(key);
      applyDocumentTheme(resolvedTheme(key));
    };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (doc.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) doc.startViewTransition(apply);
    else apply();
  };

  return (
    <div
      role="radiogroup"
      aria-label="外观"
      className={`relative grid grid-cols-3 rounded-full border border-line bg-bg-sunk ${compact ? "h-[28px] p-[2px]" : "h-[34px] p-[3px]"} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`absolute rounded-full border border-line bg-surface shadow-[var(--shadow-card)] transition-transform duration-200 ease-[var(--ease-out-quart)] ${
          compact ? "inset-y-[2px] left-[2px] w-[calc((100%-4px)/3)]" : "inset-y-[3px] left-[3px] w-[calc((100%-6px)/3)]"
        }`}
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {OPTIONS.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={current === o.key}
          title={o.label}
          onClick={() => choose(o.key)}
          className={`relative z-10 flex items-center justify-center rounded-full transition-colors duration-150 ${compact ? "scale-90" : ""} ${
            current === o.key ? "text-ink" : "text-ink-4 hover:text-ink-2"
          }`}
        >
          {o.icon}
          <span className="sr-only">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
