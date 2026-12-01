"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileText } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";

export function DownloadPaperButton({
  paperId,
  hasAnswers,
  variant = "card",
  className,
}: {
  paperId: string;
  hasAnswers: boolean;
  variant?: "card" | "hero" | "toolbar";
  className?: string;
}) {
  const t = useT("landing.pastPapersPage");
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const paperHref = `/api/public-papers/${paperId}/download?kind=paper`;
  const answersHref = `/api/public-papers/${paperId}/download?kind=marking`;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const triggerClass =
    variant === "hero"
      ? cn(
          "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white shadow-lg shadow-brand-600/30 transition hover:-translate-y-px hover:bg-brand-500",
          className,
        )
      : variant === "toolbar"
        ? buttonVariants({ size: "sm", className: cn("h-8 gap-1.5 text-xs", className) })
        : buttonVariants({ size: "sm", className: cn("w-full gap-1.5 text-xs", className) });

  if (!hasAnswers) {
    return (
      <a href={paperHref} className={cn(variant === "card" && "flex-1", triggerClass)}>
        <Download className={variant === "hero" ? "h-4 w-4" : "h-3.5 w-3.5"} /> {t("downloadPdf")}
      </a>
    );
  }

  function downloadBoth() {
    setOpen(false);
    const trigger = (href: string) => {
      const a = document.createElement("a");
      a.href = href;
      a.download = "";
      document.body.appendChild(a);
      a.click();
      a.remove();
    };
    trigger(paperHref);
    window.setTimeout(() => trigger(answersHref), 300);
  }

  return (
    <div ref={rootRef} className={cn("relative", variant === "card" && "flex-1")}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={triggerClass}
      >
        <Download className={variant === "hero" ? "h-4 w-4" : "h-3.5 w-3.5"} />
        <span>{t("downloadPdf")}</span>
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div
          role="menu"
          className={cn(
            "absolute right-0 top-full z-40 mt-1.5 min-w-[215px] overflow-hidden rounded-xl border border-slate-200 bg-white p-1 text-left text-ink shadow-xl",
          )}
        >
          <a
            role="menuitem"
            href={paperHref}
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-ink"
          >
            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>{t("viewerPaper")}</span>
          </a>
          <a
            role="menuitem"
            href={answersHref}
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-ink"
          >
            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span>{t("viewerAnswers")}</span>
          </a>
          <div className="my-1 h-px bg-slate-100" />
          <button
            type="button"
            role="menuitem"
            onClick={downloadBoth}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-primary transition hover:bg-primary/10"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>{t("downloadBoth")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
