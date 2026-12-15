"use client";
import "./banner.css";
import Image from "next/image";
import { useBrand, useT } from "@/i18n/client";
import { usesStudyPackTemplate, type BannerShape } from "@/lib/banner";
import type { StudyPack } from "@/lib/types";
import { cn, formatLKR } from "@/lib/utils";

export type StudyPackPosterData = Pick<StudyPack, "title" | "target_year" | "price" | "months" | "is_recording_pack">;

export function StudyPackPosterArt({ pack, photo, subtitle, shape }: {
  pack: StudyPackPosterData;
  photo: string | null;
  subtitle?: string;
  shape: Exclude<BannerShape, "strip">;
}) {
  const t = useT("portal.store.packs");
  const brand = useBrand();
  const year = pack.target_year ? `${pack.target_year} A/L` : null;
  const duration = pack.is_recording_pack ? t("recordingPoster") : t(pack.months === 1 ? "posterMonth" : "posterMonths", { n: pack.months });
  const price = formatLKR(pack.price);
  const titleScale = Math.max(0.65, Math.min(1, 38 / Math.max(1, Array.from(pack.title).length)));

  return (
    <div className="bnr pack-poster" data-shape={shape} role="img"
      aria-label={[pack.title, t("posterLabel"), year, duration, price, subtitle].filter(Boolean).join(" · ")}>
      <div className="bnr-bg" aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {photo && <img className="bnr-photo" src={photo} alt="" decoding="async" />}
      </div>
      <div className="pack-poster-body">
        <div className="pack-poster-label">{t("posterLabel")}</div>
        <div className="pack-poster-heading">
          {year && <div className="pack-poster-year">{year}</div>}
          <div className="pack-poster-title" style={{ ["--title-scale" as string]: titleScale }}>{pack.title}</div>
          {subtitle && <div className="pack-poster-subtitle">{subtitle}</div>}
        </div>
        <div className="pack-poster-footer">
          <div className="pack-poster-terms"><strong>{price}</strong><span>{duration}</span></div>
          <div className="pack-poster-brand">{brand.owner || brand.name}</div>
        </div>
      </div>
    </div>
  );
}

export function StudyPackBanner({ pack, sizes, className }: {
  pack: StudyPackPosterData & Pick<StudyPack, "banner_url" | "banner_config">;
  sizes: string;
  className?: string;
}) {
  if (!usesStudyPackTemplate(pack) && pack.banner_url) {
    return <Image src={pack.banner_url} alt={pack.title} fill sizes={sizes} className={cn("object-cover", className)} />;
  }
  return <StudyPackPosterArt pack={pack} photo={pack.banner_url} subtitle={pack.banner_config?.subtitle} shape="wide" />;
}
