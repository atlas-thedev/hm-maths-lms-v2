"use client";

import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  BookmarkPlus,
  Download,
  ImageIcon,
  LayoutTemplate,
  Loader2,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Field } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PostCanvas } from "./post-canvas";
import { PostLayoutEditor } from "./post-layout-editor";
import {
  ACCENT_SWATCHES,
  ASPECT_DIMENSIONS,
  POST_TEMPLATES,
  SIR_PHOTOS,
  createInitialPostState,
  type AspectRatioId,
  type PostItemId,
  type PostItemOffset,
  type PostState,
  type PostTemplateId,
  type ScheduleSlotRow,
} from "./templates";

const DRAFTS_KEY = "hm_post_studio_drafts_v1";

interface SavedDraft {
  id: string;
  name: string;
  savedAt: string;
  state: PostState;
}

const QUICK_WORDS = [
  { label: "අද (Today)", word: "අද", caption: "" },
  { label: "හෙට (Tomorrow)", word: "හෙට", caption: "" },
  { label: "තව දින 03", word: "03", caption: "තව දින" },
  { label: "තව දින 02", word: "02", caption: "තව දින" },
  { label: "තව දින 01", word: "01", caption: "තව දින" },
  { label: "2027 A/L", word: "2027 A/L", caption: "" },
  { label: "2028 A/L", word: "2028 A/L", caption: "" },
  { label: "2029 A/L", word: "2029 A/L", caption: "" },
];

export function PostStudioClient({
  logoUrl,
  defaultVoice,
  defaultWhatsapp,
  defaultTeacher,
  defaultTimetable,
}: {
  logoUrl?: string | null;
  defaultVoice: string;
  defaultWhatsapp: string;
  defaultTeacher: string;
  defaultTimetable: ScheduleSlotRow[];
}) {
  const [state, setState] = useState<PostState>(() =>
    createInitialPostState({
      voicePhone: defaultVoice,
      whatsappPhone: defaultWhatsapp,
      teacherName: defaultTeacher,
      timetableRows: defaultTimetable,
    })
  );
  const [keepTextOnSwitch, setKeepTextOnSwitch] = useState(false);
  const [tab, setTab] = useState<"content" | "style" | "drafts">("content");
  const [exporting, setExporting] = useState<"png" | "jpg" | null>(null);
  const [exportState, setExportState] = useState<PostState | null>(null);
  const [draftName, setDraftName] = useState("");
  const [drafts, setDrafts] = useState<SavedDraft[]>([]);

  const stageRef = useRef<HTMLDivElement>(null);
  const thumbnailRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [scale, setScale] = useState(0.42);
  const [thumbnailScale, setThumbnailScale] = useState(0.12);

  const dims = ASPECT_DIMENSIONS[state.aspect];

  // Load saved drafts from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFTS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setDrafts(parsed);
      }
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const thumbnail = thumbnailRef.current;
    if (!thumbnail) return;
    const resize = new ResizeObserver(([entry]) => {
      setThumbnailScale(entry.contentRect.width / ASPECT_DIMENSIONS["4:5"].width);
    });
    resize.observe(thumbnail);
    return () => resize.disconnect();
  }, []);

  // Measure preview stage cleanly so 1080px canvas fits smoothly
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const recalc = () => {
      const availW = Math.max(240, el.clientWidth - 24);
      const maxH = state.aspect === "9:16" ? 660 : 600;
      const sW = availW / dims.width;
      const sH = maxH / dims.height;
      setScale(Math.min(sW, sH, 0.56));
    };
    recalc();
    const ro = new ResizeObserver(recalc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dims.width, dims.height, state.aspect]);

  const patch = (p: Partial<PostState>) => setState((prev) => ({ ...prev, ...p }));

  function movePostItem(item: PostItemId, offset: PostItemOffset) {
    setState((previous) => {
      if (item === "photo") {
        if (offset.x === previous.photoOffsetX && offset.y === previous.photoOffsetY) return previous;
        return { ...previous, photoOffsetX: offset.x, photoOffsetY: offset.y };
      }
      const current = previous.itemPositions?.[previous.aspect];
      if (offset.x === (current?.[item]?.x ?? 0) && offset.y === (current?.[item]?.y ?? 0)) return previous;
      return {
        ...previous,
        itemPositions: { ...previous.itemPositions, [previous.aspect]: { ...current, [item]: offset } },
      };
    });
  }

  function resetPostPositions() {
    setState((previous) => {
      const itemPositions = { ...previous.itemPositions };
      delete itemPositions[previous.aspect];
      return { ...previous, itemPositions, photoOffsetX: 0, photoOffsetY: 0 };
    });
  }

  function selectTemplate(tplId: PostTemplateId) {
    const tpl = POST_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setState((prev) => {
      if (keepTextOnSwitch) {
        return {
          ...prev,
          templateId: tpl.id,
          itemPositions: undefined,
          photoUrl: tpl.defaultPhoto,
          accentColor: tpl.defaultAccent,
          photoScale: 100,
          photoOffsetX: 0,
          photoOffsetY: 0,
          overlayStrength: tpl.defaults.overlayStrength ?? prev.overlayStrength,
        };
      }
      return {
        ...prev,
        ...tpl.defaults,
        templateId: tpl.id,
        itemPositions: undefined,
        photoUrl: tpl.defaultPhoto,
        accentColor: tpl.defaultAccent,
        photoScale: 100,
        photoOffsetX: 0,
        photoOffsetY: 0,
        headlineScale: 100,
      };
    });
  }

  function resetCurrentTemplate() {
    const tpl = POST_TEMPLATES.find((t) => t.id === state.templateId);
    if (!tpl) return;
    setState((prev) => ({
      ...createInitialPostState({
        voicePhone: defaultVoice,
        whatsappPhone: defaultWhatsapp,
        teacherName: defaultTeacher,
        timetableRows: defaultTimetable,
      }),
      ...tpl.defaults,
      templateId: tpl.id,
      aspect: prev.aspect,
      photoUrl: tpl.defaultPhoto,
      accentColor: tpl.defaultAccent,
    }));
    toast.success("Template reset to defaults");
  }

  function handleUploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file (JPG, PNG, WEBP).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        patch({ photoUrl: reader.result, photoScale: 100, photoOffsetX: 0, photoOffsetY: 0 });
        toast.success("Custom photo loaded");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function updateTimetableRow(index: number, key: keyof ScheduleSlotRow, value: string) {
    setState((prev) => {
      const next = prev.timetableRows.map((r, i) => (i === index ? { ...r, [key]: value } : r));
      return { ...prev, timetableRows: next };
    });
  }

  function addTimetableRow() {
    setState((prev) => ({
      ...prev,
      timetableRows: [...prev.timetableRows, { center: "නගරය", hall: "ආයතනය", time: "දිනය · වේලාව" }],
    }));
  }

  function removeTimetableRow(index: number) {
    setState((prev) => ({
      ...prev,
      timetableRows: prev.timetableRows.filter((_, i) => i !== index),
    }));
  }

  function saveDraft() {
    const label = draftName.trim() || `${state.topic || state.subhead} (${state.heroWord || state.templateId})`;
    const item: SavedDraft = {
      id: `${Date.now()}`,
      name: label,
      savedAt: new Date().toLocaleString("en-LK"),
      state,
    };
    const next = [item, ...drafts].slice(0, 20);
    setDrafts(next);
    setDraftName("");
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
      toast.success("Post draft saved");
    } catch {
      toast.error("Could not save draft in browser storage");
    }
  }

  function deleteDraft(id: string) {
    const next = drafts.filter((d) => d.id !== id);
    setDrafts(next);
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }

  async function handleExport(format: "png" | "jpg") {
    const artboard = exportRef.current;
    if (!artboard) return;
    setExporting(format);
    setExportState(state);
    try {
      const { toPng, toJpeg } = await import("html-to-image");
      await document.fonts.ready;
      await Promise.all(
        Array.from(artboard.querySelectorAll("img"), (img) => img.decode())
      );

      const opts = {
        width: dims.width,
        height: dims.height,
        pixelRatio: format === "png" ? 2 : 1.5,
        quality: 0.94,
      };
      const dataUrl = format === "png" ? await toPng(artboard, opts) : await toJpeg(artboard, opts);

      const slug = (state.topic || state.subhead || state.templateId)
        .toLowerCase()
        .replace(/[^a-z0-9\u0D80-\u0DFF]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 36);
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = `hm-post-${state.templateId}-${slug || "design"}-${state.aspect.replace(":", "x")}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      toast.success(format === "png" ? "Ultra-HD PNG downloaded (2160px)" : "WhatsApp-ready JPG downloaded");
    } catch (err) {
      console.error(err);
      toast.error("Export failed. Please try again.");
    } finally {
      setExporting(null);
      setExportState(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="p-4 sm:p-5 sm:pt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 font-display text-sm font-bold uppercase tracking-wider text-muted-foreground">
                <LayoutTemplate className="h-4 w-4 text-primary" /> Post templates
              </h2>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground">
              <input
                type="checkbox"
                checked={keepTextOnSwitch}
                onChange={(e) => setKeepTextOnSwitch(e.target.checked)}
                className="h-4 w-4 rounded accent-[hsl(var(--primary))]"
              />
              Keep my current text when switching template
            </label>
          </div>

          <div className="grid auto-cols-[8.25rem] grid-flow-col gap-3 overflow-x-auto p-1 pb-3 sm:auto-cols-[9rem]">
            {POST_TEMPLATES.map((tpl, index) => {
              const active = state.templateId === tpl.id;
              const sample: PostState = {
                ...createInitialPostState({
                  voicePhone: defaultVoice,
                  whatsappPhone: defaultWhatsapp,
                  teacherName: defaultTeacher,
                  timetableRows: defaultTimetable,
                }),
                ...tpl.defaults,
                templateId: tpl.id,
              };
              return (
                <button
                  key={tpl.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectTemplate(tpl.id)}
                  className={cn(
                    "overflow-hidden rounded-lg border text-left transition",
                    active
                      ? "border-primary bg-primary/5 ring-2 ring-primary/35"
                      : "border-border/80 bg-card hover:border-primary/50"
                  )}
                >
                  <div
                    ref={index === 0 ? thumbnailRef : undefined}
                    aria-hidden="true"
                    className="pointer-events-none relative aspect-[4/5] w-full overflow-hidden bg-muted"
                  >
                    <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${thumbnailScale})` }}>
                      <PostCanvas state={sample} logoUrl={logoUrl} />
                    </div>
                  </div>
                  <div className="px-2.5 py-2">
                    <p className="text-xs font-bold text-foreground">{tpl.name}</p>
                    <p lang="si" className="mt-0.5 truncate text-[11px] text-muted-foreground">{tpl.sinhalaName}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Main 2-Column Workspace: Live Preview + Inspector Controls */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] xl:items-start">
        {/* LEFT: Live Artboard Preview & Export Toolbar */}
        <Card className="xl:sticky xl:top-20">
          <CardContent className="p-4 sm:p-5 sm:pt-5 space-y-4">
            {/* Format + Download Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="inline-flex rounded-xl bg-muted p-1">
                {(Object.keys(ASPECT_DIMENSIONS) as AspectRatioId[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => patch({ aspect: ar })}
                    className={cn(
                      "rounded-lg px-2.5 py-1.5 text-xs font-semibold transition",
                      state.aspect === ar ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {ASPECT_DIMENSIONS[ar].label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={resetCurrentTemplate} title="Reset template">
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={exporting !== null}
                  onClick={() => handleExport("jpg")}
                >
                  {exporting === "jpg" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  JPG
                </Button>
                <Button type="button" size="sm" disabled={exporting !== null} onClick={() => handleExport("png")}>
                  {exporting === "png" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Download HD PNG
                </Button>
              </div>
            </div>

            <PostLayoutEditor
              state={state}
              scale={scale}
              logoUrl={logoUrl}
              stageRef={stageRef}
              onMove={movePostItem}
              onReset={resetPostPositions}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Canvas: <strong className="text-foreground">{dims.width} × {dims.height}px</strong> ({ASPECT_DIMENSIONS[state.aspect].hint})
              </span>
              <span>PNG exports at 2× Ultra-HD ({dims.width * 2}px)</span>
            </div>
          </CardContent>
        </Card>

        {/* RIGHT: Editor Controls */}
        <Card>
          <CardContent className="p-4 sm:p-5 sm:pt-5 space-y-5">
            {/* Control Tabs */}
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
              {(
                [
                  ["content", Type, "Text & Details"],
                  ["style", SlidersHorizontal, "Photo & Style"],
                  ["drafts", BookmarkPlus, `Saved (${drafts.length})`],
                ] as const
              ).map(([id, Icon, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition sm:text-sm",
                    tab === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            {/* TAB 1: CONTENT */}
            {tab === "content" && (
              <div className="space-y-4">
                {/* 1-Click Sinhala Quick Focal Chips */}
                <div className="space-y-1.5">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <Sparkles className="h-3.5 w-3.5 text-primary" /> Headline shortcuts
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_WORDS.map((q) => (
                      <button
                        key={q.label}
                        type="button"
                        onClick={() => patch({ heroWord: q.word, heroCaption: q.caption })}
                        className={cn(
                          "rounded-full border px-2.5 py-1 text-xs font-semibold transition",
                          state.heroWord === q.word && state.heroCaption === q.caption
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-muted/50 text-foreground hover:border-primary/50"
                        )}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Batch / Eyebrow" htmlFor="ps-eyebrow">
                    <Input id="ps-eyebrow" value={state.eyebrow} onChange={(e) => patch({ eyebrow: e.target.value })} placeholder="2027 ADVANCED LEVEL" />
                  </Field>
                  <Field label="Main Heading (English / Tag)" htmlFor="ps-subhead">
                    <Input id="ps-subhead" value={state.subhead} onChange={(e) => patch({ subhead: e.target.value })} placeholder="FREE SEMINAR" />
                  </Field>
                </div>

                <Field label="Lesson / Topic Title (සිංහල හෝ English)" htmlFor="ps-topic">
                  <Input id="ps-topic" value={state.topic} onChange={(e) => patch({ topic: e.target.value })} placeholder="ඛණ්ඩාංක ජ්‍යාමිතිය" />
                </Field>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Focal Label (Optional, e.g. තව දින)" htmlFor="ps-hcap">
                    <Input id="ps-hcap" value={state.heroCaption} onChange={(e) => patch({ heroCaption: e.target.value })} placeholder="තව දින" />
                  </Field>
                  <Field label="Big Focal Word / Number (අද / හෙට / 03)" htmlFor="ps-hword">
                    <Input id="ps-hword" value={state.heroWord} onChange={(e) => patch({ heroWord: e.target.value })} placeholder="අද" />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Schedule / Time Line 1" htmlFor="ps-sch1">
                    <Input id="ps-sch1" value={state.scheduleLine1} onChange={(e) => patch({ scheduleLine1: e.target.value })} placeholder="රාත්‍රී 7.00 සිට" />
                  </Field>
                  <Field label="Schedule / Time Line 2" htmlFor="ps-sch2">
                    <Input id="ps-sch2" value={state.scheduleLine2} onChange={(e) => patch({ scheduleLine2: e.target.value })} placeholder="9.00 දක්වා" />
                  </Field>
                </div>

                <Field label="Highlight (e.g. ලංකාවටම නොමිලේ)" htmlFor="ps-badge">
                  <Input id="ps-badge" value={state.badgeText} onChange={(e) => patch({ badgeText: e.target.value })} placeholder="ලංකාවටම නොමිලේ" />
                </Field>

                {/* Extra Timetable Rows Editor for Swiss Timetable Template */}
                {state.templateId === "swiss-timetable" && (
                  <div className="space-y-2.5 rounded-2xl border bg-muted/30 p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold uppercase tracking-wider text-foreground">Institute Timetable Rows</p>
                      <Button type="button" variant="outline" size="sm" onClick={addTimetableRow} className="h-7 px-2 text-xs">
                        <Plus className="h-3.5 w-3.5" /> Add Row
                      </Button>
                    </div>
                    <div className="space-y-2">
                      {state.timetableRows.map((row, idx) => (
                        <div key={idx} className="grid grid-cols-[1fr_1.1fr_1.2fr_auto] items-center gap-1.5">
                          <Input
                            value={row.center}
                            onChange={(e) => updateTimetableRow(idx, "center", e.target.value)}
                            placeholder="Center"
                            className="h-9 text-xs"
                          />
                          <Input
                            value={row.hall}
                            onChange={(e) => updateTimetableRow(idx, "hall", e.target.value)}
                            placeholder="Hall / Institute"
                            className="h-9 text-xs"
                          />
                          <Input
                            value={row.time}
                            onChange={(e) => updateTimetableRow(idx, "time", e.target.value)}
                            placeholder="Day & Time"
                            className="h-9 text-xs"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-9 w-8 text-destructive"
                            onClick={() => removeTimetableRow(idx)}
                            aria-label="Remove row"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field label="Platform / Channel Line 1" htmlFor="ps-p1">
                    <Input id="ps-p1" value={state.platformLine1} onChange={(e) => patch({ platformLine1: e.target.value })} />
                  </Field>
                  <Field label="Platform / Channel Line 2" htmlFor="ps-p2">
                    <Input id="ps-p2" value={state.platformLine2} onChange={(e) => patch({ platformLine2: e.target.value })} />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-3 border-t pt-4 sm:grid-cols-2">
                  <Field label="Teacher Name" htmlFor="ps-teacher">
                    <Input id="ps-teacher" value={state.teacherName} onChange={(e) => patch({ teacherName: e.target.value })} />
                  </Field>
                  <Field label="Subject Label" htmlFor="ps-subj">
                    <Input id="ps-subj" value={state.subjectLabel} onChange={(e) => patch({ subjectLabel: e.target.value })} />
                  </Field>
                  <Field label="Voice Phone" htmlFor="ps-voice">
                    <Input id="ps-voice" value={state.voicePhone} onChange={(e) => patch({ voicePhone: e.target.value })} />
                  </Field>
                  <Field label="WhatsApp Phone" htmlFor="ps-wa">
                    <Input id="ps-wa" value={state.whatsappPhone} onChange={(e) => patch({ whatsappPhone: e.target.value })} />
                  </Field>
                  <Field label="Website" htmlFor="ps-web" className="sm:col-span-2">
                    <Input id="ps-web" value={state.website} onChange={(e) => patch({ website: e.target.value })} />
                  </Field>
                </div>
              </div>
            )}

            {/* TAB 2: PHOTO & STYLE */}
            {tab === "style" && (
              <div className="space-y-5">
                {/* Sir Studio Portrait Picker */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-1.5 text-sm font-semibold">
                      <ImageIcon className="h-4 w-4 text-primary" /> Portraits
                    </p>
                    <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleUploadPhoto} />
                    <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                      <Upload className="h-3.5 w-3.5" /> Upload Custom
                    </Button>
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {SIR_PHOTOS.map((p) => {
                      const active = state.photoUrl === p.url;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => patch({ photoUrl: p.url, photoScale: 100, photoOffsetX: 0, photoOffsetY: 0 })}
                          className={cn(
                            "group overflow-hidden rounded-xl border text-left transition",
                            active ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-primary/40"
                          )}
                          title={`${p.label} — ${p.hint}`}
                        >
                          <div className="aspect-[3/4] overflow-hidden bg-muted">
                            <img src={p.url} alt={p.label} className="h-full w-full object-cover object-top" />
                          </div>
                          <p className="truncate px-1.5 py-1 text-[10px] font-semibold">{p.label}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Accent Swatches */}
                <div className="space-y-2">
                  <p className="text-sm font-semibold">Accent Color</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCENT_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => patch({ accentColor: sw.hex })}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition",
                          state.accentColor.toLowerCase() === sw.hex.toLowerCase()
                            ? "border-primary bg-primary/10 ring-1 ring-primary"
                            : "border-border bg-card hover:border-primary/40"
                        )}
                      >
                        <span className="h-3.5 w-3.5 rounded-full border border-black/15" style={{ background: sw.hex }} />
                        {sw.name}
                      </button>
                    ))}
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium">
                      <input
                        type="color"
                        value={state.accentColor}
                        onChange={(e) => patch({ accentColor: e.target.value })}
                        className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
                      />
                      Custom
                    </label>
                  </div>
                </div>

                {/* Framing & Typography Sliders */}
                <div className="grid grid-cols-1 gap-4 rounded-2xl border bg-muted/30 p-4 sm:grid-cols-2">
                  <label className="space-y-1 text-xs font-semibold">
                    <div className="flex justify-between">
                      <span>Headline / Focal Size</span>
                      <span className="font-mono text-muted-foreground">{state.headlineScale}%</span>
                    </div>
                    <input
                      type="range"
                      min={75}
                      max={125}
                      value={state.headlineScale}
                      onChange={(e) => patch({ headlineScale: Number(e.target.value) })}
                      className="w-full accent-[hsl(var(--primary))]"
                    />
                  </label>

                  <label className="space-y-1 text-xs font-semibold">
                    <div className="flex justify-between">
                      <span>Backdrop Contrast / Dim</span>
                      <span className="font-mono text-muted-foreground">{state.overlayStrength}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={90}
                      value={state.overlayStrength}
                      onChange={(e) => patch({ overlayStrength: Number(e.target.value) })}
                      className="w-full accent-[hsl(var(--primary))]"
                    />
                  </label>

                  <label className="space-y-1 text-xs font-semibold">
                    <div className="flex justify-between">
                      <span>Photo Zoom</span>
                      <span className="font-mono text-muted-foreground">{state.photoScale}%</span>
                    </div>
                    <input
                      type="range"
                      min={100}
                      max={145}
                      value={state.photoScale}
                      onChange={(e) => patch({ photoScale: Number(e.target.value) })}
                      className="w-full accent-[hsl(var(--primary))]"
                    />
                  </label>

                  <label className="space-y-1 text-xs font-semibold">
                    <div className="flex justify-between">
                      <span>Photo Horizontal (X)</span>
                      <span className="font-mono text-muted-foreground">{state.photoOffsetX}%</span>
                    </div>
                    <input
                      type="range"
                      min={-20}
                      max={20}
                      value={state.photoOffsetX}
                      onChange={(e) => patch({ photoOffsetX: Number(e.target.value) })}
                      className="w-full accent-[hsl(var(--primary))]"
                    />
                  </label>

                  <label className="space-y-1 text-xs font-semibold sm:col-span-2">
                    <div className="flex justify-between">
                      <span>Photo Vertical (Y)</span>
                      <span className="font-mono text-muted-foreground">{state.photoOffsetY}%</span>
                    </div>
                    <input
                      type="range"
                      min={-20}
                      max={20}
                      value={state.photoOffsetY}
                      onChange={(e) => patch({ photoOffsetY: Number(e.target.value) })}
                      className="w-full accent-[hsl(var(--primary))]"
                    />
                  </label>
                </div>

                {/* Visibility Toggles */}
                <div className="flex flex-wrap gap-5 text-sm">
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={state.showLogo}
                      onChange={(e) => patch({ showLogo: e.target.checked })}
                      className="h-4 w-4 accent-[hsl(var(--primary))]"
                    />
                    Show HM Maths Logo
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={state.showPlatforms}
                      onChange={(e) => patch({ showPlatforms: e.target.checked })}
                      className="h-4 w-4 accent-[hsl(var(--primary))]"
                    />
                    Show platform details
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={state.showFooter}
                      onChange={(e) => patch({ showFooter: e.target.checked })}
                      className="h-4 w-4 accent-[hsl(var(--primary))]"
                    />
                    Show Contact Footer
                  </label>
                </div>
              </div>
            )}

            {/* TAB 3: SAVED DRAFTS */}
            {tab === "drafts" && (
              <div className="space-y-4">
                <div className="flex gap-2">
                  <Input
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="Draft name (e.g. 2027 Seminar Friday)"
                  />
                  <Button type="button" onClick={saveDraft} className="shrink-0">
                    <BookmarkPlus className="h-4 w-4" /> Save Current
                  </Button>
                </div>

                {drafts.length ? (
                  <ul className="space-y-2">
                    {drafts.map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center justify-between gap-3 rounded-xl border bg-muted/30 p-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{d.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {d.state.templateId} · {d.state.aspect} · {d.savedAt}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setState(d.state);
                              setTab("content");
                              toast.success(`Loaded "${d.name}"`);
                            }}
                          >
                            Load
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="text-destructive"
                            onClick={() => deleteDraft(d.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                    No saved drafts yet. Customize any template and click &ldquo;Save Current&rdquo; to reuse it next week.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Off-screen 1:1 full-resolution artboard for crisp PNG/JPG export */}
      <div
        aria-hidden
        style={{
          position: "fixed",
          left: "-99999px",
          top: 0,
          pointerEvents: "none",
          opacity: 1,
          zIndex: -1,
        }}
      >
        <PostCanvas ref={exportRef} state={exportState ?? state} logoUrl={logoUrl} />
      </div>
    </div>
  );
}
