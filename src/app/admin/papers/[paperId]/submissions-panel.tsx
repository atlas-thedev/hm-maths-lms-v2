"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PDFDocument } from "pdf-lib";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eraser,
  FileCheck2,
  FileText,
  FileUp,
  Globe,
  Loader2,
  PenTool,
  RotateCcw,
  Type,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Card, CardContent, Input, buttonVariants } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { pct, type PaperSubmission } from "@/lib/papers";
import { cn, formatDateTime } from "@/lib/utils";

export type AdminSubmissionRow = PaperSubmission & {
  student: {
    full_name: string;
    student_id: string | null;
    town: string | null;
    mobile: string | null;
  } | null;
};

type Tool = "pen" | "tick" | "cross" | "text";

type AnnotationAction =
  | { kind: "pen"; color: string; width: number; points: { x: number; y: number }[] }
  | { kind: "tick"; x: number; y: number; size: number }
  | { kind: "cross"; x: number; y: number; size: number }
  | { kind: "text"; x: number; y: number; text: string; color: string; size: number };

function drawAnnotations(ctx: CanvasRenderingContext2D, width: number, height: number, actions: AnnotationAction[]) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const act of actions) {
    if (act.kind === "pen") {
      if (act.points.length < 2) continue;
      ctx.strokeStyle = act.color;
      ctx.lineWidth = Math.max(2, act.width * (width / 1000));
      ctx.beginPath();
      ctx.moveTo(act.points[0]!.x * width, act.points[0]!.y * height);
      for (let i = 1; i < act.points.length; i++) {
        ctx.lineTo(act.points[i]!.x * width, act.points[i]!.y * height);
      }
      ctx.stroke();
    } else if (act.kind === "tick") {
      const s = act.size * (width / 1000);
      const cx = act.x * width;
      const cy = act.y * height;
      ctx.strokeStyle = "#16a34a";
      ctx.lineWidth = Math.max(3, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.45, cy + s * 0.05);
      ctx.lineTo(cx - s * 0.1, cy + s * 0.42);
      ctx.lineTo(cx + s * 0.55, cy - s * 0.4);
      ctx.stroke();
    } else if (act.kind === "cross") {
      const s = act.size * (width / 1000);
      const cx = act.x * width;
      const cy = act.y * height;
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = Math.max(3, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.4, cy - s * 0.4);
      ctx.lineTo(cx + s * 0.4, cy + s * 0.4);
      ctx.moveTo(cx + s * 0.4, cy - s * 0.4);
      ctx.lineTo(cx - s * 0.4, cy + s * 0.4);
      ctx.stroke();
    } else if (act.kind === "text") {
      const fontSize = Math.max(16, Math.round(act.size * (width / 1000)));
      ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
      ctx.fillStyle = act.color;
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = Math.max(3, fontSize * 0.14);
      const x = act.x * width;
      const y = act.y * height;
      ctx.strokeText(act.text, x, y);
      ctx.fillText(act.text, x, y);
    }
  }
  ctx.restore();
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load page image"));
    img.src = url;
  });
}

export function SubmissionsPanel({
  paperId,
  paperTitle,
  totalMarks,
  submissions,
}: {
  paperId: string;
  paperTitle: string;
  totalMarks: number;
  submissions: AdminSubmissionRow[];
}) {
  const t = useT("admin.papers.marking");
  const paperText = useT("portal.weeklyPaper");
  const locale = useLocale();
  const [filter, setFilter] = useState<"all" | "submitted" | "graded" | "in_progress">("all");
  const [active, setActive] = useState<AdminSubmissionRow | null>(null);

  const counts = useMemo(
    () => ({
      all: submissions.length,
      submitted: submissions.filter((s) => s.status === "submitted").length,
      graded: submissions.filter((s) => s.status === "graded").length,
      in_progress: submissions.filter((s) => s.status === "in_progress").length,
    }),
    [submissions]
  );

  const visible = useMemo(
    () => (filter === "all" ? submissions : submissions.filter((s) => s.status === filter)),
    [submissions, filter]
  );

  return (
    <>
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-gradient-to-r from-info/10 via-info/5 to-transparent p-5">
          <div>
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
              <Globe className="h-5 w-5 text-info" /> {t("title", { n: submissions.length })}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t("intro")}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", t("all", { n: counts.all })],
                ["submitted", t("submittedCount", { n: counts.submitted })],
                ["graded", t("gradedCount", { n: counts.graded })],
                ["in_progress", t("inProgressCount", { n: counts.in_progress })],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                  filter === key
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <CardContent className="p-4 sm:p-4 sm:pt-4">
          {visible.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <div className="space-y-2.5">
              {visible.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-col gap-3 rounded-2xl border bg-card p-3.5 transition hover:border-primary/40 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">{s.student?.full_name ?? t("student")}</p>
                      <span className="font-mono text-xs text-muted-foreground">{s.student?.student_id ?? "—"}</span>
                      {s.status === "submitted" && <Badge variant="warning">{t("toMark")}</Badge>}
                      {s.status === "graded" && (
                        <Badge variant="success">
                          {t("graded")} · {s.marks}/{totalMarks}
                        </Badge>
                      )}
                      {s.status === "in_progress" && <Badge variant="secondary">{t("inProgress")}</Badge>}
                      {s.extended_at && (
                        <Badge variant="warning" title={s.extension_reason ?? undefined}>
                          <Clock className="mr-1 h-3 w-3" /> {t("extended", { n: s.extension_minutes })}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t("fileCount", { n: s.page_paths.length })}
                       · {s.submitted_at ? t("submittedAt", { date: formatDateTime(s.submitted_at, locale) }) : t("startedAt", { date: formatDateTime(s.downloaded_at, locale) })}
                      {s.extended_at && s.extension_reason ? " · " + t("extensionReason", { reason: s.extension_reason }) : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {s.merged_pdf_path && (
                      <a
                        href={`/api/files/answer-sheets?path=${encodeURIComponent(s.merged_pdf_path)}&download=1`}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        <Download className="h-3.5 w-3.5" /> {paperText("submittedPdf")}
                      </a>
                    )}
                    {s.marked_pdf_path && (
                      <a
                        href={`/api/files/answer-sheets?path=${encodeURIComponent(s.marked_pdf_path)}`}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonVariants({ variant: "outline", size: "sm" })}
                      >
                        <FileCheck2 className="h-3.5 w-3.5" /> {paperText("markedPdf")}
                      </a>
                    )}
                    {s.status !== "in_progress" && (
                      <button
                        type="button"
                        onClick={() => setActive(s)}
                        className={buttonVariants({ variant: s.status === "submitted" ? "default" : "secondary", size: "sm" })}
                      >
                        <PenTool className="h-3.5 w-3.5" /> {t(s.status === "graded" ? "remark" : "mark")}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {active && (
        <MarkingModal
          paperId={paperId}
          paperTitle={paperTitle}
          totalMarks={totalMarks}
          submission={active}
          onClose={() => setActive(null)}
        />
      )}
    </>
  );
}

function MarkingModal({
  paperId,
  paperTitle,
  totalMarks,
  submission,
  onClose,
}: {
  paperId: string;
  paperTitle: string;
  totalMarks: number;
  submission: AdminSubmissionRow;
  onClose: () => void;
}) {
  const router = useRouter();
  const t = useT("admin.papers.marking");
  const imagePages = useMemo(
    () => submission.page_paths.some((p) => p.toLowerCase().endsWith(".pdf")) ? [] : submission.page_paths,
    [submission.page_paths]
  );
  const [mode, setMode] = useState<"annotate" | "upload">(imagePages.length > 0 ? "annotate" : "upload");
  const [pageIdx, setPageIdx] = useState(0);
  const [tool, setTool] = useState<Tool>("pen");
  const [stampText, setStampText] = useState("+5");
  const [penWidth, setPenWidth] = useState(4);
  const [annotations, setAnnotations] = useState<Record<number, AnnotationAction[]>>({});
  const [marks, setMarks] = useState(submission.marks !== null ? String(submission.marks) : "");
  const [feedback, setFeedback] = useState(submission.feedback ?? "");
  const [uploadedPdf, setUploadedPdf] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [imgLoading, setImgLoading] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const currentImgRef = useRef<HTMLImageElement | null>(null);
  const drawingRef = useRef<{ active: boolean; points: { x: number; y: number }[] }>({ active: false, points: [] });

  const currentPagePath = imagePages[pageIdx] ?? null;

  // Redraw canvas whenever page image or annotations change
  const redraw = (extraPoints?: { x: number; y: number }[]) => {
    const canvas = canvasRef.current;
    const img = currentImgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const list = annotations[pageIdx] ?? [];
    drawAnnotations(ctx, canvas.width, canvas.height, list);
    if (extraPoints && extraPoints.length >= 2) {
      drawAnnotations(ctx, canvas.width, canvas.height, [{ kind: "pen", color: "#dc2626", width: penWidth, points: extraPoints }]);
    }
  };

  useEffect(() => {
    if (mode !== "annotate" || !currentPagePath) return;
    let cancelled = false;
    setImgLoading(true);
    const url = `/api/files/answer-sheets?path=${encodeURIComponent(currentPagePath)}`;
    loadImage(url)
      .then((img) => {
        if (cancelled) return;
        currentImgRef.current = img;
        const canvas = canvasRef.current;
        if (canvas) {
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          redraw();
        }
      })
      .catch(() => {
        if (!cancelled) toast.error(t("loadError"));
      })
      .finally(() => {
        if (!cancelled) setImgLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, currentPagePath]);

  useEffect(() => {
    redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annotations, pageIdx]);

  function getNormPoint(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormPoint(e);
    if (tool === "pen") {
      drawingRef.current = { active: true, points: [pt] };
      return;
    }
    const nextAction: AnnotationAction =
      tool === "tick"
        ? { kind: "tick", x: pt.x, y: pt.y, size: 42 }
        : tool === "cross"
        ? { kind: "cross", x: pt.x, y: pt.y, size: 38 }
        : { kind: "text", x: pt.x, y: pt.y, text: stampText.trim() || "✓", color: "#dc2626", size: 36 };
    setAnnotations((prev) => ({ ...prev, [pageIdx]: [...(prev[pageIdx] ?? []), nextAction] }));
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current.active || tool !== "pen") return;
    const pt = getNormPoint(e);
    drawingRef.current.points.push(pt);
    redraw(drawingRef.current.points);
  }

  function handlePointerUp() {
    if (!drawingRef.current.active) return;
    const pts = drawingRef.current.points;
    drawingRef.current = { active: false, points: [] };
    if (pts.length >= 2) {
      setAnnotations((prev) => ({
        ...prev,
        [pageIdx]: [...(prev[pageIdx] ?? []), { kind: "pen", color: "#dc2626", width: penWidth, points: pts }],
      }));
    }
  }

  function undoPage() {
    setAnnotations((prev) => {
      const list = prev[pageIdx] ?? [];
      if (!list.length) return prev;
      return { ...prev, [pageIdx]: list.slice(0, -1) };
    });
  }

  function clearPage() {
    setAnnotations((prev) => ({ ...prev, [pageIdx]: [] }));
  }

  async function buildAnnotatedPdfBlob(): Promise<Blob> {
    const pdf = await PDFDocument.create();
    for (let i = 0; i < submission.page_paths.length; i++) {
      const path = submission.page_paths[i]!;
      const url = `/api/files/answer-sheets?path=${encodeURIComponent(path)}`;
      if (path.toLowerCase().endsWith(".pdf")) {
        const res = await fetch(url);
        const srcBytes = await res.arrayBuffer();
        const srcPdf = await PDFDocument.load(srcBytes);
        const copied = await pdf.copyPages(srcPdf, srcPdf.getPageIndices());
        copied.forEach((p) => pdf.addPage(p));
        continue;
      }
      const img = await loadImage(url);
      const off = document.createElement("canvas");
      off.width = img.naturalWidth;
      off.height = img.naturalHeight;
      const ctx = off.getContext("2d")!;
      ctx.drawImage(img, 0, 0, off.width, off.height);
      const imgIndex = imagePages.indexOf(path);
      const pageActs = imgIndex >= 0 ? annotations[imgIndex] ?? [] : [];
      if (pageActs.length) {
        drawAnnotations(ctx, off.width, off.height, pageActs);
      }
      const jpegBlob = await new Promise<Blob>((resolve, reject) =>
        off.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))), "image/jpeg", 0.85)
      );
      const jpegBytes = await jpegBlob.arrayBuffer();
      const embedded = await pdf.embedJpg(jpegBytes);
      const page = pdf.addPage([embedded.width, embedded.height]);
      page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
    }
    const bytes = await pdf.save();
    return new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
  }

  async function handleSaveGrade() {
    const n = Number(marks);
    if (marks === "" || !Number.isFinite(n) || n < 0 || n > totalMarks) {
      toast.error(t("marksRange", { total: totalMarks }));
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      fd.set("submissionId", submission.id);
      fd.set("marks", String(n));
      fd.set("feedback", feedback.trim());

      if (mode === "annotate" && submission.page_paths.length > 0) {
        const pdfBlob = await buildAnnotatedPdfBlob();
        fd.set("markedPdf", new File([pdfBlob], `marked-${submission.id}.pdf`, { type: "application/pdf" }));
      } else if (mode === "upload" && uploadedPdf) {
        fd.set("markedPdf", uploadedPdf);
      }

      const res = await fetch(`/api/papers/${paperId}/grade`, {
        method: "POST",
        body: fd,
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(j.error || t("saveError"));
        return;
      }
      toast.success(t("saved", { n, total: totalMarks }));
      router.refresh();
      onClose();
    } catch (e: any) {
      toast.error(t("pdfError"));
    } finally {
      setSaving(false);
    }
  }

  const parsedMarks = Number(marks);
  const validMarks = marks !== "" && Number.isFinite(parsedMarks) && parsedMarks >= 0 && parsedMarks <= totalMarks;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background/95 backdrop-blur-sm">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-card px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate font-display text-base font-bold">
              {submission.student?.full_name ?? t("student")} · <span className="font-mono text-sm font-normal text-muted-foreground">{submission.student?.student_id ?? "—"}</span>
            </h3>
            {submission.extended_at && (
              <Badge variant="warning">
                <AlertTriangle className="mr-1 h-3 w-3" /> {t("extended", { n: submission.extension_minutes })}
              </Badge>
            )}
          </div>
          <p className="truncate text-xs text-muted-foreground">{paperTitle} · {t("studio")}</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border bg-muted/50 p-1">
            <button
              type="button"
              onClick={() => setMode("annotate")}
              disabled={imagePages.length === 0}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                mode === "annotate" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground disabled:opacity-40"
              )}
            >
              <PenTool className="h-3.5 w-3.5" /> {t("annotate")}
            </button>
            <button
              type="button"
              onClick={() => setMode("upload")}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                mode === "upload" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <FileUp className="h-3.5 w-3.5" /> {t("pdfMode")}
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
            aria-label={t("close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 overflow-auto bg-muted/30 p-4">
        {mode === "annotate" ? (
          <div className="mx-auto flex max-w-5xl flex-col gap-3">
            {/* Annotation Toolbar */}
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border bg-card p-2.5 shadow-sm">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTool("pen")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                    tool === "pen" ? "border-destructive bg-destructive/10 text-destructive" : "hover:bg-muted"
                  )}
                >
                  <PenTool className="h-3.5 w-3.5" /> {t("pen")}
                </button>
                <button
                  type="button"
                  onClick={() => setTool("tick")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                    tool === "tick" ? "border-success bg-success/15 text-success-soft-foreground" : "hover:bg-muted"
                  )}
                >
                  <Check className="h-3.5 w-3.5" /> {t("tick")}
                </button>
                <button
                  type="button"
                  onClick={() => setTool("cross")}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                    tool === "cross" ? "border-destructive bg-destructive/10 text-destructive" : "hover:bg-muted"
                  )}
                >
                  <X className="h-3.5 w-3.5" /> {t("cross")}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setTool("text")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition",
                      tool === "text" ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted"
                    )}
                  >
                    <Type className="h-3.5 w-3.5" /> {t("stamp")}
                  </button>
                  {tool === "text" && (
                    <Input
                      value={stampText}
                      onChange={(e) => setStampText(e.target.value)}
                      className="h-8 w-20 text-xs font-bold"
                      placeholder="+5"
                      maxLength={16}
                    />
                  )}
                </div>
                {tool === "pen" && (
                  <select
                    value={penWidth}
                    onChange={(e) => setPenWidth(Number(e.target.value))}
                    className="h-8 rounded-xl border bg-background px-2 text-xs"
                    aria-label={t("thickness")}
                  >
                    <option value={3}>{t("thin")}</option>
                    <option value={5}>{t("medium")}</option>
                    <option value={8}>{t("thick")}</option>
                  </select>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button type="button" onClick={undoPage} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  <RotateCcw className="h-3.5 w-3.5" /> {t("undo")}
                </button>
                <button type="button" onClick={clearPage} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                  <Eraser className="h-3.5 w-3.5" /> {t("clear")}
                </button>
                <div className="ml-2 flex items-center gap-1 rounded-xl border bg-muted/40 px-1.5 py-1">
                  <button
                    type="button"
                    disabled={pageIdx === 0}
                    onClick={() => setPageIdx((i) => Math.max(0, i - 1))}
                    className="grid h-7 w-7 place-items-center rounded-lg hover:bg-background disabled:opacity-35"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-2 text-xs font-semibold">
                    {t("page", { n: pageIdx + 1, total: imagePages.length })}
                  </span>
                  <button
                    type="button"
                    disabled={pageIdx >= imagePages.length - 1}
                    onClick={() => setPageIdx((i) => Math.min(imagePages.length - 1, i + 1))}
                    className="grid h-7 w-7 place-items-center rounded-lg hover:bg-background disabled:opacity-35"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Canvas Stage */}
            <div className="relative flex justify-center rounded-2xl border bg-neutral-900/5 p-3">
              {imgLoading && (
                <div className="absolute inset-0 z-10 grid place-items-center bg-background/60">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              )}
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="max-h-[68vh] w-auto max-w-full cursor-crosshair touch-none rounded-lg bg-white shadow-md"
              />
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-xl space-y-4 py-6">
            <Card>
              <CardContent className="space-y-4 p-5 sm:p-5 sm:pt-5">
                <div className="flex items-start gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">1</span>
                  <div className="flex-1">
                    <p className="font-semibold">{t("download")}</p>
                    <p className="text-xs text-muted-foreground">
                      {t("downloadHelp")}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {submission.merged_pdf_path ? (
                        <a
                          href={`/api/files/answer-sheets?path=${encodeURIComponent(submission.merged_pdf_path)}&download=1`}
                          target="_blank"
                          rel="noreferrer"
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          <Download className="h-4 w-4" /> {t("download")}
                        </a>
                      ) : (
                        <div className="space-y-2">
                          <p className="text-xs text-muted-foreground">{t("noMerged")}</p>
                          <div className="flex flex-wrap gap-2">
                            {submission.page_paths.map((path, index) => (
                              <a key={path} href={"/api/files/answer-sheets?download=1&path=" + encodeURIComponent(path)} className={buttonVariants({ variant: "outline", size: "sm" })}>
                                <Download className="h-4 w-4" /> {t("page", { n: index + 1, total: submission.page_paths.length })}
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="border-t pt-4">
                  <div className="flex items-start gap-3">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">2</span>
                    <div className="flex-1 space-y-2">
                      <p className="font-semibold">{t("upload")}</p>
                      <p className="text-xs text-muted-foreground">
                        {t("uploadHelp")}
                      </p>
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed p-4 text-sm transition hover:border-primary/60 hover:bg-primary/5">
                        {uploadedPdf ? (
                          <CheckCircle2 className="h-5 w-5 text-success-soft-foreground" />
                        ) : (
                          <FileText className="h-5 w-5 text-muted-foreground" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">
                            {uploadedPdf ? uploadedPdf.name : t(submission.marked_pdf_path ? "replacePDF" : "choosePDF")}
                          </span>
                          <span className="block text-xs text-muted-foreground">{t("fileLimit")}</span>
                        </span>
                        <input
                          type="file"
                          accept="application/pdf"
                          onChange={(e) => setUploadedPdf(e.target.files?.[0] ?? null)}
                          className="sr-only"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Bottom Grading Bar */}
      <div className="border-t bg-card px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
          <div className="relative">
            <Input
              type="number"
              min={0}
              max={totalMarks}
              step="0.5"
              value={marks}
              onChange={(e) => setMarks(e.target.value)}
              placeholder={t("marks")}
              className="h-11 w-36 pr-14 text-right text-base font-bold"
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
              /{totalMarks}
            </span>
          </div>
          {validMarks && (
            <Badge variant="info" className="h-9 px-3 text-sm font-bold">
              {pct(parsedMarks, totalMarks)}%
            </Badge>
          )}
          <Input
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder={t("feedback")}
            maxLength={500}
            className="h-11 min-w-[200px] flex-1"
          />
          <button
            type="button"
            disabled={saving || !validMarks}
            onClick={handleSaveGrade}
            className={buttonVariants({ size: "lg" })}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}
            {t(mode === "annotate" ? "saveAnnotations" : "save")}
          </button>
        </div>
      </div>
    </div>
  );
}
