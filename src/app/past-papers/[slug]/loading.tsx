import { PageSkeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div className="container py-32">
      <PageSkeleton kind="detail" />
    </div>
  );
}
