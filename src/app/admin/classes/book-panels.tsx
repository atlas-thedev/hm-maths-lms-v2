import { ExternalLink } from "lucide-react";
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, buttonVariants, cardVariants } from "@/components/ui";
import { StatusBadge } from "@/components/status-badge";
import type { createClient } from "@/lib/db/server";
import type { DbClient } from "@/lib/db/types";
import type { Product } from "@/lib/types";
import { cn, formatLKR } from "@/lib/utils";
import { getFormat, getT } from "@/i18n/server";
import { DeleteButton, OrderButtons, ProductForm } from "../forms";
import { deleteProductAction } from "../actions";

export async function TuteBooksPanel({ db, isOwner }: { db: DbClient; isOwner: boolean }) {
  const [t, { data }] = await Promise.all([
    getT("admin.store"),
    db.from("products").select("*").order("created_at", { ascending: false }),
  ]);
  const products = (data ?? []) as Product[];
  return (
    <div className={isOwner ? "grid grid-cols-1 gap-6 lg:grid-cols-[420px_1fr]" : ""}>
      {isOwner && <Card className="lg:self-start"><CardHeader><CardTitle className="text-base">{t("add")}</CardTitle></CardHeader><CardContent><ProductForm /></CardContent></Card>}
      <section className="space-y-3">
        <h2 className="font-display text-lg font-semibold">{t("products")}</h2>
        {products.map((p) => (
          <details key={p.id} className={cn(cardVariants(), "p-4")}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
              <span className="font-medium">{p.title} <span className="text-sm text-muted-foreground">· {formatLKR(p.price)}</span></span>
              <span className="flex items-center gap-2">{p.is_active ? <Badge variant="success">{t("active")}</Badge> : <Badge variant="secondary">{t("hidden")}</Badge>}{isOwner && <DeleteButton action={deleteProductAction} id={p.id} size="icon" />}</span>
            </summary>
            {isOwner && <div className="mt-4 border-t pt-4"><ProductForm product={p} /></div>}
          </details>
        ))}
        {!products.length && <p className="text-sm text-muted-foreground">{t("noProducts")}</p>}
      </section>
    </div>
  );
}

type OrderRow = { id: string; quantity: number; amount: number | null; delivery_address: string; status: string; slip_url: string | null; admin_note: string | null; reviewed_by: string | null; reviewed_at: string | null; created_at: string;
  profiles: { full_name: string; mobile: string | null; student_id: string | null } | null; products: { title: string } | null };

export async function BookOrdersPanel({ db }: { db: Awaited<ReturnType<typeof createClient>> }) {
  const [t, tc, f, { data }] = await Promise.all([
    getT("admin.store"),
    getT("common"),
    getFormat(),
    db.from("orders").select("id, quantity, amount, delivery_address, status, slip_url, admin_note, reviewed_by, reviewed_at, created_at, profiles:profiles!orders_student_id_fkey(full_name, mobile, student_id), products(title)")
      .order("created_at", { ascending: false }).limit(100),
  ]);
  const rows = (data ?? []) as unknown as OrderRow[];
  const reviewerIds = [...new Set(rows.flatMap((row) => row.reviewed_by ? [row.reviewed_by] : []))];
  const paths = rows.flatMap((row) => row.slip_url ? [row.slip_url] : []);
  const [{ data: reviewers }, { data: signedUrls }] = await Promise.all([
    reviewerIds.length ? db.from("profiles").select("id, full_name").in("id", reviewerIds) : { data: [] },
    paths.length ? db.storage.from("bank-slips").createSignedUrls(paths, 900) : { data: [] },
  ]);
  const reviewerOf = new Map((reviewers ?? []).map((r) => [r.id, r.full_name]));
  const urlFor = new Map((signedUrls ?? []).map((x) => [x.path, x.signedUrl]));

  return (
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
  );
}
