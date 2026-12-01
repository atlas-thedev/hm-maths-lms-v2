import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, FileCheck2, FileText, Globe, TrendingUp, Trophy } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { Badge, Card, CardContent, MetricTile, PageHeader, buttonVariants } from "@/components/ui";
import { Reveal } from "@/components/motion";
import { FilterTabs, Leaderboard, type BoardRow } from "@/components/leaderboard";
import { RankTile, ScoreRing } from "@/components/portal/progress-widgets";
import { townKeys } from "@/lib/centers";
import { getCenters } from "@/lib/settings";
import { grade, pct, scopesOf, scopeTown, type Paper, type PaperMode, type PaperSubmission } from "@/lib/papers";
import { getPaperBoard } from "@/lib/paper-data";
import { getFormat, getT } from "@/i18n/server";
import { OnlinePaperPanel } from "./online-paper-panel";

const file = (p: string | null) => (p ? `/api/files/papers?path=${encodeURIComponent(p)}` : null);

export default async function PaperResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ paperId: string }>;
  searchParams: Promise<{ scope?: string; mode?: string }>;
}) {
  const [{ paperId }, { scope: rawScope, mode: rawMode }] = await Promise.all([params, searchParams]);
  const { db, user, profile } = await requireUser();
  const [t, tc, f, centers] = await Promise.all([getT("portal.papers"), getT("common"), getFormat(), getCenters()]);
  const towns = townKeys(centers);
  const { data } = await db.from("papers").select("*").eq("id", paperId).maybeSingle();
  if (!data) notFound();
  const paper = data as Paper;
  const total = Number(paper.total_marks);
  const town = scopeTown(rawScope, towns);
  const scope = town ?? "island";

  const [{ data: mineRow }, { data: subRow }, enrollmentCheck] = await Promise.all([
    db.from("paper_marks").select("marks, remark, mode, marked_pdf_path").eq("paper_id", paperId).eq("student_id", user.id).maybeSingle(),
    db.from("paper_submissions").select("*").eq("paper_id", paperId).eq("student_id", user.id).maybeSingle(),
    paper.class_id && profile.role === "student"
      ? db
          .from("enrollments")
          .select("id, status, access_until")
          .eq("student_id", user.id)
          .eq("class_id", paper.class_id)
          .eq("status", "approved")
          .limit(5)
      : Promise.resolve({ data: [{ id: "open", status: "approved", access_until: null }] }),
  ]);

  const mine = mineRow
    ? {
        marks: Number(mineRow.marks),
        remark: (mineRow.remark as string | null) ?? null,
        mode: ((mineRow.mode as string | null) ?? "physical") as PaperMode,
        marked_pdf_path: (mineRow.marked_pdf_path as string | null) ?? null,
      }
    : null;

  const submission: PaperSubmission | null = subRow
    ? {
        ...(subRow as unknown as PaperSubmission),
        marks: subRow.marks === null || subRow.marks === undefined ? null : Number(subRow.marks),
        page_paths: Array.isArray(subRow.page_paths) ? (subRow.page_paths as string[]) : [],
      }
    : null;

  const nowMs = Date.now();
  const isEnrolled =
    !paper.class_id ||
    profile.role !== "student" ||
    Boolean(
      (enrollmentCheck.data ?? []).some(
        (e: any) => e.status === "approved" && (!e.access_until || new Date(e.access_until).getTime() > nowMs)
      )
    );

  const unlockIso = paper.online_opens_at ?? paper.physical_ends_at ?? null;
  const isPaperDownloadLocked = Boolean(paper.online_enabled && unlockIso && nowMs < new Date(unlockIso).getTime() && profile.role === "student");
  const canSeeMarksheet = Boolean(
    !paper.online_enabled ||
      profile.role !== "student" ||
      mine ||
      submission?.status === "submitted" ||
      submission?.status === "graded"
  );

  // Default leaderboard category: match student's own mode if online, else physical hall
  const mode: PaperMode =
    rawMode === "online" ? "online" : rawMode === "physical" ? "physical" : mine?.mode === "online" ? "online" : "physical";

  const [board, island, local] = await Promise.all([
    getPaperBoard(db, paperId, town, 100, mode),
    getPaperBoard(db, paperId, null, 500, mode),
    profile.town ? getPaperBoard(db, paperId, profile.town, 500, mode) : Promise.resolve([]),
  ]);

  const meIsland = island.find((r) => r.is_me);
  const meTown = local.find((r) => r.is_me);
  const entrants = island[0]?.entrants ?? 0;
  const ahead = meIsland && entrants > 1 ? Math.round((island.filter((r) => r.marks < meIsland.marks).length / (entrants - 1)) * 100) : null;
  const avg = island.length ? island.reduce((s, r) => s + r.marks, 0) / island.length : 0;

  const rows: BoardRow[] = board.map((r, i) => ({
    key: `${r.student_code ?? i}-${i}`,
    rank: r.rank,
    name: r.full_name,
    isMe: r.is_me,
    premium: r.premium,
    note: r.attempt > 1 ? `(${tc(`attempts.${r.attempt}`)})` : undefined,
    sub: [r.student_code, tc(`towns.${r.town}`)].filter(Boolean).join(" · "),
    side: r.school ?? undefined,
    main: `${r.marks}`,
    mainLabel: `${r.pct}%`,
  }));

  const buildHref = (nextScope: string, nextMode: PaperMode) => {
    const q = new URLSearchParams();
    if (nextScope !== "island") q.set("scope", nextScope);
    if (nextMode !== "physical") q.set("mode", nextMode);
    const qs = q.toString();
    return `/dashboard/papers/${paperId}${qs ? `?${qs}` : ""}`;
  };

  const tabs = scopesOf(towns).map((s) => ({
    value: s,
    label: s === "island" ? t("scope.island") : tc(`towns.${s}`),
    href: buildHref(s, mode),
  }));

  const modeTabs = [
    { value: "physical", label: "Physical Hall", href: buildHref(scope, "physical") },
    { value: "online", label: "Online Papers", href: buildHref(scope, "online") },
  ];

  return (
    <div className="space-y-6">
      <Link href="/dashboard/papers" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-primary">
        <ArrowLeft className="h-4 w-4" /> {t("back")}
      </Link>
      <PageHeader
        title={paper.title}
        icon={FileText}
        description={[f.date(paper.paper_date), tc(`paperTypes.${paper.paper_type}`), t("outOf", { total })].join(" · ")}
      >
        {paper.online_enabled && <Badge variant="info" className="h-8 px-3"><Globe className="mr-1 h-3.5 w-3.5" /> Online Available</Badge>}
        {mine?.marked_pdf_path && (
          <a
            href={`/api/files/answer-sheets?path=${encodeURIComponent(mine.marked_pdf_path)}&download=1`}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ size: "sm" })}
          >
            <FileCheck2 className="h-4 w-4" /> Download Marked PDF
          </a>
        )}
        {!isPaperDownloadLocked && file(paper.paper_path) && (
          <a href={file(paper.paper_path)!} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Download /> {t("paperFile")}
          </a>
        )}
        {canSeeMarksheet && file(paper.answers_path) && (
          <a href={file(paper.answers_path)!} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Download /> {t("answersFile")}
          </a>
        )}
      </PageHeader>
      {paper.description && <p className="-mt-3 max-w-3xl text-sm text-muted-foreground">{paper.description}</p>}

      {(paper.online_enabled || submission) && (
        <OnlinePaperPanel
          paper={paper}
          userId={user.id}
          initialSubmission={submission}
          hasPhysicalMark={mine?.mode === "physical"}
          isEnrolled={isEnrolled}
          markedPdfPath={mine?.marked_pdf_path ?? null}
        />
      )}

      <Reveal>
        <Card className="overflow-hidden">
          <CardContent className="grid grid-cols-1 items-center gap-5 p-5 sm:p-5 sm:pt-5 md:grid-cols-[auto_1fr]">
            {mine ? (
              <>
                <div className="flex flex-col items-center">
                  <ScoreRing
                    value={pct(mine.marks, total)}
                    size={148}
                    label={t("marksOf", { marks: mine.marks, total })}
                    sub={`${t("grade")} ${grade(pct(mine.marks, total))}`}
                  />
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                    <Badge variant={mine.mode === "online" ? "info" : "secondary"}>
                      {mine.mode === "online" ? "Online Category" : "Physical Hall"}
                    </Badge>
                  </div>
                  {mine.remark && <p className="mt-2 max-w-[180px] text-center text-xs text-muted-foreground">“{mine.remark}”</p>}
                  {mine.marked_pdf_path && (
                    <a
                      href={`/api/files/answer-sheets?path=${encodeURIComponent(mine.marked_pdf_path)}&download=1`}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonVariants({ variant: "outline", size: "sm", className: "mt-3" })}
                    >
                      <FileCheck2 className="h-3.5 w-3.5" /> Marked PDF
                    </a>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <RankTile label={t("islandRank")} rank={meIsland?.rank ?? null} of={entrants} />
                  <RankTile
                    icon="pin"
                    tone="info"
                    label={t("townRank", { town: profile.town ? tc(`towns.${profile.town}`) : "" })}
                    rank={meTown?.rank ?? null}
                    of={local[0]?.entrants}
                  />
                  <MetricTile icon={TrendingUp} tone="success" label={t("ahead")} value={ahead === null ? tc("dash") : `${ahead}%`} />
                  <MetricTile icon={Trophy} tone="highlight" label={t("classAvg")} value={island.length ? `${pct(avg, total)}%` : tc("dash")} />
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground md:col-span-2">{t("noMarkYet")}</p>
            )}
          </CardContent>
        </Card>
      </Reveal>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">
              <Trophy className="h-5 w-5 text-medal-gold-to" /> {t("board")}
            </h2>
            <FilterTabs id="paper-mode" items={modeTabs} active={mode} />
          </div>
          <FilterTabs id="paper-scope" items={tabs} active={scope} />
        </div>
        {mode === "online" && (
          <p className="text-xs text-muted-foreground">
            Showing Online Paper submissions only, ranked separately from Physical Hall papers to keep hall rankings fair.
          </p>
        )}
        <Leaderboard
          rows={rows}
          emptyLabel={mode === "online" ? "No graded online submissions for this paper yet." : t("boardEmpty")}
          youLabel={t("you")}
          premiumLabel={tc("premium.name")}
          meLabel={tc("premium.yourPosition")}
        />
      </section>
    </div>
  );
}
