import Link from "next/link";
import { BookOpen, Film, Plus } from "lucide-react";
import { isOwnerRole, requireAdmin } from "@/lib/auth";
import { ClassCard } from "@/components/class-card";
import { Badge, EmptyState, PageHeader, TabNav, buttonVariants, type TabNavItem } from "@/components/ui";
import type { ClassRow, RecordingUnlock } from "@/lib/types";
import { currentMonth } from "@/lib/utils";
import { getT } from "@/i18n/server";
import { RecordingUnlocksPanel } from "./recording-unlocks-panel";

export async function generateMetadata() {
  return { title: (await getT("admin.nav"))("classes") };
}

export default async function AdminClassesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const { db, profile } = await requireAdmin();
  const isOwner = isOwnerRole(profile.role);
  const t = await getT("admin.classes");
  const [{ data }, { data: unlockRows }] = await Promise.all([
    db.from("classes").select("*").order("is_active", { ascending: false }).order("target_year").order("title"),
    db.from("recording_unlocks").select("*").order("created_at", { ascending: false }),
  ]);
  const classes = (data ?? []) as ClassRow[];
  const unlocks = (unlockRows ?? []) as RecordingUnlock[];
  const nowMs = Date.now();
  const activeUnlocks = unlocks.filter((r) => r.is_active && (!r.expires_at || new Date(r.expires_at).getTime() > nowMs)).length;
  const tab = sp.tab === "unlocks" ? "unlocks" : "classes";

  const tabs: TabNavItem[] = [
    { href: "/admin/classes", label: t("tabClasses"), iconNode: <BookOpen className="h-4 w-4" />, badge: classes.length },
    { href: "/admin/classes?tab=unlocks", label: t("tabUnlocks"), iconNode: <Film className="h-4 w-4" />, badge: activeUnlocks },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title={t("title")} description={t("subtitle")}>
        {isOwner ? <Link href="/admin/classes/new" className={buttonVariants()}><Plus /> {t("new")}</Link> : null}
      </PageHeader>

      <TabNav items={tabs} current={tab === "unlocks" ? "/admin/classes?tab=unlocks" : "/admin/classes"} label={t("title")} />

      {tab === "unlocks" ? (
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
