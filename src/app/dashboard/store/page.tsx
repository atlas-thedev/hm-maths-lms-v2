import { myClassBonuses } from "@/lib/access-rules";
import { getMyRecordingPacks } from "@/lib/recording-packs";
import { requireUser } from "@/lib/auth";
import { getMyStudyPackRecordings, getStudyPacks } from "@/lib/data";
import { StoreCatalog, parseStoreFilter, type ClassOwnership } from "@/components/store-catalog";
import { accessOpen, currentMonth } from "@/lib/utils";
import { PageHeader } from "@/components/ui/misc";
import { getT } from "@/i18n/server";
import type { ClassRow, Product } from "@/lib/types";

export async function generateMetadata() {
  return { title: (await getT("portal.nav"))("store") };
}

export default async function StorePage({ searchParams }: { searchParams: Promise<{ tab?: string; year?: string; mode?: string; type?: string; q?: string }> }) {
  const sp = await searchParams;
  const { db, user, profile } = await requireUser();
  // Opens on the student's own exam year; "All years" and Online / Physical are one tap away.
  const filter = parseStoreFilter(sp, profile.al_year ?? null);
  const t = await getT("portal.store");
  const [{ data: classes }, packs, { data: products }, { data: mine }, { data: myPacks }, packRecordings, recordingPacks, bonuses] = await Promise.all([
    db.from("classes").select("*").eq("is_active", true).order("target_year").order("title"),
    getStudyPacks(db, { activeOnly: true }),
    db.from("products").select("*").eq("is_active", true).order("created_at", { ascending: false }),
    db.from("enrollments").select("class_id, status, month, access_until").eq("student_id", user.id).in("status", ["approved", "pending"]),
    db.from("pack_orders").select("pack_id, status").eq("student_id", user.id).in("status", ["approved", "pending"]),
    getMyStudyPackRecordings(db),
    getMyRecordingPacks(),
    myClassBonuses(),
  ]);
  const cur = currentMonth();
  const owned: ClassOwnership = {};
  for (const b of bonuses) owned[b.class_id] = "owned";
  for (const e of (mine ?? []) as { class_id: string; status: string; month: string; access_until: string | null }[]) {
    if (e.status === "approved" && (e.access_until ? accessOpen(e) : e.month >= cur)) owned[e.class_id] = "owned";
    else if (e.status === "pending" && !owned[e.class_id]) owned[e.class_id] = "pending";
  }
  const packOwned: ClassOwnership = {};
  const videoPacks = new Set(packs.filter(p => p.is_recording_pack).map(p => p.id));
  for (const po of (myPacks ?? []) as { pack_id: string; status: string }[]) {
    if (po.status === "approved" && !videoPacks.has(po.pack_id)) packOwned[po.pack_id] = "owned";
    else if (po.status === "pending" && !packOwned[po.pack_id]) packOwned[po.pack_id] = "pending";
  }
  for (const pack of [...packRecordings, ...recordingPacks]) packOwned[pack.pack_id] = "owned";
  return (
    <div>
      <PageHeader title={t("title")} description={t("subtitle")} />
      <StoreCatalog
        classes={(classes ?? []) as ClassRow[]}
        packs={packs}
        products={(products ?? []) as Product[]}
        owned={owned}
        packOwned={packOwned}
        filter={filter}
        basePath="/dashboard/store"
        myYear={profile.al_year ?? null}
      />
    </div>
  );
}
