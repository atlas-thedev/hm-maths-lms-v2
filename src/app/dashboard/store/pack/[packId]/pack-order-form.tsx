"use client";

import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { FileUpload } from "@/components/file-upload";
import { Field, Input, SubmitButton } from "@/components/ui";
import { submitPackOrderAction, withdrawPackOrderAction } from "@/app/dashboard/actions";
import { useT } from "@/i18n/client";

export function PackOrderForm({ packId, userId }: { packId: string; userId: string }) {
  const router = useRouter();
  const t = useT("portal.store.packs");
  return (
    <ActionForm
      action={submitPackOrderAction}
      className="space-y-4"
      onSuccess={() => router.push("/dashboard/payments")}
    >
      <input type="hidden" name="pack_id" value={packId} />
      <Field label={t("slip")}>
        <FileUpload
          bucket="bank-slips"
          prefix={userId}
          name="slip_url"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          maxMB={5}
          required
          label={t("uploadSlip")}
        />
      </Field>
      <Field label={t("reference")} htmlFor="pack_bank_ref">
        <Input id="pack_bank_ref" name="bank_ref" placeholder={t("referencePh")} maxLength={80} />
      </Field>
      <Field label={t("notes")} htmlFor="pack_notes">
        <Input id="pack_notes" name="notes" placeholder={t("notesPh")} maxLength={200} />
      </Field>
      <SubmitButton className="w-full" size="lg" pendingText={t("submitting")}>
        {t("submit")}
      </SubmitButton>
    </ActionForm>
  );
}

export function WithdrawPackButton({ orderId }: { orderId: string }) {
  const t = useT("portal.store.packs");
  return (
    <ActionForm action={withdrawPackOrderAction}>
      <input type="hidden" name="id" value={orderId} />
      <SubmitButton variant="outline" size="sm" className="w-full text-destructive hover:text-destructive">
        {t("withdraw")}
      </SubmitButton>
    </ActionForm>
  );
}
