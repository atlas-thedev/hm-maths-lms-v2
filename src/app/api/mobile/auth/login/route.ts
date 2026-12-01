import { type NextRequest } from "next/server";
import { resolveAccount } from "@/lib/accounts";
import { verifyPassword, sessionToken } from "@/lib/db/core";
import { asService } from "@/lib/db/pg";
import { isStaffRole } from "@/lib/auth";
import { mobileJson, mobileOptions } from "../../_auth";

export const dynamic = "force-dynamic";
export const OPTIONS = mobileOptions;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const identifier = String(body?.identifier ?? "").trim();
    const password = String(body?.password ?? "");

    if (!identifier || !password) {
      return mobileJson({ error: "Enter your email/mobile and password." }, 400);
    }

    const account = await resolveAccount(identifier);
    if (!account) {
      return mobileJson({ error: "Account not found." }, 401);
    }

    let user = await verifyPassword(account.email, password);
    if (!user && password.trim() !== password && password.trim()) {
      user = await verifyPassword(account.email, password.trim());
    }
    if (!user) {
      return mobileJson({ error: "Incorrect password." }, 401);
    }

    const profile = await asService(async (c) =>
      (await c.query("SELECT id, full_name, role, avatar_path FROM public.profiles WHERE id = $1", [user!.id])).rows[0]
    );
    if (!profile || !isStaffRole(profile.role)) {
      return mobileJson({ error: "Staff or Admin account required." }, 403);
    }

    const token = await sessionToken(user);
    return mobileJson({
      token,
      user: {
        id: user.id,
        email: user.email,
        name: profile.full_name,
        role: profile.role,
      },
    });
  } catch (e: any) {
    return mobileJson({ error: e?.message || "Login failed." }, 500);
  }
}
