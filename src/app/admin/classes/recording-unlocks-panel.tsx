"use client";

import { useState } from "react";
import { CalendarDays, Film, Pause, Play, Plus, Sparkles, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, Select, SubmitButton } from "@/components/ui";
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
  fixedClassId,
  thisMonth,
}: {
  rules: RecordingUnlock[];
  classes: ClassOption[];
  /** When set (inside a single class page), new rules target this class by default. */
  fixedClassId?: string;
  /** Current YYYY-MM in Colombo time (passed from server so SSR & hydration match). */
  thisMonth: string;
}) {
  const t = useT("admin.recordingUnlocks");
  const prevMonth = shiftMonth(thisMonth, -1);
  const quickMonths = [-2, -1, 0, 1].map((d) => shiftMonth(thisMonth, d));

  const [selected, setSelected] = useState<string[]>([prevMonth, thisMonth]);
  const [customMonth, setCustomMonth] = useState("");
  const [classId, setClassId] = useState(fixedClassId ?? "all");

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
  };

  const nowMs = Date.now();

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Film className="h-4 w-4 text-primary" />
              {t("title")}
            </CardTitle>
            <CardDescription className="mt-1">{t("subtitle")}</CardDescription>
          </div>
          <Button
            type="button"
            variant="soft"
            size="sm"
            onClick={() => setSelected([prevMonth, thisMonth])}
            className="gap-1.5 text-xs"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t("presetNovDec", { prev: fmtMonth(prevMonth), curr: fmtMonth(thisMonth) })}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Create rule form */}
        <ActionForm
          action={saveRecordingUnlockAction}
          resetOnSuccess
          onSuccess={() => {
            setSelected([prevMonth, thisMonth]);
            if (!fixedClassId) setClassId("all");
          }}
          className="space-y-4 rounded-xl border border-border/80 bg-muted/20 p-4 dark:border-white/10"
        >
          {fixedClassId ? (
            <input type="hidden" name="class_id" value={fixedClassId} />
          ) : (
            <Field label={t("classLabel")} htmlFor="ru-class">
              <Select id="ru-class" name="class_id" value={classId} onChange={(e) => setClassId(e.target.value)}>
                <option value="all">{t("allClasses")}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
              </Select>
            </Field>
          )}

          {/* Paid months multi-select chips */}
          <div className="space-y-2">
            <p className="text-sm font-medium leading-none">{t("paidMonths")}</p>
            <div className="flex flex-wrap gap-2">
              {allChoices.map((m) => {
                const on = selected.includes(m);
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => toggleMonth(m)}
                    className={cn(
                      "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition",
                      on
                        ? "border-transparent bg-primary text-primary-foreground shadow-sm"
                        : "border-border bg-card text-foreground/80 hover:border-primary/40 dark:border-white/10",
                    )}
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    {fmtMonth(m)}
                  </button>
                );
              })}
            </div>
            {selected.map((m) => (
              <input key={m} type="hidden" name="paid_months" value={m} />
            ))}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Input
                type="month"
                value={customMonth}
                onChange={(e) => setCustomMonth(e.target.value)}
                aria-label={t("addCustomMonth")}
                className="h-9 w-44 text-xs"
              />
              <Button type="button" variant="outline" size="sm" onClick={addCustom} disabled={!MONTH_RE.test(customMonth)}>
                <Plus className="h-3.5 w-3.5" /> {t("add")}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label={t("fromMonth")} htmlFor="ru-from" hint={t("fromMonthHint")}>
              <Input id="ru-from" name="from_month" type="month" />
            </Field>
            <Field label={t("expiresOn")} htmlFor="ru-exp" hint={t("expiresHint")}>
              <Input id="ru-exp" name="expires_on" type="date" />
            </Field>
            <Field label={t("note")} htmlFor="ru-note">
              <Input id="ru-note" name="note" maxLength={120} placeholder={t("notePlaceholder")} />
            </Field>
          </div>

          <div className="flex justify-end">
            <SubmitButton pendingText={t("saving")} disabled={selected.length === 0}>
              <Plus className="h-4 w-4" /> {t("save")}
            </SubmitButton>
          </div>
        </ActionForm>

        {/* Existing rules list */}
        {rules.length ? (
          <ul className="divide-y rounded-xl border border-border/80 dark:border-white/10">
            {rules.map((r) => {
              const expired = Boolean(r.expires_at && new Date(r.expires_at).getTime() <= nowMs);
              const targetLabel = r.class_id ? (classMap.get(r.class_id) ?? t("allClasses")) : t("allClasses");
              const monthsLabel = [...r.paid_months].sort().reverse().map(fmtMonth).join(", ");
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant={r.class_id ? "secondary" : "default"}>{targetLabel}</Badge>
                      {expired ? (
                        <Badge variant="destructive">{t("statusExpired")}</Badge>
                      ) : r.is_active ? (
                        <Badge variant="success">{t("statusActive")}</Badge>
                      ) : (
                        <Badge variant="warning">{t("statusPaused")}</Badge>
                      )}
                      {r.note && <span className="text-xs font-semibold text-foreground">{r.note}</span>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-medium text-foreground/90">{t("paidFor", { months: monthsLabel })}</span>
                      {" · "}
                      {r.from_month ? t("from", { month: fmtMonth(r.from_month) }) : t("allEarlier")}
                      {r.expires_at ? ` · ${t("until", { date: fmtDate(r.expires_at) })}` : ""}
                    </p>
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
                      <SubmitButton variant="outline" size="sm" className="h-8 gap-1 text-xs text-destructive hover:text-destructive">
                        <Trash2 className="h-3.5 w-3.5" />
                        {t("remove")}
                      </SubmitButton>
                    </ActionForm>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed border-border/80 p-4 text-center text-xs text-muted-foreground dark:border-white/10">
            {t("empty")}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
