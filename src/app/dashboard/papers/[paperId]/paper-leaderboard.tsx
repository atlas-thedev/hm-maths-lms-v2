"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Trophy } from "lucide-react";
import { FilterTabs, Leaderboard, type BoardRow } from "@/components/leaderboard";
import { useT } from "@/i18n/client";
import type { PaperLeaderRow, PaperMode } from "@/lib/papers";

export function PaperLeaderboard({ paperId, initialBoard, initialScope, initialMode, defaultMode, scopes }: {
  paperId: string;
  initialBoard: PaperLeaderRow[];
  initialScope: string;
  initialMode: PaperMode;
  defaultMode: PaperMode;
  scopes: { value: string; label: string }[];
}) {
  const t = useT("portal.papers");
  const tc = useT("common");
  const paperText = useT("portal.weeklyPaper");
  const rankingText = useT("portal.ranks");
  const params = useSearchParams();
  const rawScope = params.get("scope");
  const scope = scopes.find((item) => item.value === rawScope)?.value ?? "island";
  const rawMode = params.get("mode");
  const mode = rawMode === "physical" || rawMode === "online" ? rawMode : defaultMode;
  const usesInitial = scope === initialScope && mode === initialMode;
  const key = `${scope}:${mode}`;
  const [result, setResult] = useState<{ key: string; rows: PaperLeaderRow[] | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (usesInitial) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ scope, mode });
    fetch(`/api/papers/${paperId}/leaderboard?${query}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const { rows } = await response.json() as { rows: PaperLeaderRow[] };
        if (!controller.signal.aborted) setResult({ key, rows });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, rows: null });
      });
    return () => controller.abort();
  }, [paperId, scope, mode, key, usesInitial, attempt]);

  function select(nextScope: string, nextMode: PaperMode) {
    if (nextScope === scope && nextMode === mode) return;
    const url = new URL(window.location.href);
    if (nextScope === "island") url.searchParams.delete("scope");
    else url.searchParams.set("scope", nextScope);
    if (nextMode === defaultMode) url.searchParams.delete("mode");
    else url.searchParams.set("mode", nextMode);
    window.history.replaceState(null, "", url);
  }

  const source = usesInitial ? initialBoard : result?.key === key ? result.rows : undefined;
  const loading = source === undefined;
  const rows: BoardRow[] = (source ?? result?.rows ?? initialBoard).map((r, i) => ({
    key: `${r.student_code ?? i}-${i}`,
    rank: r.rank,
    name: r.full_name,
    isMe: r.is_me,
    premium: r.premium,
    note: r.attempt > 1 ? `(${tc(`attempts.${r.attempt}`)})` : undefined,
    sub: [r.student_code, tc(`towns.${r.town}`)].filter(Boolean).join(" · "),
    side: r.school ?? undefined,
    main: String(r.marks),
    mainLabel: `${r.pct}%`,
  }));

  return (
    <section className="space-y-4" data-testid="paper-leaderboard">
      <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Trophy className="h-5 w-5 text-medal-gold-to" /> {t("board")}
          </h2>
          <FilterTabs<PaperMode> id="paper-mode" items={[
            { value: "physical", label: rankingText("physicalHall") },
            { value: "online", label: rankingText("onlinePapers") },
          ]} active={mode} onChange={(value) => select(scope, value)} />
        </div>
        <FilterTabs id="paper-scope" items={scopes} active={scope} onChange={(value) => select(value, mode)} />
      </div>
      {mode === "online" && <p className="text-xs text-muted-foreground">{rankingText("modeHint")}</p>}
      <div className="relative" aria-live="polite" aria-busy={loading}>
        {source === null ? (
          <p className="min-h-24 py-8 text-center text-sm text-muted-foreground">
            <button type="button" className="font-semibold text-primary underline" onClick={() => {
              setResult(null);
              setAttempt((previous) => previous + 1);
            }}>{t("boardRetry")}</button>
          </p>
        ) : (
          <>
            <div className={loading ? "opacity-50" : undefined}>
              <Leaderboard rows={rows} emptyLabel={mode === "online" ? paperText("onlineEmpty") : t("boardEmpty")}
                youLabel={t("you")} premiumLabel={tc("premium.name")} meLabel={tc("premium.yourPosition")} />
            </div>
            {loading && <p className="absolute inset-x-0 top-3 mx-auto w-fit rounded-full border bg-card px-3 py-1 text-xs shadow-soft">{t("boardLoading")}</p>}
          </>
        )}
      </div>
    </section>
  );
}
