import Link from "next/link";
import { CalendarDays, CalendarPlus, Layers } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { asService } from "@/lib/db/pg";
import { getCenters, getHeroPromoSettings } from "@/lib/settings";
import { getAllTimetable } from "@/lib/timetable";
import { Card, CardContent, PageHeader, buttonVariants } from "@/components/ui";
import { HeroPromoForm, TimetableManagerForm } from "@/app/dev/timetable/timetable-forms";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  return { title: "Timetable & Calendar" };
}

export default async function AdminTimetablePage() {
  await requireAdmin();
  const [promo, entries, centers, classes] = await Promise.all([
    getHeroPromoSettings(),
    getAllTimetable(),
    getCenters(),
    asService(async (c) =>
      (await c.query(
        "SELECT id, title, target_year FROM public.classes WHERE is_active = true ORDER BY target_year DESC NULLS LAST, title ASC"
      )).rows as { id: string; title: string; target_year: number | null }[]
    ).catch(() => []),
  ]);

  const defaultYear = /^\d{4}$/.test(promo.year) ? Number(promo.year) : new Date().getFullYear() + 3;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Timetable & Calendar"
        description="Edit weekly class schedules, institute halls, batch times, and the home page intake banner. Changes appear live for students at /dashboard/timetable and /timetable."
        icon={CalendarDays}
      >
        <Link href="/admin/events" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <CalendarPlus className="h-4 w-4" /> Special Events Calendar
        </Link>
        <Link href="/admin/classes" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <Layers className="h-4 w-4" /> Class Live Sessions
        </Link>
      </PageHeader>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="flex items-center justify-between gap-3 p-4 sm:p-4 sm:pt-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Weekly Class Timetable</p>
              <p className="text-xs text-muted-foreground">Edit batch times, halls, and fees below (shown to students &amp; visitors).</p>
            </div>
            <Link href="/dashboard/timetable" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Student View
            </Link>
          </CardContent>
        </Card>
        <Card className="border-info/20 bg-info/5">
          <CardContent className="flex items-center justify-between gap-3 p-4 sm:p-4 sm:pt-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Events &amp; Special Dates</p>
              <p className="text-xs text-muted-foreground">Manage seminars, holiday notices, exam dates, and parent meetings.</p>
            </div>
            <Link href="/admin/events" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Manage Events
            </Link>
          </CardContent>
        </Card>
      </div>

      <div className="max-w-5xl space-y-6">
        <TimetableManagerForm initial={entries} centers={centers} classes={classes} defaultYear={defaultYear} />
        <HeroPromoForm initial={promo} />
      </div>
    </div>
  );
}
