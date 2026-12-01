import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { mobileJson, mobileOptions, requireMobileStaff } from "../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_STATUSES = ["to_pack", "packed", "sent_to_post", "delivered", "handed_over"];

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  const status = req.nextUrl.searchParams.get("status") ?? "to_pack";
  try {
    const deliveries = await asService(async (c) =>
      (await c.query(
        `SELECT d.id, d.status, COALESCE(d.phone, p.mobile) AS phone, d.address, d.courier, d.tracking_no AS "trackingNo",
                p.full_name AS "studentName", p.student_id AS "studentCode", cl.title AS "classTitle"
         FROM public.deliveries d
         JOIN public.profiles p ON p.id = d.student_id
         LEFT JOIN public.classes cl ON cl.id = d.class_id
         WHERE ($1 = 'all' AND d.status IN ('to_pack', 'packed', 'sent_to_post')) OR d.status = $1
         ORDER BY d.created_at DESC
         LIMIT 50`,
        [status]
      )).rows
    );
    return mobileJson({ deliveries });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to load deliveries" }, 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => null);
    const id = String(body?.id ?? "");
    const status = String(body?.status ?? "");
    const courier = body?.courier !== undefined ? String(body.courier ?? "").trim().slice(0, 80) || null : undefined;
    const trackingNo = body?.trackingNo !== undefined ? String(body.trackingNo ?? "").trim().slice(0, 120) || null : undefined;
    if (!UUID_RE.test(id) || !VALID_STATUSES.includes(status)) {
      return mobileJson({ error: "Invalid parcel or status" }, 400);
    }

    await asService(async (c) => {
      if (courier !== undefined || trackingNo !== undefined) {
        await c.query(
          "UPDATE public.deliveries SET status = $1, courier = COALESCE($2, courier), tracking_no = COALESCE($3, tracking_no), updated_at = now() WHERE id = $4",
          [status, courier ?? null, trackingNo ?? null, id]
        );
      } else {
        await c.query("UPDATE public.deliveries SET status = $1, updated_at = now() WHERE id = $2", [status, id]);
      }
    });

    return mobileJson({ ok: true });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Update failed" }, 500);
  }
}
