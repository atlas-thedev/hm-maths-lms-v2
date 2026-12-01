import { ExternalLink, Layers, Package, ShoppingBag } from "lucide-react";
import { isOwnerRole, requireAdmin } from "@/lib/auth";
import { getStudyPacks } from "@/lib/data";
import { Badge, Card, CardContent, CardHeader, CardTitle, PageHeader, TabNav, Table, buttonVariants, cardVariants, type TabNavItem } from "@/components/ui";
import { StatusBadge } from "@/components/status-badge";
import type { Product, StudyPackClassItem } from "@/lib/types";
import { cn, currentMonth, formatLKR } from "@/lib/utils";
import { getFormat, getT } from "@/i18n/server";
import { DeleteButton, OrderButtons, ProductForm } from "../forms";
import { deleteProductAction } from "../actions";
import { StudyPacksPanel } from "./study-packs-panel";

export async function generateMetadata() {
  return { title: (await getT("admin.nav"))("store") };
}

type OrderRow = { id: string; quantity: number; amount: number | null; delivery_address: string; status: string; slip_url: string | null; admin_note: string | null; reviewed_by: string | null; reviewed_at: string | null; created_at: string;
  profiles: { full_name: string; mobile: string | null; student_id: string | null } | null; products: { title: string } | null };

export default async function AdminStorePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const { db, profile } = await requireAdmin();
  const isOwner = isOwnerRole(profile.role);
  const [t, tc, f] = await Promise.all([getT("admin.store"), getT("common"), getFormat()]);
  const [packs, { data: classRows }, { data: products }, { data: orders }] = await Promise.all([
    getStudyPacks(db),
    db.from("classes").select("id, title, class_type, target_year, fee, town").eq("is_active", true).eq("is_free", false).order("target_year", { ascending: false }).order("title"),
    db.from("products").select("*").order("created_at", { ascending: false }),
    db.from("orders").select("id, quantity, amount, delivery_address, status, slip_url, admin_note, reviewed_by, reviewed_at, created_at, profiles:profiles!orders_student_id_fkey(full_name, mobile, student_id), products(title)")
      .order("created_at", { ascending: false }).limit(100),
  ]);

  const rows = (orders ?? []) as unknown as OrderRow[];
  const pendingOrders = rows.filter((o) => o.status === "pending").length;
  const activePacks = packs.filter((p) => p.is_active && (!p.sale_ends_at || new Date(p.sale_ends_at).getTime() > Date.now())).length;
  const tab = sp.tab === "books" ? "books" : sp.tab === "orders" ? "orders" : "packs";

  const tabs: TabNavItem[] = [
    { href: "/admin/store", label: t("tabPacks"), iconNode: <Layers className="h-4 w-4" />, badge: activePacks },
    { href: "/admin/store?tab=books", label: t("tabBooks"), iconNode: <Package className="h-4 w-4" />, badge: (products ?? []).length },
    { href: "/admin/store?tab=orders", label: t("tabOrders"), iconNode: <ShoppingBag className="h-4 w-4" />, badge: pendingOrders, alert: pendingOrders > 0 },
  ];

  let reviewerOf = new Map<string, string>();
  let urlFor = new Map<string, string>();
  if (tab === "orders" && rows.length) {
    const reviewerIds = [...new Set(rows.map((r) => r.reviewed_by).filter(Boolean))] as string[];
    const paths = rows.map((r) => r.slip_url).filter(Boolean) as string[];
    const [{ data: revProfiles }, signedRes] = await Promise.all([
      reviewerIds.length ? db.from("profiles").select("id, full_name").in("id", reviewerIds) : Promise.resolve({ data: [] }),
      paths.length ? db.storage.from("bank-slips").createSignedUrls(paths, 900) : Promise.resolve({ data: [] }),
    ]);
    reviewerOf = new Map(((revProfiles ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));
    urlFor = new Map((signedRes.data ?? []).map((x) => [x.path, x.signedUrl]));
  }

  const classOptions = ((classRows ?? []) as StudyPackClassItem[]).map((c) => ({ ...c, fee: Number(c.fee ?? 0) }));

  return (
    <div className="space-y-5">
      <PageHeader title={t("title")} description={t("subtitle")} />

      <TabNav
        items={tabs}
        current={tab === "packs" ? "/admin/store" : `/admin/store?tab=${tab}`}
        label={t("title")}
      />

      {tab === "packs" && (
        <StudyPacksPanel packs={packs} classes={classOptions} thisMonth={currentMonth()} />
      )}

      {tab === "books" && (
        <div className={isOwner ? "grid grid-cols-1 gap-6 lg:grid-cols-[420px_1fr]" : ""}>
          {isOwner && <Card className="lg:self-start"><CardHeader><CardTitle className="text-base">{t("add")}</CardTitle></CardHeader><CardContent><ProductForm /></CardContent></Card>}
          <section className="space-y-3">
            <h2 className="font-display text-lg font-semibold">{t("products")}</h2>
            {((products ?? []) as Product[]).map((p) => (
              <details key={p.id} className={cn(cardVariants(), "p-4")}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                  <span className="font-medium">{p.title} <span className="text-sm text-muted-foreground">· {formatLKR(p.price)}</span></span>
                  <span className="flex items-center gap-2">{p.is_active ? <Badge variant="success">{t("active")}</Badge> : <Badge variant="secondary">{t("hidden")}</Badge>}{isOwner && <DeleteButton action={deleteProductAction} id={p.id} size="icon" />}</span>
                </summary>
                {isOwner && <div className="mt-4 border-t pt-4"><ProductForm product={p} /></div>}
              </details>
            ))}
            {!products?.length && <p className="text-sm text-muted-foreground">{t("noProducts")}</p>}
          </section>
        </div>
      )}

      {tab === "orders" && (
        <section>
          <Table>
            <thead><tr><th>{t("cols.student")}</th><th>{t("cols.item")}</th><th>{t("cols.amount")}</th><th>{t("cols.deliver")}</th><th>{t("cols.slip")}</th><th>{t("cols.status")}</th><th>{t("cols.actions")}</th></tr></thead>
            <tbody>
              {rows.map((o) => {
                const reviewerName = o.reviewed_by ? reviewerOf.get(o.reviewed_by) ?? tc("shell.admin") : null;
                return (
                  <tr key={o.id}>
                    <td><p className="font-medium">{o.profiles?.full_name}</p><p className="font-mono text-xs text-muted-foreground">{o.profiles?.student_id} · {o.profiles?.mobile}</p><p className="text-xs text-muted-foreground">{f.dateTime(o.created_at)}</p></td>
                    <td>{o.products?.title} × {o.quantity}</td>
                    <td>{o.amount !== null ? formatLKR(o.amount) : tc("dash")}</td>
                    <td className="max-w-48 whitespace-pre-line text-xs">{o.delivery_address}</td>
                    <td>{o.slip_url && urlFor.get(o.slip_url) ? <a href={urlFor.get(o.slip_url) ?? "#"} target="_blank" rel="noreferrer" className={buttonVariants({ size: "sm", variant: "secondary" })}><ExternalLink />{t("view")}</a> : tc("dash")}</td>
                    <td>
                      <StatusBadge status={o.status} />
                      {o.admin_note && <p className="mt-1 text-xs text-muted-foreground">{o.admin_note}</p>}
                      {(reviewerName || o.reviewed_at) && (
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          {t("reviewedBy", { name: reviewerName ?? tc("shell.admin") })}{o.reviewed_at ? ` · ${f.dateTime(o.reviewed_at)}` : ""}
                        </p>
                      )}
                    </td>
                    <td>{o.status !== "shipped" && o.status !== "rejected" ? <OrderButtons id={o.id} status={o.status} /> : null}</td>
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={7} className="py-8 text-center text-muted-foreground">{t("noOrders")}</td></tr>}
            </tbody>
          </Table>
        </section>
      )}
    </div>
  );
}
