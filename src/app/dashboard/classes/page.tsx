import { myClassBonuses } from "@/lib/access-rules";
import Link from "next/link";
import { ArrowRight, BookOpen, CalendarClock, Clock, FileText, Film, IdCard, Laptop, MapPin, PlayCircle, Radio } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getMyEnrollments, getMyStudyPackRecordings, liveWindow } from "@/lib/data";
import { ClassBanner } from "@/components/class-banner";
import { Badge } from "@/components/ui/badge";
import { MonthSwitcher } from "@/components/month-switcher";
import { buttonVariants } from "@/components/ui/button";
import { Alert, EmptyState, PageHeader } from "@/components/ui/misc";
import type { Lesson } from "@/lib/types";
import { getFormat, getT } from "@/i18n/server";
import { accessOpen, cn, currentMonth, daysUntil, formatLKR, isComboChildEnrollment, isPackChildEnrollment } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getT("portal.nav"))("classes") };
}

type LessonLite = Pick<Lesson, "id" | "class_id" | "month" | "youtube_url" | "tute_pdf_url" | "live_start_time" | "duration_minutes" | "is_cancelled">;

/**
 * My Classes: every paid month as a card in ONE grid (live first, then open months, newest first; expired last),
 * so cards sit side by side instead of one short row per month. A card shows the days of access left
 * (approval + ACCESS_DAYS); tapping it opens that month's recordings and tutes, or — once access has run out —
 * the store page to buy it again. During a live class's join window the card also shows "Live now — Join".
 */
export default async function MyClassesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const { month: picked } = await searchParams;
  const { db, user } = await requireUser();
  const [t, tc, f] = await Promise.all([getT("portal.classes"), getT("common"), getFormat()]);
  const [enrollments, packRecordings, bonuses] = await Promise.all([getMyEnrollments(db, user.id), getMyStudyPackRecordings(db), myClassBonuses()]);
  const includedPacks = packRecordings.sort((a, b) => a.title.localeCompare(b.title));
  const endDate = (expiresAt: string) => f.date(new Date(Date.parse(expiresAt) - 1).toISOString());
  const endDates = [...new Set(includedPacks.map((pack) => endDate(pack.expires_at)))];
  // Only the class grid combines benefits with enrollments. Payment history stays independent.
  const paid = [
    ...enrollments.filter(e => e.status === "approved" && e.classes &&
      !bonuses.some(b => b.class_id === e.class_id && b.month === e.month)),
    ...bonuses.map(b => ({ ...b, id: `bonus-${b.class_id}-${b.month}`, status: "approved" as const })),
  ];
  const ids = [...new Set(paid.map((e) => e.class_id))];
  // RLS returns lessons only for the months this student paid for.
  const { data } = ids.length
    ? await db.from("lessons").select("id, class_id, month, youtube_url, tute_pdf_url, live_start_time, duration_minutes, is_cancelled").in("class_id", ids)
    : { data: [] };
  const lessons = (data ?? []) as LessonLite[];
  const now = Date.now();
  const thisMonth = currentMonth();

  const openPaidMonthsByClass = new Map<string, Set<string>>();
  for (const e of paid) {
    if (!accessOpen(e, now)) continue;
    const s = openPaidMonthsByClass.get(e.class_id) ?? new Set<string>();
    s.add(e.month);
    openPaidMonthsByClass.set(e.class_id, s);
  }

  const cards = paid.map((e) => {
    const ls = lessons.filter((l) => l.class_id === e.class_id && l.month === e.month);
    const sessions = ls.map((l) => ({ l, w: liveWindow(l, e.classes!.duration_minutes, now) })).filter((x) => x.w && !x.w.ended && !x.w.cancelled)
      .sort((a, b) => a.w!.startISO.localeCompare(b.w!.startISO));
    const open = accessOpen(e, now);
    const paidMonthsForClass = openPaidMonthsByClass.get(e.class_id);
    const extraPastMonths = open
      ? new Set(
          lessons
            .filter((l) => l.class_id === e.class_id && l.month < e.month && !paidMonthsForClass?.has(l.month))
            .map((l) => l.month),
        ).size
      : 0;
    return {
      e, open, left: open && e.access_until ? daysUntil(e.access_until, now) : null,
      recordings: ls.filter((l) => l.youtube_url).length, tutes: ls.filter((l) => l.tute_pdf_url).length,
      extraPastMonths,
      liveNow: open ? sessions.find((x) => x.w!.open) ?? null : null, next: open ? sessions[0] ?? null : null,
    };
  }).sort((a, b) => Number(!!b.liveNow) - Number(!!a.liveNow) || Number(b.open) - Number(a.open)
    || Number(b.e.month === thisMonth) - Number(a.e.month === thisMonth)
    || b.e.month.localeCompare(a.e.month) || a.e.classes!.title.localeCompare(b.e.classes!.title));
  const months = [...new Set(cards.map((c) => c.e.month))].sort((a, b) => b.localeCompare(a));
  const month = picked && months.includes(picked) ? picked : null;
  const shown = month ? cards.filter((c) => c.e.month === month) : cards;

  const pending = enrollments.filter((e) => e.status === "pending");
  const rejected = enrollments.filter((e) => e.status === "rejected");
  const list = (rows: typeof enrollments) => rows.map((e) => `${e.classes?.title ?? ""} · ${f.month(e.month)}`).join(", ");

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")} icon={BookOpen}>
        <Link href="/dashboard/profile#id" className={buttonVariants({ variant: "pink", size: "sm" })}><IdCard /> {t("myId")}</Link>
      </PageHeader>

      {includedPacks.length > 0 && (
        <section className="space-y-3 rounded-2xl border bg-card p-4 sm:p-5">
          <div>
            <h2 className="font-display text-lg font-bold">{t("includedPacks.title")}</h2>
            {endDates.length === 1 && <p className="text-sm text-muted-foreground">{t("includedPacks.until", { date: endDates[0] })}</p>}
          </div>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {includedPacks.map((pack) => (
              <li key={`${pack.pack_id}-${pack.class_id}`}>
                <Link href={`/dashboard/classes/${pack.class_id}?month=${pack.month}`}
                  className="flex items-center gap-2 rounded-xl border p-3 text-sm font-semibold hover:bg-accent">
                  <PlayCircle className="h-4 w-4 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">{pack.title}</span>
                  {endDates.length > 1 && <span className="text-xs font-normal text-muted-foreground">{endDate(pack.expires_at)}</span>}
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(pending.length > 0 || rejected.length > 0) && (
        <div className="space-y-2">
          {pending.length > 0 && <Alert>{t("pendingNote", { list: list(pending) })} <Link href="/dashboard/payments" className="font-semibold underline">{t("viewPayments")}</Link></Alert>}
          {rejected.length > 0 && <Alert variant="error">{t("rejectedNote", { list: list(rejected) })} <Link href="/dashboard/payments" className="font-semibold underline">{t("viewPayments")}</Link></Alert>}
        </div>
      )}

      {!cards.length ? (
        <EmptyState icon={BookOpen} title={t("empty")} description={t("emptyText")}>
          <Link href="/dashboard/store" className={buttonVariants({ size: "sm" })}>{t("goStore")}</Link>
        </EmptyState>
      ) : (
        <>
          {months.length > 1 && (
            <MonthSwitcher months={months} current={month} allLabel={t("all")} hrefBase="/dashboard/classes"
              labels={Object.fromEntries(months.map((m) => [m, f.month(m)]))} />
          )}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3" data-testid="class-grid">
            {shown.map(({ e, open, left, recordings, tutes, extraPastMonths, liveNow, next }) => {
              const cls = e.classes!;
              const href = open ? `/dashboard/classes/${e.class_id}?month=${e.month}` : `/dashboard/store/class/${e.class_id}?month=${e.month}`;
              const online = !cls.town || cls.town === "Online";
              return (
                <article key={e.id} data-testid="class-month-card"
                  className={cn("group relative flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:shadow-lg dark:border-white/10",
                    liveNow ? "border-destructive/40 ring-1 ring-destructive/20" : "border-border/80")}>
                  <div className="relative">
                    <ClassBanner cls={cls} month={e.month} className={cn(!open && "opacity-60 grayscale")} />
                    {/* Only an expired month is tagged; open months need no label. Top-right, clear of the banner's own badge. */}
                    {!open && (
                      <span className="absolute right-3 top-3 inline-flex items-center rounded-full bg-destructive px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
                        {t("month.expired")}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-2.5 p-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge>{tc(`classTypes.${cls.class_type}`)}</Badge>
                      <Badge variant="secondary">{f.month(e.month)}</Badge>
                      {extraPastMonths > 0 && (
                        <Badge variant="success" className="gap-1">
                          <Film className="h-3 w-3" />
                          {extraPastMonths === 1 ? t("month.pastUnlockedOne") : t("month.pastUnlocked", { n: extraPastMonths })}
                        </Badge>
                      )}
                    </div>
                    <h3 className="line-clamp-2 font-display font-semibold leading-snug group-hover:text-primary">
                      {/* The whole card opens the month's recordings; the Join button sits above this link. */}
                      <Link href={href} className="after:absolute after:inset-0">{cls.title}</Link>
                    </h3>
                    {cls.description && <p className="line-clamp-2 whitespace-pre-line text-sm text-muted-foreground">{cls.description}</p>}
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {left !== null && (
                        <span className={cn("flex items-center gap-1 font-semibold", left <= 3 ? "text-destructive" : "text-foreground/80")}
                          title={t("month.accessUntil", { date: f.dateTime(e.access_until) })}>
                          <Clock className="h-3.5 w-3.5" />{left <= 1 ? t("month.lastDay") : t("month.daysLeft", { n: left })}
                        </span>
                      )}
                      {!open ? (
                        <span className="font-semibold text-destructive">{t("month.ended", { date: f.date(e.access_until) })}</span>
                      ) : recordings || tutes ? (
                        <>
                          <span className="flex items-center gap-1"><PlayCircle className="h-3.5 w-3.5" />{t(recordings === 1 ? "month.recording" : "month.recordings", { n: recordings })}</span>
                          <span className="flex items-center gap-1"><FileText className="h-3.5 w-3.5" />{t(tutes === 1 ? "month.tute" : "month.tutes", { n: tutes })}</span>
                        </>
                      ) : <span>{t("month.nothing")}</span>}
                    </p>
                    {!liveNow && next && (
                      <p className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarClock className="h-3.5 w-3.5 shrink-0" />{t("month.nextLive", { date: f.dateTime(next.l.live_start_time) })}</p>
                    )}
                    {liveNow && (
                      <Link href={`${href}#live`} data-testid="join-live"
                        className="relative z-10 mt-1 flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-destructive px-4 text-sm font-bold text-white shadow-md shadow-destructive/25 transition hover:-translate-y-px">
                        <Radio className="h-4 w-4 animate-pulse" /> {t("month.liveNow")} · {t("month.join")}
                      </Link>
                    )}
                    <div className="mt-auto flex items-center justify-between gap-3 border-t pt-3">
                      <span className="min-w-0">
                        <span className="block font-display text-sm font-bold">{"kind" in e ? tc(e.kind === "combo" ? "classTypes.Combo" : "free") : isPackChildEnrollment(e) ? "Study Pack" : isComboChildEnrollment(e) ? tc("classTypes.Combo") : formatLKR(e.amount ?? cls.fee)}</span>
                        <span className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                          {online ? <Laptop className="h-3 w-3 shrink-0" /> : <MapPin className="h-3 w-3 shrink-0" />}
                          {/* Same wording as the banner: an "Online" class is open to physical students too. */}
                          {online ? t("month.physicalOnline") : tc(`towns.${cls.town}`)}
                        </span>
                      </span>
                      <span className={cn("flex items-center gap-1 whitespace-nowrap text-sm font-semibold", open ? "text-primary" : "text-destructive")}>
                        {t(open ? "month.open" : "month.renew")} <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
