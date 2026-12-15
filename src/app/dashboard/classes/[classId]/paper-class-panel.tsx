import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CalendarDays, CheckCircle2, Clock, Download, FileText, Lock, Trophy } from "lucide-react";
import { Badge, Card, CardContent, CardHeader, IconTile, ListRow, buttonVariants } from "@/components/ui";
import { getFormat, getT } from "@/i18n/server";

type ClassPaper = {
  id: string;
  title: string;
  paper_date: string;
  total_marks: number;
  online_enabled: boolean;
  physical_ends_at: string | null;
  online_opens_at: string | null;
  online_closes_at: string | null;
};

type PaperMark = { marks: number; mode: string; markedPdfPath: string | null };
type PaperSubmission = { status: string; extensionMinutes: number };

export async function PaperClassPanel({ month, papers, marks, submissions, now, schedule }: {
  month: string;
  papers: ClassPaper[];
  marks: Map<string, PaperMark>;
  submissions: Map<string, PaperSubmission>;
  now: number;
  schedule: ReactNode;
}) {
  const [t, paperText, f] = await Promise.all([getT("portal.paperClass"), getT("portal.weeklyPaper"), getFormat()]);
  const entries = papers.map((paper) => {
    const mark = marks.get(paper.id);
    const submission = submissions.get(paper.id);
    const opensAt = paper.online_opens_at ?? paper.physical_ends_at;
    const closeMs = paper.online_closes_at
      ? Date.parse(paper.online_closes_at) + (submission?.extensionMinutes ?? 0) * 60_000
      : null;
    const opens = opensAt ? Date.parse(opensAt) : null;
    const closesAt = closeMs === null ? null : new Date(closeMs).toISOString();

    if (mark || submission?.status === "graded") {
      return { paper, mark, opens, status: "graded" as const, label: mark ? `${mark.marks} / ${Number(paper.total_marks)}` : paperText("graded"), when: f.date(paper.paper_date) };
    }
    if (submission?.status === "submitted") {
      return { paper, mark, opens, status: "submitted" as const, label: paperText("submitted"), when: f.date(paper.paper_date) };
    }
    if (!paper.online_enabled) {
      return { paper, mark, opens, status: "details" as const, label: t("details"), when: f.date(paper.paper_date) };
    }
    if (opens !== null && now < opens) {
      return { paper, mark, opens, status: "upcoming" as const, label: t("upcoming"), when: paperText("opensAt", { date: f.dateTime(opensAt) }) };
    }
    if (closeMs !== null && now > closeMs + 120_000) {
      return { paper, mark, opens, status: "closed" as const, label: t("closed"), when: f.date(paper.paper_date) };
    }
    return { paper, mark, opens, status: "open" as const, label: t("open"), when: closesAt ? paperText("closesAt", { date: f.dateTime(closesAt) }) : f.date(paper.paper_date) };
  });
  const featured = entries.find((entry) => entry.status === "open")
    ?? entries.filter((entry) => entry.status === "upcoming").sort((a, b) => a.opens! - b.opens!)[0];
  const remaining = entries.filter((entry) => entry !== featured);
  const variants = { graded: "success", submitted: "success", details: "secondary", upcoming: "info", closed: "secondary", open: "default" } as const;

  return (
    <div className="space-y-5" data-testid="paper-class-room">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.65fr)_minmax(16rem,1fr)]">
        <section id="papers" className="space-y-4 scroll-mt-24">
          <h2 className="font-display text-xl font-bold">{t("monthPapers", { month: f.month(month) })}</h2>
          {featured && (
            <Card className="rounded-3xl border-primary/20 bg-gradient-brand-soft p-5 sm:p-7">
              <div className="flex items-start gap-3">
                <IconTile icon={FileText} tone="brand" variant="solid" size="lg" className="shrink-0" />
                <div className="min-w-0">
                  <Badge variant={variants[featured.status]}>{featured.label}</Badge>
                  <h3 className="mt-1 font-display text-2xl font-bold leading-tight [overflow-wrap:anywhere]">{featured.paper.title}</h3>
                </div>
              </div>
              <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                {featured.status === "open" ? <Clock className="h-4 w-4 shrink-0" /> : <Lock className="h-4 w-4 shrink-0" />}
                {featured.when}
              </p>
              <Link href={`/dashboard/papers/${featured.paper.id}`} className={buttonVariants({ variant: "gradient", className: "mt-3" })}>
                {featured.status === "open" ? paperText("open") : t("details")} <ArrowRight className="h-4 w-4" />
              </Link>
            </Card>
          )}
          {remaining.length > 0 && (
            <Card>
              {featured && <CardHeader icon={CheckCircle2} title={t("paperList")} />}
              <CardContent className={featured ? undefined : "pt-4 sm:pt-5"}>
                <ul className="divide-y rounded-2xl border">
                  {remaining.map(({ paper, mark, status, label, when }) => (
                    <li key={paper.id} className="flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/dashboard/papers/${paper.id}`} className="font-semibold hover:text-primary [overflow-wrap:anywhere]">{paper.title}</Link>
                          <Badge variant={variants[status]}>{label}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{when}</p>
                      </div>
                      {mark?.markedPdfPath ? (
                        <a href={`/api/files/answer-sheets?path=${encodeURIComponent(mark.markedPdfPath)}&download=1`}
                          className={buttonVariants({ variant: "outline", size: "sm" })}>
                          <Download className="h-4 w-4" /> {paperText("markedPdf")}
                        </a>
                      ) : (
                        <Link href={`/dashboard/papers/${paper.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                          {status === "graded" ? t("viewMarks") : t("details")}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          {entries.length === 0 && (
            <Card padding="md"><p className="text-sm text-muted-foreground">{t("monthEmpty")}</p></Card>
          )}
        </section>

        <div className="space-y-4">
          {schedule && (
            <Card id="live" className="scroll-mt-24">
              <CardHeader icon={CalendarDays} title={t("schedule")} />
              <CardContent>{schedule}</CardContent>
            </Card>
          )}
          <ListRow href="/dashboard/papers" icon={Trophy} tone="highlight" title={paperText("results")} chevron className="bg-card shadow-soft" />
        </div>
      </div>

    </div>
  );
}
