import Link from "next/link";
import { BookOpen, Film, Gift, Layers, Package, Plus, ShoppingBag } from "lucide-react";
import { isOwnerRole, requireAdmin } from "@/lib/auth";
import { getStudyPacks } from "@/lib/data";
import { recordingKey, type PackConfig } from "@/lib/recording-packs";
import { asService } from "@/lib/db/pg";
import type { DbClient } from "@/lib/db/types";
import { ClassCard } from "@/components/class-card";
import { Badge, EmptyState, PageHeader, TabNav, buttonVariants, type TabNavItem } from "@/components/ui";
import type { ClassRow, RecordingUnlock, StudyPackRecordingPromotion, StudyPackClassItem } from "@/lib/types";
import { currentMonth } from "@/lib/utils";
import { getT } from "@/i18n/server";
import { AccessRules } from "./access-rules";
import { listAccessRules } from "@/lib/access-rules";
import { RecordingUnlocksPanel } from "./recording-unlocks-panel";
import { StudyPacksPanel } from "./study-packs-panel";
import { BookOrdersPanel, TuteBooksPanel } from "./book-panels";

async function StudyPacksTab({ db }: { db: DbClient }) {
  const [packs, rules, configs, { data: classes }] = await Promise.all([
    getStudyPacks(db),
    asService(async c => (await c.query<StudyPackRecordingPromotion>(
      "select pack_id, paid_year, null as paid_month, expires_at from public.study_pack_recording_promotions order by paid_year",
    )).rows),
    asService(async c => (await c.query<{ id: string; config: PackConfig }>(
      "select p.id, s.value as config from public.study_packs p join public.system_settings s on s.key = $1 || p.id::text",
      [recordingKey("")],
    )).rows),
    db.from("classes").select("id, title, class_type, target_year, fee, town").eq("is_active", true)
      .eq("is_free", false).order("target_year", { ascending: false }).order("title"),
  ]);
  const videos = Object.fromEntries(configs.map(({ id, config }) => [id, config.videos.map(v => ({
    title: v.title, link: "https://youtu.be/" + v.youtube_id,
  }))]));
  const allRules = [...rules, ...configs.flatMap(({ config }) => Object.values(config.rules))];
  return <StudyPacksPanel packs={packs} videos={videos} rules={allRules} classes={(classes ?? []) as StudyPackClassItem[]} thisMonth={currentMonth()} />;
}

export async function generateMetadata() {
  return { title: (await getT("admin.nav"))("classes") };
}

export default async function AdminClassesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const { db, profile } = await requireAdmin();
  const isOwner = isOwnerRole(profile.role);
  const [t, store] = await Promise.all([getT("admin.classes"), getT("admin.store")]);
  const nowMs = Date.now();
  const [{ data }, { data: unlockRows }, { count: activePacks }, { count: books }, { count: pendingOrders }] = await Promise.all([
    db.from("classes").select("*").order("is_active", { ascending: false }).order("target_year").order("title"),
    db.from("recording_unlocks").select("*").order("created_at", { ascending: false }),
    db.from("study_packs").select("id", { count: "exact", head: true }).eq("is_active", true)
      .or('sale_ends_at.is.null,sale_ends_at.gt."' + new Date(nowMs).toISOString() + '"'),
    db.from("products").select("id", { count: "exact", head: true }),
    db.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  const classes = (data ?? []) as ClassRow[];
  const unlocks = (unlockRows ?? []) as RecordingUnlock[];
  const activeUnlocks = unlocks.filter((r) => r.is_active && (!r.expires_at || new Date(r.expires_at).getTime() > nowMs)).length;
  const tab = isOwner && sp.tab === "rules" ? "rules" : sp.tab === "unlocks" || sp.tab === "packs" || sp.tab === "books" || sp.tab === "orders" ? sp.tab : "classes";

  const tabs: TabNavItem[] = [
    { href: "/admin/classes", label: t("tabClasses"), iconNode: <BookOpen className="h-4 w-4" />, badge: classes.length },
    ...(isOwner ? [{ href: "/admin/classes?tab=rules", label: t("tabRules"), iconNode: <Gift className="h-4 w-4" /> }] : []),
    { href: "/admin/classes?tab=unlocks", label: t("tabUnlocks"), iconNode: <Film className="h-4 w-4" />, badge: activeUnlocks },
    { href: "/admin/classes?tab=packs", label: store("tabPacks"), iconNode: <Layers className="h-4 w-4" />, badge: activePacks ?? 0 },
    { href: "/admin/classes?tab=books", label: store("tabBooks"), iconNode: <Package className="h-4 w-4" />, badge: books ?? 0 },
    { href: "/admin/classes?tab=orders", label: store("tabOrders"), iconNode: <ShoppingBag className="h-4 w-4" />, badge: pendingOrders ?? 0, alert: (pendingOrders ?? 0) > 0 },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title={t("title")} description={t("subtitle")}>
        {isOwner && tab === "classes" ? <Link href="/admin/classes/new" className={buttonVariants()}><Plus /> {t("new")}</Link> : null}
        {tab === "packs" && <Link href="/admin/payments?kind=packs" className={buttonVariants({ variant: "outline" })}>{store("packSlips")}</Link>}
      </PageHeader>

      <TabNav items={tabs} current={tab === "classes" ? "/admin/classes" : "/admin/classes?tab=" + tab} label={t("title")} />

      {tab === "rules" ? (
        <AccessRules options={classes.map(({ id, title, target_year, class_type, is_active, is_free }) =>
          ({ id, title, target_year, class_type, is_active, is_free }))} rules={await listAccessRules()} today={currentMonth()} />
      ) : tab === "packs" ? <StudyPacksTab db={db} /> : tab === "books" ? (
        <TuteBooksPanel db={db} isOwner={isOwner} />
      ) : tab === "orders" ? (
        <BookOrdersPanel db={db} />
      ) : tab === "unlocks" ? (
        <RecordingUnlocksPanel
          rules={unlocks}
          classes={classes.map((c) => ({ id: c.id, title: c.title }))}
          thisMonth={currentMonth()}
        />
      ) : !classes.length ? (
        <EmptyState icon={BookOpen} title={t("empty")} description={t("emptyText")}>
          {isOwner ? <Link href="/admin/classes/new" className={buttonVariants({ size: "sm" })}>{t("create")}</Link> : null}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {classes.map((c) => (
            <div key={c.id} className={c.is_active ? "" : "opacity-60"}>
              <ClassCard cls={c} href={isOwner ? `/admin/classes/${c.id}` : undefined} footer={c.is_active ? <Badge variant="success">{t("active")}</Badge> : <Badge variant="secondary">{t("hidden")}</Badge>} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
