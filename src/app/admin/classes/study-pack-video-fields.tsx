"use client";

import { useId, useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { StudyPackVideoInput } from "@/lib/types";

export function StudyPackVideoFields({ initialVideos = [] }: { initialVideos?: StudyPackVideoInput[] }) {
  const t = useT("admin.store.packs");
  const fieldId = useId();
  const nextRow = useRef(Math.max(initialVideos.length, 1));
  const [rows, setRows] = useState(() => {
    const videos = initialVideos.length ? initialVideos : [{ title: "", link: "" }];
    return videos.map((video, key) => ({ ...video, key }));
  });

  function addVideo() {
    const key = nextRow.current++;
    setRows((current) => [...current, { key, title: "", link: "" }]);
  }

  return (
    <fieldset className="space-y-2.5">
      <legend className="text-sm font-semibold">{t("videos")}</legend>
      {rows.map(({ key, title, link }, index) => {
        const rowId = fieldId + "-" + key;
        const rowLabel = t("videoRow", { n: index + 1 });
        return (
          <div key={key} role="group" aria-labelledby={rowId} className="space-y-2 rounded-xl border border-border/80 bg-muted/20 p-3">
            <div className="flex items-center justify-between gap-2">
              <span id={rowId} className="text-xs font-semibold">{rowLabel}</span>
              <Button type="button" variant="ghost" size="icon-sm"
                aria-label={t("removeVideo", { n: index + 1 })} disabled={rows.length === 1}
                onClick={() => setRows((current) => current.filter((row) => row.key !== key))}>
                <Trash2 className="h-4 w-4 text-muted-foreground" />
              </Button>
            </div>
            <Field label={t("videoName")} htmlFor={rowId + "-title"}>
              <Input id={rowId + "-title"} name="video_title" defaultValue={title} maxLength={160} />
            </Field>
            <Field label={t("videoLink")} htmlFor={rowId + "-link"}>
              <Input id={rowId + "-link"} name="video_link" inputMode="url" defaultValue={link}
                placeholder="https://youtu.be/…" required />
            </Field>
          </div>
        );
      })}
      <Button type="button" variant="outline" size="sm" onClick={addVideo} disabled={rows.length >= 100}>
        <Plus className="h-4 w-4" /> {t("addVideo")}
      </Button>
    </fieldset>
  );
}
