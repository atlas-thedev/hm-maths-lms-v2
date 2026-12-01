import { NextResponse, type NextRequest } from "next/server";
import { asService } from "@/lib/db/pg";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_PUBLIC_PDF = /^\/api\/storage\/public\/public-papers\/[A-Za-z0-9_./%-]+$/;

/** Public download redirect for past papers & marking schemes: increments download_count, then serves the cached PDF. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const kind = req.nextUrl.searchParams.get("kind") === "marking" ? "marking" : "paper";
  const [row] = await asService(async (c) => (await c.query(
    `select paper_pdf_url, marking_pdf_url from public.public_papers where id = $1 and is_published`,
    [id],
  )).rows as { paper_pdf_url: string; marking_pdf_url: string | null }[]);

  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const target = kind === "marking" ? row.marking_pdf_url : row.paper_pdf_url;
  if (!target || !SAFE_PUBLIC_PDF.test(target)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Count the download (non-blocking if anything ever blips).
  await asService((c) => c.query(`select public.increment_public_paper_download($1)`, [id])).catch(() => {});

  const sep = target.includes("?") ? "&" : "?";
  const location = `${target}${sep}download=1`;
  return new NextResponse(null, {
    status: 302,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}
