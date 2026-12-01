import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { verifyJwt } from "@/lib/db/jwt";
import { loadUser, type AppUser } from "@/lib/db/core";
import { asService } from "@/lib/db/pg";
import { isStaffRole } from "@/lib/auth";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Cache-Control": "no-store",
};

export function mobileJson(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: CORS_HEADERS });
}

export function mobileOptions() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export type MobileStaff = {
  user: AppUser;
  profile: {
    id: string;
    full_name: string;
    role: string;
    avatar_path: string | null;
  };
};

export async function requireMobileStaff(req: NextRequest): Promise<MobileStaff | null> {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : null;
  if (!token) return null;

  const claims = await verifyJwt(token);
  if (!claims || claims.role !== "authenticated") return null;

  const user = await loadUser(claims);
  if (!user) return null;

  const profile = await asService(async (c) =>
    (await c.query("SELECT id, full_name, role, avatar_path FROM public.profiles WHERE id = $1", [user.id])).rows[0]
  );

  if (!profile || !isStaffRole(profile.role)) return null;
  return { user, profile };
}
