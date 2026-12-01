import { type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";
import { chatData, clean, isUuid } from "@/lib/support-server";
import { mobileJson, mobileOptions, requireMobileStaff } from "../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

export async function GET(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  const id = req.nextUrl.searchParams.get("id");
  if (id && !isUuid(id)) return mobileJson({ error: "Invalid chat ID" }, 400);

  try {
    const data = await asService(async (c) => {
      if (id) {
        const conv = (await c.query("SELECT * FROM public.support_conversations WHERE id = $1", [id])).rows[0];
        if (!conv) return { chat: null };
        return { chat: await chatData(c, conv, true) };
      }

      const search = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
      const chats = (await c.query(
        `SELECT c.id, c.visitor_name AS name, c.contact, c.category, c.status, c.updated_at AS "updatedAt",
                (c.last_visitor_at IS NOT NULL AND (c.staff_read_at IS NULL OR c.last_visitor_at > c.staff_read_at)) AS unread,
                p.student_id AS "studentId",
                (SELECT body FROM public.support_messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS preview
         FROM public.support_conversations c
         LEFT JOIN public.profiles p ON p.id = c.user_id
         WHERE $1 = '' OR position(lower($1) in lower(c.visitor_name)) > 0
            OR position(lower($1) in lower(coalesce(c.contact, ''))) > 0
            OR position(lower($1) in lower(coalesce(p.student_id, ''))) > 0
         ORDER BY (c.status = 'open') DESC, c.updated_at DESC, c.id DESC
         LIMIT 100`,
        [search]
      )).rows;
      return { chats };
    });

    return mobileJson(data);
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Chat error" }, 500);
  }
}

export async function POST(req: NextRequest) {
  const staff = await requireMobileStaff(req);
  if (!staff) return mobileJson({ error: "Unauthorized" }, 401);

  try {
    const body = await req.json().catch(() => null);
    const id = String(body?.id ?? "");
    const action = String(body?.action ?? "");
    const message = clean(body?.message, 2000);

    if (!isUuid(id) || !["join", "heartbeat", "leave", "send", "close", "reopen", "delete"].includes(action)) {
      return mobileJson({ error: "Invalid request" }, 400);
    }
    if (action === "send" && !message) {
      return mobileJson({ error: "Enter a message" }, 400);
    }

    const result = await asService(async (c) => {
      let conv = (await c.query("SELECT * FROM public.support_conversations WHERE id = $1 FOR UPDATE", [id])).rows[0];
      if (!conv) return { error: "Chat not found", status: 404 };

      if (action === "delete") {
        await c.query("DELETE FROM public.support_conversations WHERE id = $1", [id]);
        return { deleted: true, status: 200 };
      }
      if (action === "close") {
        conv = (await c.query("UPDATE public.support_conversations SET status = 'closed', updated_at = clock_timestamp() WHERE id = $1 RETURNING *", [id])).rows[0];
        await c.query("DELETE FROM public.support_agents WHERE conversation_id = $1", [id]);
      } else if (action === "reopen") {
        conv = (await c.query("UPDATE public.support_conversations SET status = 'open', updated_at = clock_timestamp() WHERE id = $1 RETURNING *", [id])).rows[0];
      } else if (action === "leave") {
        await c.query("DELETE FROM public.support_agents WHERE conversation_id = $1 AND staff_id = $2", [id, staff.user.id]);
      } else if (conv.status !== "open") {
        return { error: "This chat is closed. Reopen it first.", status: 409 };
      } else if (action === "join") {
        await c.query(
          `INSERT INTO public.support_agents (conversation_id, staff_id, last_seen_at) VALUES ($1, $2, clock_timestamp())
           ON CONFLICT (conversation_id, staff_id) DO UPDATE SET last_seen_at = clock_timestamp()`,
          [id, staff.user.id]
        );
        conv = (await c.query("UPDATE public.support_conversations SET staff_read_at = clock_timestamp() WHERE id = $1 RETURNING *", [id])).rows[0];
      } else {
        // heartbeat or send: must have joined first
        const joined = (await c.query(
          "SELECT 1 FROM public.support_agents WHERE conversation_id = $1 AND staff_id = $2 AND last_seen_at > now() - interval '45 seconds'",
          [id, staff.user.id]
        )).rowCount;
        if (!joined) return { error: "Join the chat first.", status: 409 };
        await c.query(
          "UPDATE public.support_agents SET last_seen_at = clock_timestamp() WHERE conversation_id = $1 AND staff_id = $2",
          [id, staff.user.id]
        );
        if (action === "send") {
          await c.query(
            "INSERT INTO public.support_messages (conversation_id, sender, staff_id, sender_name, body, created_at) VALUES ($1, 'staff', $2, $3, $4, clock_timestamp())",
            [id, staff.user.id, staff.profile.full_name.slice(0, 120) || "Admin", message]
          );
        }
        conv = (await c.query(
          `UPDATE public.support_conversations
             SET staff_read_at = clock_timestamp(),
                 updated_at = CASE WHEN $2 = 'send' THEN clock_timestamp() ELSE updated_at END
           WHERE id = $1 RETURNING *`,
          [id, action]
        )).rows[0];
      }

      return { chat: await chatData(c, conv, true), status: 200 };
    });

    return mobileJson(result, result.status);
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Chat action failed" }, 500);
  }
}
