"use client";

import { Clock, Plus } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, SubmitButton } from "@/components/ui";
import { useT } from "@/i18n/client";
import { AL_YEARS } from "@/lib/constants";
import type { StudyPackRecordingPromotion } from "@/lib/types";
import { isoToColomboLocal } from "@/lib/utils";
import { saveStudyPackRecordingRuleAction } from "../actions";

export function StudyPackRules({ packId, isRecordingPack, rules }: { packId: string; isRecordingPack: boolean; rules: StudyPackRecordingPromotion[] }) {
  const t = useT("admin.store.packs.rules");
  const remainingYears = AL_YEARS.filter((year) => !rules.some((rule) => rule.paid_year === year));

  return (
    <details className="mt-4 rounded-xl border border-border/80">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm font-semibold">
        <Clock className="h-4 w-4 text-primary" /> {t("title")}
      </summary>
      <div className="space-y-3 border-t border-border/80 p-3">
        <p className="text-sm text-muted-foreground">{t(isRecordingPack ? "recordingEligibility" : "eligibility")}</p>
        <p className="text-xs text-muted-foreground">{t("visibility")}</p>

        {rules.map((rule) => {
          const fieldId = packId + "-rule-expiry-" + rule.paid_year;
          return (
            <div key={rule.paid_year} className="flex flex-wrap items-end gap-2">
              <ActionForm key={String(rule.expires_at) + rule.paid_month} action={saveStudyPackRecordingRuleAction} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="pack_id" value={packId} />
                <input type="hidden" name="paid_year" value={rule.paid_year} />
                <input type="hidden" name="op" value="save" />
                {isRecordingPack && <Field label={t("paidMonth")} htmlFor={fieldId + "-paid"}>
                  <Input id={fieldId + "-paid"} name="paid_month" type="month" defaultValue={rule.paid_month ?? ""} />
                </Field>}
                <Field label={t("batchExpiry", { year: rule.paid_year })} htmlFor={fieldId}>
                  <Input id={fieldId} name="expires_at" type="datetime-local" defaultValue={isoToColomboLocal(rule.expires_at)} required />
                </Field>
                <SubmitButton size="sm" variant="outline">{t("save")}</SubmitButton>
              </ActionForm>
              <ActionForm action={saveStudyPackRecordingRuleAction} confirm={t("removeConfirm", { year: rule.paid_year })}>
                <input type="hidden" name="pack_id" value={packId} />
                <input type="hidden" name="paid_year" value={rule.paid_year} />
                <input type="hidden" name="op" value="remove" />
                <SubmitButton size="sm" variant="outline">{t("remove")}</SubmitButton>
              </ActionForm>
            </div>
          );
        })}

        {remainingYears.length > 0 && (
          <ActionForm action={saveStudyPackRecordingRuleAction} resetOnSuccess className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="pack_id" value={packId} />
            <input type="hidden" name="op" value="save" />
            <Field label={t("batch")} htmlFor={packId + "-rule-batch"}>
              <Select id={packId + "-rule-batch"} name="paid_year" defaultValue="" required>
                <option value="">{t("selectBatch")}</option>
                {remainingYears.map((year) => <option key={year} value={year}>{year} A/L</option>)}
              </Select>
            </Field>
            {isRecordingPack && <Field label={t("paidMonth")} htmlFor={packId + "-rule-paid"}>
              <Input id={packId + "-rule-paid"} name="paid_month" type="month" />
            </Field>}
            <Field label={t("expiry")} htmlFor={packId + "-rule-expiry"}>
              <Input id={packId + "-rule-expiry"} name="expires_at" type="datetime-local" required />
            </Field>
            <SubmitButton size="sm"><Plus className="h-4 w-4" /> {t("add")}</SubmitButton>
          </ActionForm>
        )}
      </div>
    </details>
  );
}
