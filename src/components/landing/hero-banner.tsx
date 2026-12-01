"use client";

import { useSite, useT } from "@/i18n/client";

function phone(number: string) {
  const digits = number.replace(/\D/g, "");
  return digits.length >= 9 ? `${digits.slice(0, 3)} ${digits.slice(3, 7)} ${digits.slice(7)}` : number;
}

export function HeroBanner() {
  const { contact } = useSite();
  const t = useT("landing.home.hero");
  return (
    <div className="min-w-0 text-center text-white lg:text-left">
      <p className="text-xs font-bold uppercase tracking-[0.15em] text-brand-100">{t("kicker")}</p>
      <h1 className="mt-2 font-display text-[clamp(1.9rem,4.15vw,4rem)] font-black uppercase leading-[1.06] tracking-tight">
        Combined <span className="block lg:underline lg:decoration-2 lg:underline-offset-[0.14em]">Mathematics</span>
      </h1>
      <p data-testid="hero-desktop-name" className="mt-7 hidden text-[clamp(2rem,4.25vw,3.7rem)] font-black leading-tight tracking-tight text-white lg:block">
        {t("line2")} <span className="inline-block align-middle text-xs font-semibold tracking-normal text-brand-100">B.Sc</span>
      </p>
      <p className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-semibold text-white/90 sm:text-sm lg:justify-start">
        <span>WhatsApp {phone(contact.whatsapp)}</span>
        <span>Voice {phone(contact.phone)}</span>
      </p>
    </div>
  );
}
