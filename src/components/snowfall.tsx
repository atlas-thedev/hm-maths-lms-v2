"use client";

import { createContext, useContext, useEffect, useState, type CSSProperties } from "react";
import { Pause, Play, Snowflake } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";
import styles from "./snowfall.module.css";

// Stable positions and staggered starts keep the first frame consistent across hydration.
function flake(i: number, bright: boolean) {
  const crystal = i % (bright ? 4 : 8) === 0;
  const size = crystal ? (bright ? 17 : 13) + i % 7 : (bright ? 3 : 2) + i % 4;
  const seconds = (bright ? 11 : 15) + (i * 13) % 17;
  const style = {
    left: ((i * 61.803 + 3) % 100).toFixed(2) + "%",
    width: size, height: size,
    opacity: (bright ? 0.55 : 0.38) + (i % 5) * 0.1,
    animationDuration: seconds + "s",
    animationDelay: -seconds * ((i * 37 + 13) % 101) / 101 + "s",
    "--drift": ((i * 23) % 85 - 42) + "px",
  } as CSSProperties;
  return <span key={i} style={style}>{crystal && <Snowflake size={size} strokeWidth={1.6} />}</span>;
}

const flakes = Array.from({ length: 60 }, (_, i) => flake(i, false));
const brightFlakes = Array.from({ length: 56 }, (_, i) => flake(i + 60, true));

const SnowContext = createContext<{ paused: boolean | null; toggle: () => void } | null>(null);

export function Snowfall({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [paused, setPaused] = useState<boolean | null>(null);
  useEffect(() => {
    try { setPaused(localStorage.getItem("hm:snow-paused") === "1"); }
    catch { setPaused(false); }
  }, []);

  // Keep the focus on answers, reading material, payment forms and video playback.
  const dashboardHome = ["/dashboard", "/admin", "/admin/owner", "/dev"].includes(path);
  const visible = dashboardHome || (/^\/(?:$|store$|gallery|results|combined-maths-classes|timetable|dashboard)/.test(path)
    && !/^\/dashboard\/(exams|papers|payments|classes\/|store\/)/.test(path));

  function toggle() {
    setPaused(!paused);
    try { localStorage.setItem("hm:snow-paused", paused ? "0" : "1"); } catch { /* session only */ }
  }

  return (
    <SnowContext.Provider value={visible ? { paused, toggle } : null}>
      {children}
      {visible && paused === false && (
        <div aria-hidden="true" className={cn(styles.sky, dashboardHome && styles.dashboard)}>
          {dashboardHome ? brightFlakes : flakes}
        </div>
      )}
    </SnowContext.Provider>
  );
}

// Inside the landing hero, beneath its copy and portrait. Both layers share one pause control.
export function LandingSnow() {
  const snow = useContext(SnowContext);
  if (snow?.paused !== false) return null;
  return <div aria-hidden="true" className={cn(styles.sky, styles.hero)}>{brightFlakes}</div>;
}

export function SnowControl({ className }: { className?: string }) {
  const snow = useContext(SnowContext);
  const t = useT("common.snow");
  if (!snow) return null;
  const label = t(snow.paused ? "resume" : "pause");
  const Status = snow.paused ? Play : Pause;
  return (
    <button type="button" onClick={snow.toggle} title={label} aria-label={label}
      className={cn("relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition hover:bg-sky-400/15 active:scale-95 motion-reduce:!hidden print:!hidden", className)}>
      <Snowflake aria-hidden size={21} />
      <Status aria-hidden size={10} className="absolute bottom-1 right-1 fill-current" />
    </button>
  );
}
