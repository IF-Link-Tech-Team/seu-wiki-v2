// Share poster sheet: the server-rendered poster (with a QR code to the article), to save or hand to the
// system share sheet. Loaded on demand from the article page; slides up on phones, centred on desktop.
import { useEffect, useState } from "react";
import { Presence } from "../../components/ui/Presence";
import { IconClose, IconDownload, IconShare } from "../../components/icons";

export default function PosterSheet({ id, title, open, onClose }: { id: string; title: string; open: boolean; onClose: () => void }) {
  const [attempt, setAttempt] = useState(0);
  const src = attempt > 0 ? `/og/posters/${id}.png?r=${attempt}` : `/og/posters/${id}.png`;
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [canShareFile, setCanShareFile] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    try {
      setCanShareFile(!!navigator.canShare?.({ files: [new File([], "p.png", { type: "image/png" })] }));
    } catch {
      setCanShareFile(false);
    }
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  async function share() {
    try {
      const blob = await (await fetch(src)).blob();
      await navigator.share({ files: [new File([blob], `aihot-${id}.png`, { type: "image/png" })], title });
    } catch {
      // cancelled or unsupported: saving stays available
    }
  }

  return (
    <Presence show={open} enter="anim-fade-in" exit="anim-fade-out" duration={220}>
      <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center">
        <button type="button" aria-label="关闭" className="absolute inset-0 bg-[rgba(8,14,15,0.55)] backdrop-blur-[3px]" onClick={onClose} />
        <div
          role="dialog"
          aria-modal="true"
          aria-label="分享海报"
          className="poster-sheet anim-sheet-in relative flex max-h-[92dvh] w-full flex-col items-center rounded-t-sheet bg-surface px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_40px_rgba(0,0,0,0.18)] md:w-auto md:rounded-sheet md:px-7 md:pb-6 md:pt-5"
        >
          <span className="mb-3 h-1 w-10 rounded-full bg-line-strong md:hidden" aria-hidden="true" />
          <div className="mb-3 flex w-full items-center justify-between">
            <span className="text-[14px] font-semibold text-ink">分享海报</span>
            <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-full text-ink-3 transition-[transform,opacity] duration-150 hover:bg-bg-sunk hover:text-ink active:scale-[0.96]" aria-label="关闭">
              <IconClose size={16} />
            </button>
          </div>
          <div className="relative aspect-[3/4] w-full max-w-[min(360px,calc((92dvh-190px)*0.75))] overflow-hidden rounded-card border border-line bg-bg-sunk">
            {!loaded && !failed && <div className="absolute inset-0 animate-pulse bg-[linear-gradient(110deg,transparent_30%,rgba(255,255,255,0.35)_50%,transparent_70%)] bg-[length:200%_100%]" />}
            {failed ? (
              <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
                <p className="max-w-[65ch] text-[13px] leading-relaxed text-hot">
                  海报加载失败：服务端生成超时或网络中断，请点击重试加载。
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFailed(false);
                    setLoaded(false);
                    setAttempt((n) => n + 1);
                  }}
                  className="inline-flex min-h-11 items-center rounded-full border border-line-strong bg-surface px-4 text-[13px] font-medium text-ink-2 transition-[transform,opacity] duration-150 hover:border-ink-4 hover:text-ink active:scale-[0.96]"
                >
                  重试加载
                </button>
              </div>
            ) : (
              <img
                src={src}
                alt={`${title} · 分享海报`}
                className={`size-full object-contain transition-[opacity,transform] duration-200 ${loaded ? "scale-100 opacity-100" : "scale-[0.985] opacity-0"}`}
                onLoad={() => setLoaded(true)}
                onError={() => setFailed(true)}
              />
            )}
          </div>
          <div className="mt-4 flex w-full max-w-[360px] flex-col gap-2 md:flex-row">
            <a
              href={src}
              download={`aihot-${id}.png`}
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-accent text-[15px] font-medium text-accent-contrast transition-[transform,opacity] duration-150 hover:opacity-88 active:scale-[0.96] md:h-10 md:flex-1 md:text-[13.5px]"
            >
              <IconDownload size={15} /> 保存图片
            </a>
            {canShareFile && (
              <button type="button" onClick={share} className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-line-strong bg-surface text-[15px] font-medium text-ink transition-[transform,opacity] duration-150 hover:border-ink-4 active:scale-[0.96] md:h-10 md:flex-1 md:text-[13.5px]">
                <IconShare size={15} /> 分享海报
              </button>
            )}
          </div>
        </div>
      </div>
    </Presence>
  );
}
