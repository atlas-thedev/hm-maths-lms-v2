import { redirect } from "next/navigation";

export default function PackIndex() {
  redirect("/dashboard/store?tab=packs");
}
