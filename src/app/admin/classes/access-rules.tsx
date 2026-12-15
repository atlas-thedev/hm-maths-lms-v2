"use client";

import { useState } from "react";
import { ArrowDown, Gift, Pause, Play, Plus, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { Badge, Card, Field, Input, Select, SubmitButton } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { AccessRule } from "@/lib/access-rules";
import { changeAccessRule } from "./rule-actions";

type Option = { id: string; title: string; target_year: number | null; class_type: string; is_active: boolean; is_free: boolean };

export function AccessRules({ options, rules, today }: { options: Option[]; rules: AccessRule[]; today: string }) {
  const t = useT("admin.accessRules");
  const eligible = options.filter(c => c.target_year && c.is_active && !c.is_free);
  const [source, setSource] = useState("");
  const [target, setTarget] = useState("");
  const [month, setMonth] = useState(today);
  const selected = eligible.find(c => c.id === source);
  const destinations = eligible.filter(c => c.target_year === selected?.target_year && c.id !== source && c.class_type !== "Combo");
  const title = (id: string) => options.find(c => c.id === id)?.title ?? t("missing");

  return <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
    <Card padding="md" className="min-w-0 space-y-4">
      <h2 className="flex items-center gap-2 font-display text-lg font-bold"><Gift className="h-5 w-5 text-primary" />{t("new")}</h2>
      <p className="text-sm text-muted-foreground">{t("help")}</p>
      <ActionForm action={changeAccessRule} className="space-y-4" onSuccess={() => { setSource(""); setTarget(""); }}>
        <input type="hidden" name="action" value="create" />
        <Field label={t("month")} htmlFor="rule-month">
          <Input id="rule-month" name="month" type="month" required min={today} value={month} onChange={e => setMonth(e.target.value)} />
        </Field>
        <Field label={t("source")} htmlFor="rule-source">
          <Select id="rule-source" name="source" required value={source} onChange={e => { setSource(e.target.value); setTarget(""); }}>
            <option value="">{t("select")}</option>
            {eligible.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
          </Select>
        </Field>
        <Field label={t("target")} htmlFor="rule-target">
          <Select id="rule-target" name="target" required disabled={!source} value={target} onChange={e => setTarget(e.target.value)}>
            <option value="">{t("select")}</option>
            {destinations.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
          </Select>
        </Field>
        {selected && target && month && <p className="rounded-xl bg-accent p-3 text-sm">{t("preview", { year: selected.target_year!, month })}</p>}
        <SubmitButton className="w-full" disabled={!source || !target || !month}><Plus />{t("add")}</SubmitButton>
      </ActionForm>
    </Card>
    <div className="min-w-0 space-y-3">
      {!rules.length && <Card padding="md"><p className="text-sm text-muted-foreground">{t("empty")}</p></Card>}
      {rules.map(r => {
        const expired = r.month < today;
        return <Card padding="md" key={r.id} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={expired || !r.enabled ? "secondary" : r.month === today ? "success" : "default"}>
              {t(expired ? "expired" : !r.enabled ? "paused" : r.month === today ? "active" : "scheduled")}
            </Badge>
            <span className="text-sm font-bold">{r.year} A/L · {r.month}</span>
          </div>
          <div className="space-y-1 break-words">
            <p className="text-sm font-medium">{title(r.source)}</p>
            <ArrowDown className="h-4 w-4 text-muted-foreground" aria-hidden />
            <p className="font-display font-bold">{title(r.target)} <Badge variant="success">{t("free")}</Badge></p>
          </div>
          <div className="flex flex-wrap gap-2 border-t pt-3">
            {(expired ? ["delete"] : [r.enabled ? "pause" : "resume", "delete"]).map(action => (
              <ActionForm key={action} action={changeAccessRule} confirm={action === "delete" ? t("confirmDelete") : undefined}>
                <input type="hidden" name="action" value={action} />
                <input type="hidden" name="id" value={r.id} />
                <SubmitButton variant="outline" size="sm">{action === "delete" ? <Trash2 /> : r.enabled ? <Pause /> : <Play />}{t(action)}</SubmitButton>
              </ActionForm>
            ))}
          </div>
        </Card>;
      })}
    </div>
  </div>;
}
