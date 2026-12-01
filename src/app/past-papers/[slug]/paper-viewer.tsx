"use client";

import { useState } from "react";
import { CheckCircle2, Columns2, Download, ExternalLink, FileText, Maximize2, PlayCircle } from "lucide-react";
import { buttonVariants } from "@/components/ui";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";

type ViewMode = "split" | "paper" | "answers" | "video";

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
  // When Answers (marking scheme) exist, default to side-by-side Split on wide screens (gracefully stacks on mobile).
  const [mode, setMode] = useState<ViewMode>(markingPdfUrl ? "split" : "paper");

  const paperDownloadHref = `/api/public-papers/${paperId}/download?kind=paper`;
  const answersDownloadHref = `/api/public-papers/${paperId}/download?kind=marking`;

  return (
    <div className="overflow-hidden rounded-3xl border border-black/[0.07] bg-white shadow-lift">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
        <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-200/70 p-1" role="tablist">
          {markingPdfUrl && (
            <button
              type="button"
              role="tab"
              aria-selected={mode === "split"}
              onClick={() => setMode("split")}
              className={cn(
                "hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition lg:inline-flex",
                mode === "split" ? "bg-white text-ink shadow-sm" : "text-slate-600 hover:text-ink",
              )}
            >
              <Columns2 className="h-3.5 w-3.5" /> {t("viewerSplit")}
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={mode === "paper"}
            onClick={() => setMode("paper")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition",
              mode === "paper" ? "bg-white text-ink shadow-sm" : "text-slate-600 hover:text-ink",
            )}
          >
            <FileText className="h-3.5 w-3.5" /> {t("viewerPaper")}
          </button>
          {markingPdfUrl && (
            <button
              type="button"
              role="tab"
              aria-selected={mode === "answers"}
              onClick={() => setMode("answers")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition",
                mode === "answers" ? "bg-white text-emerald-700 shadow-sm" : "text-slate-600 hover:text-ink",
              )}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {t("viewerAnswers")}
            </button>
          )}
          {youtubeVideoId && (
            <button
              type="button"
              role="tab"
              aria-selected={mode === "video"}
              onClick={() => setMode("video")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition",
                mode === "video" ? "bg-white text-ink shadow-sm" : "text-slate-600 hover:text-ink",
              )}
            >
              <PlayCircle className="h-3.5 w-3.5" /> {t("viewerVideo")}
            </button>
          )}
        </div>

        {mode !== "video" && (
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={mode === "answers" && markingPdfUrl ? markingPdfUrl : paperPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm", className: "h-8 gap-1.5 text-xs" })}
            >
              <Maximize2 className="h-3.5 w-3.5" /> {t("openNewTab")}
            </a>
            <a
              href={mode === "answers" && markingPdfUrl ? answersDownloadHref : paperDownloadHref}
              className={buttonVariants({ size: "sm", className: "h-8 gap-1.5 text-xs" })}
            >
              <Download className="h-3.5 w-3.5" /> {mode === "answers" ? t("downloadMarking") : t("downloadPdf")}
            </a>
          </div>
        )}
      </div>

      {/* Viewer body */}
      {mode === "video" && youtubeVideoId ? (
        <div className="aspect-video w-full bg-black">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${youtubeVideoId}?rel=0`}
            title={title}
            className="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      ) : mode === "split" && markingPdfUrl ? (
        <div className="grid grid-cols-1 divide-y divide-slate-200 bg-slate-100 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          {/* Left: Question Paper */}
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2 text-xs font-bold text-ink">
              <span className="inline-flex items-center gap-1.5"><FileText className="h-3.5 w-3.5 text-primary" /> {t("viewerPaper")}</span>
              <a href={paperPdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline">
                {t("openNewTab")} <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <iframe
              src={`${paperPdfUrl}#toolbar=1&navpanes=0&view=Fit`}
              title={title}
              className="h-[88vh] min-h-[760px] w-full border-0 bg-white"
            />
          </div>

          {/* Right: Answers (Marking Scheme) */}
          <div className="flex flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-emerald-50/70 px-4 py-2 text-xs font-bold text-emerald-900">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {t("viewerAnswers")}</span>
              <div className="flex items-center gap-3">
                <a href={answersDownloadHref} className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline">
                  <Download className="h-3 w-3" /> PDF
                </a>
                <a href={markingPdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 hover:underline">
                  {t("openNewTab")} <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
            <iframe
              src={`${markingPdfUrl}#toolbar=1&navpanes=0&view=Fit`}
              title={`${title} ${t("viewerAnswers")}`}
              className="h-[88vh] min-h-[760px] w-full border-0 bg-white"
            />
          </div>
        </div>
      ) : (
        <div className="relative bg-slate-100">
          <iframe
            key={mode === "answers" && markingPdfUrl ? markingPdfUrl : paperPdfUrl}
            src={`${mode === "answers" && markingPdfUrl ? markingPdfUrl : paperPdfUrl}#toolbar=1&navpanes=0&view=Fit`}
            title={title}
            className="h-[90vh] min-h-[820px] w-full border-0 bg-white"
          />
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-center text-xs text-slate-500">
            {t("mobilePdfHint")}{" "}
            <a
              href={mode === "answers" && markingPdfUrl ? answersDownloadHref : paperDownloadHref}
              className="font-semibold text-primary underline"
            >
              {t("downloadDirectly")}
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
