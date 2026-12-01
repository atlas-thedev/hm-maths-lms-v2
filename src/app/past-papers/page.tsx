import type { Metadata } from "next";
import { BookMarked, CheckCircle2, Download, FileText, ShieldCheck } from "lucide-react";
import { PublicShell } from "@/components/landing/public-shell";
import { asService } from "@/lib/db/pg";
import { getT } from "@/i18n/server";
import { absolute, defaultOgImages, jsonLd, OG_IMAGE_URL } from "@/lib/seo";
import type { PublicPaper, PublicPaperCategory } from "@/lib/types";
import { LibraryBrowser } from "./library-browser";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("landing.pastPapersPage");
  const title = t("metaTitle");
  const description = t("subtitle");
  return {
    title,
    description,
    alternates: { canonical: "/past-papers" },
    openGraph: { type: "website", title, description, url: "/past-papers", images: defaultOgImages(title) },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE_URL] },
  };
}

const VALID_CATS = new Set(["past_paper", "model_paper", "school_term", "provincial_term"]);

export default async function PastPapersPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; year?: string; medium?: string; q?: string }>;
}) {
  const [papers, t, sp] = await Promise.all([
    asService(async (c) => (await c.query(
      `select * from public.public_papers where is_published = true order by year desc, created_at desc limit 500`,
    )).rows as PublicPaper[]).catch(() => [] as PublicPaper[]),
    getT("landing.pastPapersPage"),
    searchParams,
  ]);

  const totalDownloads = papers.reduce((acc, p) => acc + Number(p.download_count ?? 0), 0);
  const withMarking = papers.filter((p) => Boolean(p.marking_pdf_url)).length;
  const initialCategory = (sp.cat && VALID_CATS.has(sp.cat) ? sp.cat : "all") as "all" | PublicPaperCategory;

  const schema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: t("title"),
    description: t("subtitle"),
    url: absolute("/past-papers"),
    isAccessibleForFree: true,
    educationalLevel: "G.C.E. Advanced Level",
    about: { "@type": "Thing", name: "Combined Mathematics" },
    numberOfItems: papers.length,
  };

  return (
    <PublicShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(schema) }} />

      <section className="relative overflow-hidden bg-landing-hero pb-20 pt-32 text-white sm:pb-24 sm:pt-40">
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-80 w-80 rounded-full bg-brand-500/20 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -left-20 bottom-0 h-72 w-72 rounded-full bg-brand-600/15 blur-3xl" />
        <div className="container relative">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-brand-100 backdrop-blur-md">
            <BookMarked className="h-3.5 w-3.5" /> {t("badge")}
          </span>
          <h1 className="mt-4 max-w-3xl font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            {t("title")}
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-white/85 sm:text-lg">
            {t("subtitle")}
          </p>

          <div className="mt-6 flex flex-wrap gap-2.5 text-xs font-semibold text-white/95">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 backdrop-blur-sm">
              <FileText className="h-3.5 w-3.5 text-brand-300" /> {t("statPapers", { n: papers.length })}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 backdrop-blur-sm">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" /> {t("statMarkings", { n: withMarking })}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 backdrop-blur-sm">
              <Download className="h-3.5 w-3.5 text-sky-300" /> {t("statDownloads", { n: totalDownloads.toLocaleString() })}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 backdrop-blur-sm">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-300" /> {t("freeBadge")}
            </span>
          </div>
        </div>
      </section>

      <div className="container relative -mt-10 pb-20 sm:-mt-12">
        <LibraryBrowser
          papers={papers}
          initialCategory={initialCategory}
          initialYear={/^\d{4}$/.test(sp.year ?? "") ? sp.year! : ""}
          initialMedium={sp.medium ?? ""}
          initialQuery={(sp.q ?? "").slice(0, 60)}
        />
      </div>
    </PublicShell>
  );
}
