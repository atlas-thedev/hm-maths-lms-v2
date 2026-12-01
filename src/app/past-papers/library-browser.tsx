"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight, BookMarked, CheckCircle2, Download, Eye, FileText,
  GraduationCap, PlayCircle, RotateCcw, Search, ShieldCheck,
} from "lucide-react";
import { Badge, Button, EmptyState, Input, Select, buttonVariants } from "@/components/ui";
import type { PublicPaper, PublicPaperCategory, PublicPaperMedium, PublicPaperPart } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";

const CATEGORIES: ("all" | PublicPaperCategory)[] = ["all", "past_paper", "model_paper", "school_term", "provincial_term"];

function fmtBytes(n: number | null) {
  if (!n || n <= 0) return null;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function LibraryBrowser({
  papers,
  initialCategory = "all",
  initialYear = "",
  initialMedium = "",
  initialQuery = "",
}: {
  papers: PublicPaper[];
  initialCategory?: "all" | PublicPaperCategory;
  initialYear?: string;
  initialMedium?: string;
  initialQuery?: string;
}) {
  const t = useT("landing.pastPapersPage");
  const [cat, setCat] = useState<"all" | PublicPaperCategory>(initialCategory);
  const [year, setYear] = useState(initialYear);
  const [medium, setMedium] = useState<"" | PublicPaperMedium>(
    initialMedium === "si" || initialMedium === "en" || initialMedium === "ta" ? initialMedium : "",
  );
  const [part, setPart] = useState<"" | PublicPaperPart>("");
  const [term, setTerm] = useState("");
  const [query, setQuery] = useState(initialQuery);

  const years = useMemo(() => [...new Set(papers.map((p) => p.year))].sort((a, b) => b - a), [papers]);
  const isTermCat = cat === "school_term" || cat === "provincial_term";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return papers.filter((p) => {
      if (cat !== "all" && p.category !== cat) return false;
      if (year && String(p.year) !== year) return false;
      if (medium && p.medium !== medium) return false;
      if (part && p.paper_part !== part) return false;
      if (term && String(p.term ?? "") !== term) return false;
      if (!q) return true;
      return `${p.title} ${p.source_name ?? ""} ${p.description ?? ""} ${p.year}`.toLowerCase().includes(q);
    });
  }, [papers, cat, year, medium, part, term, query]);

  const hasFilters = Boolean(cat !== "all" || year || medium || part || term || query.trim());

  const clearAll = () => {
    setCat("all");
    setYear("");
    setMedium("");
    setPart("");
    setTerm("");
    setQuery("");
  };

  return (
    <div className="space-y-6">
      {/* Main filter bar */}
      <div className="rounded-3xl border border-black/[0.06] bg-white p-4 shadow-lift sm:p-6">
        {/* Category tabs */}
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("categoriesLabel")}>
          {CATEGORIES.map((c) => {
            const count = c === "all" ? papers.length : papers.filter((p) => p.category === c).length;
            const active = cat === c;
            return (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setCat(c);
                  if (c !== "school_term" && c !== "provincial_term") setTerm("");
                }}
                className={cn(
                  "inline-flex min-h-10 items-center gap-2 rounded-2xl border px-4 text-xs font-bold transition active:scale-[0.98] sm:text-sm",
                  active
                    ? "border-transparent bg-primary text-primary-foreground shadow-md shadow-primary/20"
                    : "border-slate-200 bg-slate-50/70 text-slate-700 hover:border-primary/40 hover:bg-white",
                )}
              >
                {c === "all" ? t("all") : t(`categories.${c}`)}
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] tabular-nums", active ? "bg-white/25 text-white" : "bg-white text-slate-600")}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search + dropdown filters */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_140px_150px_150px_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("searchPh")}
              aria-label={t("searchLabel")}
              className="h-10 pl-10 text-sm"
            />
          </div>

          <Select value={year} onChange={(e) => setYear(e.target.value)} aria-label={t("year")} className="h-10 text-sm">
            <option value="">{t("allYears")}</option>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>

          <Select value={medium} onChange={(e) => setMedium(e.target.value as "" | PublicPaperMedium)} aria-label={t("medium")} className="h-10 text-sm">
            <option value="">{t("allMediums")}</option>
            <option value="si">{t("mediums.si")}</option>
            <option value="en">{t("mediums.en")}</option>
            <option value="ta">{t("mediums.ta")}</option>
          </Select>

          {isTermCat ? (
            <Select value={term} onChange={(e) => setTerm(e.target.value)} aria-label={t("term")} className="h-10 text-sm">
              <option value="">{t("allTerms")}</option>
              <option value="1">{t("terms.1")}</option>
              <option value="2">{t("terms.2")}</option>
              <option value="3">{t("terms.3")}</option>
            </Select>
          ) : (
            <Select value={part} onChange={(e) => setPart(e.target.value as "" | PublicPaperPart)} aria-label={t("part")} className="h-10 text-sm">
              <option value="">{t("allParts")}</option>
              <option value="paper_1">{t("parts.paper_1")}</option>
              <option value="paper_2">{t("parts.paper_2")}</option>
              <option value="full">{t("parts.full")}</option>
            </Select>
          )}

          {hasFilters ? (
            <Button type="button" variant="outline" size="sm" onClick={clearAll} className="h-10 gap-1.5">
              <RotateCcw className="h-3.5 w-3.5" /> {t("clear")}
            </Button>
          ) : null}
        </div>
      </div>

      {/* Results count */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-sm font-medium text-slate-600">{t("showing", { n: filtered.length })}</p>
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700">
          <ShieldCheck className="h-4 w-4" /> {t("freeBadge")}
        </p>
      </div>

      {/* Papers grid */}
      {filtered.length ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="public-papers-grid">
          {filtered.map((p) => {
            const sizeStr = fmtBytes(p.file_size_bytes);
            return (
              <article
                key={p.id}
                className="group flex h-full flex-col rounded-2xl border border-black/[0.07] bg-white p-5 shadow-soft transition duration-200 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-lift"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={p.category === "past_paper" ? "default" : p.category === "model_paper" ? "info" : "secondary"}>
                    {t(`categories.${p.category}`)}
                  </Badge>
                  <Badge variant="outline">{p.year}</Badge>
                  <Badge variant="outline">{t(`mediums.${p.medium}`)}</Badge>
                  {p.paper_part !== "other" && <Badge variant="outline">{t(`parts.${p.paper_part}`)}</Badge>}
                  {p.term && <Badge variant="outline">{t(`terms.${p.term}`)}</Badge>}
                </div>

                <h2 className="mt-3 font-display text-base font-bold leading-snug text-ink group-hover:text-primary">
                  <Link href={`/past-papers/${p.slug}`} className="hover:underline">{p.title}</Link>
                </h2>

                {p.source_name && (
                  <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-500">
                    <GraduationCap className="h-3.5 w-3.5 shrink-0 text-primary/80" />
                    <span className="truncate">{p.source_name}</span>
                    {p.grade && <span>· {t(`grades.${p.grade}`)}</span>}
                  </p>
                )}

                {p.description && (
                  <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">{p.description}</p>
                )}

                {/* Extras & stats */}
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  {p.marking_pdf_url && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> {t("markingBadge")}
                    </span>
                  )}
                  {p.discussion_youtube_url && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
                      <PlayCircle className="h-3 w-3" /> {t("videoBadge")}
                    </span>
                  )}
                  <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                    <Download className="h-3 w-3" /> {p.download_count.toLocaleString()}
                    {sizeStr ? ` · ${sizeStr}` : ""}
                  </span>
                </div>

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3.5">
                  <Link
                    href={`/past-papers/${p.slug}`}
                    className={buttonVariants({ variant: "outline", size: "sm", className: "flex-1 gap-1.5 text-xs" })}
                  >
                    <Eye className="h-3.5 w-3.5" /> {t("preview")}
                  </Link>
                  <a
                    href={`/api/public-papers/${p.id}/download?kind=paper`}
                    className={buttonVariants({ size: "sm", className: "flex-1 gap-1.5 text-xs" })}
                  >
                    <Download className="h-3.5 w-3.5" /> {t("downloadPdf")}
                  </a>
                  {p.marking_pdf_url && (
                    <a
                      href={`/api/public-papers/${p.id}/download?kind=marking`}
                      title={t("downloadMarking")}
                      className={buttonVariants({ variant: "soft", size: "sm", className: "gap-1 text-xs" })}
                    >
                      <FileText className="h-3.5 w-3.5" /> {t("markingShort")}
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10">
          <EmptyState
            icon={BookMarked}
            title={papers.length ? t("noMatch") : t("empty")}
            description={papers.length ? t("noMatchHint") : t("emptyHint")}
          >
            {hasFilters ? (
              <Button type="button" variant="outline" size="sm" onClick={clearAll}>{t("clear")}</Button>
            ) : (
              <Link href="/store" className={buttonVariants({ size: "sm" })}>
                {t("exploreClasses")} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </EmptyState>
        </div>
      )}

      {/* Attribution & takedown notice (important for BestWeb.lk Education judging) */}
      <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 text-xs leading-relaxed text-slate-600 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:p-5">
        <p>{t("attributionNotice")}</p>
        <Link href="/#support" className="mt-2 inline-flex shrink-0 items-center gap-1 font-semibold text-primary hover:underline sm:mt-0">
          {t("contactTakedown")} <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
