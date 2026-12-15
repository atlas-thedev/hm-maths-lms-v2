"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { FileUpload } from "@/components/file-upload";
import { Field, Input, Select } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { submitEnrollmentAction } from "@/app/dashboard/actions";
import { useT } from "@/i18n/client";

export type MonthOption = { value: string; label: string; status?: string };

const TOWN_TO_MODE: Record<string, string> = {
  Panadura: "physical_panadura",
  Horana: "physical_horana",
  Mathugama: "physical_mathugama",
  Kalutara: "physical_kalutara",
};

export function EnrollForm({
  classId, userId, months, defaultMonth, defaultTown, deliveryBanner, bankDetails,
}: {
  classId: string; userId: string; months: MonthOption[]; defaultMonth: string; defaultTown?: string | null; deliveryBanner?: ReactNode; bankDetails: ReactNode;
}) {
  const router = useRouter();
  const t = useT("portal.enroll");
  const tc = useT("common");
  const [mode, setMode] = useState<string>((defaultTown && TOWN_TO_MODE[defaultTown]) || "online");
  return (
    <ActionForm action={submitEnrollmentAction} className="space-y-4" onSuccess={() => router.push("/dashboard/classes")}>
      <input type="hidden" name="class_id" value={classId} />
      <Field label={t("month")} htmlFor="month">
        <Select id="month" name="month" defaultValue={defaultMonth} required>
          {months.map((m) => (
            <option key={m.value} value={m.value} disabled={m.status === "approved" || m.status === "pending"}>
              {m.label}{m.status ? ` (${tc(`status.${m.status}`)})` : ""}
            </option>
          ))}
        </Select>
      </Field>

      <Field label={t("attendance")} htmlFor="attendance_mode" hint={t("attendanceHint")}>
        <Select id="attendance_mode" name="attendance_mode" value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="online">{t("onlineAttendance")}</option>
          <option value="physical_panadura">{t("physicalPanadura")}</option>
          <option value="physical_horana">{t("physicalHorana")}</option>
          <option value="physical_mathugama">{t("physicalMathugama")}</option>
          <option value="physical_kalutara">{t("physicalKalutara")}</option>
        </Select>
      </Field>

      {mode === "online" && deliveryBanner}

      <section className="space-y-4 rounded-2xl border p-3 sm:p-4">
        {bankDetails}
        <Field label={t("slip")}>
          <FileUpload bucket="bank-slips" prefix={userId} name="slip_url" accept="image/jpeg,image/png,image/webp,application/pdf" maxMB={5} required label={t("uploadSlip")} />
        </Field>

        <Field label={t("reference")} htmlFor="bank_ref">
          <Input id="bank_ref" name="bank_ref" placeholder={t("referencePlaceholder")} maxLength={80} />
        </Field>

      </section>
      <Field label={t("oldId")} htmlFor="notes">
        <Input id="notes" name="notes" placeholder={t("oldIdPlaceholder")} maxLength={150} />
      </Field>

      <SubmitButton className="w-full" size="lg" pendingText={t("submitting")}>{t("submit")}</SubmitButton>
    </ActionForm>
  );
}
