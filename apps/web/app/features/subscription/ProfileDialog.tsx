import { useEffect, useId, useRef, type ReactNode } from "react";

export function ProfileDialog({
  children,
  title = "设置订阅偏好",
  subtitle,
  onCancel,
}: {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  onCancel?: () => void;
}) {
  const titleId = useId();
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
      onCancel={(event) => {
        event.preventDefault();
        onCancel?.();
      }}
      onClick={(event) => {
        if (onCancel && event.target === dialog.current) onCancel();
      }}
      className="m-auto w-[calc(100%-24px)] max-w-[920px] overflow-hidden rounded-sheet border border-line bg-bg p-0 text-ink shadow-[var(--shadow-pop)] backdrop:bg-black/45 backdrop:backdrop-blur-xs"
      style={{ maxHeight: "calc(100dvh - 24px)" }}
    >
      <div className="flex max-h-[calc(100dvh-24px)] flex-col">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-5 py-4">
          <div>
            <h2 id={titleId} className="text-[16px] font-semibold text-ink">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-[12px] text-ink-3">{subtitle}</p>}
          </div>
          {onCancel && (
            <button
              type="button"
              className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-raised px-4 text-[13px] font-medium text-ink-2 transition-[transform,opacity] duration-150 hover:text-ink active:scale-[0.96]"
              onClick={onCancel}
            >
              取消修改
            </button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </dialog>
  );
}
