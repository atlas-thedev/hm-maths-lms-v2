import { redirect } from "next/navigation";

export default async function LegacyAdminStorePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const destination = tab === "books" || tab === "orders" ? tab : "packs";
  redirect("/admin/classes?tab=" + destination);
}
