import { isUuid } from "@/lib/support-server";
import { requireAdmin } from "@/lib/auth";
import { getT } from "@/i18n/server";
import { SupportInbox } from "./support-inbox";

export async function generateMetadata() { return { title: (await getT("support"))("inbox") }; }
export default async function SupportPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { user } = await requireAdmin();
  const { id } = await searchParams;
  return <SupportInbox staffId={user.id} initialId={isUuid(id) ? id : null} />;
}
