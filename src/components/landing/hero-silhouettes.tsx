"use client";

import { motion, type MotionValue, useReducedMotion, useTransform } from "framer-motion";
import { useT } from "@/i18n/client";

export function HeroSilhouettes({ progress, showLeftSilhouette }: { progress: MotionValue<number>; showLeftSilhouette: boolean }) {
  const reduce = useReducedMotion();
  const scale = useTransform(progress, [0, 1], [1, 1.22]);
  const opacity = useTransform(progress, [0, 0.9], [1, 0.25]);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <motion.div
        style={reduce ? undefined : { scale, opacity }}
        className="absolute inset-0 [background:radial-gradient(ellipse_at_50%_30%,hsl(var(--brand-600)/0.46),transparent_68%)]"
      />
      {showLeftSilhouette && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/images/silhouette-male.webp" alt="" className="absolute bottom-0 left-[4%] hidden h-[72%] w-auto opacity-60 lg:block [mask-image:linear-gradient(to_bottom,#000_72%,transparent)]" />
      )}
    </div>
  );
}

const defaultPhoto = "/images/sir-hero-color.webp";

export function HeroPortrait({ photo }: { photo?: string | null }) {
  const t = useT("landing.home.hero");

  return (
    <figure className="mx-auto w-full max-w-md text-center lg:max-w-full" data-testid="hero-portrait">
      <div className="relative mx-auto h-[clamp(19rem,91vw,29rem)] lg:h-[clamp(30rem,48vw,44rem)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo || defaultPhoto}
          onError={(event) => {
            if (event.currentTarget.getAttribute("src") !== defaultPhoto) event.currentTarget.src = defaultPhoto;
          }}
          alt=""
          fetchPriority="high"
          className="mx-auto h-full w-full object-contain object-bottom [mask-image:linear-gradient(to_bottom,#000_88%,transparent)]"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/hero-comma.png" alt="" className="absolute right-[4%] top-[7%] hidden h-[14%] w-auto opacity-90 lg:block" />
      </div>
      <figcaption className="mt-2 text-xl font-extrabold leading-snug text-white sm:text-2xl lg:hidden">
        {t("line2")} <span className="inline-block align-middle text-xs font-semibold text-brand-100">B.Sc</span>
      </figcaption>
    </figure>
  );
}
