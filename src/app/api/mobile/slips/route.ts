import { type NextRequest } from "next/server";
import { absolute } from "@/lib/seo";
import { reviewEnrollment } from "@/lib/enrollment-review";
import { asService } from "@/lib/db/pg";
import { createAdminClient } from "@/lib/db/admin";
import { mobileJson, mobileOptions, requireMobileStaff } from "../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const rows = await asService(async (c) =>
      (await c.query(`
        SELECT e.id, e.student_id AS "studentId", e.month, e.status, e.slip_url AS "slipPath",
               e.amount, e.bank_ref AS "bankRef", e.admin_note AS "adminNote", e.created_at AS "createdAt",
               p.full_name AS "studentName", p.student_id AS "studentCode", p.mobile, p.town,
               cl.title AS "classTitle", cl.fee AS "classFee"
        FROM public.enrollments e
        JOIN public.profiles p ON p.id = e.student_id
        JOIN public.classes cl ON cl.id = e.class_id
        WHERE e.status = 'pending'
        ORDER BY e.created_at ASC
        LIMIT 50
      `)).rows
    );

    const paths = rows.map((r) => r.slipPath).filter(Boolean) as string[];
    const signed = paths.length
      ? (await createAdminClient().storage.from("bank-slips").createSignedUrls(paths, 1800)).data ?? []
      : [];
    const urlMap = new Map(
      signed.map((x) => [
        x.path,
        absolute(x.signedUrl),
      ])
    );

    const slips = rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      studentName: r.studentName,
      studentCode: r.studentCode,
      mobile: r.mobile,
      town: r.town,
      classTitle: r.classTitle,
      classFee: Number(r.classFee ?? 0),
      month: r.month,
      bankRef: r.bankRef,
      adminNote: r.adminNote,
      slipUrl: r.slipPath ? urlMap.get(r.slipPath) ?? null : null,
      createdAt: r.createdAt,
    }));

    return mobileJson({ slips });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to fetch slips" }, 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => null);
    const id = String(body?.id ?? "");
    const decision = String(body?.decision ?? "");
    const note = body?.note ? String(body.note).trim().slice(0, 300) : null;

    if (!UUID_RE.test(id) || (decision !== "approved" && decision !== "rejected")) {
      return mobileJson({ error: "Invalid request" }, 400);
    }

    await reviewEnrollment(staff.user.id, id, decision, note);
    return mobileJson({ ok: true, message: decision === "approved" ? "Slip approved!" : "Slip rejected." });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to review slip" }, 500);
  }
}
