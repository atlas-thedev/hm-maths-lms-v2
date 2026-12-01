"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  BookMarked, CheckCircle2, ChevronRight, Download, ExternalLink, Eye, EyeOff,
  FileText, Pencil, PlayCircle, Plus, Search, SlidersHorizontal, Trash2, X,
} from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { FileUpload } from "@/components/file-upload";
import {
  Badge, Button, Card, CardContent, CardHeader, EmptyState,
  Field, IconTile, Input, Select, SubmitButton, Textarea,
} from "@/components/ui";
import type { PublicPaper, PublicPaperCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";
import { savePublicPaperAction, updatePublicPaperAction } from "../actions";

const CATEGORIES: PublicPaperCategory[] = ["past_paper", "model_paper", "school_term", "provincial_term"];
const YEARS = Array.from({ length: 18 }, (_, i) => 2027 - i);

const SOURCE_SUGGESTIONS = [
  "Department of Examinations",
  "HM Maths (Hasitha Madusanka)",
  "Royal College, Colombo",
  "Visakha Vidyalaya, Colombo",
  "Ananda College, Colombo",
  "Nalanda College, Colombo",
  "Devi Balika Vidyalaya, Colombo",
  "Musaeus College, Colombo",
  "Richmond College, Galle",
  "Mahinda College, Galle",
  "Trinity College, Kandy",
  "Dharmaraja College, Kandy",
  "Western Province",
  "Southern Province",
  "Central Province",
  "North Western Province",
  "Sabaragamuwa Province",
];

function fmtBytes(n: number | null) {
  if (!n || n <= 0) return null;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function PaperForm({ paper, onDone }: { paper?: PublicPaper; onDone?: () => void }) {
  const t = useT("admin.pastPapers");
  const [cat, setCat] = useState<PublicPaperCategory>(paper?.category ?? "past_paper");
  const [year, setYear] = useState(paper?.year ?? 2025);
  const [resetKey, setResetKey] = useState(0);

  const isTerm = cat === "school_term" || cat === "provincial_term";
  const prefix = `${cat}/${year}`;

  return (
    <ActionForm
      key={paper ? paper.id : `new-${resetKey}`}
      action={savePublicPaperAction}
      resetOnSuccess={!paper}
      onSuccess={() => {
        if (!paper) setResetKey((k) => k + 1);
        onDone?.();
      }}
      className="space-y-4"
    >
      {paper && <input type="hidden" name="id" value={paper.id} />}

      {/* Category segmented pills */}
      <div className="space-y-1.5">
        <p className="text-sm font-medium leading-none">{t("category")}</p>
        <div className="grid grid-cols-2 gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCat(c)}
              className={cn(
                "rounded-xl border px-3 py-2 text-xs font-semibold transition",
                cat === c
                  ? "border-transparent bg-primary text-primary-foreground shadow-sm"
                  : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground dark:border-white/10",
              )}
            >
              {t(`categories.${c}`)}
            </button>
          ))}
        </div>
        <input type="hidden" name="category" value={cat} />
      </div>

      <Field label={t("paperTitle")} htmlFor={`pp-title-${paper?.id ?? "new"}`}>
        <Input
          id={`pp-title-${paper?.id ?? "new"}`}
          name="title"
          defaultValue={paper?.title ?? ""}
          placeholder={t("titlePh")}
          maxLength={200}
          required
        />
      </Field>

      <div className="grid grid-cols-3 gap-2.5">
        <Field label={t("year")} htmlFor={`pp-year-${paper?.id ?? "new"}`}>
          <Select id={`pp-year-${paper?.id ?? "new"}`} name="year" value={String(year)} onChange={(e) => setYear(Number(e.target.value))}>
            {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </Field>
        <Field label={t("medium")} htmlFor={`pp-med-${paper?.id ?? "new"}`}>
          <Select id={`pp-med-${paper?.id ?? "new"}`} name="medium" defaultValue={paper?.medium ?? "si"}>
            <option value="si">{t("mediums.si")}</option>
            <option value="en">{t("mediums.en")}</option>
            <option value="ta">{t("mediums.ta")}</option>
          </Select>
        </Field>
        <Field label={t("part")} htmlFor={`pp-part-${paper?.id ?? "new"}`}>
          <Select id={`pp-part-${paper?.id ?? "new"}`} name="paper_part" defaultValue={paper?.paper_part ?? "full"}>
            <option value="full">{t("parts.full")}</option>
            <option value="paper_1">{t("parts.paper_1")}</option>
            <option value="paper_2">{t("parts.paper_2")}</option>
            <option value="other">{t("parts.other")}</option>
          </Select>
        </Field>
      </div>

      {isTerm && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("grade")} htmlFor={`pp-grade-${paper?.id ?? "new"}`}>
            <Select id={`pp-grade-${paper?.id ?? "new"}`} name="grade" defaultValue={paper?.grade ?? "13"}>
              <option value="12">{t("grades.12")}</option>
              <option value="13">{t("grades.13")}</option>
              <option value="al">{t("grades.al")}</option>
            </Select>
          </Field>
          <Field label={t("term")} htmlFor={`pp-term-${paper?.id ?? "new"}`}>
            <Select id={`pp-term-${paper?.id ?? "new"}`} name="term" defaultValue={paper?.term ? String(paper.term) : "3"}>
              <option value="1">{t("terms.1")}</option>
              <option value="2">{t("terms.2")}</option>
              <option value="3">{t("terms.3")}</option>
            </Select>
          </Field>
        </div>
      )}

      <Field label={t("source")} htmlFor={`pp-src-${paper?.id ?? "new"}`} hint={t("sourceHint")}>
        <Input
          id={`pp-src-${paper?.id ?? "new"}`}
          name="source_name"
          list="pp-sources-list"
          defaultValue={paper?.source_name ?? (cat === "past_paper" ? "Department of Examinations" : cat === "model_paper" ? "HM Maths (Hasitha Madusanka)" : "")}
          placeholder={t("sourcePh")}
          maxLength={120}
        />
        <datalist id="pp-sources-list">
          {SOURCE_SUGGESTIONS.map((s) => <option key={s} value={s} />)}
        </datalist>
      </Field>

      {/* Direct PDF uploads */}
      <Field label={t("paperPdf")}>
        <FileUpload
          bucket="public-papers"
          prefix={prefix}
          name="paper_pdf_url"
          publicUrl
          accept="application/pdf"
          maxMB={25}
          required
          defaultValue={paper?.paper_pdf_url}
          label={t("uploadPaperPdf")}
        />
      </Field>

      <Field label={t("markingPdf")}>
        <FileUpload
          bucket="public-papers"
          prefix={`${prefix}/marking`}
          name="marking_pdf_url"
          publicUrl
          accept="application/pdf"
          maxMB={25}
          defaultValue={paper?.marking_pdf_url}
          label={t("uploadMarkingPdf")}
        />
      </Field>

      {/* Extras: YouTube discussion & notes */}
      <details className="group rounded-xl border border-border/80 bg-muted/25 dark:border-white/10" open={Boolean(paper?.discussion_youtube_url || paper?.description)}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
          <span className="flex items-center gap-1.5"><SlidersHorizontal className="h-3.5 w-3.5" /> {t("extras")}</span>
          <ChevronRight className="h-3.5 w-3.5 transition group-open:rotate-90" />
        </summary>
        <div className="space-y-3 border-t border-border/70 p-3 dark:border-white/10">
          <Field label={t("youtube")} htmlFor={`pp-yt-${paper?.id ?? "new"}`}>
            <Input
              id={`pp-yt-${paper?.id ?? "new"}`}
              name="discussion_youtube_url"
              defaultValue={paper?.discussion_youtube_url ?? ""}
              placeholder="https://youtu.be/…"
              maxLength={300}
            />
          </Field>
          <Field label={t("description")} htmlFor={`pp-desc-${paper?.id ?? "new"}`}>
            <Textarea
              id={`pp-desc-${paper?.id ?? "new"}`}
              name="description"
              defaultValue={paper?.description ?? ""}
              placeholder={t("descPh")}
              maxLength={2000}
              className="min-h-[65px]"
            />
          </Field>
        </div>
      </details>

      {paper && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_published" defaultChecked={paper.is_published} className="h-4 w-4 accent-primary" />
          {t("publishedLabel")}
        </label>
      )}

      <SubmitButton pendingText={t("saving")} className="w-full">
        {paper ? t("save") : <><Plus className="h-4 w-4" /> {t("upload")}</>}
      </SubmitButton>
    </ActionForm>
  );
}

export function PublicPapersPanel({ papers }: { papers: PublicPaper[] }) {
  const t = useT("admin.pastPapers");
  const [filterCat, setFilterCat] = useState<"all" | PublicPaperCategory>("all");
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return papers.filter((p) => {
      if (filterCat !== "all" && p.category !== filterCat) return false;
      if (!q) return true;
      return `${p.title} ${p.source_name ?? ""} ${p.year}`.toLowerCase().includes(q);
    });
  }, [papers, filterCat, query]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[430px_1fr]">
      {/* Left: sticky upload card */}
      <Card className="lg:sticky lg:top-6 lg:self-start">
        <CardHeader icon={BookMarked} title={t("uploadTitle")} description={t("uploadHint")} />
        <CardContent>
          <PaperForm />
        </CardContent>
      </Card>

      {/* Right: searchable list of uploaded papers */}
      <div className="space-y-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {(["all", ...CATEGORIES] as const).map((c) => {
              const count = c === "all" ? papers.length : papers.filter((p) => p.category === c).length;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setFilterCat(c)}
                  className={cn(
                    "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition",
                    filterCat === c
                      ? "border-transparent bg-primary text-primary-foreground shadow-sm"
                      : "border-border bg-card text-muted-foreground hover:text-foreground dark:border-white/10",
                  )}
                >
                  {c === "all" ? t("all") : t(`categories.${c}`)}
                  <span className={cn("rounded-full px-1.5 text-[10px] font-bold tabular-nums", filterCat === c ? "bg-white/25" : "bg-muted")}>{count}</span>
                </button>
              );
            })}
          </div>
          <div className="relative sm:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchPh")}
              className="h-9 pl-8 text-xs"
            />
          </div>
        </div>

        {filtered.length ? (
          <div className="space-y-3">
            {filtered.map((p) => {
              const isEditing = editingId === p.id;
              const sizeStr = fmtBytes(p.file_size_bytes);
              return (
                <div
                  key={p.id}
                  className={cn(
                    "rounded-2xl border border-border/80 bg-card p-4 shadow-soft transition dark:border-white/10",
                    !p.is_published && "opacity-70",
                  )}
                >
                  <div className="flex flex-wrap items-start gap-3">
                    <IconTile icon={FileText} tone={p.is_published ? "brand" : "neutral"} size="sm" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="font-display text-sm font-bold leading-snug text-foreground">{p.title}</h3>
                        {p.is_published ? (
                          <Badge variant="success">{t("published")}</Badge>
                        ) : (
                          <Badge variant="secondary">{t("hidden")}</Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <Badge variant="secondary">{t(`categories.${p.category}`)}</Badge>
                        <Badge variant="outline">{p.year}</Badge>
                        <Badge variant="outline">{t(`mediums.${p.medium}`)}</Badge>
                        <Badge variant="outline">{t(`parts.${p.paper_part}`)}</Badge>
                        {p.grade && <Badge variant="outline">{t(`grades.${p.grade}`)}</Badge>}
                        {p.term && <Badge variant="outline">{t(`terms.${p.term}`)}</Badge>}
                        {p.marking_pdf_url && (
                          <Badge variant="success" className="gap-1"><CheckCircle2 className="h-3 w-3" /> {t("hasMarking")}</Badge>
                        )}
                        {p.discussion_youtube_url && (
                          <Badge variant="info" className="gap-1"><PlayCircle className="h-3 w-3" /> {t("hasVideo")}</Badge>
                        )}
                      </div>

                      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
                        {p.source_name && <span className="font-medium text-foreground/80">{p.source_name}</span>}
                        <span className="inline-flex items-center gap-1"><Download className="h-3 w-3" /> {p.download_count}</span>
                        {sizeStr && <span>· {sizeStr}</span>}
                        <Link
                          href={`/past-papers/${p.slug}`}
                          target="_blank"
                          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          {t("openPublic")} <ExternalLink className="h-3 w-3" />
                        </Link>
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingId(isEditing ? null : p.id)}
                        className="h-8 gap-1 text-xs"
                      >
                        {isEditing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                        {t("edit")}
                      </Button>
                      <ActionForm action={updatePublicPaperAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="op" value={p.is_published ? "hide" : "publish"} />
                        <SubmitButton variant="outline" size="sm" className="h-8 gap-1 text-xs">
                          {p.is_published ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          {p.is_published ? t("hide") : t("publish")}
                        </SubmitButton>
                      </ActionForm>
                      <ActionForm action={updatePublicPaperAction} confirm={t("deleteConfirm")}>
                        <input type="hidden" name="id" value={p.id} />
                        <input type="hidden" name="op" value="delete" />
                        <SubmitButton
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          aria-label={t("delete")}
                          title={t("delete")}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  </div>

                  {isEditing && (
                    <div className="mt-4 border-t border-border/70 pt-4 dark:border-white/10">
                      <PaperForm paper={p} onDone={() => setEditingId(null)} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={BookMarked} title={t("empty")} description={t("emptyHint")} />
        )}
      </div>
    </div>
  );
}
