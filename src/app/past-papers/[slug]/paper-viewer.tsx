"use client";

import { useState } from "react";
import { CheckCircle2, Download, ExternalLink, FileText, PlayCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";

type Tab = "paper" | "marking" | "video";

export function PaperViewer({
  paperId,
  title,
  paperPdfUrl,
  markingPdfUrl,
  youtubeVideoId,
}: {
  paperId: string;
  title: string;
  paperPdfUrl: string;
  markingPdfUrl: string | null;
  youtubeVideoId: string | null;
}) {
  const t = useT("landing.pastPapersPage");
  const [tab, setTab] = useState<Tab>("paper");

  const tabs: { key: Tab; label: string; icon: typeof FileText }[] = [
    { key: "paper", label: t("viewerPaper"), icon: FileText },
    ...(markingPdfUrl ? [{ key: "marking" as Tab, label: t("viewerMarking"), icon: CheckCircle2 }] : []),
    ...(youtubeVideoId ? [{ key: "video" as Tab, label: t("viewerVideo"), icon: PlayCircle }] : []),
  ];

  const activePdfUrl = tab === "marking" && markingPdfUrl ? markingPdfUrl : paperPdfUrl;
  const activeDownloadHref = `/api/public-papers/${paperId}/download?kind=${tab === "marking" && markingPdfUrl ? "marking" : "paper"}`;

  return (
    <div className="overflow-hidden rounded-3xl border border-black/[0.07] bg-white shadow-soft">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
        <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1" role="tablist">
          {tabs.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition",
                tab === key ? "bg-white text-ink shadow-sm" : "text-slate-600 hover:text-ink",
              )}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        {tab !== "video" && (
          <div className="flex items-center gap-2">
            <a
              href={activePdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm", className: "h-8 gap-1.5 text-xs" })}
            >
              <ExternalLink className="h-3.5 w-3.5" /> {t("openNewTab")}
            </a>
            <a
              href={activeDownloadHref}
              className={buttonVariants({ size: "sm", className: "h-8 gap-1.5 text-xs" })}
            >
              <Download className="h-3.5 w-3.5" /> {t("downloadPdf")}
            </a>
          </div>
        )}
      </div>

      {/* Content */}
      {tab === "video" && youtubeVideoId ? (
        <div className="aspect-video w-full bg-black">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${youtubeVideoId}?rel=0`}
            title={`${title} — Video Discussion`}
            className="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      ) : (
        <div className="relative bg-slate-100">
          <iframe
            key={activePdfUrl}
            src={`${activePdfUrl}#toolbar=1&view=FitH`}
            title={title}
            className="h-[72vh] min-h-[480px] w-full border-0 bg-white"
          />
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-center text-xs text-slate-500">
            {t("mobilePdfHint")}{" "}
            <a href={activeDownloadHref} className="font-semibold text-primary underline">
              {t("downloadDirectly")}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
