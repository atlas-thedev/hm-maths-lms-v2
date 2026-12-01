"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Move, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PostCanvas } from "./post-canvas";
import { ASPECT_DIMENSIONS, POST_ITEM_LABELS, type PostItemId, type PostItemOffset, type PostState } from "./templates";
import styles from "./post-layout-editor.module.css";

type Bounds = { minX: number; maxX: number; minY: number; maxY: number };

type Movement = {
  item: PostItemId;
  origin: PostItemOffset;
  bounds: Bounds;
  unitsPerPixel: PostItemOffset;
};

type Drag = Movement & {
  pointerId: number;
  clientX: number;
  clientY: number;
};

const ITEM_SELECTOR = "[data-post-item]";
const BOX_ITEMS = new Set<PostItemId>(["logo", "highlight", "timetable", "platforms"]);
const NUDGE: Record<string, PostItemOffset> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

function itemBounds(element: HTMLElement, item: PostItemId) {
  if (!BOX_ITEMS.has(item)) {
    const range = document.createRange();
    range.selectNodeContents(element);
    const content = range.getBoundingClientRect();
    if (content.width > 0 && content.height > 0) return content;
  }
  return element.getBoundingClientRect();
}

function limit(value: number, first: number, second: number) {
  return Math.min(Math.max(first, second), Math.max(Math.min(first, second), value));
}

export function PostLayoutEditor({
  state,
  scale,
  logoUrl,
  stageRef,
  onMove,
  onReset,
}: {
  state: PostState;
  scale: number;
  logoUrl?: string | null;
  stageRef: RefObject<HTMLDivElement | null>;
  onMove: (item: PostItemId, offset: PostItemOffset) => void;
  onReset: () => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [selected, setSelected] = useState<PostItemId | null>(null);
  const [items, setItems] = useState<PostItemId[]>([]);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const helpId = useId();
  const { width, height } = ASPECT_DIMENSIONS[state.aspect];

  useEffect(() => {
    if (!enabled) return;
    const visible = Array.from(canvasRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? [])
      .map((element) => element.dataset.postItem as PostItemId);
    setItems((previous) => (
      previous.length === visible.length && previous.every((item, index) => item === visible[index]) ? previous : visible
    ));
  }, [enabled, state]);

  useEffect(() => {
    if (!enabled || !selected) return;
    const element = canvasRef.current?.querySelector<HTMLElement>(`[data-post-item="${selected}"]`);
    element?.setAttribute("data-post-selected", "");
    return () => element?.removeAttribute("data-post-selected");
  }, [enabled, selected, state]);

  useEffect(() => {
    dragRef.current = null;
    setSelected(null);
  }, [state.aspect, state.templateId]);

  function getMovement(element: HTMLElement): Movement | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const item = element.dataset.postItem as PostItemId;
    if (item === "photo") {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return {
        item,
        origin: { x: state.photoOffsetX, y: state.photoOffsetY },
        bounds: { minX: -20, maxX: 20, minY: -20, maxY: 20 },
        unitsPerPixel: { x: 100 / rect.width, y: 100 / rect.height },
      };
    }

    const board = canvas.getBoundingClientRect();
    const box = itemBounds(element, item);
    const units = width / board.width;
    const origin = state.itemPositions?.[state.aspect]?.[item] ?? { x: 0, y: 0 };
    return {
      item,
      origin,
      unitsPerPixel: { x: units, y: units },
      bounds: {
        minX: origin.x + (board.left - box.left) * units,
        maxX: origin.x + (board.right - box.right) * units,
        minY: origin.y + (board.top - box.top) * units,
        maxY: origin.y + (board.bottom - box.bottom) * units,
      },
    };
  }

  function move(movement: Movement, x: number, y: number) {
    const { bounds, origin, item } = movement;
    const precision = item === "photo" ? 10 : 1;
    onMove(item, {
      x: Math.round(limit(origin.x + x, bounds.minX, bounds.maxX) * precision) / precision,
      y: Math.round(limit(origin.y + y, bounds.minY, bounds.maxY) * precision) / precision,
    });
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!enabled || event.button !== 0 || dragRef.current || !(event.target instanceof Element)) return;
    let element = event.target.closest<HTMLElement>(ITEM_SELECTOR);
    if (!element) {
      const photo = canvasRef.current?.querySelector<HTMLElement>('[data-post-item="photo"]');
      const rect = photo?.getBoundingClientRect();
      if (photo && rect && event.clientX >= rect.left && event.clientX <= rect.right &&
        event.clientY >= rect.top && event.clientY <= rect.bottom) {
        element = photo;
      }
    }
    if (!element) return;
    const movement = getMovement(element);
    if (!movement) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelected(movement.item);
    dragRef.current = { ...movement, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    move(drag, (event.clientX - drag.clientX) * drag.unitsPerPixel.x, (event.clientY - drag.clientY) * drag.unitsPerPixel.y);
  }

  function endDrag(event: PointerEvent<HTMLDivElement>, cancel = false) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (cancel) onMove(drag.item, drag.origin);
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!enabled) return;
    if (event.key === "Escape") {
      const drag = dragRef.current;
      if (drag) {
        dragRef.current = null;
        onMove(drag.item, drag.origin);
        if (event.currentTarget.hasPointerCapture(drag.pointerId)) event.currentTarget.releasePointerCapture(drag.pointerId);
      }
      setSelected(null);
      return;
    }
    const nudge = NUDGE[event.key];
    if (!selected || !nudge || dragRef.current) return;
    const element = canvasRef.current?.querySelector<HTMLElement>(`[data-post-item="${selected}"]`);
    const movement = element && getMovement(element);
    if (!movement) return;
    event.preventDefault();
    const amount = event.shiftKey ? 10 : 1;
    move(movement, nudge.x * amount, nudge.y * amount);
  }

  const selection = selected && items.includes(selected) ? selected : "";

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={enabled ? "default" : "outline"}
          size="sm"
          aria-pressed={enabled}
          onClick={() => {
            dragRef.current = null;
            setSelected(null);
            setEnabled((previous) => !previous);
          }}
        >
          <Move className="h-4 w-4" /> Move items
        </Button>
        {enabled && (
          <>
            <select
              aria-label="Select poster item"
              value={selection}
              onChange={(event) => {
                const item = event.currentTarget.value as PostItemId | "";
                setSelected(item || null);
                if (item) surfaceRef.current?.focus({ preventScroll: true });
              }}
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            >
              <option value="">Select an item</option>
              {items.map((item) => <option key={item} value={item}>{POST_ITEM_LABELS[item]}</option>)}
            </select>
            <Button type="button" variant="outline" size="sm" onClick={onReset}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset positions
            </Button>
          </>
        )}
      </div>
      {enabled && (
        <p id={helpId} className="text-xs text-muted-foreground">
          Drag items on the poster, or select one and use the arrow keys. Hold Shift to move farther.
        </p>
      )}

      <div
        ref={stageRef}
        data-post-preview
        className="flex min-h-[420px] items-center justify-center overflow-hidden rounded-2xl border border-border/80 bg-muted/40 p-3"
      >
        <div
          ref={surfaceRef}
          tabIndex={enabled ? 0 : undefined}
          role={enabled ? "group" : undefined}
          aria-label={enabled ? "Poster layout" : undefined}
          aria-describedby={enabled ? helpId : undefined}
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={endDrag}
          onPointerCancel={(event) => endDrag(event, true)}
          onLostPointerCapture={endDrag}
          onKeyDown={keyDown}
          className={cn("relative overflow-hidden rounded-xl shadow-[0_20px_50px_rgba(0,0,0,0.22)]", enabled && styles.moving)}
          style={{ width: Math.round(width * scale), height: Math.round(height * scale) }}
        >
          <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width, height }}>
            <PostCanvas ref={canvasRef} state={state} logoUrl={logoUrl} />
          </div>
        </div>
      </div>
    </div>
  );
}
