import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Columns2, Minus, MoveHorizontal, Plus, RotateCcw } from 'lucide-react';

interface ComparisonSliderProps {
  originalUrl: string;
  compressedUrl: string | null;
  originalLabel: string;
  compressedLabel: string;
  isProcessing: boolean;
  naturalWidth: number;
  naturalHeight: number;
}

const MIN_SCALE = 1;
const MAX_SCALE = 6;

export function ComparisonSlider({
  originalUrl,
  compressedUrl,
  originalLabel,
  compressedLabel,
  isProcessing,
  naturalWidth,
  naturalHeight,
}: ComparisonSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  // Active pointers for pinch-to-zoom and panning
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartScaleRef = useRef(1);
  const lastPanRef = useRef<{ x: number; y: number } | null>(null);

  // Reset zoom/pan when a new image is loaded
  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSplitPct(50);
  }, [originalUrl]);

  const clampOffset = useCallback((x: number, y: number, nextScale: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || nextScale <= 1) return { x: 0, y: 0 };
    const maxX = (rect.width * (nextScale - 1)) / 2;
    const maxY = (rect.height * (nextScale - 1)) / 2;
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  }, []);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(0, Math.min(100, pct)));
  }, []);

  const handleZoom = useCallback(
    (factor: number) => {
      setScale((prev) => {
        const next = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number((prev * factor).toFixed(2))));
        setOffset((cur) => clampOffset(cur.x, cur.y, next));
        return next;
      });
    },
    [clampOffset]
  );

  const handleReset = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setSplitPct(50);
  }, []);

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      handleZoom(factor);
    },
    [handleZoom]
  );

  const handlePointerDownHandle = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setIsDraggingSplit(true);
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerMoveHandle = (e: React.PointerEvent) => {
    if (!isDraggingSplit) return;
    e.stopPropagation();
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerUpHandle = (e: React.PointerEvent) => {
    if (!isDraggingSplit) return;
    e.stopPropagation();
    setIsDraggingSplit(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
  };

  const handleSurfacePointerDown = (e: React.PointerEvent) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      pinchStartDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartScaleRef.current = scale;
      lastPanRef.current = null;
    } else if (pointersRef.current.size === 1) {
      lastPanRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handleSurfacePointerMove = (e: React.PointerEvent) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartDistRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const ratio = dist / pinchStartDistRef.current;
      const nextScale = Math.max(
        MIN_SCALE,
        Math.min(MAX_SCALE, Number((pinchStartScaleRef.current * ratio).toFixed(2)))
      );
      setScale(nextScale);
      setOffset((cur) => clampOffset(cur.x, cur.y, nextScale));
      return;
    }

    if (pointersRef.current.size === 1 && lastPanRef.current && scale > 1) {
      const dx = e.clientX - lastPanRef.current.x;
      const dy = e.clientY - lastPanRef.current.y;
      lastPanRef.current = { x: e.clientX, y: e.clientY };
      setOffset((cur) => clampOffset(cur.x + dx, cur.y + dy, scale));
    }
  };

  const handleSurfacePointerUp = (e: React.PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      lastPanRef.current = null;
    }
  };

  const transformStyle: React.CSSProperties = {
    transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
    transformOrigin: 'center center',
    willChange: 'transform',
  };

  const aspectRatio = naturalWidth && naturalHeight ? naturalWidth / naturalHeight : 4 / 3;
  const clampedAspect = Math.max(0.65, Math.min(2.0, aspectRatio));

  return (
    <div className="flex flex-col gap-3">
      {/* Main interactive viewport */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={handleSurfacePointerDown}
        onPointerMove={handleSurfacePointerMove}
        onPointerUp={handleSurfacePointerUp}
        onPointerCancel={handleSurfacePointerUp}
        className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 checkerboard select-none touch-none ${
          scale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
        }`}
        style={{
          aspectRatio: `${clampedAspect}`,
          maxHeight: '60vh',
          minHeight: '240px',
        }}
      >
        {/* Base layer: Compressed output (or original if still encoding first time) */}
        <div className="absolute inset-0 flex items-center justify-center" style={transformStyle}>
          <img
            src={compressedUrl ?? originalUrl}
            alt="Compressed preview"
            draggable={false}
            className="max-h-full max-w-full object-contain pointer-events-none"
          />
        </div>

        {/* Top clipped layer: Original image */}
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{
            clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
          }}
        >
          <div className="absolute inset-0 flex items-center justify-center" style={transformStyle}>
            <img
              src={originalUrl}
              alt="Original preview"
              draggable={false}
              className="max-h-full max-w-full object-contain pointer-events-none"
            />
          </div>
        </div>

        {/* Vertical divider line + large touch-friendly drag handle */}
        <div
          className="absolute top-0 bottom-0 z-20 flex items-center justify-center touch-none cursor-ew-resize"
          style={{
            left: `${splitPct}%`,
            transform: 'translateX(-50%)',
            width: '44px',
          }}
          role="slider"
          aria-label="Compare original and compressed image"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(splitPct)}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') setSplitPct((p) => Math.max(0, p - 4));
            if (e.key === 'ArrowRight') setSplitPct((p) => Math.min(100, p + 4));
          }}
          onPointerDown={handlePointerDownHandle}
          onPointerMove={handlePointerMoveHandle}
          onPointerUp={handlePointerUpHandle}
          onPointerCancel={handlePointerUpHandle}
        >
          <div className="h-full w-[2px] bg-white/90 shadow-[0_0_6px_rgba(0,0,0,0.45)] pointer-events-none" />
          <div className="absolute flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg ring-1 ring-slate-900/10 dark:bg-slate-900 dark:text-slate-100 dark:ring-white/15 transition-transform duration-150 active:scale-95">
            <MoveHorizontal className="h-4 w-4" />
          </div>
        </div>

        {/* Side Labels with crisp contrast scrims */}
        <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-md bg-slate-950/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm tabular-nums">
          {originalLabel}
        </div>
        <div className="pointer-events-none absolute top-3 right-3 z-10 rounded-md bg-teal-700/85 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm tabular-nums">
          {isProcessing ? 'Encoding…' : compressedLabel}
        </div>

        {/* Subtle encoding bar along top edge */}
        {isProcessing && (
          <div className="pointer-events-none absolute inset-x-0 top-0 z-30 h-1 overflow-hidden bg-slate-900/15">
            <div className="h-full w-1/2 bg-teal-500 animate-pulse" />
          </div>
        )}
      </div>

      {/* Synchronized Zoom & Split toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <Columns2 className="h-3.5 w-3.5" />
          <span>Drag divider to compare · Pinch or scroll to zoom</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleZoom(1 / 1.35)}
            disabled={scale <= MIN_SCALE}
            aria-label="Zoom out"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Minus className="h-4 w-4" />
          </button>
          <span className="min-w-[46px] text-center font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => handleZoom(1.35)}
            disabled={scale >= MAX_SCALE}
            aria-label="Zoom in"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleReset}
            aria-label="Reset zoom and slider"
            className="ml-1 flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
}
