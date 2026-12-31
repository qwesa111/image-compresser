import { useState } from 'react';
import { History as HistoryIcon, Trash2 } from 'lucide-react';
import type { HistoryEntry } from '../types';
import {
  formatBytes,
  formatDateShort,
  formatDimensions,
  formatReductionPercent,
  getModeLabel,
} from '../lib/formatters';
import { AnimatedBytes } from './AnimatedCounter';

interface HistoryViewProps {
  history: HistoryEntry[];
  totalCompressed: number;
  totalSavedBytes: number;
  totalOriginalBytes: number;
  onClearHistory: () => void;
}

export function HistoryView({
  history,
  totalCompressed,
  totalSavedBytes,
  totalOriginalBytes,
  onClearHistory,
}: HistoryViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);

  const avgSavingsPct =
    totalOriginalBytes > 0
      ? Math.max(0, (totalSavedBytes / totalOriginalBytes) * 100).toFixed(1)
      : '0';

  return (
    <div className="animate-enter mx-auto flex w-full max-w-5xl flex-col gap-5 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Compression history
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Lightweight local record stored on this device. No duplicate images are retained.
          </p>
        </div>

        {history.length > 0 && !confirmClear && (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-300 hover:text-rose-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-rose-800 dark:hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
            <span>Clear history</span>
          </button>
        )}

        {confirmClear && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-300">Clear all records?</span>
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="min-h-[36px] rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onClearHistory();
                setConfirmClear(false);
              }}
              className="min-h-[36px] rounded-lg bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Confirm clear
            </button>
          </div>
        )}
      </div>

      {/* Summary Stats Row */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131922]">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Compressed</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {totalCompressed}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131922]">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Space saved</p>
          <p className="mt-1 font-mono text-2xl font-bold text-teal-700 dark:text-teal-400">
            <AnimatedBytes bytes={totalSavedBytes} />
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131922]">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Avg. saved</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {avgSavingsPct}%
          </p>
        </div>
      </div>

      {/* History List */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#131922]">
        {history.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
              <HistoryIcon className="h-6 w-6" />
            </div>
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              No saved compressions yet
            </p>
            <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
              When you save or batch-compress an image, its size savings summary appears here automatically.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {history.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-col justify-between gap-2 px-5 py-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                    {entry.filename}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {entry.originalFormat} → {entry.outputFormat.toUpperCase()}
                    <span aria-hidden="true"> · </span>
                    {formatDimensions(entry.width, entry.height)}
                    <span aria-hidden="true"> · </span>
                    {getModeLabel(entry.mode)}
                    <span aria-hidden="true"> · </span>
                    {formatDateShort(entry.createdAt)}
                  </p>
                </div>

                <div className="flex shrink-0 items-baseline gap-3 font-mono text-xs tabular-nums">
                  <span className="text-slate-500 dark:text-slate-400">
                    {formatBytes(entry.originalSize)} → {formatBytes(entry.compressedSize)}
                  </span>
                  <span
                    className={`min-w-[54px] text-right font-semibold ${
                      entry.savedBytes >= 0
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {formatReductionPercent(entry.originalSize, entry.compressedSize)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
