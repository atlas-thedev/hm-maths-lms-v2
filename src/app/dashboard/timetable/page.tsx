import Link from "next/link";
import { myClassBonuses } from "@/lib/access-rules";
import { CalendarDays, CalendarPlus, Clock } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { Card, CardContent, PageHeader, buttonVariants } from "@/components/ui";
import { getCenters } from "@/lib/settings";
import { getPublicTimetable } from "@/lib/timetable";
import { accessOpen, currentMonth } from "@/lib/utils";
import { getFormat, getT } from "@/i18n/server";
import { StudentTimetableView } from "./student-timetable";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: (await getT("portal.nav"))("timetable") };
}

export default async function DashboardTimetablePage() {
  const { db, user, profile } = await requireUser();
  const [entries, centers, t, f, { data: mine }, { data: eventsData }, bonuses] = await Promise.all([
    getPublicTimetable(),
    getCenters(),
    getT("landing.timetablePage"),
    getFormat(),
    db.from("enrollments").select("class_id, status, month, access_until").eq("student_id", user.id).in("status", ["approved", "pending"]),
    db.from("events").select("id, title, starts_at, ends_at, venue").gte("starts_at", new Date().toISOString()).order("starts_at", { ascending: true }).limit(4),
    myClassBonuses(),
  ]);

  const cur = currentMonth();
  const ownership: Record<string, "owned" | "pending"> = {};
  for (const b of bonuses) ownership[b.class_id] = "owned";
  for (const e of (mine ?? []) as { class_id: string; status: string; month: string; access_until: string | null }[]) {
    if (e.status === "approved" && (e.access_until ? accessOpen(e) : e.month >= cur)) ownership[e.class_id] = "owned";
    else if (e.status === "pending" && !ownership[e.class_id]) ownership[e.class_id] = "pending";
  }

  const upcomingEvents = (eventsData ?? []) as { id: string; title: string; starts_at: string; ends_at: string | null; venue: string | null }[];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        icon={CalendarDays}
      >
        <Link href="/dashboard/events" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <CalendarPlus className="h-4 w-4" /> Upcoming Events
        </Link>
      </PageHeader>

      <StudentTimetableView
        entries={entries}
        centers={centers}
        myYear={profile.al_year ?? null}
        myTown={profile.town ?? null}
        ownership={ownership}
      />

      {upcomingEvents.length > 0 && (
        <Card>
          <CardContent className="space-y-3 p-5 sm:p-5 sm:pt-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-base font-bold">
                <CalendarPlus className="h-4 w-4 text-primary" /> Upcoming Calendar Events
              </h2>
              <Link href="/dashboard/events" className="text-xs font-semibold text-primary hover:underline">
                View all →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {upcomingEvents.map((ev) => (
                <div key={ev.id} className="rounded-xl border bg-muted/25 p-3">
                  <p className="truncate text-sm font-semibold">{ev.title}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    {f.dateTime(ev.starts_at)}
                    {ev.venue ? ` · ${ev.venue}` : ""}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
