"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { ActionForm } from "@/components/action-form";
import { FileUpload } from "@/components/file-upload";
import { Field, Input, Select, SubmitButton } from "@/components/ui";
import { useT } from "@/i18n/client";
import { saveScheduledPaperAction } from "../../papers/actions";

export function ScheduledPaperForm({ id, classId, dates, defaultDate }: {
  id: string;
  classId: string;
  dates: { value: string; label: string }[];
  defaultDate?: string;
}) {
  const t = useT("admin.class.weeklyPapers");
  const [published, setPublished] = useState(true);

  return (
    <ActionForm action={saveScheduledPaperAction} className="space-y-4">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="class_id" value={classId} />
      <Field label={t("date")} htmlFor="weekly-paper-date">
        <Select id="weekly-paper-date" name="paper_date" defaultValue={defaultDate} required>
          {dates.map((date) => <option key={date.value} value={date.value}>{date.label}</option>)}
        </Select>
      </Field>
      <Field label={t("question")}>
        <FileUpload bucket="papers" prefix={id} name="paper_path" label={t("choose")} accept="application/pdf" maxMB={25} required />
      </Field>
      <details className="group rounded-xl border bg-muted/30">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-3 text-sm font-semibold">
          {t("options")} <ChevronDown className="h-4 w-4 group-open:rotate-180" />
        </summary>
        <div className="space-y-4 border-t p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("name")} htmlFor="weekly-paper-title" hint={t("nameHint")}>
              <Input id="weekly-paper-title" name="title" minLength={2} maxLength={160} />
            </Field>
            <Field label={t("total")} htmlFor="weekly-paper-marks">
              <Input id="weekly-paper-marks" name="total_marks" type="number" defaultValue={100} min={1} max={1000} step="0.5" required />
            </Field>
          </div>
          <Field label={t("answers")}>
            <FileUpload bucket="papers" prefix={id} name="answers_path" label={t("choose")} accept="application/pdf" maxMB={25} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_published" checked={published} onChange={(event) => setPublished(event.target.checked)} />
            {t("publish")}
          </label>
        </div>
      </details>
      <SubmitButton>{t(published ? "publishPaper" : "saveDraft")}</SubmitButton>
    </ActionForm>
  );
}
