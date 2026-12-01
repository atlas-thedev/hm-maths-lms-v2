import { Palette } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { PageHeader } from "@/components/ui/misc";
import { getBrand, getSiteData } from "@/lib/settings";
import { getPublicTimetable } from "@/lib/timetable";
import { getT } from "@/i18n/server";
import { PostStudioClient } from "./post-studio-client";
import { DEFAULT_TIMETABLE_ROWS, type ScheduleSlotRow } from "./templates";

export async function generateMetadata() {
  return { title: (await getT("admin.nav"))("postStudio") };
}

export default async function AdminPostStudioPage() {
  await requireAdmin();
  const [brand, site, timetable] = await Promise.all([getBrand(), getSiteData(), getPublicTimetable()]);

  // Build real default timetable rows from live DB if available (prefer an entry with actual scheduled times, not "Pending")
  const firstScheduled = timetable.find(
    (e) => e.slots.length > 0 && e.slots.some((s) => s.day_label && !/pending/i.test(s.day_label))
  );
  const defaultTimetable: ScheduleSlotRow[] = firstScheduled
    ? firstScheduled.slots.slice(0, 5).map((s) => ({
        center: s.center_key,
        hall: s.hall_name || s.center_key,
        time: [s.day_label, s.time_label !== "-" ? s.time_label : ""].filter(Boolean).join(" · "),
      }))
    : DEFAULT_TIMETABLE_ROWS;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Post Studio"
        description="Edit Sinhala and English posters for Facebook, Instagram, and WhatsApp."
        icon={Palette}
      />
      <PostStudioClient
        logoUrl={brand.logo.image}
        defaultVoice={site.contact.phone}
        defaultWhatsapp={site.contact.whatsapp}
        defaultTeacher={brand.owner}
        defaultTimetable={defaultTimetable}
      />
    </div>
  );
}
