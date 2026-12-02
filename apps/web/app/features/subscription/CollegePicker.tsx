import { useEffect, useId, useRef, useState } from "react";
import { COLLEGES, matchColleges } from "./onboarding-data";

interface SingleCollegePickerProps {
  mode: "single";
  id?: string;
  label: string;
  hint?: string;
  required?: boolean;
  value: string;
  placeholder?: string;
  invalid?: boolean;
  errorId?: string;
  onChange: (college: string) => void;
  onUncommittedChange?: (hasUncommitted: boolean) => void;
}

interface MultiCollegePickerProps {
  mode: "multiple";
  id?: string;
  label: string;
  hint?: string;
  values: string[];
  exclude?: string[];
  max?: number;
  placeholder?: string;
  onAdd: (college: string) => void;
  onRemove: (college: string) => void;
}

export type CollegePickerProps = SingleCollegePickerProps | MultiCollegePickerProps;

const COLLEGE_SET = new Set<string>(COLLEGES);

export function CollegePicker(props: CollegePickerProps) {
  const autoId = useId();
  const inputId = props.id ?? `college-picker-${autoId}`;
  const listboxId = `${inputId}-listbox`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);

  const [query, setQuery] = useState(props.mode === "single" ? props.value : "");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (props.mode === "single") {
      setQuery(props.value);
    }
  }, [props.mode === "single" ? props.value : null]);

  useEffect(() => {
    if (props.mode !== "single" || !props.onUncommittedChange) return;
    const trimmed = query.trim();
    props.onUncommittedChange(Boolean(trimmed && trimmed !== props.value && !COLLEGE_SET.has(trimmed)));
  }, [props.mode, props.mode === "single" ? props.value : "", query]);

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const excludeList =
    props.mode === "multiple" ? [...props.values, ...(props.exclude ?? [])] : [];
  const matches = matchColleges(query, { exclude: excludeList });
  const atLimit = props.mode === "multiple" && props.values.length >= (props.max ?? 10);

  function commit(college: string) {
    if (props.mode === "single") {
      props.onChange(college);
      setQuery(college);
      setOpen(false);
    } else {
      props.onAdd(college);
      setQuery("");
      setActiveIndex(0);
      setOpen(false);
    }
  }

  function handleInputChange(next: string) {
    setQuery(next);
    setActiveIndex(0);
    if (props.mode === "single") {
      if (!next.trim()) {
        props.onChange("");
      } else if (COLLEGE_SET.has(next.trim())) {
        props.onChange(next.trim());
      } else if (props.value) {
        props.onChange("");
      }
    }
    if (!composingRef.current) setOpen(true);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (composingRef.current || event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((idx) => (matches.length ? (idx + 1) % matches.length : 0));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((idx) => (matches.length ? (idx - 1 + matches.length) % matches.length : 0));
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "Enter") {
      if (open && matches.length > 0 && (matches.length === 1 || activeIndex < matches.length)) {
        if (matches.length === 1 || query.trim()) {
          event.preventDefault();
          const chosen = matches[activeIndex] ?? matches[0];
          if (chosen) commit(chosen.name);
        }
      }
    }
  }

  const singleMatchedAlias =
    props.mode === "single" && query.trim() && query.trim() !== props.value
      ? matches[0]?.matchedAlias
      : undefined;

  return (
    <div ref={wrapRef} className="relative">
      <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="text-[12.5px] font-semibold text-ink-2">
          {props.label}
          {props.mode === "single" && props.required && <span className="ml-1 text-hot">*</span>}
        </label>
        {props.hint && <span className="text-[11.5px] text-ink-4">{props.hint}</span>}
      </div>

      {props.mode === "multiple" && props.values.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {props.values.map((college) => (
            <span
              key={college}
              className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent-soft px-3 py-1 text-[12.5px] font-medium text-accent-ink dark:text-accent"
            >
              {college}
              <button
                type="button"
                aria-label={`移除关注学院 ${college}`}
                onClick={() => props.onRemove(college)}
                className="grid size-5 place-items-center rounded-full text-ink-3 transition-colors hover:bg-accent/15 hover:text-ink"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="relative">
        <input
          id={inputId}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-invalid={props.mode === "single" ? props.invalid : undefined}
          aria-describedby={props.mode === "single" ? props.errorId : undefined}
          disabled={atLimit}
          value={query}
          placeholder={
            atLimit
              ? `已达上限（最多 ${props.max ?? 10} 个学院）`
              : props.placeholder ?? "输入学院全称或简称（如 计院 / 吴院 / 经管）"
          }
          onFocus={() => setOpen(true)}
          onChange={(event) => handleInputChange(event.target.value)}
          onCompositionStart={() => {
            composingRef.current = true;
          }}
          onCompositionEnd={() => {
            composingRef.current = false;
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={`h-10 w-full rounded-control border bg-raised px-3.5 pr-20 text-[13.5px] text-ink outline-none transition-colors placeholder:text-ink-4 focus:border-accent focus:ring-2 focus:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-50 ${
            props.mode === "single" && props.invalid ? "border-hot" : "border-line-strong"
          }`}
        />

        <div className="absolute inset-y-0 right-2 flex items-center gap-1">
          {singleMatchedAlias && (
            <span className="rounded-mark bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent-ink dark:text-accent">
              简称匹配
            </span>
          )}
          {query && (
            <button
              type="button"
              aria-label={`清空${props.label}`}
              onClick={() => {
                setQuery("");
                if (props.mode === "single") props.onChange("");
                setOpen(true);
              }}
              className="grid size-7 place-items-center rounded-full text-ink-4 hover:bg-bg-sunk hover:text-ink"
            >
              ×
            </button>
          )}
          {!atLimit && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={open ? "收起学院列表" : "展开学院列表"}
              onClick={() => setOpen((v) => !v)}
              className="grid size-7 place-items-center rounded-full text-xs text-ink-4 hover:bg-bg-sunk hover:text-ink"
            >
              {open ? "▴" : "▾"}
            </button>
          )}
        </div>
      </div>

      {open && !atLimit && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={`${props.label}候选列表`}
          className="absolute z-30 mt-1.5 max-h-60 w-full overflow-y-auto rounded-card border border-line-strong bg-raised p-1.5 shadow-[var(--shadow-pop)]"
        >
          <div className="px-2.5 py-1 text-[11.5px] text-ink-4">
            {query.trim()
              ? matches.length > 0
                ? `匹配到 ${matches.length} 个学院（按 Enter 或点击选择）`
                : "没有匹配的学院，可尝试简称（如计院、吴院、未院）"
              : `全部可选学院（${matches.length} 个），支持简称直搜`}
          </div>
          {matches.map((match, index) => {
            const isSelected = props.mode === "single" && props.value === match.name;
            const isActive = index === activeIndex;
            return (
              <button
                key={match.name}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => commit(match.name)}
                className={`flex min-h-10 w-full items-center justify-between rounded-control px-3 py-2 text-left text-[13.5px] transition-colors ${
                  isSelected
                    ? "bg-accent-soft font-semibold text-accent-ink dark:text-accent"
                    : isActive
                      ? "bg-bg-sunk text-ink"
                      : "text-ink-2 hover:bg-bg-sunk"
                }`}
              >
                <span>{match.name}</span>
                {match.matchedAlias && (
                  <span className="ml-2 shrink-0 rounded-mark bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent-ink dark:text-accent">
                    {match.matchedAlias}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
