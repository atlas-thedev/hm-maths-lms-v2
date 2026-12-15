import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { townKeys } from "@/lib/centers";
import { getPaperBoard } from "@/lib/paper-data";
import { scopeTown } from "@/lib/papers";
import { getCenters } from "@/lib/settings";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest, { params }: { params: Promise<{ paperId: string }> }) {
  const { paperId } = await params;
  const { db, user, profile } = await getSession();
  if (!user || !profile) return NextResponse.json({ rows: [] }, { status: 401, headers });

  const { data: paper } = await db.from("papers").select("id").eq("id", paperId).maybeSingle();
  if (!paper) return NextResponse.json({ rows: [] }, { status: 404, headers });

  const town = scopeTown(request.nextUrl.searchParams.get("scope") ?? undefined, townKeys(await getCenters()));
  const mode = request.nextUrl.searchParams.get("mode") === "online" ? "online" : "physical";
  const rows = await getPaperBoard(db, paperId, town, 100, mode);
  return NextResponse.json({ rows }, { headers });
}
