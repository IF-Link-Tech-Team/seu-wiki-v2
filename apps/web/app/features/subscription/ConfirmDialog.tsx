import { useEffect, useId, useRef } from "react";

export function ConfirmDialog({
  title,
  description,
  confirmLabel = "确认",
  cancelLabel = "取消",
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const descId = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.showModal();
    return () => {
      dialog.current?.close();
      document.body.style.overflow = overflow;
      previous?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(event) => {
        if (!busy && event.target === dialog.current) onCancel();
      }}
      className="m-auto w-[calc(100%-32px)] max-w-md rounded-sheet border border-line bg-surface p-0 text-ink shadow-[var(--shadow-pop)] backdrop:bg-black/45 backdrop:backdrop-blur-xs"
    >
      <div className="p-5">
        <h2 id={titleId} className="text-[16px] font-semibold text-ink">
          {title}
        </h2>
        <p id={descId} className="mt-2 max-w-[65ch] text-[13.5px] leading-relaxed text-ink-3">
          {description}
        </p>
      </div>
      <div className="flex justify-end gap-3 border-t border-line bg-surface-2 px-5 py-4">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-raised px-4 text-[13px] font-medium text-ink-2 transition-[transform,opacity] duration-150 hover:text-ink active:scale-[0.96] disabled:opacity-40"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className={`inline-flex min-h-11 items-center rounded-full px-4 text-[13px] font-semibold transition-[transform,opacity] duration-150 active:scale-[0.96] disabled:opacity-40 ${
            danger
              ? "bg-hot text-[var(--color-on-error,#ffffff)] hover:opacity-90"
              : "bg-accent text-accent-contrast hover:opacity-88"
          }`}
        >
          {busy ? "处理中…" : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
