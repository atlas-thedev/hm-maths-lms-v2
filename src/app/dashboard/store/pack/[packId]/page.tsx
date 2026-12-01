import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen, CalendarDays, CheckCircle2, Clock, Film, Layers } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { BankDetails } from "@/components/bank-details";
import { Badge, Card, CardContent, CardHeader, CardTitle, buttonVariants } from "@/components/ui";
import type { PackOrder, StudyPack, StudyPackClassItem } from "@/lib/types";
import { formatLKR, packMonths } from "@/lib/utils";
import { getFormat, getT } from "@/i18n/server";
import { PackOrderForm, WithdrawPackButton } from "./pack-order-form";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StudyPackDetailPage({ params }: { params: Promise<{ packId: string }> }) {
  const { packId } = await params;
  if (!UUID_RE.test(packId)) notFound();

  const { db, user } = await requireUser();
  const [t, tc, f] = await Promise.all([getT("portal.store.packs"), getT("common"), getFormat()]);

  const [{ data: packRow }, { data: itemRows }, { data: myOrders }] = await Promise.all([
    db.from("study_packs").select("*").eq("id", packId).eq("is_active", true).maybeSingle(),
    db.from("study_pack_items").select("classes(id, title, class_type, target_year, fee, town)").eq("pack_id", packId),
    db.from("pack_orders").select("*").eq("student_id", user.id).eq("pack_id", packId).order("created_at", { ascending: false }).limit(5),
  ]);

  if (!packRow) notFound();
  const pack = packRow as StudyPack;
  const items = ((itemRows ?? []) as unknown as { classes: StudyPackClassItem | null }[])
    .map((r) => r.classes)
    .filter((c): c is StudyPackClassItem => Boolean(c))
    .sort((a, b) => a.title.localeCompare(b.title));

  const months = packMonths(pack.start_month, pack.months);
  const price = Number(pack.price ?? 0);
  const regularTotal = items.reduce((acc, c) => acc + Number(c.fee ?? 0), 0) * pack.months;
  const savings = regularTotal > price ? regularTotal - price : 0;

  const orders = (myOrders ?? []) as PackOrder[];
  const approvedOrder = orders.find((o) => o.status === "approved") ?? null;
  const pendingOrder = orders.find((o) => o.status === "pending") ?? null;
  const saleEnded = Boolean(pack.sale_ends_at && new Date(pack.sale_ends_at).getTime() <= Date.now());

  return (
    <div className="space-y-5">
      <Link
        href="/dashboard/store?tab=packs"
        className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-primary"
      >
        <ArrowLeft className="h-4 w-4" /> {t("detailBack")}
      </Link>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_420px]">
        <div className="space-y-5">
          {/* Hero card */}
          <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-soft dark:border-white/10">
            <div className="relative aspect-[16/7] bg-gradient-brand">
              {pack.banner_url ? (
                <Image src={pack.banner_url} alt={pack.title} fill sizes="800px" className="object-cover" />
              ) : (
                <>
                  <div className="bg-hex absolute inset-0 opacity-40" />
                  <Layers className="absolute right-6 top-1/2 h-24 w-24 -translate-y-1/2 text-white/15" />
                </>
              )}
              <div className="absolute left-4 top-4 flex flex-wrap gap-1.5">
                {pack.target_year && <Badge className="bg-black/60 text-white backdrop-blur">{pack.target_year} A/L</Badge>}
                <Badge className="bg-black/60 text-white backdrop-blur">{t("monthsCount", { n: pack.months })}</Badge>
                {savings > 0 && <Badge variant="success">{t("save", { amount: formatLKR(savings) })}</Badge>}
              </div>
            </div>

            <div className="space-y-3 p-5">
              <h1 className="font-display text-2xl font-bold text-foreground">{pack.title}</h1>
              {pack.description && (
                <p className="whitespace-pre-line text-sm text-muted-foreground">{pack.description}</p>
              )}
              <div className="flex flex-wrap items-baseline gap-2.5 pt-1">
                <span className="font-display text-2xl font-extrabold text-primary">{formatLKR(price)}</span>
                {savings > 0 && (
                  <span className="text-sm text-muted-foreground line-through">{formatLKR(regularTotal)}</span>
                )}
                {pack.sale_ends_at && (
                  <span className="text-xs text-muted-foreground">· {t("endsOn", { date: f.date(pack.sale_ends_at) })}</span>
                )}
              </div>
            </div>
          </div>

          {/* What's included */}
          <Card>
            <CardHeader icon={Layers} title={t("whatsIncluded")} />
            <CardContent className="space-y-4">
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <CalendarDays className="h-3.5 w-3.5 text-primary" /> {t("monthsList")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {months.map((m) => (
                    <Badge key={m} variant="secondary" className="px-2.5 py-1 text-xs">{f.month(m)}</Badge>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <BookOpen className="h-3.5 w-3.5 text-primary" /> {t("classesList")} ({items.length})
                </p>
                <ul className="divide-y rounded-xl border border-border/80 dark:border-white/10">
                  {items.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">{c.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {tc(`classTypes.${c.class_type}`)}{c.town ? ` · ${tc(`towns.${c.town}`)}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground">{formatLKR(c.fee)}/mo</span>
                    </li>
                  ))}
                </ul>
              </div>

              {pack.include_past_recordings && (
                <div className="flex items-start gap-2.5 rounded-xl bg-info-soft/70 p-3 text-xs text-info-soft-foreground">
                  <Film className="mt-0.5 h-4 w-4 shrink-0" />
                  <p className="font-medium">{t("pastNote")}</p>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Bank details */}
          {!approvedOrder && !saleEnded && (
            <Card>
              <CardContent className="pt-5 sm:pt-5">
                <BankDetails amount={t("buyAmount", { price: formatLKR(price) })} />
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right sticky action card */}
        <Card className="lg:sticky lg:top-20 lg:self-start">
          <CardHeader><CardTitle className="text-base">{t("buyTitle")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {approvedOrder ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl bg-success-soft p-3.5 text-sm text-success-soft-foreground">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                  <p className="font-medium">{t("approvedBanner")}</p>
                </div>
                <Link href="/dashboard/classes" className={buttonVariants({ size: "lg", className: "w-full" })}>
                  {t("goClasses")}
                </Link>
              </div>
            ) : pendingOrder ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl bg-warning-soft p-3.5 text-sm text-warning-soft-foreground">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0" />
                  <p className="font-medium">{t("pendingBanner")}</p>
                </div>
                <WithdrawPackButton orderId={pendingOrder.id} />
              </div>
            ) : saleEnded ? (
              <p className="rounded-xl bg-muted/60 p-4 text-center text-sm text-muted-foreground">{t("saleEnded")}</p>
            ) : (
              <PackOrderForm packId={pack.id} userId={user.id} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
