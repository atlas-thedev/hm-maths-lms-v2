"use client";

import { useState } from "react";
import { ArrowRight, Check, ChevronRight, Film, Globe, Pause, Play, Plus, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import {
  Badge, Button, Card, CardContent, CardHeader, EmptyState,
  Field, IconTile, Input, Select, SubmitButton,
} from "@/components/ui";
import { saveRecordingUnlockAction, updateRecordingUnlockAction } from "../actions";
import type { RecordingUnlock } from "@/lib/types";
import { cn, shiftMonth } from "@/lib/utils";
import { useT } from "@/i18n/client";

type ClassOption = { id: string; title: string };

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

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

export function RecordingUnlocksPanel({
  rules,
  classes,
  thisMonth,
}: {
  rules: RecordingUnlock[];
  classes: ClassOption[];
  /** Current YYYY-MM in Colombo time (passed from server so SSR & hydration match). */
  thisMonth: string;
}) {
  const t = useT("admin.recordingUnlocks");
  const prevMonth = shiftMonth(thisMonth, -1);
  const quickMonths = [-2, -1, 0, 1].map((d) => shiftMonth(thisMonth, d));

  const [scope, setScope] = useState<"all" | "one">("all");
  const [classId, setClassId] = useState(classes[0]?.id ?? "");
  const [selected, setSelected] = useState<string[]>([prevMonth, thisMonth]);
  const [showCustom, setShowCustom] = useState(false);
  const [customMonth, setCustomMonth] = useState("");

  const classMap = new Map(classes.map((c) => [c.id, c.title]));
  const allChoices = [...new Set([...quickMonths, ...selected])].sort();

  const toggleMonth = (m: string) => {
    setSelected((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m].sort()));
  };

  const addCustom = () => {
    const v = customMonth.trim();
    if (!MONTH_RE.test(v)) return;
    setSelected((prev) => (prev.includes(v) ? prev : [...prev, v].sort()));
    setCustomMonth("");
    setShowCustom(false);
  };

  const nowMs = Date.now();

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[400px_1fr]">
      {/* Left: sticky creator card (matches /admin/events and /admin/notices) */}
      <Card className="lg:sticky lg:top-6 lg:self-start">
        <CardHeader icon={Film} title={t("newRule")} description={t("subtitle")} />
        <CardContent>
          <ActionForm
            action={saveRecordingUnlockAction}
            resetOnSuccess
            onSuccess={() => {
              setSelected([prevMonth, thisMonth]);
              setScope("all");
              setShowCustom(false);
            }}
            className="space-y-4"
          >
            {/* Scope toggle: All classes vs Specific class */}
            <div className="space-y-2">
              <p className="text-sm font-medium leading-none">{t("classLabel")}</p>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted/60 p-1">
                <button
                  type="button"
                  onClick={() => setScope("all")}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition",
                    scope === "all" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Globe className="h-3.5 w-3.5" /> {t("allClasses")}
                </button>
                <button
                  type="button"
                  onClick={() => setScope("one")}
                  disabled={classes.length === 0}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition disabled:opacity-50",
                    scope === "one" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Film className="h-3.5 w-3.5" /> {t("specificClass")}
                </button>
              </div>
              {scope === "all" ? (
                <input type="hidden" name="class_id" value="all" />
              ) : (
                <Select name="class_id" value={classId} onChange={(e) => setClassId(e.target.value)} aria-label={t("chooseClass")}>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.title}</option>
                  ))}
                </Select>
              )}
            </div>

            {/* Paid months pill grid */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium leading-none">{t("paidMonths")}</p>
                <button
                  type="button"
                  onClick={() => setSelected([prevMonth, thisMonth])}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  {t("presetNovDec")}
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {allChoices.map((m) => {
                  const on = selected.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleMonth(m)}
                      className={cn(
                        "inline-flex min-h-8 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition active:scale-[0.97]",
                        on
                          ? "border-transparent bg-primary text-primary-foreground shadow-sm shadow-primary/20"
                          : "border-border bg-card text-foreground/80 hover:border-primary/40 dark:border-white/10",
                      )}
                    >
                      {on && <Check className="h-3 w-3" />}
                      {fmtMonth(m)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setShowCustom((v) => !v)}
                  className="inline-flex min-h-8 items-center rounded-full border border-dashed border-border px-3 text-xs font-semibold text-muted-foreground transition hover:border-primary/40 hover:text-foreground dark:border-white/15"
                >
                  {t("otherMonth")}
                </button>
              </div>
              {selected.map((m) => (
                <input key={m} type="hidden" name="paid_months" value={m} />
              ))}
              {showCustom && (
                <div className="flex items-center gap-2 pt-1">
                  <Input
                    type="month"
                    value={customMonth}
                    onChange={(e) => setCustomMonth(e.target.value)}
                    aria-label={t("addCustomMonth")}
                    className="h-9 flex-1 text-xs"
                  />
                  <Button type="button" variant="outline" size="sm" onClick={addCustom} disabled={!MONTH_RE.test(customMonth)}>
                    <Plus className="h-3.5 w-3.5" /> {t("add")}
                  </Button>
                </div>
              )}
            </div>

            {/* Offer label */}
            <Field label={t("note")} htmlFor="ru-note">
              <Input id="ru-note" name="note" maxLength={120} placeholder={t("notePlaceholder")} />
            </Field>

            {/* Optional limits tucked neatly out of the way */}
            <details className="group rounded-xl border border-border/80 bg-muted/25 dark:border-white/10">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground">
                <span className="flex items-center gap-1.5"><SlidersHorizontal className="h-3.5 w-3.5" /> {t("advanced")}</span>
                <ChevronRight className="h-3.5 w-3.5 transition group-open:rotate-90" />
              </summary>
              <div className="grid grid-cols-1 gap-3 border-t border-border/70 p-3 sm:grid-cols-2 dark:border-white/10">
                <Field label={t("fromMonth")} htmlFor="ru-from" hint={t("fromMonthHint")}>
                  <Input id="ru-from" name="from_month" type="month" className="h-9 text-xs" />
                </Field>
                <Field label={t("expiresOn")} htmlFor="ru-exp" hint={t("expiresHint")}>
                  <Input id="ru-exp" name="expires_on" type="date" className="h-9 text-xs" />
                </Field>
              </div>
            </details>

            <SubmitButton pendingText={t("saving")} disabled={selected.length === 0} className="w-full">
              <Plus className="h-4 w-4" /> {t("save")}
            </SubmitButton>
          </ActionForm>
        </CardContent>
      </Card>

      {/* Right: sleek rules list */}
      <div className="space-y-3">
        {rules.length ? (
          rules.map((r) => {
            const expired = Boolean(r.expires_at && new Date(r.expires_at).getTime() <= nowMs);
            const active = r.is_active && !expired;
            const targetLabel = r.class_id ? (classMap.get(r.class_id) ?? t("allClasses")) : t("allClasses");
            const sortedMonths = [...r.paid_months].sort().reverse();
            return (
              <div
                key={r.id}
                className={cn(
                  "rounded-2xl border border-border/80 bg-card p-4 shadow-soft transition dark:border-white/10",
                  !active && "opacity-70",
                )}
              >
                <div className="flex flex-wrap items-start gap-3">
                  <IconTile
                    icon={r.class_id ? Film : Globe}
                    tone={active ? "success" : expired ? "neutral" : "warning"}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-display text-sm font-bold text-foreground">
                        {r.note || targetLabel}
                      </p>
                      {expired ? (
                        <Badge variant="destructive">{t("statusExpired")}</Badge>
                      ) : r.is_active ? (
                        <Badge variant="success">{t("statusActive")}</Badge>
                      ) : (
                        <Badge variant="warning">{t("statusPaused")}</Badge>
                      )}
                      {r.note && (
                        <Badge variant={r.class_id ? "secondary" : "default"}>{targetLabel}</Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {sortedMonths.map((m) => (
                        <span
                          key={m}
                          className="rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground"
                        >
                          {fmtMonth(m)}
                        </span>
                      ))}
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="font-medium text-muted-foreground">
                        {r.from_month ? t("from", { month: fmtMonth(r.from_month) }) : t("allEarlier")}
                      </span>
                      {r.expires_at && (
                        <span className="text-muted-foreground">· {t("until", { date: fmtDate(r.expires_at) })}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <ActionForm action={updateRecordingUnlockAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="op" value={r.is_active ? "pause" : "activate"} />
                      <SubmitButton variant="outline" size="sm" className="h-8 gap-1 text-xs">
                        {r.is_active ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        {r.is_active ? t("pause") : t("activate")}
                      </SubmitButton>
                    </ActionForm>
                    <ActionForm action={updateRecordingUnlockAction} confirm={t("deleteConfirm")}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="op" value="delete" />
                      <SubmitButton
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                        aria-label={t("remove")}
                        title={t("remove")}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </SubmitButton>
                    </ActionForm>
                  </div>
                </div>
              </div>
            );
          })
        ) : (
          <EmptyState icon={Film} title={t("empty")} description={t("emptyHint")}>
            <ActionForm action={saveRecordingUnlockAction}>
              <input type="hidden" name="class_id" value="all" />
              <input type="hidden" name="paid_months" value={prevMonth} />
              <input type="hidden" name="paid_months" value={thisMonth} />
              <input type="hidden" name="note" value={`${fmtMonth(thisMonth)} offer`} />
              <SubmitButton size="sm" className="gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                {t("quickEnable", { prev: fmtMonth(prevMonth), curr: fmtMonth(thisMonth) })}
              </SubmitButton>
            </ActionForm>
          </EmptyState>
        )}
      </div>
    </div>
  );
}
