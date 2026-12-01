import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft, ArrowRight, BookMarked, CheckCircle2, Download, FileText,
  GraduationCap, Sparkles,
} from "lucide-react";
import { PublicShell } from "@/components/landing/public-shell";
import { CopyButton } from "@/components/copy-button";
import { Badge, buttonVariants } from "@/components/ui";
import { asService } from "@/lib/db/pg";
import { getT } from "@/i18n/server";
import { absolute, defaultOgImages, jsonLd, OG_IMAGE_URL } from "@/lib/seo";
import type { PublicPaper } from "@/lib/types";
import { youtubeId } from "@/lib/youtube";
import { PaperViewer } from "./paper-viewer";

export const dynamic = "force-dynamic";

async function loadPaper(slug: string): Promise<PublicPaper | null> {
  const [row] = await asService(async (c) => (await c.query(
    `select * from public.public_papers where slug = $1 and is_published = true limit 1`,
    [slug],
  )).rows as PublicPaper[]).catch(() => []);
  return row ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const [paper, t] = await Promise.all([loadPaper(slug), getT("landing.pastPapersPage")]);
  if (!paper) return { title: t("notFound") };
  const title = `${paper.title} (${paper.year}) — ${t("metaShort")}`;
  const description = paper.description || t("paperMetaDesc", {
    title: paper.title,
    year: paper.year,
    medium: t(`mediums.${paper.medium}`),
    source: paper.source_name || "HM Maths",
  });
  const url = `/past-papers/${paper.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", title, description, url, images: defaultOgImages(paper.title) },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE_URL] },
  };
}

function fmtBytes(n: number | null) {
  if (!n || n <= 0) return null;
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default async function PublicPaperDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [paper, t] = await Promise.all([loadPaper(slug), getT("landing.pastPapersPage")]);
  if (!paper) notFound();

  const related = await asService(async (c) => (await c.query(
    `select id, slug, title, category, year, medium, paper_part, source_name, marking_pdf_url, download_count
       from public.public_papers
      where is_published = true and id <> $1
      order by (category = $2)::int desc, (year = $3)::int desc, year desc, created_at desc
      limit 6`,
    [paper.id, paper.category, paper.year],
  )).rows as Pick<PublicPaper, "id" | "slug" | "title" | "category" | "year" | "medium" | "paper_part" | "source_name" | "marking_pdf_url" | "download_count">[]).catch(() => []);

  const ytId = youtubeId(paper.discussion_youtube_url);
  const sizeStr = fmtBytes(paper.file_size_bytes);
  const pageUrl = absolute(`/past-papers/${paper.slug}`);

  const schema = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LearningResource",
        name: paper.title,
        description: paper.description || `${paper.title} (${paper.year}) — Combined Mathematics`,
        url: pageUrl,
        inLanguage: paper.medium === "si" ? "si-LK" : paper.medium === "ta" ? "ta-LK" : "en-LK",
        educationalLevel: "G.C.E. Advanced Level",
        learningResourceType: t(`categories.${paper.category}`),
        isAccessibleForFree: true,
        encodingFormat: "application/pdf",
        contentUrl: absolute(paper.paper_pdf_url),
        ...(paper.source_name ? { author: { "@type": "Organization", name: paper.source_name } } : {}),
        datePublished: paper.created_at,
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "Home", item: absolute("/") },
          { "@type": "ListItem", position: 2, name: t("breadcrumb"), item: absolute("/past-papers") },
          { "@type": "ListItem", position: 3, name: paper.title, item: pageUrl },
        ],
      },
    ],
  };

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(schema) }} />

      <section className="relative overflow-hidden bg-landing-hero pb-16 pt-28 text-white sm:pb-20 sm:pt-36">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-brand-500/20 blur-3xl" />
        <div className="container relative space-y-4">
          <Link
            href="/past-papers"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/80 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> {t("backToLibrary")}
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-white/15 text-white backdrop-blur">{t(`categories.${paper.category}`)}</Badge>
            <Badge className="bg-white/15 text-white backdrop-blur">{paper.year}</Badge>
            <Badge className="bg-white/15 text-white backdrop-blur">{t(`mediums.${paper.medium}`)}</Badge>
            {paper.paper_part !== "other" && (
              <Badge className="bg-white/15 text-white backdrop-blur">{t(`parts.${paper.paper_part}`)}</Badge>
            )}
            {paper.grade && <Badge className="bg-white/15 text-white backdrop-blur">{t(`grades.${paper.grade}`)}</Badge>}
            {paper.term && <Badge className="bg-white/15 text-white backdrop-blur">{t(`terms.${paper.term}`)}</Badge>}
          </div>

          <h1 className="max-w-4xl font-display text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl">
            {paper.title}
          </h1>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-white/85 sm:text-sm">
            {paper.source_name && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <GraduationCap className="h-4 w-4 text-brand-300" /> {paper.source_name}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Download className="h-4 w-4 text-sky-300" /> {paper.download_count.toLocaleString()} {t("downloadsWord")}
            </span>
            {sizeStr && <span>· {sizeStr}</span>}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <a
              href={`/api/public-papers/${paper.id}/download?kind=paper`}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-600 px-5 text-sm font-bold text-white shadow-lg shadow-brand-600/30 transition hover:-translate-y-px hover:bg-brand-500"
            >
              <Download className="h-4 w-4" /> {t("downloadPdf")}
            </a>
            {paper.marking_pdf_url && (
              <a
                href={`/api/public-papers/${paper.id}/download?kind=marking`}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-300" /> {t("downloadMarking")}
              </a>
            )}
            <CopyButton
              value={pageUrl}
              label
              className="min-h-11 rounded-xl border border-white/20 bg-white/10 px-3.5 text-white hover:bg-white/20"
            />
          </div>
        </div>
      </section>

      <div className="container relative -mt-8 pb-20">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-5">
            {paper.description && (
              <div className="rounded-2xl border border-black/[0.06] bg-white p-5 text-sm leading-relaxed text-slate-700 shadow-soft">
                {paper.description}
              </div>
            )}

            <PaperViewer
              paperId={paper.id}
              title={paper.title}
              paperPdfUrl={paper.paper_pdf_url}
              markingPdfUrl={paper.marking_pdf_url}
              youtubeVideoId={ytId}
            />
          </div>

          {/* Sidebar: HM Maths classes CTA + related papers */}
          <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
            <div className="relative overflow-hidden rounded-3xl bg-gradient-brand p-6 text-white shadow-lift">
              <div className="bg-hex absolute inset-0 opacity-30" />
              <div className="relative space-y-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider">
                  <Sparkles className="h-3.5 w-3.5" /> HM Maths
                </span>
                <h2 className="font-display text-lg font-extrabold leading-snug">{t("ctaTitle")}</h2>
                <p className="text-xs leading-relaxed text-white/90">{t("ctaText")}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Link
                    href="/store"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-bold text-ink shadow-sm transition hover:bg-white/90"
                  >
                    {t("exploreClasses")} <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/timetable"
                    className="inline-flex min-h-9 items-center rounded-xl border border-white/30 bg-white/10 px-3.5 text-xs font-bold text-white transition hover:bg-white/20"
                  >
                    {t("viewTimetable")}
                  </Link>
                </div>
              </div>
            </div>

            {related.length > 0 && (
              <div className="rounded-3xl border border-black/[0.07] bg-white p-5 shadow-soft">
                <h3 className="flex items-center gap-2 font-display text-base font-bold text-ink">
                  <BookMarked className="h-4 w-4 text-primary" /> {t("relatedTitle")}
                </h3>
                <ul className="mt-3 divide-y divide-slate-100">
                  {related.map((r) => (
                    <li key={r.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link href={`/past-papers/${r.slug}`} className="group block">
                        <p className="line-clamp-2 text-sm font-semibold text-ink group-hover:text-primary">{r.title}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span>{r.year}</span>
                          <span>· {t(`mediums.${r.medium}`)}</span>
                          {r.marking_pdf_url && (
                            <span className="inline-flex items-center gap-0.5 font-semibold text-emerald-700">
                              · <FileText className="h-3 w-3" /> {t("markingShort")}
                            </span>
                          )}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </div>
    </PublicShell>
  );
}
