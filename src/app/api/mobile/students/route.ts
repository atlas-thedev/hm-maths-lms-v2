import { type NextRequest } from "next/server";
import { randomInt } from "node:crypto";
import { asService } from "@/lib/db/pg";
import { setPassword } from "@/lib/db/core";
import { isDeveloperRole, isOwnerRole } from "@/lib/auth";
import { recordAuditLog } from "@/lib/settings";
import { toStudentId } from "@/lib/utils";
import { mobileJson, mobileOptions, requireMobileStaff } from "../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  const q = (req.nextUrl.searchParams.get("q") ?? "").trim();
  if (q.length < 2) return mobileJson({ students: [] });

  try {
    const term = `%${toStudentId(q).replace(/[%,()*]/g, "")}%`;
    const students = await asService(async (c) =>
      (await c.query(
        `SELECT id, full_name AS name, student_id AS "studentId", mobile, whatsapp,
                town, school, district, al_year AS "alYear", city, created_at AS "createdAt"
         FROM public.profiles
         WHERE role = 'student'
           AND (full_name ILIKE $1 OR mobile ILIKE $1 OR student_id ILIKE $1 OR nic ILIKE $1)
         ORDER BY created_at DESC
         LIMIT 30`,
        [term]
      )).rows
    );
    return mobileJson({ students });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Search failed" }, 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => null);
    const id = String(body?.id ?? "");
    if (!UUID_RE.test(id)) return mobileJson({ error: "Invalid student ID" }, 400);
    if (id === staff.user.id) return mobileJson({ error: "Cannot reset your own password here." }, 400);

    const target = await asService(async (c) =>
      (await c.query("SELECT role, full_name, student_id FROM public.profiles WHERE id = $1", [id])).rows[0]
    );
    if (!target) return mobileJson({ error: "Student not found" }, 404);
    if (target.role !== "student" && !isOwnerRole(staff.profile.role)) return mobileJson({ error: "Forbidden" }, 403);
    if (target.role === "superadmin" && staff.profile.role !== "superadmin") return mobileJson({ error: "Forbidden" }, 403);
    if (target.role === "developer" && !isDeveloperRole(staff.profile.role)) return mobileJson({ error: "Forbidden" }, 403);

    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    const temp = Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join("");
    const err = await setPassword(id, temp);
    if (err) return mobileJson({ error: err.message }, 500);

    await recordAuditLog({
      actorId: staff.user.id,
      actorName: staff.profile.full_name,
      actorRole: staff.profile.role,
      category: target.role === "student" ? "student" : "staff",
      action: "password_reset",
      targetId: id,
      studentId: target.role === "student" ? id : null,
      studentName: target.full_name,
      studentCode: target.student_id,
      summary: `Reset password for ${target.full_name} (Mobile App)`,
    });

    return mobileJson({ ok: true, tempPassword: temp });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Password reset failed" }, 500);
  }
}
