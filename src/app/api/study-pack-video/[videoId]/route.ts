import { NextResponse } from "next/server";
import { accessibleRecordingPack } from "@/lib/recording-packs";

export async function GET(request: Request, { params }: { params: Promise<{ videoId: string }> }) {
  const { videoId } = await params;
  const packId = new URL(request.url).searchParams.get("pack");
  if (!packId || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(packId)) return new Response(null, { status: 404 });
  const pack = await accessibleRecordingPack(packId);
  const video = pack?.config.videos.find(v => v.id === videoId);
  if (!video) return new Response(null, { status: 404 });
  return NextResponse.json({ id: video.youtube_id }, { headers: { "Cache-Control": "private, no-store" } });
}
