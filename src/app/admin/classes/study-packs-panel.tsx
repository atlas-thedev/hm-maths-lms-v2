"use client";

import { useState } from "react";
import { CalendarDays, Check, ChevronRight, Eye, EyeOff, Film, Layers, Pencil, Plus, SlidersHorizontal, Trash2, X } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { StudyPackBanner } from "@/components/banner/study-pack-poster";
import {
  Badge, Button, Card, CardContent, CardHeader, EmptyState,
  Field, Input, Select, SubmitButton, Textarea,
} from "@/components/ui";
import { AL_YEARS } from "@/lib/constants";
import type { StudyPackClassItem, StudyPackRecordingPromotion, StudyPackVideoInput, StudyPackWithItems } from "@/lib/types";
import { cn, formatLKR, shiftMonth } from "@/lib/utils";
import { useT } from "@/i18n/client";
import { saveStudyPackAction, updateStudyPackAction } from "../actions";
import { BannerBuilder } from "../banner-builder";
import { StudyPackRules } from "./study-pack-rules";
import { StudyPackVideoFields } from "./study-pack-video-fields";

function fmtMonth(m: string) {
  const d = new Date(`${m}-01T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return m;
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

function fmtDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-LK", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Colombo" });
}

function fmtMonthRange(startMonth: string, months: number) {
  if (months <= 1) return fmtMonth(startMonth);
  return `${fmtMonth(startMonth)} – ${fmtMonth(shiftMonth(startMonth, months - 1))}`;
}

function isoToColomboDate(iso: string | null) {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 330 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function PackForm({
  classes, thisMonth, videos,
  pack,
  onDone,
}: {
  classes: StudyPackClassItem[];
  thisMonth: string;
  videos?: StudyPackVideoInput[];
  pack?: StudyPackWithItems;
  onDone?: () => void;
}) {
  const t = useT("admin.store.packs");
  const [title, setTitle] = useState(pack?.title ?? "");
  const [year, setYear] = useState(pack?.target_year ? String(pack.target_year) : "");
  const [priceStr, setPriceStr] = useState(pack ? String(pack.price) : "");
  const [formVersion, setFormVersion] = useState(0);
  const [isRecordingPack, setRecordingPack] = useState(pack?.is_recording_pack ?? true);
  const [selectedIds, setSelectedIds] = useState<string[]>(pack?.items.map(c => c.id) ?? []);
  const [startMonth, setStartMonth] = useState(pack?.start_month ?? thisMonth);
  const [months, setMonths] = useState(pack?.months ?? 3);
  const classOptions = [...classes, ...(pack?.items ?? []).filter((item) => !classes.some((c) => c.id === item.id))];

  const toggleClass = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const regularTotal = classOptions
    .filter((c) => selectedIds.includes(c.id))
    .reduce((acc, c) => acc + Number(c.fee ?? 0), 0) * months;
  const priceNum = Number(priceStr || 0);
  const savings = regularTotal > 0 && priceNum > 0 && priceNum < regularTotal ? regularTotal - priceNum : 0;
  const pct = savings > 0 ? Math.round((savings / regularTotal) * 100) : 0;

  return (
    <ActionForm
      action={saveStudyPackAction}
      resetOnSuccess={!pack}
      onSuccess={() => {
        if (!pack) {
          setSelectedIds([]);
          setStartMonth(thisMonth);
          setMonths(3);
          setTitle("");
          setYear("");
          setPriceStr("");
          setFormVersion((version) => version + 1);
        }
        onDone?.();
      }}
      className="space-y-4"
    >
      {!pack && (
        <Field label={t("packType")} htmlFor="pack-type">
          <Select id="pack-type" value={isRecordingPack ? "recordings" : "classes"}
            onChange={event => setRecordingPack(event.target.value === "recordings")}>
            <option value="recordings">{t("recordingOption")}</option>
            <option value="classes">{t("bundleOption")}</option>
          </Select>
        </Field>
      )}
      <input type="hidden" name="pack_type" value={isRecordingPack ? "recordings" : "classes"} />
      {pack && <input type="hidden" name="id" value={pack.id} />}

      <Field label={t("title")} htmlFor={`pk-title-${pack?.id ?? "new"}`}>
        <Input
          id={`pk-title-${pack?.id ?? "new"}`}
          name="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t("titlePh")}
          maxLength={160}
          required
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label={t("year")} htmlFor={`pk-year-${pack?.id ?? "new"}`}>
          <Select id={`pk-year-${pack?.id ?? "new"}`} name="target_year" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">{t("allYears")}</option>
            {AL_YEARS.map((y) => (
              <option key={y} value={y}>{y} A/L</option>
            ))}
          </Select>
        </Field>
        <Field label={t("price")} htmlFor={`pk-price-${pack?.id ?? "new"}`}>
          <Input
            id={`pk-price-${pack?.id ?? "new"}`}
            name="price"
            type="number"
            min={0}
            step="any"
            value={priceStr}
            onChange={(e) => setPriceStr(e.target.value)}
            placeholder="9000"
            required
          />
        </Field>
      </div>

      {isRecordingPack ? <StudyPackVideoFields key={formVersion} initialVideos={videos} /> : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("startMonth")} htmlFor={`pk-start-${pack?.id ?? "new"}`}>
              <Input
                id={`pk-start-${pack?.id ?? "new"}`}
                name="start_month"
                type="month"
                value={startMonth}
                onChange={(e) => setStartMonth(e.target.value)}
                required
              />
            </Field>
            <Field label={t("months")} htmlFor={`pk-months-${pack?.id ?? "new"}`} hint={startMonth ? fmtMonthRange(startMonth, months) : undefined}>
              <Select
                id={`pk-months-${pack?.id ?? "new"}`}
                name="months"
                value={String(months)}
                onChange={(e) => setMonths(Number(e.target.value))}
              >
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{t("monthsUnit", { n })}</option>
                ))}
              </Select>
            </Field>
          </div>

          {/* Classes picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium leading-none">{t("classes")}</p>
              {regularTotal > 0 && (
                <span className="text-xs text-muted-foreground">{t("regularPreview", { total: formatLKR(regularTotal) })}</span>
              )}
            </div>
            {classOptions.length ? (
              <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-border/80 bg-muted/20 p-2 dark:border-white/10">
                {classOptions.map((c) => {
                  const checked = selectedIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleClass(c.id)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-xs transition",
                        checked
                          ? "border-primary/40 bg-primary/10 text-foreground"
                          : "border-transparent bg-card/80 text-muted-foreground hover:border-border hover:text-foreground",
                      )}
                    >
                      <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded border", checked ? "border-primary bg-primary text-primary-foreground" : "border-border")}>
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">{c.title}</span>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{formatLKR(c.fee)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t("noClasses")}</p>
            )}
            {selectedIds.map((cid) => (
              <input key={cid} type="hidden" name="class_ids" value={cid} />
            ))}
            {savings > 0 && (
              <p className="rounded-lg bg-success-soft px-3 py-1.5 text-xs font-semibold text-success-soft-foreground">
                {t("savePreview", { save: formatLKR(savings), pct })}
              </p>
            )}
          </div>

          {/* Include past recordings toggle */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/80 bg-muted/20 p-3 dark:border-white/10">
            <input
              type="checkbox"
              name="include_past_recordings"
              defaultChecked={pack?.include_past_recordings ?? false}
              className="mt-0.5 h-4 w-4 accent-primary"
            />
            <span className="space-y-0.5">
              <span className="block text-sm font-semibold leading-none">{t("includePast")}</span>
              <span className="block text-xs text-muted-foreground">{t("includePastHint")}</span>
            </span>
          </label>
        </>
      )}

      <Field label={t("description")} htmlFor={`pk-desc-${pack?.id ?? "new"}`}>
        <Textarea
          id={`pk-desc-${pack?.id ?? "new"}`}
          name="description"
          defaultValue={pack?.description ?? ""}
          placeholder={t("descPh")}
          maxLength={2000}
          className="min-h-[70px]"
        />
      </Field>

      {/* Extras tucked neatly away */}
      <details className="group rounded-xl border border-border/80 bg-muted/25 dark:border-white/10" open={Boolean(pack)}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
          <span className="flex items-center gap-1.5"><SlidersHorizontal className="h-3.5 w-3.5" /> {t("extras")}</span>
          <ChevronRight className="h-3.5 w-3.5 transition group-open:rotate-90" />
        </summary>
        <div className="space-y-3 border-t border-border/70 p-3 dark:border-white/10">
          <Field label={t("banner")}>
            <BannerBuilder key={formVersion} initialConfig={pack?.banner_config ?? null} initialPhoto={pack?.banner_url ?? null}
              uploadLabel={t("uploadBanner")}
              pack={{ title: title.trim() || t("title"), target_year: year ? Number(year) : null, price: priceNum, months: isRecordingPack ? 1 : months, is_recording_pack: isRecordingPack }} />
          </Field>
          <Field label={t("saleEnds")} htmlFor={`pk-end-${pack?.id ?? "new"}`} hint={t("saleEndsHint")}>
            <Input
              id={`pk-end-${pack?.id ?? "new"}`}
              name="sale_ends_on"
              type="date"
              defaultValue={isoToColomboDate(pack?.sale_ends_at ?? null)}
              className="h-9 text-xs"
            />
          </Field>
        </div>
      </details>

      {pack && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="is_active" defaultChecked={pack.is_active} className="h-4 w-4 accent-primary" />
          {t("activeLabel")}
        </label>
      )}

      <SubmitButton pendingText={t("saving")} disabled={!isRecordingPack && !selectedIds.length} className="w-full">
        {pack ? t("save") : <><Plus className="h-4 w-4" /> {t("create")}</>}
      </SubmitButton>
    </ActionForm>
  );
}

export function StudyPacksPanel({
  packs,
  classes, thisMonth, videos,
  rules,
}: {
  packs: StudyPackWithItems[];
  classes: StudyPackClassItem[];
  thisMonth: string;
  rules: StudyPackRecordingPromotion[];
  videos: Record<string, StudyPackVideoInput[]>;
}) {
  const t = useT("admin.store.packs");
  const [editingId, setEditingId] = useState<string | null>(null);
  const nowMs = Date.now();

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[430px_1fr]">
      {/* Left: sticky Study Pack creator */}
      <Card className="lg:sticky lg:top-6 lg:self-start">
        <CardHeader icon={Layers} title={t("newTitle")} description={t("subtitle")} />
        <CardContent>
          <PackForm classes={classes} thisMonth={thisMonth} />
        </CardContent>
      </Card>

      {/* Right: list of Study Packs */}
      <div className="space-y-3">
        {packs.length ? (
          packs.map((p) => {
            const ended = Boolean(p.sale_ends_at && new Date(p.sale_ends_at).getTime() <= nowMs);
            const savings = p.regularTotal > p.price ? p.regularTotal - p.price : 0;
            const isEditing = editingId === p.id;
            return (
              <div
                key={p.id}
                className={cn(
                  "rounded-2xl border border-border/80 bg-card p-4 shadow-soft transition dark:border-white/10",
                  (!p.is_active || ended) && "opacity-75",
                )}
              >
                <div className="flex flex-wrap items-start gap-3.5">
                  <div className="relative h-14 w-28 shrink-0 overflow-hidden rounded-xl border border-border/70 bg-muted">
                    <StudyPackBanner pack={p} sizes="112px" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-display text-base font-bold leading-snug text-foreground">{p.title}</h3>
                      {ended ? (
                        <Badge variant="destructive">{t("saleEnded")}</Badge>
                      ) : p.is_active ? (
                        <Badge variant="success">{t("activeLabel")}</Badge>
                      ) : (
                        <Badge variant="secondary">{t("hide")}</Badge>
                      )}
                      {p.target_year && <Badge variant="secondary">{p.target_year} A/L</Badge>}
                      {p.include_past_recordings && (
                        <Badge variant="info" className="gap-1"><Film className="h-3 w-3" /> {t("pastIncluded")}</Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-display text-lg font-extrabold text-primary">{formatLKR(p.price)}</span>
                      {savings > 0 && (
                        <>
                          <span className="text-xs text-muted-foreground line-through">{formatLKR(p.regularTotal)}</span>
                          <Badge variant="success">{t("saveBadge", { amount: formatLKR(savings) })}</Badge>
                        </>
                      )}
                    </div>

                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {p.is_recording_pack ? (
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Film className="h-3.5 w-3.5 text-primary" /> {t("videoCount", { n: p.video_count })}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-medium text-foreground/90">
                          <CalendarDays className="h-3.5 w-3.5 text-primary" />
                          {fmtMonthRange(p.start_month, p.months)} ({t("monthsUnit", { n: p.months })})
                        </span>
                      )}
                      {p.sale_ends_at && <span>· {t("endsOn", { date: fmtDate(p.sale_ends_at) })}</span>}
                    </p>

                    {p.items.length > 0 && <div className="flex flex-wrap gap-1 pt-0.5">
                      {p.items.map((c) => (
                        <span key={c.id} className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground/90">
                          {c.title}
                        </span>
                      ))}
                    </div>}
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingId(isEditing ? null : p.id)}
                      className="h-8 gap-1 text-xs"
                    >
                      {isEditing ? <X className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
                      {t("edit")}
                    </Button>
                    <ActionForm action={updateStudyPackAction}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="op" value={p.is_active ? "hide" : "activate"} />
                      <SubmitButton variant="outline" size="sm" className="h-8 gap-1 text-xs">
                        {p.is_active ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                        {p.is_active ? t("hide") : t("show")}
                      </SubmitButton>
                    </ActionForm>
                    <ActionForm action={updateStudyPackAction} confirm={t("deleteConfirm")}>
                      <input type="hidden" name="id" value={p.id} />
                      <input type="hidden" name="op" value="delete" />
                      <SubmitButton
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        aria-label={t("delete")}
                        title={t("delete")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </SubmitButton>
                    </ActionForm>
                  </div>
                </div>

                <StudyPackRules packId={p.id} isRecordingPack={p.is_recording_pack} rules={rules.filter((rule) => rule.pack_id === p.id)} />

                {isEditing && (
                  <div className="mt-4 border-t border-border/70 pt-4 dark:border-white/10">
                    <PackForm classes={classes} thisMonth={thisMonth} pack={p} videos={videos[p.id]} onDone={() => setEditingId(null)} />
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <EmptyState icon={Layers} title={t("empty")} description={t("emptyHint")} />
        )}
      </div>
    </div>
  );
}
