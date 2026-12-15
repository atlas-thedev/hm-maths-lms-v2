import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowDown, ArrowLeft, CalendarDays, CheckCircle2, Clock, Download, FileCheck2, FileText, Film, Globe, Lock, PlayCircle, Radio } from "lucide-react";
import { isStaffRole, requireUser } from "@/lib/auth";
import { getClassAccess, getLiveLinks, liveWindow } from "@/lib/data";
import { ClassBanner } from "@/components/class-banner";
import { LiveCountdown } from "@/components/live-countdown";
import { MonthSwitcher } from "@/components/month-switcher";
import { RecordingGrid, type RecordingItem } from "@/components/recording-grid";
import { Badge } from "@/components/ui/badge";
import { IconTile } from "@/components/ui/icon-tile";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/misc";
import type { Lesson } from "@/lib/types";
import { cn, isoToColomboLocal, shiftMonth } from "@/lib/utils";
import { getFormat, getScheduleLabel, getT } from "@/i18n/server";
import { formatDuration } from "@/lib/schedule";
import { youtubeId, youtubeThumb } from "@/lib/youtube";
import { PaperClassPanel } from "./paper-class-panel";

export default async function ClassroomPage({ params, searchParams }: {
  params: Promise<{ classId: string }>; searchParams: Promise<{ month?: string }>;
}) {
  const { classId } = await params;
  const { month: requested } = await searchParams;
  const paperText = await getT("portal.weeklyPaper");
  const { db, user, profile } = await requireUser();
  const [t, tc, f, sched] = await Promise.all([getT("portal.classroom"), getT("common"), getFormat(), getScheduleLabel()]);
  const access = await getClassAccess(db, user.id, classId, isStaffRole(profile.role), profile.al_year);
  if (!access) notFound();
  const { cls, months, unlockedMonths, unlockNote, targetClassIds } = access;
  const isPaperClass = cls.class_type === "Paper Class";
  if (!months.length) {
    if (cls.is_free) return <EmptyState icon={PlayCircle} title={cls.title} description={t("comingSoon")} />;
    redirect(`/dashboard/store/class/${classId}`);
  }
  const month = requested && months.includes(requested) ? requested : months[0];
  const isViewingUnlockedPast = unlockedMonths.includes(month);

  const [{ data }, { data: papersData }] = await Promise.all([
    db.from("lessons").select("*").in("class_id", targetClassIds).eq("month", month)
      .order("week_number").order("sort_order").order("created_at"),
    db.from("papers").select("id, title, paper_type, paper_date, total_marks, online_enabled, physical_ends_at, online_opens_at, online_closes_at")
      .in("class_id", targetClassIds).eq("is_published", true)
      .gte("paper_date", month + "-01").lt("paper_date", shiftMonth(month, 1) + "-01")
      .order("paper_date", { ascending: false }).order("created_at", { ascending: false }),
  ]);
  const lessons = (data ?? []) as Lesson[];
  const classPapers = (papersData ?? []) as {
    id: string; title: string; paper_type: string; paper_date: string; total_marks: number;
    online_enabled: boolean; physical_ends_at: string | null; online_opens_at: string | null; online_closes_at: string | null;
  }[];
  const paperIds = classPapers.map((p) => p.id);
  const [{ data: paperMarksData }, { data: paperSubsData }] = paperIds.length
    ? await Promise.all([
        db.from("paper_marks").select("paper_id, marks, mode, marked_pdf_path").eq("student_id", user.id).in("paper_id", paperIds),
        db.from("paper_submissions").select("paper_id, status, extension_minutes").eq("student_id", user.id).in("paper_id", paperIds),
      ])
    : [{ data: [] }, { data: [] }];
  const myPaperMark = new Map((paperMarksData ?? []).map((m: any) => [String(m.paper_id), { marks: Number(m.marks), mode: String(m.mode ?? "physical"), markedPdfPath: (m.marked_pdf_path as string | null) ?? null }]));
  const myPaperSub = new Map((paperSubsData ?? []).map((s) => [
    String(s.paper_id), { status: String(s.status), extensionMinutes: Number(s.extension_minutes) },
  ]));
  const now = Date.now();
  const liveSessions = lessons.map((l) => ({ l, w: liveWindow(l, cls.duration_minutes, now) })).filter((x) => x.w && !x.w.ended)
    .sort((a, b) => (a.l.live_start_time! < b.l.live_start_time! ? -1 : 1));
  const links = await getLiveLinks(db, liveSessions.filter((x) => x.w!.open).map((x) => x.l.id));
  const timetable = isPaperClass ? sched({ ...cls, schedule: null }) : sched(cls);
  // Newest recording first: the one a student is most likely looking for.
  const recordings = lessons.filter((l) => l.youtube_url).reverse();
  const materials = lessons.filter((l) => l.tute_pdf_url);
  const weekAgo = now - 7 * 86_400_000;
  const recordingItems: RecordingItem[] = recordings.map((l) => {
    const id = youtubeId(l.youtube_url);
    return {
      id: l.id, href: `/dashboard/classes/${l.class_id}/lessons/${l.id}`, title: l.title, description: l.description,
      week: l.week_number, tag: t("week", { n: l.week_number }), thumb: id ? youtubeThumb(id) : null,
      // Upload dates can be shared by unrelated lessons. Only use the scheduled Sri Lankan date.
      sessionKey: l.live_start_time ? `${l.class_id}:${isoToColomboLocal(l.live_start_time).slice(0, 10)}` : undefined,
      // "New" = the lesson itself is from the last week (not when it was uploaded: old months get bulk-uploaded).
      date: f.date(l.live_start_time ?? l.created_at), isNew: new Date(l.live_start_time ?? l.created_at).getTime() > weekAgo,
    };
  });
  const watermark = { userId: profile.id, mobile: profile.mobile, studentId: profile.student_id };
  // Recordings come first; the live block jumps to the top only while a class is live, and is hidden
  // when the month has no upcoming sessions.
  const liveOpen = liveSessions.some((x) => x.w!.open);
  const nextLive = liveSessions.find((x) => !x.w!.cancelled) ?? null;
  // Section tiles: what each part of the page holds, at a glance. Empty ones are shown muted and don't link.
  type Tile = { href: string; label: string; icon: typeof Radio; value: string; sub: string; empty: boolean; tone: "danger" | "brand" | "success"; hot?: boolean };
  const liveTile: Tile = {
    href: "#live", label: t("live"), icon: Radio, tone: "danger", hot: liveOpen, empty: !nextLive,
    value: liveOpen ? t("tiles.liveNow") : nextLive ? f.dateTime(nextLive.l.live_start_time) : t("tiles.noLive"),
    sub: liveSessions.length ? t("tiles.sessions", { n: liveSessions.length }) : t("tiles.noLiveSub"),
  };
  const tiles: Tile[] = [
    ...(liveOpen ? [liveTile] : []),
    {
      href: "#recordings", label: t("recordings"), icon: PlayCircle, tone: "brand", empty: !recordings.length,
      value: recordings.length ? t("tiles.videos", { n: recordings.length }) : t("tiles.notYet"),
      sub: recordings.length ? t("tiles.latest", { date: f.date(recordings[0].live_start_time ?? recordings[0].created_at) }) : t("tiles.afterClass"),
    },
    {
      href: "#materials", label: t("materials"), icon: FileText, tone: "success", empty: !materials.length,
      value: materials.length ? t("tiles.pdfs", { n: materials.length }) : t("tiles.noPdfs"),
      sub: materials.length ? t("tiles.download") : t("tiles.noPdfsSub"),
    },
    ...(!liveOpen ? [liveTile] : []),
  ];
  const monthLabels = Object.fromEntries(months.map((m) => [m, f.month(m)]));

  const liveSection = (
        <section id="live" className="scroll-mt-20">
          <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-semibold"><Radio className="h-5 w-5 text-destructive" /> {t("live")}</h2>
          {liveSessions.length ? (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {liveSessions.map(({ l, w }) => (
                <Card key={l.id} className={cn(w!.cancelled && "opacity-70")}>
                  <CardHeader>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {l.session_type === "extra" && <Badge variant="warning">{tc("schedule.types.extra")}</Badge>}
                      {w!.cancelled && <Badge variant="destructive">{tc("schedule.cancelled")}</Badge>}
                    </div>
                    <CardTitle className={cn("text-base", w!.cancelled && "line-through")}>{l.title}</CardTitle>
                    <p className="text-sm text-muted-foreground">{f.dateTime(l.live_start_time)} · {formatDuration(w!.minutes)}</p>
                    {l.description && <p className="whitespace-pre-line break-words text-sm text-muted-foreground">{l.description}</p>}
                  </CardHeader>
                  <CardContent>
                    {w!.cancelled
                      ? <p className="text-sm text-muted-foreground">{t("cancelledText")}</p>
                      : <LiveCountdown title={l.title} startISO={w!.startISO} endISO={w!.closeISO} liveUrl={links.get(l.id) ?? null} serverNow={new Date(now).toISOString()} watermark={watermark} protect={profile.role === "student"} />}
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : null}
        </section>
  );

  const paperSchedule = liveSessions.length > 0 ? (
    <ul className="divide-y">
      {liveSessions.map(({ l, w }) => (
        <li key={l.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
          <p className={cn("text-sm font-semibold [overflow-wrap:anywhere]", w!.cancelled && "line-through")}>{l.title}</p>
          <p className="text-xs text-muted-foreground">{f.dateTime(l.live_start_time)} · {formatDuration(w!.minutes)}</p>
          {w!.cancelled
            ? <Badge variant="destructive">{tc("schedule.cancelled")}</Badge>
            : <LiveCountdown title={l.title} startISO={w!.startISO} endISO={w!.closeISO} liveUrl={links.get(l.id) ?? null}
                serverNow={new Date(now).toISOString()} watermark={watermark} protect={profile.role === "student"} showJoinStatus={false} />}
        </li>
      ))}
    </ul>
  ) : null;

  return (
    <div className="space-y-8">
      <Link href={cls.is_free ? "/dashboard/free-zone" : "/dashboard/classes"} data-testid="classroom-back"
        className="-mb-4 inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-primary">
        <ArrowLeft className="h-4 w-4" /> {cls.is_free ? t("backFree") : t("back")}
      </Link>
      <div className="overflow-hidden rounded-2xl bg-card shadow-soft">
        {/* Phone: the normal 16:7 poster. The wide "strip" art squeezes the month name behind the timetable box on a narrow screen. */}
        <ClassBanner cls={cls} month={month} className="sm:hidden" />
        <ClassBanner cls={cls} month={month} shape="strip" className="hidden aspect-[16/3] sm:block" />
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex flex-wrap gap-2"><Badge>{tc(`classTypes.${cls.class_type}`)}</Badge>{cls.town && <Badge variant="secondary">{tc(`towns.${cls.town}`)}</Badge>}</div>
            <h1 className="mt-2 font-display text-2xl font-bold">{cls.title}</h1>
            {timetable && <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"><CalendarDays className="h-4 w-4 shrink-0" />{isPaperClass ? tc("schedule.onlinePapers", { timetable }) : timetable}</p>}
            {isPaperClass && cls.description && <p className="mt-3 whitespace-pre-line break-words text-sm text-muted-foreground">{cls.description}</p>}
          </div>
          <div className="flex min-w-0 flex-col gap-2 sm:items-end">
            {months.length > 1 && <MonthSwitcher months={months} current={month} labels={monthLabels} visible={4} hrefBase={`/dashboard/classes/${classId}`} className="w-full sm:w-auto" />}
            {!cls.is_free && <Link href={`/dashboard/store/class/${classId}`} className="text-xs font-semibold text-primary hover:underline">{t("otherMonths")}</Link>}
          </div>
        </div>
        {unlockedMonths.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-primary/5 px-5 py-3 text-xs dark:border-white/10">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" className="gap-1">
                <Film className="h-3 w-3" />
                {unlockNote ? t("pastUnlockedWithNote", { note: unlockNote }) : t("pastUnlockedBadge")}
              </Badge>
              <span className="text-muted-foreground">
                {isViewingUnlockedPast
                  ? t("pastUnlockedViewing")
                  : t("pastUnlockedHint", { n: unlockedMonths.length })}
              </span>
            </div>
            {!isViewingUnlockedPast && (
              <div className="flex flex-wrap items-center gap-1.5">
                {unlockedMonths.slice(0, 4).map((m) => (
                  <Link
                    key={m}
                    href={`/dashboard/classes/${classId}?month=${m}`}
                    className="rounded-full border border-primary/30 bg-card px-2.5 py-0.5 font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
                  >
                    {f.month(m)}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {isPaperClass ? (
        <PaperClassPanel month={month} papers={classPapers} marks={myPaperMark} submissions={myPaperSub} now={now}
          schedule={paperSchedule} />
      ) : (
        <>
          <nav aria-label={t("jumpTo")} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {tiles.map(({ href, label, icon, value, sub, empty, tone, hot }) => {
              const body = (
                <>
                  <IconTile icon={icon} tone={empty ? "neutral" : tone} variant={hot ? "solid" : "soft"} className={cn(hot && "animate-pulse")} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-muted-foreground">{label}</span>
                    <span className={cn("block truncate font-display text-[15px] font-bold leading-snug", empty && "text-muted-foreground")}>{value}</span>
                    <span className="block truncate text-xs text-muted-foreground">{sub}</span>
                  </span>
                  {!empty && <ArrowDown className="h-4 w-4 shrink-0 text-muted-foreground transition group-hover:translate-y-0.5 group-hover:text-primary" />}
                </>
              );
              const cls = cn("group flex min-w-0 items-center gap-3 rounded-2xl border bg-card p-3.5 shadow-soft dark:border-white/10",
                hot ? "border-destructive/40 ring-1 ring-destructive/20" : "border-border/80");
              return empty
                ? <div key={href} aria-disabled className={cn(cls, "opacity-70 shadow-none")}>{body}</div>
                : <a key={href} href={href} className={cn(cls, "transition hover:-translate-y-0.5 hover:shadow-lg")}>{body}</a>;
            })}
          </nav>

          {liveOpen && liveSection}

          {classPapers.length > 0 && (
            <section id="papers" className="scroll-mt-20">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 font-display text-xl font-semibold">
                  <span className="grid h-8 w-8 place-items-center rounded-lg bg-info/15"><FileCheck2 className="h-4 w-4 text-info" /></span>
                  {paperText("classTitle")}
                  <span className="rounded-full bg-muted px-2 text-xs font-bold tabular-nums text-muted-foreground">{classPapers.length}</span>
                </h2>
                <Link href="/dashboard/papers" className="text-xs font-semibold text-primary hover:underline">{paperText("results")} →</Link>
              </div>
              {classPapers.length ? (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {classPapers.map((p) => {
                    const mk = myPaperMark.get(p.id);
                    const st = myPaperSub.get(p.id)?.status;
                    const unlockIso = p.online_opens_at ?? p.physical_ends_at;
                    const locked = Boolean(p.online_enabled && unlockIso && now < new Date(unlockIso).getTime() && !mk);
                    const closed = Boolean(p.online_closes_at && now > Date.parse(p.online_closes_at));
                    return (
                      <div
                        key={p.id}
                        className="group flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-soft transition hover:border-primary/40 hover:shadow-md dark:border-white/10"
                      >
                        <Link href={`/dashboard/papers/${p.id}`} className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate font-semibold group-hover:text-primary">{p.title}</p>
                            {p.online_enabled && <Badge variant="info"><Globe className="mr-1 h-3 w-3" /> {paperText("online")}</Badge>}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {f.date(p.paper_date)} · {tc(`paperTypes.${p.paper_type}`)} · {paperText("marks", { n: Number(p.total_marks) })}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {mk ? (
                              <Badge variant="success"><CheckCircle2 className="mr-1 h-3 w-3" /> {mk.marks}/{Number(p.total_marks)} ({paperText(mk.mode === "online" ? "online" : "hall")})</Badge>
                            ) : st === "submitted" ? (
                              <Badge variant="warning">{paperText("submitted")}</Badge>
                            ) : locked ? (
                              <Badge variant="secondary"><Lock className="mr-1 h-3 w-3" /> {paperText("opensAt", { date: f.dateTime(unlockIso) })}</Badge>
                            ) : p.online_enabled ? (
                              <Badge variant="default"><Clock className="mr-1 h-3 w-3" /> {paperText(closed ? "closed" : "available")}</Badge>
                            ) : null}
                          </div>
                        </Link>
                        <div className="flex shrink-0 items-center gap-2">
                          {mk?.markedPdfPath && (
                            <a
                              href={`/api/files/answer-sheets?path=${encodeURIComponent(mk.markedPdfPath)}&download=1`}
                              target="_blank"
                              rel="noreferrer"
                              className={buttonVariants({ size: "sm" })}
                            >
                              <Download className="h-3.5 w-3.5" /> {paperText("markedPdf")}
                            </a>
                          )}
                          <Link href={`/dashboard/papers/${p.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                            {paperText("open")}
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground shadow-soft">
                  {paperText("classEmpty")}
                </p>
              )}
            </section>
          )}

        </>
      )}

      {(!isPaperClass || recordingItems.length > 0) && (
        <section id="recordings" className="scroll-mt-20">
          <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-semibold">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent"><PlayCircle className="h-4 w-4 text-primary" /></span>
            {t("recordings")}
            <span className="rounded-full bg-muted px-2 text-xs font-bold tabular-nums text-muted-foreground">{recordings.length}</span>
          </h2>
          {recordingItems.length
            ? <RecordingGrid items={recordingItems} />
            : <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground shadow-soft">{t("noRecordings")}</p>}
        </section>

      )}

      {(!isPaperClass || materials.length > 0) && (
        <section id="materials" className="scroll-mt-20">
          <h2 className="mb-4 flex items-center gap-2 font-display text-xl font-semibold">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-success-soft"><FileText className="h-4 w-4 text-success-soft-foreground" /></span>
            {t("materials")}
            <span className="rounded-full bg-muted px-2 text-xs font-bold tabular-nums text-muted-foreground">{materials.length}</span>
          </h2>
          {materials.length ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {materials.map((l) => (
                <div key={l.id} className="flex items-center gap-3 rounded-2xl bg-card p-4 shadow-soft">
                  <div className="rounded-lg bg-destructive/10 p-2.5 text-destructive"><FileText className="h-5 w-5" /></div>
                  <div className="min-w-0 flex-1"><p className="truncate font-medium">{l.title}</p><p className="text-xs text-muted-foreground">{t("week", { n: l.week_number })} · {t("pdfTute")}</p></div>
                  <a href={`/api/files/tute-pdfs?path=${encodeURIComponent(l.tute_pdf_url!)}&download=1`} className={buttonVariants({ size: "sm", variant: "outline" })}><Download /> {tc("actions.download")}</a>
                </div>
              ))}
            </div>
          ) : <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground shadow-soft"><Lock className="mr-1 inline h-4 w-4" />{t("noMaterials")}</p>}
        </section>

      )}

      {!isPaperClass && !liveOpen && liveSessions.length > 0 && liveSection}
    </div>
  );
}
