import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { PageHeader, buttonVariants } from "@/components/ui";
import type { PublicPaper } from "@/lib/types";
import { getT } from "@/i18n/server";
import { PublicPapersPanel } from "./public-papers-panel";

export async function generateMetadata() {
  return { title: (await getT("admin.nav"))("pastPapers") };
}

export default async function AdminPastPapersPage() {
  const { db } = await requireAdmin();
  const t = await getT("admin.pastPapers");
  const { data } = await db
    .from("public_papers")
    .select("*")
    .order("year", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);

  return (
    <div className="space-y-5">
      <PageHeader title={t("title")} description={t("subtitle")}>
        <Link href="/past-papers" target="_blank" className={buttonVariants({ variant: "outline", size: "sm" })}>
          <ExternalLink className="h-4 w-4" /> {t("viewPublicPage")}
        </Link>
      </PageHeader>
      <PublicPapersPanel papers={(data ?? []) as PublicPaper[]} />
    </div>
  );
}
