import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Crosshair,
  FileImage,
  ImagePlus,
  Layers,
  Minimize2,
  Repeat2,
  ShieldCheck,
} from 'lucide-react';
import type { CompressionMode, HistoryEntry, OutputFormat } from '../types';
import { formatBytes, formatDateShort, formatReductionPercent } from '../lib/formatters';
import { AnimatedBytes } from './AnimatedCounter';

interface HomeViewProps {
  history: HistoryEntry[];
  totalCompressed: number;
  totalSavedBytes: number;
  onSelectFiles: (
    files: File[],
    preset?: { mode?: CompressionMode; outputFormat?: OutputFormat; forceBatch?: boolean }
  ) => void;
  onOpenHistory: () => void;
  onOpenBatch: () => void;
}

export function HomeView({
  history,
  totalCompressed,
  totalSavedBytes,
  onSelectFiles,
  onOpenHistory,
  onOpenBatch,
}: HomeViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingPresetRef = useRef<{
    mode?: CompressionMode;
    outputFormat?: OutputFormat;
    forceBatch?: boolean;
  }>({});
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const openPicker = (
    multiple: boolean,
    preset?: { mode?: CompressionMode; outputFormat?: OutputFormat; forceBatch?: boolean }
  ) => {
    pendingPresetRef.current = preset ?? {};
    const el = inputRef.current;
    if (!el) return;
    el.multiple = multiple;
    el.value = '';
    el.click();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0) {
      onSelectFiles(files, pendingPresetRef.current);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.size > 0);
    if (files.length > 0) {
      onSelectFiles(files, {});
    }
  };

  const recent = history.slice(0, 5);

  return (
    <div className="animate-enter mx-auto flex w-full max-w-6xl flex-col gap-6 pb-8">
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.heic,.heif,.avif,.tif,.tiff,.bmp,.webp,.png,.jpg,.jpeg,.gif"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Primary Hero Split: Dropzone CTA + Storage Summary */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-stretch">
        {/* Main Selector Card */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={handleDrop}
          className={`relative flex flex-col justify-between rounded-3xl border p-6 transition-all sm:p-8 lg:col-span-8 ${
            isDraggingOver
              ? 'border-teal-500 bg-teal-50/70 dark:border-teal-400 dark:bg-teal-950/40'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131922]'
          }`}
        >
          <div className="max-w-xl">
            <h1 className="text-balance text-[clamp(1.65rem,3.6vw,2.5rem)] font-bold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
              Shrink images locally without losing clarity
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400 sm:text-[15px]">
              Convert to WebP, JPEG, or PNG with real on-device compression. Drag a photo here or pick one or multiple images from your device.
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => openPicker(true)}
              className="flex min-h-[48px] items-center justify-center gap-2.5 rounded-2xl bg-teal-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:bg-teal-700 active:scale-[0.99] dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400"
            >
              <ImagePlus className="h-4.5 w-4.5" />
              <span>Select Images</span>
            </button>
            <button
              type="button"
              onClick={onOpenBatch}
              className="flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Layers className="h-4 w-4" />
              <span>Open Batch Queue</span>
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>100% offline processing</span>
            <span aria-hidden="true">·</span>
            <span>JPEG, PNG, WebP, GIF, BMP, AVIF</span>
            <span aria-hidden="true">·</span>
            <span>No login required</span>
          </div>
        </div>

        {/* Total Storage Saved Card */}
        <div className="flex flex-col justify-between rounded-3xl border border-slate-200 bg-gradient-to-br from-teal-600 to-teal-700 p-6 text-white sm:p-7 dark:border-teal-800/60 dark:from-teal-900 dark:to-slate-900 lg:col-span-4">
          <div>
            <p className="text-xs font-medium text-teal-100/90">Total storage saved</p>
            <div className="mt-2 text-[clamp(2rem,4vw,2.75rem)] font-bold tracking-tight leading-none">
              <AnimatedBytes bytes={totalSavedBytes} />
            </div>
            <p className="mt-2 text-xs text-teal-100/80 tabular-nums">
              {totalCompressed === 0
                ? 'No images compressed yet on this device'
                : `${totalCompressed} ${totalCompressed === 1 ? 'image' : 'images'} processed locally`}
            </p>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-white/15 pt-4 text-xs text-teal-50/90">
            <span>Files stay on your device</span>
            <button
              type="button"
              onClick={onOpenHistory}
              className="flex items-center gap-1 font-semibold text-white hover:underline whitespace-nowrap"
            >
              <span>History</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Quick Actions Grid */}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Quick actions
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <QuickActionCard
            icon={<Minimize2 className="h-5 w-5" />}
            title="Compress Image"
            subtitle="Smart balance"
            onClick={() => openPicker(false, { mode: 'smart' })}
          />
          <QuickActionCard
            icon={<Repeat2 className="h-5 w-5" />}
            title="Convert to WebP"
            subtitle="Modern web format"
            onClick={() => openPicker(false, { outputFormat: 'webp', mode: 'convert-only' })}
          />
          <QuickActionCard
            icon={<Layers className="h-5 w-5" />}
            title="Batch Compress"
            subtitle="Multiple photos + ZIP"
            onClick={() => openPicker(true, { forceBatch: true })}
          />
          <QuickActionCard
            icon={<Crosshair className="h-5 w-5" />}
            title="Target File Size"
            subtitle="Exact KB or MB cap"
            onClick={() => openPicker(false, { mode: 'target-size' })}
          />
        </div>
      </section>

      {/* Recent Compressions */}
      <section className="rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131922]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800/80">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Recent compressions
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="text-xs font-semibold text-teal-700 hover:underline dark:text-teal-400"
            >
              View all
            </button>
          )}
        </div>

        {recent.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
              <FileImage className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              Your compression history is empty
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
              Select an image above to compare before and after quality, inspect exact file sizes, and save locally.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {recent.map((item) => {
              const saved = item.savedBytes > 0;
              return (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.filename}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{item.originalFormat} → {item.outputFormat.toUpperCase()}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatBytes(item.originalSize)} → {formatBytes(item.compressedSize)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{formatDateShort(item.createdAt)}</span>
                    </p>
                  </div>
                  <div className="shrink-0 text-right font-mono text-xs font-semibold tabular-nums">
                    <span
                      className={
                        saved
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }
                    >
                      {formatReductionPercent(item.originalSize, item.compressedSize)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

interface QuickActionCardProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
}

function QuickActionCard({ icon, title, subtitle, onClick }: QuickActionCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-h-[112px] flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left transition-all hover:border-teal-500/60 hover:bg-teal-50/30 active:scale-[0.99] dark:border-slate-800 dark:bg-[#131922] dark:hover:border-teal-500/50 dark:hover:bg-teal-950/20"
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700 transition-transform duration-150 group-hover:scale-105 dark:bg-teal-950/70 dark:text-teal-400">
        {icon}
      </div>
      <div className="mt-3">
        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
          {title}
        </p>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
      </div>
    </button>
  );
}
