"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  LayoutGrid,
  ListFilter,
  MapPin,
  Sparkles,
  Tag,
  Wifi,
} from "lucide-react";
import { Badge, Card, CardContent, buttonVariants } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";
import { centerLabel, ONLINE_KEY, type Center } from "@/lib/centers";
import type { TimetableEntry, TimetableSlot } from "@/lib/timetable";
import { cn } from "@/lib/utils";

const WEEKDAYS: { dow: number; labelEn: string; labelSi: string; patterns: RegExp }[] = [
  { dow: 1, labelEn: "Monday", labelSi: "සඳුදා", patterns: /සඳුදා|\bmon/i },
  { dow: 2, labelEn: "Tuesday", labelSi: "අඟහරුවාදා", patterns: /අඟහරුවාදා|අඟහ|\btue/i },
  { dow: 3, labelEn: "Wednesday", labelSi: "බදාදා", patterns: /බදාදා|\bwed/i },
  { dow: 4, labelEn: "Thursday", labelSi: "බ්‍රහස්පතින්දා", patterns: /බ්‍රහස්පතින්දා|බ්‍රහස්|\bthu/i },
  { dow: 5, labelEn: "Friday", labelSi: "සිකුරාදා", patterns: /සිකුරාදා|සිකු|\bfri/i },
  { dow: 6, labelEn: "Saturday", labelSi: "සෙනසුරාදා", patterns: /සෙනසුරාදා|සෙන|\bsat/i },
  { dow: 0, labelEn: "Sunday", labelSi: "ඉරිදා", patterns: /ඉරිදා|\bsun/i },
];

const TYPE_TONE: Record<string, "default" | "info" | "success" | "warning" | "secondary"> = {
  Theory: "default",
  Revision: "info",
  "Paper Class": "success",
  Combo: "warning",
};

function todayColomboDow(): number {
  const s = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Colombo", weekday: "short" }).format(new Date());
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[s] ?? new Date().getDay();
}

export function StudentTimetableView({
  entries,
  centers,
  myYear,
  myTown,
  ownership,
}: {
  entries: TimetableEntry[];
  centers: Center[];
  myYear: number | null;
  myTown: string | null;
  ownership: Record<string, "owned" | "pending">;
}) {
  const locale = useLocale();
  const t = useT("landing.timetablePage");
  const tc = useT("common");

  const years = useMemo(
    () => [...new Set(entries.map((e) => e.batch_year))].sort((a, b) => b - a),
    [entries]
  );

  const centerKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const e of entries) for (const s of e.slots) keys.add(s.center_key);
    const ordered = centers.map((c) => c.key).filter((k) => keys.has(k));
    if (keys.has(ONLINE_KEY)) ordered.push(ONLINE_KEY);
    for (const k of keys) if (!ordered.includes(k)) ordered.push(k);
    return ordered;
  }, [entries, centers]);

  const [selectedYear, setSelectedYear] = useState<number | null>(
    myYear && years.includes(myYear) ? myYear : null
  );
  const [selectedCenter, setSelectedCenter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"cards" | "weekly">("cards");

  const labelForCenter = (key: string) => {
    if (key === ONLINE_KEY) return "Online";
    const found = centers.find((c) => c.key.toLowerCase() === key.toLowerCase());
    return found ? centerLabel(found, locale) : key;
  };

  const filtered = useMemo(
    () =>
      entries.filter((e) => {
        if (selectedYear !== null && e.batch_year !== selectedYear) return false;
        if (
          selectedCenter !== "all" &&
          !e.slots.some((s) => s.center_key.toLowerCase() === selectedCenter.toLowerCase())
        ) {
          return false;
        }
        return true;
      }),
    [entries, selectedYear, selectedCenter]
  );

  const groupedByYear = useMemo(() => {
    const map = new Map<number, TimetableEntry[]>();
    for (const e of filtered) {
      const list = map.get(e.batch_year) ?? [];
      list.push(e);
      map.set(e.batch_year, list);
    }
    return [...map.entries()].sort((a, b) => b[0] - a[0]);
  }, [filtered]);

  // Weekly grid: expand each card's slots onto Monday..Sunday
  const weeklyGrid = useMemo(() => {
    type DayItem = { entry: TimetableEntry; slot: TimetableSlot };
    const byDay = new Map<number, DayItem[]>();
    for (const wd of WEEKDAYS) byDay.set(wd.dow, []);
    const pending: DayItem[] = [];

    for (const entry of filtered) {
      for (const slot of entry.slots) {
        if (selectedCenter !== "all" && slot.center_key.toLowerCase() !== selectedCenter.toLowerCase()) {
          continue;
        }
        let matchedAny = false;
        for (const wd of WEEKDAYS) {
          if (wd.patterns.test(slot.day_label)) {
            byDay.get(wd.dow)!.push({ entry, slot });
            matchedAny = true;
          }
        }
        if (!matchedAny) pending.push({ entry, slot });
      }
    }
    return { byDay, pending };
  }, [filtered, selectedCenter]);

  const todayDow = todayColomboDow();

  return (
    <div className="space-y-6">
      {/* Filter & View Switcher Card */}
      <Card>
        <CardContent className="space-y-4 p-4 sm:p-5 sm:pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Batch chips */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedYear(null)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm",
                  selectedYear === null
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "bg-muted text-muted-foreground hover:text-foreground"
                )}
              >
                {t("allBatches")}
              </button>
              {years.map((y) => (
                <button
                  key={y}
                  type="button"
                  onClick={() => setSelectedYear(y)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm",
                    selectedYear === y
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  )}
                >
                  {y} A/L
                  {myYear === y && (
                    <span className="rounded-full bg-background/20 px-1.5 py-0.5 text-[10px] font-bold">My Batch</span>
                  )}
                </button>
              ))}
            </div>

            {/* By Class | Weekly Grid Toggle */}
            <div className="inline-flex rounded-xl border bg-muted/50 p-1">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  viewMode === "cards" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <ListFilter className="h-3.5 w-3.5" /> By Class
              </button>
              <button
                type="button"
                onClick={() => setViewMode("weekly")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition",
                  viewMode === "weekly" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <LayoutGrid className="h-3.5 w-3.5" /> Weekly View
              </button>
            </div>
          </div>

          {/* Center Chips */}
          <div className="flex flex-wrap items-center gap-2 border-t pt-3.5">
            <button
              type="button"
              onClick={() => setSelectedCenter("all")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                selectedCenter === "all"
                  ? "bg-foreground text-background"
                  : "border bg-background text-muted-foreground hover:text-foreground"
              )}
            >
              {t("allCenters")}
            </button>
            {myTown && centerKeys.some((k) => k.toLowerCase() === myTown.toLowerCase()) && (
              <button
                type="button"
                onClick={() => setSelectedCenter(myTown)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                  selectedCenter.toLowerCase() === myTown.toLowerCase()
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-primary/40 bg-primary/10 text-primary"
                )}
              >
                <Sparkles className="h-3 w-3" /> My Center ({labelForCenter(myTown)})
              </button>
            )}
            {centerKeys.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setSelectedCenter(k)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                  selectedCenter.toLowerCase() === k.toLowerCase()
                    ? "bg-primary text-primary-foreground"
                    : "border bg-background text-muted-foreground hover:text-foreground"
                )}
              >
                {k === ONLINE_KEY ? <Wifi className="h-3.5 w-3.5" /> : <MapPin className="h-3.5 w-3.5" />}
                {labelForCenter(k)}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="py-12 text-center sm:pt-12">
            <CalendarDays className="mx-auto h-10 w-10 text-muted-foreground" />
            <p className="mt-3 font-display text-lg font-bold">{t("empty")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("emptyDesc")}</p>
          </CardContent>
        </Card>
      ) : viewMode === "cards" ? (
        <div className="space-y-8">
          {groupedByYear.map(([year, items]) => (
            <section key={year} className="space-y-4">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 items-center rounded-xl bg-gradient-brand px-3.5 font-display text-lg font-black text-white shadow-sm">
                  {year}
                </span>
                <div>
                  <h2 className="font-display text-xl font-bold">{year} A/L</h2>
                  <p className="text-xs text-muted-foreground">{items.length} class schedule{items.length === 1 ? "" : "s"}</p>
                </div>
              </div>

              <div className={cn("grid gap-5", items.length === 1 ? "grid-cols-1" : "grid-cols-1 lg:grid-cols-2")}>
                {items.map((item) => {
                  const state = item.class_id ? ownership[item.class_id] : undefined;
                  const typeLabel = tc.raw<Record<string, string>>("classTypes")?.[item.class_type] ?? item.class_type;
                  return (
                    <Card
                      key={item.id}
                      className={cn(
                        "flex h-full flex-col overflow-hidden",
                        state === "owned" ? "border-success/40 ring-1 ring-success/20" : item.is_featured ? "border-primary/30" : ""
                      )}
                    >
                      <CardContent className="flex flex-1 flex-col space-y-4 p-5 sm:p-6 sm:pt-6">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={TYPE_TONE[item.class_type] ?? "secondary"}>{typeLabel}</Badge>
                            {state === "owned" && (
                              <Badge variant="success">
                                <CheckCircle2 className="mr-1 h-3 w-3" /> Enrolled
                              </Badge>
                            )}
                            {state === "pending" && (
                              <Badge variant="warning">
                                <Clock className="mr-1 h-3 w-3" /> Slip Pending
                              </Badge>
                            )}
                            {item.is_featured && <Badge variant="info">{t("newIntakeBadge")}</Badge>}
                          </div>
                          {item.fee_label && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-primary">
                              <Tag className="h-3 w-3" /> {item.fee_label}
                            </span>
                          )}
                        </div>

                        <div>
                          <h3 className="font-display text-lg font-bold leading-snug">{item.title}</h3>
                          {item.start_note && <p className="mt-1 text-xs font-medium text-primary">{item.start_note}</p>}
                        </div>

                        <div className="divide-y overflow-hidden rounded-2xl border bg-muted/25">
                          {item.slots.map((slot, sIdx) => {
                            const isOnline = slot.center_key === ONLINE_KEY;
                            const highlight =
                              (selectedCenter !== "all" && slot.center_key.toLowerCase() === selectedCenter.toLowerCase()) ||
                              (selectedCenter === "all" && myTown && slot.center_key.toLowerCase() === myTown.toLowerCase());
                            const dimmed =
                              selectedCenter !== "all" && slot.center_key.toLowerCase() !== selectedCenter.toLowerCase();

                            return (
                              <div
                                key={`${slot.center_key}-${sIdx}`}
                                className={cn(
                                  "flex items-center justify-between gap-3 px-4 py-3 text-sm transition",
                                  highlight && "bg-primary/10",
                                  dimmed && "opacity-45"
                                )}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    {isOnline ? (
                                      <Wifi className="h-3.5 w-3.5 shrink-0 text-primary" />
                                    ) : (
                                      <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                                    )}
                                    <span className="truncate font-semibold">{labelForCenter(slot.center_key)}</span>
                                    {highlight && myTown && slot.center_key.toLowerCase() === myTown.toLowerCase() && (
                                      <Badge variant="info" className="px-1.5 py-0 text-[10px]">
                                        My Center
                                      </Badge>
                                    )}
                                  </div>
                                  {slot.hall_name && <p className="truncate pl-5 text-xs text-muted-foreground">{slot.hall_name}</p>}
                                </div>
                                <div className="shrink-0 text-right">
                                  <p className="text-xs font-bold">{slot.day_label}</p>
                                  <p className="text-xs font-semibold tabular-nums text-primary">{slot.time_label}</p>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="mt-auto pt-1">
                          {item.class_id ? (
                            state === "owned" ? (
                              <Link
                                href={`/dashboard/classes/${item.class_id}`}
                                className={buttonVariants({ size: "sm", className: "w-full justify-center" })}
                              >
                                Open Classroom <ArrowRight className="h-4 w-4" />
                              </Link>
                            ) : (
                              <Link
                                href={`/dashboard/store/class/${item.class_id}`}
                                className={buttonVariants({ variant: "outline", size: "sm", className: "w-full justify-center" })}
                              >
                                Enroll / View Class <ArrowRight className="h-4 w-4" />
                              </Link>
                            )
                          ) : (
                            <Link
                              href="/dashboard/store"
                              className={buttonVariants({ variant: "outline", size: "sm", className: "w-full justify-center" })}
                            >
                              Browse Store <ArrowRight className="h-4 w-4" />
                            </Link>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        /* Weekly Mon..Sun Grid */
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {WEEKDAYS.map((wd) => {
            const list = weeklyGrid.byDay.get(wd.dow) ?? [];
            const isToday = wd.dow === todayDow;
            return (
              <Card key={wd.dow} className={cn(isToday && "border-primary ring-1 ring-primary/30")}>
                <div className={cn("flex items-center justify-between border-b px-4 py-3", isToday ? "bg-primary/10" : "bg-muted/30")}>
                  <div>
                    <p className="font-display text-sm font-bold">{locale === "si" ? wd.labelSi : wd.labelEn}</p>
                    <p className="text-[11px] text-muted-foreground">{locale === "si" ? wd.labelEn : wd.labelSi}</p>
                  </div>
                  {isToday ? <Badge>Today</Badge> : <Badge variant="secondary">{list.length}</Badge>}
                </div>
                <CardContent className="space-y-2.5 p-3.5 sm:p-4 sm:pt-4">
                  {list.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">No scheduled classes</p>
                  ) : (
                    list.map(({ entry, slot }, idx) => {
                      const state = entry.class_id ? ownership[entry.class_id] : undefined;
                      const href = entry.class_id
                        ? state === "owned"
                          ? `/dashboard/classes/${entry.class_id}`
                          : `/dashboard/store/class/${entry.class_id}`
                        : "/dashboard/store";
                      return (
                        <Link
                          key={`${entry.id}-${slot.center_key}-${idx}`}
                          href={href}
                          className="block rounded-xl border bg-background p-3 transition hover:border-primary/40 hover:bg-muted/30"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-primary tabular-nums">{slot.time_label}</span>
                            <div className="flex items-center gap-1">
                              <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                                {entry.batch_year}
                              </Badge>
                              {state === "owned" && (
                                <Badge variant="success" className="px-1.5 py-0 text-[10px]">
                                  Enrolled
                                </Badge>
                              )}
                            </div>
                          </div>
                          <p className="mt-1 truncate text-sm font-semibold">{entry.title}</p>
                          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                            {slot.center_key === ONLINE_KEY ? <Wifi className="h-3 w-3 shrink-0" /> : <MapPin className="h-3 w-3 shrink-0" />}
                            <span>{labelForCenter(slot.center_key)}</span>
                            {slot.hall_name ? <span>· {slot.hall_name}</span> : null}
                          </p>
                        </Link>
                      );
                    })
                  )}
                </CardContent>
              </Card>
            );
          })}
          {weeklyGrid.pending.length > 0 && (
            <Card className="border-dashed">
              <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-3">
                <p className="font-display text-sm font-bold">Upcoming / Flexible Times</p>
                <Badge variant="secondary">{weeklyGrid.pending.length}</Badge>
              </div>
              <CardContent className="space-y-2.5 p-3.5 sm:p-4 sm:pt-4">
                {weeklyGrid.pending.map(({ entry, slot }, idx) => (
                  <div key={`${entry.id}-pend-${idx}`} className="rounded-xl border bg-background p-3">
                    <p className="text-xs font-semibold text-primary">{slot.day_label} · {slot.time_label}</p>
                    <p className="mt-0.5 truncate text-sm font-semibold">{entry.title}</p>
                    <p className="text-xs text-muted-foreground">{labelForCenter(slot.center_key)}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
