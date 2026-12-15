import { getMyRecordingPacks } from "@/lib/recording-packs";
import Link from "next/link";
import { Film } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getFormat, getT } from "@/i18n/server";
import { Card, EmptyState, ListRow, PageHeader, buttonVariants } from "@/components/ui";

export default async function MyStudyPacksPage() {
  await requireUser();
  const [packs, t, f] = await Promise.all([getMyRecordingPacks(), getT("portal.store.packs"), getFormat()]);
  return (
    <div className="space-y-5">
      <PageHeader title={t("myPacks")} />
      {packs.length > 0 ? (
        <Card>
          {packs.sort((a, b) => a.title.localeCompare(b.title)).map((pack) => (
            <ListRow key={pack.pack_id} icon={Film} title={pack.title}
              subtitle={t("recordingAccessUntil", { date: f.dateTime(pack.expires_at) })}
              href={"/dashboard/store/pack/" + pack.pack_id} />
          ))}
        </Card>
      ) : (
        <EmptyState icon={Film} title={t("noMyPacks")}>
          <Link href="/dashboard/store?tab=packs" className={buttonVariants()}>{t("title")}</Link>
        </EmptyState>
      )}
    </div>
  );
}
