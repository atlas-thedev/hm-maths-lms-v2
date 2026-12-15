import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, FileCheck2, FileText, TrendingUp, Trophy } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { Badge, Card, CardContent, MetricTile, PageHeader, buttonVariants } from "@/components/ui";
import { Reveal } from "@/components/motion";
import { RankTile, ScoreRing } from "@/components/portal/progress-widgets";
import { townKeys } from "@/lib/centers";
import { getCenters } from "@/lib/settings";
import { grade, pct, scopesOf, scopeTown, type Paper, type PaperMode, type PaperSubmission } from "@/lib/papers";
import { getPaperBoard } from "@/lib/paper-data";
import { getFormat, getT } from "@/i18n/server";
import { OnlinePaperPanel } from "./online-paper-panel";
import { PaperLeaderboard } from "./paper-leaderboard";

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
  const [t, tc, f, centers, paperText, rankingText] = await Promise.all([getT("portal.papers"), getT("common"), getFormat(), getCenters(), getT("portal.weeklyPaper"), getT("portal.ranks")]);
  const towns = townKeys(centers);
  const { data } = await db.from("papers").select("*").eq("id", paperId).maybeSingle();
  if (!data) notFound();
  const paper = data as Paper;
  const total = Number(paper.total_marks);
  const town = scopeTown(rawScope, towns);
  const scope = town ?? "island";

  const [{ data: mineRow }, { data: subRow }, { data: isEnrolled }] = await Promise.all([
    db.from("paper_marks").select("marks, remark, mode, marked_pdf_path").eq("paper_id", paperId).eq("student_id", user.id).maybeSingle(),
    db.from("paper_submissions").select("*").eq("paper_id", paperId).eq("student_id", user.id).maybeSingle(),
    paper.class_id && profile.role === "student"
      ? db.rpc("has_class_access", { p_class: paper.class_id })
      : Promise.resolve({ data: true }),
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

  const questionAccess = profile.role !== "student" ? "preview" : isEnrolled === true || mine ? "scheduled" : "none";
  const canSeeMarksheet = Boolean(
    !paper.online_enabled ||
      profile.role !== "student" ||
      mine ||
      submission?.status === "submitted" ||
      submission?.status === "graded"
  );

  const defaultMode: PaperMode = mine?.mode ?? "physical";
  const mode: PaperMode = rawMode === "online" || rawMode === "physical" ? rawMode : defaultMode;

  const [board, island, local] = await Promise.all([
    getPaperBoard(db, paperId, town, 100, mode),
    getPaperBoard(db, paperId, null, 500, defaultMode),
    profile.town ? getPaperBoard(db, paperId, profile.town, 500, defaultMode) : Promise.resolve([]),
  ]);

  const meIsland = island.find((r) => r.is_me);
  const meTown = local.find((r) => r.is_me);
  const entrants = island[0]?.entrants ?? 0;
  const ahead = meIsland && entrants > 1 ? Math.round((island.filter((r) => r.marks < meIsland.marks).length / (entrants - 1)) * 100) : null;
  const avg = island.length ? island.reduce((s, r) => s + r.marks, 0) / island.length : 0;

  const scopes = scopesOf(towns).map((value) => ({
    value,
    label: value === "island" ? t("scope.island") : tc(`towns.${value}`),
  }));

  return (
    <div className="space-y-6">
      <Link href={paper.class_id ? "/dashboard/classes/" + paper.class_id + "?month=" + paper.paper_date.slice(0, 7) + "#papers" : "/dashboard/papers"} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-primary">
        <ArrowLeft className="h-4 w-4" /> {paper.class_id ? paperText("backToClass") : t("back")}
      </Link>
      <PageHeader
        title={paper.title}
        icon={FileText}
        description={[f.date(paper.paper_date), tc(`paperTypes.${paper.paper_type}`), t("outOf", { total })].join(" · ")}
      >
        {mine?.marked_pdf_path && (
          <a
            href={`/api/files/answer-sheets?path=${encodeURIComponent(mine.marked_pdf_path)}&download=1`}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ size: "sm" })}
          >
            <FileCheck2 className="h-4 w-4" /> {paperText("markedPdf")}
          </a>
        )}
        {!paper.online_enabled && file(paper.paper_path) && (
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
          isEnrolled={isEnrolled === true}
          questionAccess={questionAccess}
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
                      {rankingText(mine.mode === "online" ? "onlinePapers" : "physicalHall")}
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
                      <FileCheck2 className="h-3.5 w-3.5" /> {paperText("markedPdf")}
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

      <PaperLeaderboard paperId={paperId} initialBoard={board} initialScope={scope} initialMode={mode}
        defaultMode={defaultMode} scopes={scopes} />
    </div>
  );
}
