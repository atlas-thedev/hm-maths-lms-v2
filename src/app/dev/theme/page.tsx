import { requireDeveloper } from "@/lib/auth";
import { getThemeSettings } from "@/lib/settings";
import { Snowflake } from "lucide-react";
import { snowEnabled } from "@/lib/snow";
import { ActionForm } from "@/components/action-form";
import { saveSnowAction } from "./snow-action";
import { PageHeader, Card, SubmitButton } from "@/components/ui";
import { ThemeEditor } from "./theme-editor";

export const metadata = { title: "Theme" };
export const dynamic = "force-dynamic";

export default async function DevThemePage() {
  await requireDeveloper();
  const [theme, snow] = await Promise.all([getThemeSettings(), snowEnabled()]);
  return (
    <div>
      <PageHeader title="Theme & colours" sticker="artist"
        description="Pick a brand colour, every button, link, badge, chart, gradient and the logo follow it, in light and dark mode. Text colours are chosen automatically so they stay readable (a light colour gets dark button text)." />
      <Card className="mb-5 flex flex-wrap items-center gap-4 p-5">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-sky-100 text-sky-800 dark:bg-sky-900 dark:text-sky-100"><Snowflake aria-hidden /></span>
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="font-display font-semibold">Snowfall</h2>
          <p className="text-sm text-muted-foreground">Show falling snow on the public site and the student, admin, owner and developer dashboards. Changes apply on the next page load.</p>
        </div>
        <ActionForm action={saveSnowAction}>
          <input type="hidden" name="enabled" value={snow ? "off" : "on"} />
          <SubmitButton role="switch" aria-label="Snowfall" aria-checked={snow} variant={snow ? "soft" : "outline"} className="min-h-11">
            {snow ? "On" : "Off"}
            <span className={`flex w-9 rounded-full p-0.5 ${snow ? "bg-primary" : "bg-muted-foreground"}`}>
              <span className={`h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${snow ? "translate-x-4" : ""}`} />
            </span>
          </SubmitButton>
        </ActionForm>
      </Card>
      <ThemeEditor initial={theme} />
    </div>
  );
}
