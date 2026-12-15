"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, CheckCircle2, Download, FileText, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, Card, CardContent, CardHeader, Input, buttonVariants } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { createClient } from "@/lib/db/client";
import type { Paper, PaperSubmission } from "@/lib/papers";
import { formatDateTime } from "@/lib/utils";

type AnswerPage = { id: string; file: File; path?: string };

/** Compress a mobile photo to a crisp <=1600px JPEG so multi-page uploads are fast & reliable. */
async function compressPhotoToJpeg(file: File): Promise<File> {
  if (file.type === "application/pdf") return file;
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1600;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          resolve(new File([blob], `page.jpg`, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.82
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export function OnlinePaperPanel({ paper, userId, initialSubmission, hasPhysicalMark, isEnrolled, questionAccess, markedPdfPath }: {
  paper: Paper;
  userId: string;
  initialSubmission: PaperSubmission | null;
  hasPhysicalMark: boolean;
  isEnrolled: boolean;
  questionAccess: "preview" | "scheduled" | "none";
  markedPdfPath: string | null;
}) {
  const router = useRouter();
  const t = useT("portal.weeklyPaper");
  const locale = useLocale();
  const [submission, setSubmission] = useState(initialSubmission);
  const [pages, setPages] = useState<AnswerPage[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [isBusy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const working = useRef(false);

  const current = initialSubmission && initialSubmission.status !== "in_progress" && submission?.status !== "graded" ? initialSubmission : submission;
  const submitted = current?.status === "submitted" || current?.status === "graded";
  const opening = paper.online_opens_at ?? paper.physical_ends_at;
  const baseCloseMs = paper.online_closes_at ? Date.parse(paper.online_closes_at) : null;
  const closeMs = baseCloseMs === null ? null : baseCloseMs + (current?.extension_minutes ?? 0) * 60_000;
  const isLocked = Boolean(opening && now < Date.parse(opening));
  const canDownloadQuestion = paper.online_enabled &&
    (questionAccess === "preview" || (questionAccess === "scheduled" && !isLocked));
  const isClosed = closeMs !== null && now > closeMs + 120_000;
  const canExtend = !isLocked && !submitted && !current?.extended_at && (paper.extension_minutes ?? 0) > 0 &&
    (baseCloseMs === null || now <= baseCloseMs + (paper.extension_minutes ?? 0) * 60_000);
  const fmtTime = (iso: string | null) => formatDateTime(iso, locale);
  const wasLocked = useRef(isLocked);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (wasLocked.current && !isLocked) router.refresh();
    wasLocked.current = isLocked;
  }, [isLocked, router]);

  async function send(action: "extend" | "submit", details?: { confirmed: true; pagePaths: string[] }) {
    const response = await fetch("/api/papers/" + paper.id + "/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...details }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.submission) {
      if (response.status === 409) router.refresh();
      throw new Error(data?.error ?? t("failed"));
    }
    setSubmission(data.submission as PaperSubmission);
  }

  function addPages(files: FileList | null) {
    if (!files?.length) return;
    if (pages.length + files.length > 35) {
      toast.error(t("tooManyPages"));
      return;
    }
    setPages((current) => [...current, ...Array.from(files, (file) => ({ id: crypto.randomUUID(), file }))]);
  }

  function movePage(index: number, step: -1 | 1) {
    setPages((current) => {
      const next = [...current];
      const [page] = next.splice(index, 1);
      next.splice(index + step, 0, page);
      return next;
    });
  }

  async function submitPaper() {
    if (working.current || submitted || isClosed || !pages.length || !window.confirm(t("confirm"))) return;
    working.current = true;
    setBusy(true);
    setProgress(0);
    try {
      const db = createClient();
      const pagePaths: string[] = [];
      for (const [index, page] of pages.entries()) {
        let path = page.path;
        if (!path) {
          const file = await compressPhotoToJpeg(page.file);
          const isPdf = file.type === "application/pdf";
          path = userId + "/" + paper.id + "/page-" + page.id + (isPdf ? ".pdf" : ".jpg");
          const { error } = await db.storage.from("answer-sheets")
            .upload(path, file, { contentType: isPdf ? "application/pdf" : "image/jpeg" });
          if (error) {
            router.refresh();
            throw new Error(t("uploadFailed", { n: index + 1 }));
          }
          setPages((current) => current.map((item) => item.id === page.id ? { ...item, path } : item));
        }
        pagePaths.push(path);
        setProgress(index + 1);
      }
      await send("submit", { confirmed: true, pagePaths });
      toast.success(t("submitted"));
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("failed"));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function extendWindow() {
    if (working.current || !canExtend) return;
    working.current = true;
    setBusy(true);
    try {
      await send("extend");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("failed"));
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  const marked = markedPdfPath ?? current?.marked_pdf_path;
  const paperFile = (name: string) => "/api/files/papers?path=" + encodeURIComponent(name) + "&download=1";
  const submittedFile = (name: string) => "/api/files/answer-sheets?path=" + encodeURIComponent(name) + "&download=1";
  return (
    <Card>
      <CardHeader icon={FileText} title={t("title")}
        description={isLocked && opening ? t("opensAt", { date: fmtTime(opening) }) : closeMs !== null && !submitted ? t("closesAt", { date: fmtTime(new Date(closeMs).toISOString()) }) : undefined} />
      <CardContent className="space-y-4">
        {canDownloadQuestion && paper.paper_path && (
          <a href={paperFile(paper.paper_path)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Download className="h-4 w-4" /> {t("download")}
          </a>
        )}
        {hasPhysicalMark ? <p>{t("physicalDone")}</p> : submitted ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4 text-success" />{current?.status === "graded" ? t("graded") : t("submitted")}</p>
            <div className="flex flex-wrap gap-2">
              {current?.merged_pdf_path && <a className={buttonVariants({ variant: "outline", size: "sm" })} href={submittedFile(current.merged_pdf_path)}>{t("submittedPdf")}</a>}
              {paper.answers_path && <a className={buttonVariants({ variant: "outline", size: "sm" })} href={paperFile(paper.answers_path)}>{t("answers")}</a>}
              {marked && <a className={buttonVariants({ size: "sm" })} href={submittedFile(marked)}>{t("markedPdf")}</a>}
            </div>
          </div>
        ) : !isEnrolled ? <p>{t("enrollmentRequired")}</p> : isLocked ? <p>{t("locked")}</p> : (
          <>
            {isClosed ? <p>{t("closed")}</p> : (
              <>
                <label className="block space-y-1 text-sm font-medium">
                  <span>{t("addPages")}</span>
                  <Input type="file" multiple accept="image/*,application/pdf" disabled={isBusy}
                    onChange={(event) => { addPages(event.target.files); event.target.value = ""; }} />
                </label>
                {pages.length > 0 && (
                  <ol className="divide-y rounded-xl border">
                    {pages.map((page, index) => (
                      <li key={page.id} className="flex items-center gap-1 p-2 text-sm">
                        <span className="min-w-0 flex-1 truncate">{index + 1}. {page.file.name}</span>
                        <Button type="button" size="icon-sm" variant="ghost" aria-label={t("up")} disabled={isBusy || index === 0} onClick={() => movePage(index, -1)}><ArrowUp className="h-4 w-4" /></Button>
                        <Button type="button" size="icon-sm" variant="ghost" aria-label={t("down")} disabled={isBusy || index === pages.length - 1} onClick={() => movePage(index, 1)}><ArrowDown className="h-4 w-4" /></Button>
                        <Button type="button" size="icon-sm" variant="ghost" aria-label={t("removePage")} disabled={isBusy} onClick={() => setPages((current) => current.filter((entry) => entry.id !== page.id))}><Trash2 className="h-4 w-4" /></Button>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="text-sm text-muted-foreground">{t("once")}</p>
              </>
            )}
            {(!isClosed || canExtend) && (
              <div className="flex flex-wrap items-center gap-3">
                {!isClosed && (
                  <Button type="button" className="w-full sm:w-auto" onClick={submitPaper} disabled={!pages.length || isBusy}>
                    <Send className="h-4 w-4" />{isBusy && progress > 0 ? t("uploading", { n: progress, total: pages.length }) : t("submit")}
                  </Button>
                )}
                {canExtend && (
                  <Button type="button" className="w-full sm:w-auto" variant="outline" onClick={extendWindow} disabled={isBusy}>
                    {t("extend", { minutes: paper.extension_minutes ?? 0 })}
                  </Button>
                )}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
