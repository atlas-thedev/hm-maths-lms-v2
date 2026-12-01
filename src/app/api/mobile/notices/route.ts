import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { mobileJson, mobileOptions, requireMobileStaff } from "../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_TAGS = new Set(["General", "Urgent", "Exam Notice"]);

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const notices = await asService(async (c) =>
      (await c.query(`
        SELECT n.id, n.title, n.content, n.tag, n.is_pinned AS "isPinned",
               n.class_id AS "classId", cl.title AS "classTitle",
               n.target_year AS "targetYear", n.created_at AS "createdAt"
        FROM public.notices n
        LEFT JOIN public.classes cl ON cl.id = n.class_id
        ORDER BY n.is_pinned DESC, n.created_at DESC
        LIMIT 30
      `)).rows
    );
    return mobileJson({ notices });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to load notices" }, 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => null);
    const action = String(body?.action ?? "create");

    if (action === "delete") {
      const id = String(body?.id ?? "");
      if (!UUID_RE.test(id)) return mobileJson({ error: "Invalid notice ID" }, 400);
      await asService(async (c) => {
        await c.query("DELETE FROM public.notices WHERE id = $1", [id]);
      });
      return mobileJson({ ok: true, message: "Notice deleted." });
    }

    const title = String(body?.title ?? "").trim().slice(0, 160);
    const content = String(body?.content ?? "").trim().slice(0, 2000);
    const tagRaw = String(body?.tag ?? "General");
    const tag = VALID_TAGS.has(tagRaw) ? tagRaw : "General";
    const isPinned = Boolean(body?.isPinned);
    const classId = UUID_RE.test(String(body?.classId ?? "")) ? String(body.classId) : null;
    const yearRaw = String(body?.targetYear ?? "").trim();
    const targetYear = /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : null;

    if (title.length < 2 || content.length < 2) {
      return mobileJson({ error: "Enter both a title and notice message." }, 400);
    }

    const created = await asService(async (c) =>
      (await c.query(
        `INSERT INTO public.notices (title, content, tag, is_pinned, class_id, target_year, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [title, content, tag, isPinned, classId, targetYear, staff.user.id]
      )).rows[0]
    );

    return mobileJson({ ok: true, id: created.id, message: "Notice posted!" });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Failed to post notice" }, 500);
  }
}
