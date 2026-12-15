import { getMyRecordingPacks, accessibleRecordingPack, recordingCounts, withRecordingCount } from "@/lib/recording-packs";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen, CalendarDays, CheckCircle2, Clock, Film, Layers } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { VideoPlayer } from "@/components/video-player";
import { BankDetails } from "@/components/bank-details";
import { StudyPackBanner } from "@/components/banner/study-pack-poster";
import { Badge, Card, CardContent, CardHeader, CardTitle, buttonVariants } from "@/components/ui";
import type { PackOrder, StudyPack, StudyPackClassItem } from "@/lib/types";
import { usesStudyPackTemplate } from "@/lib/banner";
import { getMyStudyPackRecordings } from "@/lib/data";
import { formatLKR, packMonths } from "@/lib/utils";
import { getFormat, getT } from "@/i18n/server";
import { PackOrderForm, WithdrawPackButton } from "./pack-order-form";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function StudyPackDetailPage({ params, searchParams }: { params: Promise<{ packId: string }>; searchParams: Promise<{ video?: string }> }) {
  const { packId } = await params;
  if (!UUID_RE.test(packId)) notFound();

  const { db, user, profile } = await requireUser();
  const { video } = await searchParams;
  const [t, tc, f] = await Promise.all([getT("portal.store.packs"), getT("common"), getFormat()]);

  const [{ data: packRow }, { data: itemRows }, { data: myOrders }, packRecordings, recordingPacks] = await Promise.all([
    db.from("study_packs").select("*").eq("id", packId).maybeSingle(),
    db.from("study_pack_items").select("classes(id, title, class_type, target_year, fee, town)").eq("pack_id", packId),
    db.from("pack_orders").select("*").eq("student_id", user.id).eq("pack_id", packId).order("created_at", { ascending: false }).limit(5),
    getMyStudyPackRecordings(db),
    getMyRecordingPacks(),
  ]);

  const counts = await recordingCounts();
  const accessible = counts.has(packId) ? await accessibleRecordingPack(packId) : null;
  const row = packRow ?? accessible?.pack;
  if (!row) notFound();
  const pack = withRecordingCount(row as StudyPack, counts);
  const recordingAccess = recordingPacks.find((access) => access.pack_id === packId);
  const canWatch = Boolean(accessible);
  if (!pack.is_active && !canWatch) notFound();
  const videos = accessible?.config.videos.map(({ id, title }) => ({ id, title })) ?? [];
  const playing = videos.find((entry) => entry.id === video) ?? videos[0];
  const hasPoster = usesStudyPackTemplate(pack);
  const items = ((itemRows ?? []) as unknown as { classes: StudyPackClassItem | null }[])
    .map((r) => r.classes)
    .filter((c): c is StudyPackClassItem => Boolean(c))
    .sort((a, b) => a.title.localeCompare(b.title));

  const months = packMonths(pack.start_month, pack.months);
  const price = Number(pack.price ?? 0);
  const regularTotal = items.reduce((acc, c) => acc + Number(c.fee ?? 0), 0) * pack.months;
  const savings = regularTotal > price ? regularTotal - price : 0;

  const orders = (myOrders ?? []) as PackOrder[];
  const approvedOrder = pack.is_recording_pack ? null : orders.find((o) => o.status === "approved") ?? null;
  const pendingOrder = orders.find((o) => o.status === "pending") ?? null;
  const included = packRecordings.find((r) => r.pack_id === packId);
  const hasAccess = Boolean(canWatch || approvedOrder || included);
  const accessMessage = canWatch
    ? recordingAccess ? t("recordingAccessUntil", { date: f.dateTime(recordingAccess.expires_at) }) : t("watchRecordings")
    : included && !approvedOrder
    ? t("includedUntil", { date: f.date(new Date(Date.parse(included.expires_at) - 1).toISOString()) })
    : t("approvedBanner");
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
              <StudyPackBanner pack={pack} sizes="(max-width: 1024px) 100vw, 800px" />
              <div className={`absolute top-4 z-10 flex flex-wrap gap-1.5 ${hasPoster ? "right-4" : "left-4"}`}>
                {!hasPoster && pack.target_year && <Badge className="bg-black/60 text-white backdrop-blur">{pack.target_year} A/L</Badge>}
                {!hasPoster && <Badge className="bg-black/60 text-white backdrop-blur">{pack.is_recording_pack ? t("videoCount", { n: pack.video_count }) : t("monthsCount", { n: pack.months })}</Badge>}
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

          {pack.is_recording_pack ? (
            <Card id="videos" className="scroll-mt-24">
              <CardHeader icon={Film} title={t("videoCount", { n: pack.video_count })} description={t("recordingDuration")} />
              {playing && (
                <CardContent className="space-y-4">
                  <VideoPlayer key={playing.id} packVideo={{ id: playing.id, packId }} title={playing.title}
                    protect={profile.role === "student"} watermark={{ userId: profile.id, mobile: profile.mobile, studentId: profile.student_id }} />
                  <ul className="divide-y rounded-xl border">
                    {videos.map((entry) => (
                      <li key={entry.id}>
                        <Link href={"/dashboard/store/pack/" + packId + "?video=" + entry.id + "#videos"}
                          aria-current={entry.id === playing.id ? "page" : undefined}
                          className="block rounded-lg px-3 py-2 text-sm aria-[current=page]:bg-accent aria-[current=page]:font-semibold hover:bg-accent">
                          {entry.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              )}
            </Card>
          ) : <Card>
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
          </Card>}

        </div>

        {/* Right sticky action card */}
        <Card className="lg:sticky lg:top-20 lg:self-start">
          <CardHeader><CardTitle className="text-base">{t(hasAccess ? "accessTitle" : "buyTitle")}</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {hasAccess ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-xl bg-success-soft p-3.5 text-sm text-success-soft-foreground">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
                  <p className="font-medium">{accessMessage}</p>
                </div>
                <Link href={pack.is_recording_pack ? "#videos" : "/dashboard/classes"} className={buttonVariants({ size: "lg", className: "w-full" })}>
                  {t(pack.is_recording_pack ? "watchRecordings" : "goClasses")}
                </Link>
                {pendingOrder && <WithdrawPackButton orderId={pendingOrder.id} />}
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
              <PackOrderForm packId={pack.id} userId={user.id} bankDetails={<BankDetails amount={formatLKR(price)} />} />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
