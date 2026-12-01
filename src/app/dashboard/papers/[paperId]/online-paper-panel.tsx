"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FileText,
  Globe,
  ImagePlus,
  Loader2,
  Lock,
  Send,
  Timer,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { Badge, Card, CardContent, Input, buttonVariants } from "@/components/ui";
import { createClient } from "@/lib/db/client";
import type { Paper, PaperSubmission } from "@/lib/papers";
import { cn, formatDateTime } from "@/lib/utils";

function formatCountdown(ms: number): string {
  if (ms <= 0) return "00:00:00";
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const hms = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return d > 0 ? `${d}d ${hms}` : hms;
}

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

export function OnlinePaperPanel({
  paper,
  userId,
  initialSubmission,
  hasPhysicalMark,
  isEnrolled,
  markedPdfPath,
}: {
  paper: Paper;
  userId: string;
  initialSubmission: PaperSubmission | null;
  hasPhysicalMark: boolean;
  isEnrolled: boolean;
  markedPdfPath: string | null;
}) {
  const router = useRouter();
  const [sub, setSub] = useState<PaperSubmission | null>(initialSubmission);
  const [pages, setPages] = useState<string[]>(initialSubmission?.page_paths ?? []);
  const [now, setNow] = useState(() => Date.now());
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [extending, setExtending] = useState(false);
  const [showExtendBox, setShowExtendBox] = useState(false);
  const [extendReason, setExtendReason] = useState("");
  const [starting, setStarting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const unlockIso = paper.online_opens_at ?? paper.physical_ends_at ?? null;
  const unlockMs = useMemo(() => (unlockIso ? new Date(unlockIso).getTime() : null), [unlockIso]);
  const baseCloseMs = useMemo(() => (paper.online_closes_at ? new Date(paper.online_closes_at).getTime() : null), [paper.online_closes_at]);
  const grantMins = Number(paper.extension_minutes ?? 20);
  const appliedExtMins = sub?.extension_minutes ?? 0;
  const effectiveCloseMs = baseCloseMs ? baseCloseMs + appliedExtMins * 60_000 : null;

  const isLocked = unlockMs !== null && now < unlockMs;
  const isClosed = effectiveCloseMs !== null && now > effectiveCloseMs + 120_000;
  const canRequestExtension =
    grantMins > 0 &&
    !sub?.extended_at &&
    sub?.status !== "graded" &&
    !isLocked &&
    (baseCloseMs === null || now <= baseCloseMs + grantMins * 60_000);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Refresh page when lock timer hits zero so server-rendered links refresh cleanly
  const wasLockedRef = useRef(isLocked);
  useEffect(() => {
    if (wasLockedRef.current && !isLocked) {
      wasLockedRef.current = false;
      router.refresh();
    }
  }, [isLocked, router]);

  const effectiveMarkedPdf = markedPdfPath ?? sub?.marked_pdf_path ?? null;

  if (hasPhysicalMark) {
    return (
      <Card className="border-success/30 bg-success/5">
        <CardContent className="flex items-center gap-3 p-4 sm:p-4 sm:pt-4">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-success-soft-foreground" />
          <div className="text-sm">
            <p className="font-semibold">Physical Hall Paper Completed</p>
            <p className="text-muted-foreground">You already have a Physical Hall mark for this paper, so online submission is disabled.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (sub?.status === "graded") {
    return (
      <Card className="overflow-hidden border-primary/30">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-primary-foreground">
              <FileCheck2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-base font-bold">Your Online Paper Has Been Marked</h2>
                <Badge variant="info">Online Category</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Score: <span className="font-semibold text-foreground">{sub.marks}/{paper.total_marks}</span>
                {sub.graded_at ? ` · Marked ${formatDateTime(sub.graded_at)}` : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {effectiveMarkedPdf && (
              <a
                href={`/api/files/answer-sheets?path=${encodeURIComponent(effectiveMarkedPdf)}&download=1`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ size: "sm" })}
              >
                <Download className="h-4 w-4" /> Download Marked PDF
              </a>
            )}
            {paper.answers_path && (
              <a
                href={`/api/files/papers?path=${encodeURIComponent(paper.answers_path)}&download=1`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "secondary", size: "sm" })}
              >
                <FileText className="h-4 w-4" /> Marksheet / Answers
              </a>
            )}
            {sub.merged_pdf_path && (
              <a
                href={`/api/files/answer-sheets?path=${encodeURIComponent(sub.merged_pdf_path)}`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <FileText className="h-4 w-4" /> My Submitted PDF
              </a>
            )}
          </div>
        </div>
        {sub.feedback && (
          <CardContent className="p-4 text-sm sm:p-4 sm:pt-4">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Teacher Feedback</span>
            <p className="mt-1 whitespace-pre-wrap text-foreground">{sub.feedback}</p>
          </CardContent>
        )}
      </Card>
    );
  }

  if (!isEnrolled) {
    return (
      <Card className="border-warning/40 bg-warning/5">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-5 sm:pt-5">
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-warning-soft-foreground" />
            <div>
              <h2 className="font-display text-base font-bold">Online Paper Class Enrollment Required</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Enroll in this Paper Class to download the timed paper, upload your answer pages, and receive a marked PDF.
              </p>
            </div>
          </div>
          <Link href="/dashboard/classes" className={buttonVariants({ size: "sm" })}>
            Browse Classes
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (isLocked && unlockMs) {
    return (
      <Card className="overflow-hidden border-info/30">
        <CardContent className="flex flex-col items-center gap-4 p-5 text-center sm:flex-row sm:justify-between sm:p-6 sm:pt-6 sm:text-left">
          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-info/15 text-info">
              <Lock className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <h2 className="font-display text-lg font-bold">Physical Hall Session in Progress</h2>
                <Badge variant="info">Online Locked</Badge>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Online students can download and sit this paper once the physical paper class finishes at{" "}
                <span className="font-semibold text-foreground">{formatDateTime(unlockIso)}</span>.
              </p>
              {paper.online_closes_at && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Online upload closes at {formatDateTime(paper.online_closes_at)} ({paper.duration_minutes ?? 150} min window)
                </p>
              )}
            </div>
          </div>
          <div className="shrink-0 rounded-2xl border bg-muted/50 px-5 py-3 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Unlocks In</p>
            <p className="mt-0.5 font-mono text-2xl font-bold text-primary">{formatCountdown(unlockMs - now)}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  async function handleDownloadPaper() {
    if (!paper.paper_path) {
      toast.error("Paper file is not attached yet.");
      return;
    }
    setStarting(true);
    try {
      const res = await fetch(`/api/papers/${paper.id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(j.error || "Could not start paper.");
        return;
      }
      if (j.submission) setSub(j.submission);
      window.open(`/api/files/papers?path=${encodeURIComponent(paper.paper_path)}&download=1`, "_blank", "noopener,noreferrer");
    } finally {
      setStarting(false);
    }
  }

  async function handleFilesSelected(files: FileList | null) {
    if (!files?.length) return;
    const list = Array.from(files);
    if (pages.length + list.length > 35) {
      toast.error("Maximum 35 pages allowed per paper.");
      return;
    }
    setUploading(true);
    const db = createClient();
    const added: string[] = [];
    try {
      for (let i = 0; i < list.length; i++) {
        const raw = list[i]!;
        setUploadProgress(`Uploading page ${i + 1} of ${list.length}...`);
        const isPdf = raw.type === "application/pdf" || raw.name.toLowerCase().endsWith(".pdf");
        const prepared = isPdf ? raw : await compressPhotoToJpeg(raw);
        const ext = isPdf ? "pdf" : "jpg";
        const path = `${userId}/${paper.id}/page-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}.${ext}`;
        const { error } = await db.storage
          .from("answer-sheets")
          .upload(path, prepared, { contentType: isPdf ? "application/pdf" : "image/jpeg", upsert: false });
        if (error) {
          toast.error(`Page ${i + 1} failed: ${error.message}`);
          break;
        }
        added.push(path);
      }
      if (added.length) {
        setPages((prev) => [...prev, ...added]);
        toast.success(`Added ${added.length} page${added.length > 1 ? "s" : ""}. Check the page order before submitting.`);
      }
    } finally {
      setUploading(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function movePage(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item!);
      return next;
    });
  }

  function removePage(index: number) {
    setPages((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleRequestExtension() {
    setExtending(true);
    try {
      const res = await fetch(`/api/papers/${paper.id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "extend", reason: extendReason.trim() }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(j.error || "Could not grant extension.");
        return;
      }
      setSub(j.submission);
      setShowExtendBox(false);
      toast.success(`+${grantMins} minutes granted immediately! Finish uploading your pages now.`);
      router.refresh();
    } finally {
      setExtending(false);
    }
  }

  async function handleSubmitPaper() {
    if (!pages.length) {
      toast.error("Please upload at least one answer sheet page first.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/papers/${paper.id}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit", pagePaths: pages }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(j.error || "Submission failed.");
        return;
      }
      setSub(j.submission);
      toast.success("Answer sheets submitted & merged into PDF! You will be notified once marked.");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  const timeLeftMs = effectiveCloseMs ? Math.max(0, effectiveCloseMs - now) : null;
  const lowTime = timeLeftMs !== null && timeLeftMs > 0 && timeLeftMs <= 20 * 60_000;

  return (
    <Card className="overflow-hidden border-primary/25">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b bg-gradient-to-r from-primary/10 via-accent/30 to-transparent p-5">
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold">Online Paper Submission</h2>
              {sub?.status === "submitted" && <Badge variant="success">Submitted · Awaiting Marking</Badge>}
              {sub?.extended_at && <Badge variant="warning">+{sub.extension_minutes}m Extension Active</Badge>}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Download the paper, write your answers, snap clear photos in page order, and submit. Marks count in the{" "}
              <span className="font-semibold text-foreground">Online Leaderboard</span>.
            </p>
          </div>
        </div>

        {effectiveCloseMs && (
          <div
            className={cn(
              "rounded-2xl border px-4 py-2.5 text-center",
              isClosed
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : lowTime
                ? "border-warning/50 bg-warning/15 text-warning-soft-foreground"
                : "bg-card"
            )}
          >
            <p className="flex items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider opacity-80">
              <Timer className="h-3 w-3" /> {isClosed ? "Window Closed" : "Time Remaining"}
            </p>
            <p className="font-mono text-xl font-bold">{isClosed ? "00:00:00" : formatCountdown(timeLeftMs ?? 0)}</p>
            <p className="text-[10px] opacity-75">Closes {formatDateTime(new Date(effectiveCloseMs).toISOString())}</p>
          </div>
        )}
      </div>

      <CardContent className="space-y-5 p-5 sm:p-5 sm:pt-5">
        {/* Submitted status banner */}
        {sub?.status === "submitted" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-success/30 bg-success/10 p-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-success-soft-foreground" />
              <div className="text-sm">
                <p className="font-semibold text-foreground">Answer Sheets Submitted ({sub.page_paths.length} pages)</p>
                <p className="text-xs text-muted-foreground">
                  Submitted {formatDateTime(sub.submitted_at)}. Waiting for teacher marking. You will get a notification once your marked PDF is ready.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {paper.answers_path && (
                <a
                  href={`/api/files/papers?path=${encodeURIComponent(paper.answers_path)}&download=1`}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ size: "sm" })}
                >
                  <Download className="h-4 w-4" /> View Marksheet
                </a>
              )}
              {sub.merged_pdf_path && (
                <a
                  href={`/api/files/answer-sheets?path=${encodeURIComponent(sub.merged_pdf_path)}`}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <FileText className="h-4 w-4" /> My Submitted PDF
                </a>
              )}
            </div>
          </div>
        )}

        {/* Step 1: Download Paper */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-muted/30 p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">1</span>
            <div>
              <p className="text-sm font-semibold">Download Question Paper</p>
              <p className="text-xs text-muted-foreground">
                {paper.paper_path ? "Click to open and download the paper PDF." : "Paper PDF has not been uploaded by the admin yet."}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={!paper.paper_path || starting}
            onClick={handleDownloadPaper}
            className={buttonVariants({ variant: "default", size: "sm" })}
          >
            {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Download Paper PDF
          </button>
        </div>

        {/* Step 2: Upload & Order Pages */}
        <div className="space-y-3 rounded-2xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/15 text-xs font-bold text-primary">2</span>
              <div>
                <p className="text-sm font-semibold">Upload & Arrange Answer Sheet Pages</p>
                <p className="text-xs text-muted-foreground">
                  Add clear photos of each page (or a PDF). Use the arrows to arrange them in Page 1, 2, 3 order so we can merge them into one PDF.
                </p>
              </div>
            </div>
            {!isClosed && (
              <label
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "cursor-pointer",
                  uploading && "pointer-events-none opacity-60"
                )}
              >
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
                {uploading ? uploadProgress ?? "Uploading..." : "Add Pages"}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,application/pdf"
                  disabled={uploading || isClosed}
                  onChange={(e) => handleFilesSelected(e.target.files)}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {pages.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {pages.map((p, idx) => {
                const isPdf = p.toLowerCase().endsWith(".pdf");
                const src = `/api/files/answer-sheets?path=${encodeURIComponent(p)}`;
                return (
                  <div key={`${p}-${idx}`} className="flex items-center gap-3 rounded-xl border bg-muted/20 p-2.5">
                    <a
                      href={src}
                      target="_blank"
                      rel="noreferrer"
                      className="relative grid h-16 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border bg-background"
                    >
                      {isPdf ? (
                        <FileText className="h-6 w-6 text-primary" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={src} alt={`Page ${idx + 1}`} className="h-full w-full object-cover" />
                      )}
                      <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        P{idx + 1}
                      </span>
                    </a>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold">Page {idx + 1}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{isPdf ? "PDF file" : "Compressed photo"}</p>
                      {!isClosed && (
                        <div className="mt-1.5 flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => movePage(idx, -1)}
                            disabled={idx === 0}
                            title="Move earlier"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border bg-background text-muted-foreground transition hover:text-foreground disabled:opacity-35"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => movePage(idx, 1)}
                            disabled={idx === pages.length - 1}
                            title="Move later"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border bg-background text-muted-foreground transition hover:text-foreground disabled:opacity-35"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removePage(idx)}
                            title="Remove page"
                            className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-lg border border-destructive/20 bg-destructive/5 text-destructive transition hover:bg-destructive/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <label
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition hover:border-primary/50 hover:bg-primary/5",
                (uploading || isClosed) && "pointer-events-none opacity-50"
              )}
            >
              <Upload className="h-6 w-6 text-muted-foreground" />
              <p className="text-sm font-medium">{isClosed ? "Submission window has closed" : "Click to select photos of your answer pages"}</p>
              <p className="text-xs text-muted-foreground">Select multiple photos at once and reorder them right here.</p>
              <input
                type="file"
                multiple
                accept="image/*,application/pdf"
                disabled={uploading || isClosed}
                onChange={(e) => handleFilesSelected(e.target.files)}
                className="sr-only"
              />
            </label>
          )}
        </div>

        {/* Late +20 min Instant Self-Extension */}
        {canRequestExtension && (
          <div className="rounded-2xl border border-warning/40 bg-warning/10 p-4">
            {!showExtendBox ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-sm">
                  <Clock className="h-4 w-4 shrink-0 text-warning-soft-foreground" />
                  <span>
                    <strong className="font-semibold">Need extra time to take photos &amp; upload?</strong>{" "}
                    <span className="text-muted-foreground">You get one instant +{grantMins} min grace extension (flagged for your teacher).</span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowExtendBox(true)}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Request +{grantMins} min
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <AlertTriangle className="h-4 w-4 text-warning-soft-foreground" />
                  Request Instant +{grantMins} Min Upload Grace
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    value={extendReason}
                    onChange={(e) => setExtendReason(e.target.value)}
                    placeholder="Short reason (e.g. slow connection / scanning 10 pages)"
                    maxLength={200}
                    className="h-10 bg-background"
                  />
                  <div className="flex shrink-0 gap-2">
                    <button
                      type="button"
                      disabled={extending}
                      onClick={handleRequestExtension}
                      className={buttonVariants({ size: "sm" })}
                    >
                      {extending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clock className="h-4 w-4" />}
                      Grant +{grantMins} min Now
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowExtendBox(false)}
                      className={buttonVariants({ variant: "ghost", size: "sm" })}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 3: Submit Button */}
        {!isClosed && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <p className="text-xs text-muted-foreground">
              {pages.length > 0
                ? `${pages.length} page${pages.length > 1 ? "s" : ""} ready to merge into one PDF in order P1 → P${pages.length}. Marksheet unlocks right after submitting!`
                : "Upload your pages above to submit. The Marksheet unlocks immediately after you upload your paper."}
            </p>
            <button
              type="button"
              disabled={!pages.length || uploading || submitting}
              onClick={handleSubmitPaper}
              className={buttonVariants({ size: "lg" })}
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              {sub?.status === "submitted" ? `Update Submission (${pages.length} pages)` : `Submit Paper (${pages.length} pages)`}
            </button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
