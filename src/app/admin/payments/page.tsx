import { recordingCounts } from "@/lib/recording-packs";
import type { Profile } from "@/lib/types";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronDown, CreditCard, ExternalLink, Film, Layers } from "lucide-react";
import { FilterToolbar } from "@/components/filter-toolbar";
import { WhatsAppIcon } from "@/components/brand-icons";
import { requireAdmin } from "@/lib/auth";
import { Badge, EmptyState, PageHeader, TabNav, buttonVariants, cardVariants, type TabNavItem } from "@/components/ui";
import { StatusBadge } from "@/components/status-badge";
import { cn, currentMonth, formatLKR, isComboChildEnrollment, isPackChildEnrollment, shiftMonth, whatsappLink } from "@/lib/utils";
import { getFormat, getT } from "@/i18n/server";
import { GrantAccessForm, ReviewButtons } from "../forms";
import { reviewPackOrderAction } from "../actions";

export async function generateMetadata() {
  return { title: (await getT("admin.nav"))("payments") };
}
const STATUSES = ["pending", "approved", "rejected"] as const;

type Row = {
  student_id: string;
  id: string; month: string; status: string; slip_url: string | null; amount: number | null; bank_ref: string | null; admin_note: string | null;
  reviewed_by: string | null; reviewed_at: string | null; access_until: string | null; created_at: string; pack_order_id?: string | null;
  profiles: { full_name: string; mobile: string | null; nic: string | null; student_id: string | null; town: string } | null;
  classes: { title: string; fee: number } | null;
};

type PackOrderRow = {
  id: string; student_id: string; pack_id: string; amount: number | null; slip_url: string | null; bank_ref: string | null;
  status: string; admin_note: string | null; reviewed_by: string | null; reviewed_at: string | null; created_at: string;
  profiles: { full_name: string; mobile: string | null; nic: string | null; student_id: string | null; town: string } | null;
  study_packs: { id: string; title: string; price: number; start_month: string; months: number; include_past_recordings: boolean } | null;
};

const UUID_RE = /^[0-9a-f-]{36}$/i;

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<{ kind?: string; status?: string; q?: string; month?: string; class?: string }> }) {
  const sp = await searchParams;
  const kind = sp.kind === "packs" ? "packs" : "classes";
  const status = STATUSES.find((x) => x === sp.status) ?? "pending";
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : "";
  const classId = UUID_RE.test(sp.class ?? "") ? sp.class! : "";
  const q = (sp.q ?? "").replace(/[^\p{L}\p{N}\s@.+-]/gu, "").trim().slice(0, 40);
  const { db } = await requireAdmin();
  const [t, tc, f] = await Promise.all([getT("admin.payments"), getT("common"), getFormat()]);

  // Pending counts for the top tabs
  const [{ count: pendingClassCount }, { count: pendingPackCount }] = await Promise.all([
    db.from("enrollments").select("id", { count: "exact", head: true }).eq("status", "pending"),
    db.from("pack_orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  const tabItems: TabNavItem[] = [
    { href: `/admin/payments?status=${status}`, label: t("tabClasses"), iconNode: <CreditCard className="h-4 w-4" />, badge: pendingClassCount ?? 0 },
    { href: `/admin/payments?kind=packs&status=${status}`, label: t("tabPacks"), iconNode: <Layers className="h-4 w-4" />, badge: pendingPackCount ?? 0, alert: (pendingPackCount ?? 0) > 0 },
  ];

  // ── Study Pack slips tab ──────────────────────────────────────────────────
  if (kind === "packs") {
    const { data: packOrderData } = await db
      .from("pack_orders")
      .select("id, student_id, pack_id, amount, slip_url, bank_ref, status, admin_note, reviewed_by, reviewed_at, created_at, profiles:profiles!pack_orders_student_id_fkey(full_name, mobile, nic, student_id, town), study_packs(id, title, price, start_month, months, include_past_recordings)")
      .eq("status", status)
      .order("created_at", { ascending: status === "pending" })
      .limit(100);
    const packRows = (packOrderData ?? []) as unknown as PackOrderRow[];
    const counts = await recordingCounts();
    const packIds = [...new Set(packRows.map((r) => r.pack_id))];
    const reviewerIds = [...new Set(packRows.map((r) => r.reviewed_by).filter(Boolean))] as string[];
    const paths = packRows.map((r) => r.slip_url).filter(Boolean) as string[];

    const [{ data: packItemRows }, { data: revProfiles }, signedRes] = await Promise.all([
      packIds.length ? db.from("study_pack_items").select("pack_id, classes(title)").in("pack_id", packIds) : Promise.resolve({ data: [] }),
      reviewerIds.length ? db.from("profiles").select("id, full_name").in("id", reviewerIds) : Promise.resolve({ data: [] }),
      paths.length ? db.storage.from("bank-slips").createSignedUrls(paths, 900) : Promise.resolve({ data: [] }),
    ]);

    const classesByPack = new Map<string, string[]>();
    for (const row of (packItemRows ?? []) as unknown as { pack_id: string; classes: { title: string } | null }[]) {
      if (!row.classes?.title) continue;
      const list = classesByPack.get(row.pack_id) ?? [];
      list.push(row.classes.title);
      classesByPack.set(row.pack_id, list);
    }
    const nameOf = new Map(((revProfiles ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));
    const urlFor = new Map((signedRes.data ?? []).map((x) => [x.path, x.signedUrl]));

    return (
      <div className="space-y-6">
        <PageHeader title={t("title")} description={t("subtitle")}>
          {STATUSES.map((x) => (
            <Link key={x} href={`/admin/payments?kind=packs&status=${x}`} className={buttonVariants({ size: "sm", variant: x === status ? "default" : "outline" })}>
              {tc(`status.${x}`)}
            </Link>
          ))}
        </PageHeader>

        <TabNav items={tabItems} current={`/admin/payments?kind=packs&status=${status}`} label={t("title")} />

        <p className="text-sm text-muted-foreground">{t("packCount", { n: packRows.length, status: tc(`status.${status}`) })}</p>

        {!packRows.length ? (
          <EmptyState icon={Layers} title={t("packEmpty", { status: tc(`status.${status}`) })} />
        ) : (
          <div className="space-y-4">
            {packRows.map((r) => {
              const url = r.slip_url ? urlFor.get(r.slip_url) : null;
              const isPdf = r.slip_url?.toLowerCase().endsWith(".pdf");
              const spInfo = r.study_packs;
              const range = counts.has(r.pack_id) ? t("recordingPack") : spInfo
                ? (spInfo.months > 1 ? `${f.month(spInfo.start_month)} – ${f.month(shiftMonth(spInfo.start_month, spInfo.months - 1))}` : f.month(spInfo.start_month))
                : tc("dash");
              const packClasses = classesByPack.get(r.pack_id) ?? [];
              const reviewerName = r.reviewed_by ? nameOf.get(r.reviewed_by) ?? tc("shell.admin") : null;
              const wa = whatsappLink(r.profiles?.mobile, status === "pending"
                ? t("waApproved", { name: r.profiles?.full_name, class: spInfo?.title ?? t("pack"), month: range })
                : t("waRegarding", { name: r.profiles?.full_name, class: spInfo?.title ?? t("pack"), month: range }));
              return (
                <div key={r.id} className={cn(cardVariants(), "grid grid-cols-1 gap-4 p-4 md:grid-cols-[180px_1fr]")}>
                  <a href={url ?? "#"} target="_blank" rel="noreferrer" className={cn("relative block overflow-hidden rounded-lg border bg-muted md:aspect-[3/4] md:h-auto", url ? "h-64" : "pointer-events-none h-12")}>
                    {url && !isPdf ? <Image src={url} alt={t("slipAlt")} fill sizes="180px" className="object-cover" unoptimized /> :
                      <span className="flex h-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">{url ? <><ExternalLink className="h-5 w-5" />{t("openPdf")}</> : t("noSlip")}</span>}
                  </a>
                  <div className="flex min-w-0 flex-col gap-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-display text-lg font-semibold">{r.profiles?.full_name}</p>
                          <Badge variant="info" className="gap-1"><Layers className="h-3 w-3" /> {t("pack")}</Badge>
                        </div>
                        <p className="font-mono text-xs text-muted-foreground">{r.profiles?.student_id} · {r.profiles?.mobile} · {t("nic")} {r.profiles?.nic} · {r.profiles?.town ? tc(`towns.${r.profiles.town}`) : ""}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <StatusBadge status={r.status} />
                        {(reviewerName || r.reviewed_at) && (
                          <p className="text-[11px] text-muted-foreground" data-testid="receipt-reviewed-by">
                            {t("reviewedBy", { name: reviewerName ?? tc("shell.admin") })}{r.reviewed_at ? ` · ${f.dateTime(r.reviewed_at)}` : ""}
                          </p>
                        )}
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
                      <div className="col-span-2 sm:col-span-1"><dt className="text-xs text-muted-foreground">{t("pack")}</dt><dd className="font-semibold">{spInfo?.title ?? tc("dash")}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">{counts.has(r.pack_id) ? t("pack") : t("packPeriod")}</dt><dd className="font-medium">{range}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">{t("amount")}</dt><dd className="font-semibold text-primary">{r.amount !== null ? formatLKR(r.amount) : tc("dash")}</dd></div>
                      <div><dt className="text-xs text-muted-foreground">{t("submitted")}</dt><dd>{f.dateTime(r.created_at)}</dd></div>
                      {packClasses.length > 0 && (
                        <div className="col-span-2 sm:col-span-4">
                          <dt className="mb-1 text-xs text-muted-foreground">{t("packClasses")}</dt>
                          <dd className="flex flex-wrap items-center gap-1.5">
                            {packClasses.map((title) => (
                              <span key={title} className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium">{title}</span>
                            ))}
                            {spInfo?.include_past_recordings && (
                              <Badge variant="info" className="gap-1"><Film className="h-3 w-3" /> {t("packPastOn")}</Badge>
                            )}
                          </dd>
                        </div>
                      )}
                      {r.bank_ref && <div className="col-span-2"><dt className="text-xs text-muted-foreground">{t("reference")}</dt><dd className="font-mono">{r.bank_ref}</dd></div>}
                      {r.admin_note && <div className="col-span-2"><dt className="text-xs text-muted-foreground">{t("note")}</dt><dd>{r.admin_note}</dd></div>}
                    </dl>

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                      <ReviewButtons id={r.id} status={r.status} action={reviewPackOrderAction} />
                      {wa && <a href={wa} target="_blank" rel="noreferrer" className={buttonVariants({ size: "sm", variant: "ghost", className: "text-whatsapp hover:text-whatsapp dark:text-whatsapp-light" })}><WhatsAppIcon /> {t("whatsapp")}</a>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // ── Regular class slips tab ───────────────────────────────────────────────
  let matchIds: string[] | null = null;
  if (q) {
    const like = `*${q}*`;
    const { data: hits } = await db.from("profiles").select("id")
      .or(`full_name.ilike.${like},student_id.ilike.${like},mobile.ilike.${like},nic.ilike.${like}`).limit(300);
    matchIds = (hits ?? []).map((h) => h.id as string);
  }
  let query = db.from("enrollments").select("id, student_id, month, status, slip_url, amount, bank_ref, admin_note, reviewed_by, reviewed_at, access_until, created_at, pack_order_id, profiles:profiles!enrollments_student_id_fkey(full_name, mobile, nic, student_id, town), classes(title, fee)")
    .eq("status", status);
  if (month) query = query.eq("month", month);
  if (classId) query = query.eq("class_id", classId);
  if (q) query = query.or(matchIds?.length ? `student_id.in.(${matchIds.join(",")}),bank_ref.ilike.*${q}*` : `bank_ref.ilike.*${q}*`);
  const [{ data }, { data: classes }] = await Promise.all([
    query.order("created_at", { ascending: status === "pending" }).limit(month || classId || q ? 300 : 100),
    db.from("classes").select("id, title").eq("is_free", false).order("title"),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const filtered = !!(month || classId || q);
  const cur = currentMonth();
  const monthOptions = Array.from({ length: 26 }, (_, i) => shiftMonth(cur, 1 - i));
  const keep = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ ...(q ? { q } : {}), ...(month ? { month } : {}), ...(classId ? { class: classId } : {}), ...patch });
    return `?${p}`;
  };
  const ids = [...new Set(rows.flatMap((r) => [r.student_id, r.reviewed_by]).filter(Boolean))] as string[];
  const { data: addrRows } = ids.length ? await db.from("profiles").select("*").in("id", ids) : { data: [] };
  const profList = (addrRows ?? []) as Profile[];
  const addrOf = new Map(profList.map((p) => [p.id, [p.address, [p.city, p.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ")]));
  const nameOf = new Map(profList.map((p) => [p.id, p.full_name]));
  const paths = rows.map((r) => r.slip_url).filter(Boolean) as string[];
  const signed = paths.length ? (await db.storage.from("bank-slips").createSignedUrls(paths, 900)).data ?? [] : [];
  const urlFor = new Map(signed.map((x) => [x.path, x.signedUrl]));

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("subtitle")}>
        {STATUSES.map((x) => <Link key={x} href={keep({ status: x })} className={buttonVariants({ size: "sm", variant: x === status ? "default" : "outline", })}>{tc(`status.${x}`)}</Link>)}
      </PageHeader>

      <TabNav items={tabItems} current={`/admin/payments?status=${status}`} label={t("title")} />

      <details className={cn(cardVariants(), "group")}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4 font-display text-base font-semibold sm:p-5">
          {t("grantTitle")}
          <ChevronDown className="h-4 w-4 shrink-0 transition group-open:rotate-180" />
        </summary>
        <div className="border-t p-4 sm:p-5"><GrantAccessForm classes={classes ?? []} /></div>
      </details>

      <div className="space-y-2">
        <Suspense fallback={<div className="h-11 rounded-xl bg-muted/60" />}>
          <FilterToolbar testId="payments-filters" searchLabel={t("filters.search")} searchPlaceholder={t("filters.searchPh")} clearLabel={t("filters.clear")}
            selects={[
              { param: "month", label: t("month"), value: month, options: [{ value: "", label: t("filters.allMonths") }, ...monthOptions.map((m) => ({ value: m, label: f.month(m) }))] },
              { param: "class", label: t("class"), value: classId, options: [{ value: "", label: t("filters.allClasses") }, ...((classes ?? []) as { id: string; title: string }[]).map((c) => ({ value: c.id, label: c.title }))] },
            ]} />
        </Suspense>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {t("filters.count", { n: rows.length, status: tc(`status.${status}`) })}
          {filtered && <Link href={`?status=${status}`} className="font-semibold text-primary hover:underline">{t("filters.reset")}</Link>}
        </p>
      </div>

      {!rows.length ? <EmptyState icon={CreditCard} title={filtered ? t("filters.none") : t("empty", { status: tc(`status.${status}`) })} /> : (
        <div className="space-y-4">
          {rows.map((r) => {
            const url = r.slip_url ? urlFor.get(r.slip_url) : null;
            const isPdf = r.slip_url?.toLowerCase().endsWith(".pdf");
            const wa = whatsappLink(r.profiles?.mobile, status === "pending"
              ? t("waApproved", { name: r.profiles?.full_name, class: r.classes?.title, month: f.month(r.month) })
              : t("waRegarding", { name: r.profiles?.full_name, class: r.classes?.title, month: f.month(r.month) }));
            const comboChild = isComboChildEnrollment(r);
            const packChild = isPackChildEnrollment(r);
            const mismatch = !comboChild && !packChild && r.amount !== null && r.classes && Number(r.amount) !== Number(r.classes.fee);
            const reviewerName = r.reviewed_by ? nameOf.get(r.reviewed_by) ?? tc("shell.admin") : null;
            return (
              <div key={r.id} className={cn(cardVariants(), "grid grid-cols-1 gap-4 p-4 md:grid-cols-[180px_1fr]")}>
                <a href={url ?? "#"} target="_blank" rel="noreferrer" className={cn("relative block overflow-hidden rounded-lg border bg-muted md:aspect-[3/4] md:h-auto", url ? "h-64" : "pointer-events-none h-12")}>
                  {url && !isPdf ? <Image src={url} alt={t("slipAlt")} fill sizes="180px" className="object-cover" unoptimized /> :
                    <span className="flex h-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">{url ? <><ExternalLink className="h-5 w-5" />{t("openPdf")}</> : t("noSlip")}</span>}
                </a>
                <div className="flex min-w-0 flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-lg font-semibold">{r.profiles?.full_name}</p>
                      <p className="font-mono text-xs text-muted-foreground">{r.profiles?.student_id} · {r.profiles?.mobile} · {t("nic")} {r.profiles?.nic} · {r.profiles?.town ? tc(`towns.${r.profiles.town}`) : ""}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <StatusBadge status={r.status} />
                      {(reviewerName || r.reviewed_at) && (
                        <p className="text-[11px] text-muted-foreground" data-testid="receipt-reviewed-by">
                          {t("reviewedBy", { name: reviewerName ?? tc("shell.admin") })}{r.reviewed_at ? ` · ${f.dateTime(r.reviewed_at)}` : ""}
                        </p>
                      )}
                    </div>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-muted-foreground">{t("class")}</dt><dd className="font-medium">{r.classes?.title}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">{t("month")}</dt><dd className="font-medium">{f.month(r.month)}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">{t("amount")}</dt><dd className={cn("font-medium", mismatch && "text-warning")}>{packChild ? t("pack") : comboChild ? tc("classTypes.Combo") : r.amount !== null ? formatLKR(r.amount) : tc("dash")}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">{t("submitted")}</dt><dd>{f.dateTime(r.created_at)}</dd></div>
                    {r.status === "approved" && (
                      <div className="col-span-2"><dt className="text-xs text-muted-foreground">{t("accessUntil")}</dt>
                        <dd className={cn("font-medium", r.access_until && new Date(r.access_until).getTime() <= Date.now() && "text-destructive")}>{r.access_until ? f.dateTime(r.access_until) : t("noExpiry")}</dd></div>
                    )}
                    {r.bank_ref && <div className="col-span-2"><dt className="text-xs text-muted-foreground">{t("reference")}</dt><dd className="font-mono">{r.bank_ref}</dd></div>}
                    <div className="col-span-2 sm:col-span-4"><dt className="text-xs text-muted-foreground">{t("delivery")}</dt><dd className="text-sm">{addrOf.get(r.student_id) || tc("dash")}</dd></div>
                    {r.admin_note && <div className="col-span-2"><dt className="text-xs text-muted-foreground">{t("note")}</dt><dd>{r.admin_note}</dd></div>}
                  </dl>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                    <ReviewButtons id={r.id} status={r.status} />
                    {wa && <a href={wa} target="_blank" rel="noreferrer" className={buttonVariants({ size: "sm", variant: "ghost", className: "text-whatsapp hover:text-whatsapp dark:text-whatsapp-light" })}><WhatsAppIcon /> {t("whatsapp")}</a>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
