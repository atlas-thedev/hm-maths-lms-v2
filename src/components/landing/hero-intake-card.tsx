"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useLocale } from "@/i18n/client";
import type { HeroPromoSettings } from "@/lib/settings";

export function HeroIntakeCard({ promo }: { promo: HeroPromoSettings }) {
  const locale = useLocale();
  if (!promo.enabled) return null;

  const localized = (si: string, en: string) => (locale === "si" ? si : en) || en || si;
  const badge = localized(promo.badgeSi, promo.badgeEn);
  const title = localized(promo.titleSi, promo.titleEn);
  const yearPrefix = `${promo.year} `;
  const titleWithoutYear = title.startsWith(yearPrefix)
    ? title.slice(yearPrefix.length).replace(/^A\/L\s+/i, "").trim()
    : title;
  const subtitle = localized(promo.subtitleSi, promo.subtitleEn);
  const cta = localized(promo.ctaSi, promo.ctaEn);

  return (
    <Link
      href={promo.href || "/timetable"}
      data-testid="hero-intake"
      className="group relative mx-auto grid w-full max-w-lg grid-cols-[auto_minmax(0,1fr)] items-stretch overflow-hidden rounded-xl border border-brand-200 bg-[#fff8eb] text-left text-ink shadow-xl transition motion-safe:hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white lg:mx-0"
    >
      <div className="grid content-center justify-items-center gap-1 border-r border-dashed border-brand-800/30 bg-brand-100 px-3 py-4 text-brand-900 sm:px-5">
        <span className="font-display text-3xl font-black leading-none tracking-tight tabular-nums sm:text-4xl">{promo.year}</span>
        <span className="text-[11px] font-bold tracking-widest">A/L</span>
      </div>
      <div className="min-w-0 px-3 py-3 sm:px-4">
        <p className="text-xs font-extrabold uppercase leading-snug tracking-wide text-brand-800">{badge}</p>
        <h2 className="mt-1 break-words text-[15px] font-extrabold leading-snug sm:text-lg">{titleWithoutYear || title}</h2>
        {subtitle && <p className="mt-1 break-words text-sm leading-relaxed text-ink/80">{subtitle}</p>}
        <span className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-brand-900 underline decoration-brand-700/50 underline-offset-4">
          {cta}
          <ArrowRight aria-hidden className="h-4 w-4 shrink-0 transition-transform motion-safe:group-hover:translate-x-1" />
        </span>
      </div>
    </Link>
  );
}
