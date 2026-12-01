import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, Clock, Film, Layers, Package } from "lucide-react";
import type { ClassRow, Product, StudyPackWithItems } from "@/lib/types";
import { ClassCard } from "@/components/class-card";
import { StoreToolbar } from "@/components/store-toolbar";
import { Badge, EmptyState, buttonVariants, cardVariants } from "@/components/ui";
import { getFormat, getT } from "@/i18n/server";
import { AL_YEARS } from "@/lib/constants";
import { cn, formatLKR, shiftMonth } from "@/lib/utils";

/** Per-class or per-pack state for the signed-in student: unlocked or waiting for review. */
export type ClassOwnership = Record<string, "owned" | "pending">;

export const CLASS_TYPES = ["all", "theory", "revision", "paper", "combo"] as const;
export type ClassTypeFilter = (typeof CLASS_TYPES)[number];
/** year = null → every exam year. q = search text ("" = none). */
export type StoreFilter = { tab: "classes" | "packs" | "books"; year: number | null; type: ClassTypeFilter; q: string };

/** Reads ?tab, ?year (a year or "all"), ?type/?mode and ?q from the URL; the year defaults to the student's batch. */
export function parseStoreFilter(sp: { tab?: string; year?: string; type?: string; mode?: string; q?: string }, defaultYear: number | null): StoreFilter {
  const tab = sp.tab === "books" ? "books" : sp.tab === "packs" ? "packs" : "classes";
  const raw = sp.type ?? sp.mode ?? "";
  const type: ClassTypeFilter = (CLASS_TYPES as readonly string[]).includes(raw) ? (raw as ClassTypeFilter) : "all";
  const y = Number(sp.year);
  const year = sp.year === "all" ? null : Number.isInteger(y) && y >= 2020 && y <= 2040 ? y : defaultYear;
  return { tab, year, type, q: (sp.q ?? "").trim().slice(0, 60) };
}

export async function StoreCatalog({
  classes,
  packs = [],
  products,
  owned,
  packOwned,
  filter,
  basePath,
  myYear = null,
}: {
  classes: ClassRow[];
  packs?: StudyPackWithItems[];
  products: Product[];
  owned?: ClassOwnership;
  packOwned?: ClassOwnership;
  filter: StoreFilter;
  /** Page the filter links point to ("/dashboard/store" or "/store"). */
  basePath: string;
  /** The signed-in student's exam year (marked "your batch" in the year filter). */
  myYear?: number | null;
}) {
  const [t, f] = await Promise.all([getT("portal.store"), getFormat()]);
  const isPublic = basePath === "/store";
  const paid = classes.filter((c) => !c.is_free);
  const nowMs = Date.now();
  const activePacks = packs.filter((p) => p.is_active && (!p.sale_ends_at || new Date(p.sale_ends_at).getTime() > nowMs));

  const href = (patch: Partial<{ tab: string; year: string; type: string }>) => {
    const p = new URLSearchParams({
      tab: filter.tab,
      year: filter.year === null ? "all" : String(filter.year),
      type: filter.type,
      ...patch,
    });
    return `${basePath}?${p}`;
  };

  // Exam year: the class's batch, or classes open to every batch (no target year).
  const years = [...new Set([
    ...AL_YEARS,
    ...paid.map((c) => c.target_year).filter((y): y is number => !!y),
    ...activePacks.map((p) => p.target_year).filter((y): y is number => !!y),
  ])].sort();
  const forYear = paid.filter((c) => filter.year === null || !c.target_year || c.target_year === filter.year);
  const packsForYear = activePacks.filter((p) => filter.year === null || !p.target_year || p.target_year === filter.year);

  const matchesType = (c: ClassRow) => {
    if (filter.type === "all") return true;
    const titleLower = c.title.toLowerCase();
    const isCombo = c.class_type === "Combo" || titleLower.includes("+") || titleLower.includes("full pack") || titleLower.includes("combo");
    if (filter.type === "combo") return isCombo;
    if (filter.type === "theory") return (titleLower.includes("theory") || c.class_type === "Theory") && !isCombo;
    if (filter.type === "revision") return (titleLower.includes("revision") || c.class_type === "Revision") && !isCombo;
    if (filter.type === "paper") return (titleLower.includes("paper") || c.class_type === "Paper Class") && !isCombo;
    return true;
  };

  const needle = filter.q.toLowerCase();
  const filtered = forYear.filter(matchesType)
    .filter((c) => !needle || `${c.title} ${c.description ?? ""}`.toLowerCase().includes(needle))
    .sort((a, b) => (b.target_year ?? 0) - (a.target_year ?? 0) || a.title.localeCompare(b.title));
  const pill = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold shadow-sm backdrop-blur";

  const monthRangeLabel = (startMonth: string, months: number) =>
    months <= 1 ? f.month(startMonth) : `${f.month(startMonth)} – ${f.month(shiftMonth(startMonth, months - 1))}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        {/* Classes | Study Packs | Tute books */}
        <nav className="inline-flex shrink-0 self-start overflow-x-auto rounded-xl bg-muted p-1 max-w-full" aria-label={t("title")} data-testid="store-tabs">
          {([
            ["classes", BookOpen, t("tabs.classes"), 0],
            ["packs", Layers, t("tabs.packs"), activePacks.length],
            ["books", Package, t("tabs.books"), 0],
          ] as const).map(([key, Icon, label, count]) => (
            <Link key={key} href={href({ tab: key })} aria-current={filter.tab === key ? "page" : undefined}
              className={cn("inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-sm font-semibold transition",
                filter.tab === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              <Icon className="h-4 w-4" /> {label}
              {count > 0 && (
                <span className={cn("rounded-full px-1.5 text-[11px] font-bold tabular-nums",
                  filter.tab === key ? "bg-primary/15 text-primary" : "bg-background/60 text-muted-foreground")}>
                  {count}
                </span>
              )}
            </Link>
          ))}
        </nav>
        {filter.tab === "classes" && (
          <Suspense fallback={<div className="h-11 flex-1 rounded-xl bg-muted/60" />}>
            <StoreToolbar types={CLASS_TYPES} years={years} myYear={myYear} className="flex-1" />
          </Suspense>
        )}
      </div>

      {filter.tab === "classes" ? (
        <section className="space-y-4">
          {!paid.length ? (
            <EmptyState icon={BookOpen} title={t("noClasses")} description={t("noClassesText")} />
          ) : !filtered.length ? (
            <EmptyState icon={BookOpen} title={t("noMatch")} description={t("noMatchText")}>
              <Link href={`${basePath}?tab=classes&year=all&type=all`} className={buttonVariants({ size: "sm", variant: "outline" })}>{t("clearFilters")}</Link>
            </EmptyState>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{t("count", { n: filtered.length })}</p>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" data-testid="store-grid">
                {filtered.map((c) => (
                  <ClassCard key={c.id} cls={c} href={owned?.[c.id] === "owned" ? `/dashboard/classes/${c.id}` : `/dashboard/store/class/${c.id}`}
                    badge={owned?.[c.id] === "owned" ? (
                      <span className={cn(pill, "bg-success text-white")}><CheckCircle2 className="h-3.5 w-3.5" /> {t("owned")}</span>
                    ) : owned?.[c.id] === "pending" ? (
                      <span className={cn(pill, "bg-warning text-white")}><Clock className="h-3.5 w-3.5" /> {t("pending")}</span>
                    ) : undefined} />
                ))}
              </div>
            </>
          )}
        </section>
      ) : filter.tab === "packs" ? (
        <section className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-foreground">{t("packs.title")}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{t("packs.subtitle")}</p>
            </div>
            {activePacks.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                <Link
                  href={href({ tab: "packs", year: "all" })}
                  className={cn(
                    "inline-flex min-h-8 items-center rounded-full border px-3 text-xs font-semibold transition",
                    filter.year === null
                      ? "border-transparent bg-primary text-primary-foreground shadow-sm"
                      : "border-border bg-card text-muted-foreground hover:text-foreground dark:border-white/10",
                  )}
                >
                  {t("filters.allYears")}
                </Link>
                {years.map((y) => (
                  <Link
                    key={y}
                    href={href({ tab: "packs", year: String(y) })}
                    className={cn(
                      "inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition",
                      filter.year === y
                        ? "border-transparent bg-primary text-primary-foreground shadow-sm"
                        : "border-border bg-card text-muted-foreground hover:text-foreground dark:border-white/10",
                    )}
                  >
                    {y} A/L
                    {myYear === y && <span className="opacity-75">({t("filters.yours")})</span>}
                  </Link>
                ))}
              </div>
            )}
          </div>

          {!activePacks.length ? (
            <EmptyState icon={Layers} title={t("packs.empty")} description={t("packs.emptyText")} />
          ) : !packsForYear.length ? (
            <EmptyState icon={Layers} title={t("packs.noMatch")} description={t("noMatchText")}>
              <Link href={href({ tab: "packs", year: "all" })} className={buttonVariants({ size: "sm", variant: "outline" })}>
                {t("packs.allYears")}
              </Link>
            </EmptyState>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" data-testid="store-packs-grid">
              {packsForYear.map((p) => {
                const savings = p.regularTotal > p.price ? p.regularTotal - p.price : 0;
                const state = packOwned?.[p.id];
                const packHref = isPublic
                  ? `/login?next=${encodeURIComponent(`/dashboard/store/pack/${p.id}`)}`
                  : `/dashboard/store/pack/${p.id}`;
                return (
                  <Link
                    key={p.id}
                    href={packHref}
                    rel={isPublic ? "nofollow" : undefined}
                    className={cn(cardVariants({ variant: "interactive" }), "group flex h-full flex-col overflow-hidden")}
                  >
                    <div className="relative aspect-[16/8] overflow-hidden bg-gradient-brand">
                      {p.banner_url ? (
                        <Image src={p.banner_url} alt={p.title} fill sizes="(max-width: 768px) 100vw, 400px" className="object-cover transition duration-300 group-hover:scale-[1.03]" />
                      ) : (
                        <>
                          <div className="bg-hex absolute inset-0 opacity-40" />
                          <Layers className="absolute right-4 top-1/2 h-20 w-20 -translate-y-1/2 text-white/15" />
                        </>
                      )}
                      <div className="absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          {p.target_year && (
                            <span className={cn(pill, "bg-black/55 text-white")}>{p.target_year} A/L</span>
                          )}
                          <span className={cn(pill, "bg-black/55 text-white")}>{t("packs.monthsCount", { n: p.months })}</span>
                        </div>
                        {state === "owned" ? (
                          <span className={cn(pill, "bg-success text-white")}><CheckCircle2 className="h-3.5 w-3.5" /> {t("packs.owned")}</span>
                        ) : state === "pending" ? (
                          <span className={cn(pill, "bg-warning text-white")}><Clock className="h-3.5 w-3.5" /> {t("packs.pending")}</span>
                        ) : savings > 0 ? (
                          <span className={cn(pill, "bg-success text-white")}>{t("packs.save", { amount: formatLKR(savings) })}</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col gap-3 p-4">
                      <div>
                        <h3 className="font-display text-base font-bold leading-snug text-foreground group-hover:text-primary">{p.title}</h3>
                        {p.description && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{p.description}</p>}
                      </div>

                      <div className="space-y-2 text-xs">
                        <p className="flex items-center gap-1.5 font-semibold text-foreground/90">
                          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <span>{monthRangeLabel(p.start_month, p.months)}</span>
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {p.items.map((c) => (
                            <span key={c.id} className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/90">
                              {c.title}
                            </span>
                          ))}
                        </div>
                        {p.include_past_recordings && (
                          <Badge variant="info" className="gap-1">
                            <Film className="h-3 w-3" /> {t("packs.pastIncluded")}
                          </Badge>
                        )}
                      </div>

                      <div className="mt-auto flex items-end justify-between gap-3 border-t border-border/70 pt-3 dark:border-white/10">
                        <div>
                          <div className="flex items-baseline gap-2">
                            <span className="font-display text-lg font-extrabold text-foreground">{formatLKR(p.price)}</span>
                            {savings > 0 && (
                              <span className="text-xs text-muted-foreground line-through">{formatLKR(p.regularTotal)}</span>
                            )}
                          </div>
                          {p.sale_ends_at && (
                            <p className="text-[11px] text-muted-foreground">{t("packs.endsOn", { date: f.date(p.sale_ends_at) })}</p>
                          )}
                        </div>
                        <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-primary">
                          {isPublic ? t("packs.loginToBuy") : t("packs.view")}
                          <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section>
          <h2 className="mb-1 font-display text-xl font-bold text-foreground">{t("booksTitle")}</h2>
          <p className="mb-5 text-sm text-muted-foreground">{t("booksText")}</p>
          {products.length ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {products.map((p) => (
                <Link key={p.id} href={`/dashboard/store/product/${p.id}`} rel="nofollow" className={cn(cardVariants({ variant: "interactive" }), "group overflow-hidden")}>
                  <div className="relative aspect-[4/3] bg-gradient-brand">
                    {p.image_url ? <Image src={p.image_url} alt={p.title} fill sizes="300px" className="object-cover" /> :
                      <Package className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 text-white/40" />}
                  </div>
                  <div className="p-4">
                    <h3 className="font-semibold group-hover:text-primary">{p.title}</h3>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{p.description}</p>
                    <p className="mt-3 font-display font-bold">{formatLKR(p.price)}</p>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState icon={Package} title={t("noBooks")} description={t("noBooksText")} />
          )}
        </section>
      )}
    </div>
  );
}
