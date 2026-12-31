import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Download,
  ImagePlus,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { CompressionResult } from '../types';
import {
  buildZipArchive,
  compressPhotoForPGBuddy,
  createThumbnailUrl,
  triggerBlobDownload,
} from '../lib/compressionEngine';
import { formatBytes, formatReductionPercent } from '../lib/formatters';

interface GroupPhotoItem {
  id: string;
  file: File;
  thumbnailUrl: string;
  status: 'pending' | 'compressing' | 'done' | 'error';
  result: CompressionResult | null;
  error: string | null;
}

interface GroupUploadViewProps {
  onBack: () => void;
}

const MAX_CONCURRENCY = 2;

export function GroupUploadView({ onBack }: GroupUploadViewProps) {
  const [items, setItems] = useState<GroupPhotoItem[]>([]);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<GroupPhotoItem[]>([]);
  const activeWorkersRef = useRef(0);
  const processingIdsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);

  itemsRef.current = items;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const item of itemsRef.current) {
        if (item.thumbnailUrl) URL.revokeObjectURL(item.thumbnailUrl);
        if (item.result?.objectUrl) URL.revokeObjectURL(item.result.objectUrl);
      }
    };
  }, []);

  const updateItem = useCallback((id: string, patch: Partial<GroupPhotoItem>) => {
    if (!mountedRef.current) return;
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  // Bounded concurrency automatic queue processor (max 2 at once for mobile memory safety)
  const pumpQueue = useCallback(() => {
    while (activeWorkersRef.current < MAX_CONCURRENCY) {
      const next = itemsRef.current.find(
        (it) => it.status === 'pending' && !processingIdsRef.current.has(it.id)
      );
      if (!next) break;

      processingIdsRef.current.add(next.id);
      activeWorkersRef.current += 1;
      updateItem(next.id, { status: 'compressing', error: null });

      (async () => {
        try {
          const { result } = await compressPhotoForPGBuddy(next.file);
          if (!mountedRef.current) {
            URL.revokeObjectURL(result.objectUrl);
            return;
          }
          updateItem(next.id, { status: 'done', result, error: null });
        } catch (err) {
          updateItem(next.id, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Compression failed.',
          });
        } finally {
          processingIdsRef.current.delete(next.id);
          activeWorkersRef.current -= 1;
          if (mountedRef.current) {
            pumpQueue();
          }
        }
      })();
    }
  }, [updateItem]);

  useEffect(() => {
    if (items.some((it) => it.status === 'pending')) {
      pumpQueue();
    }
  }, [items, pumpQueue]);

  const handleAddFiles = async (files: File[]) => {
    const valid = files.filter((f) => f.size > 0);
    if (valid.length === 0) return;

    const added: GroupPhotoItem[] = [];
    for (const file of valid) {
      let thumbUrl = '';
      try {
        thumbUrl = await createThumbnailUrl(file, 128);
      } catch {
        thumbUrl = '';
      }
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        thumbnailUrl: thumbUrl,
        status: 'pending',
        result: null,
        error: null,
      });
    }

    if (mountedRef.current) {
      setItems((prev) => [...prev, ...added]);
    }
  };

  const handleRetry = (id: string) => {
    updateItem(id, { status: 'pending', error: null, result: null });
  };

  const handleRemove = (id: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target) {
        if (target.thumbnailUrl) URL.revokeObjectURL(target.thumbnailUrl);
        if (target.result?.objectUrl) URL.revokeObjectURL(target.result.objectUrl);
      }
      return prev.filter((it) => it.id !== id);
    });
  };

  const doneItems = items.filter((it) => it.status === 'done' && it.result);
  const busyCount = items.filter(
    (it) => it.status === 'pending' || it.status === 'compressing'
  ).length;

  const handleDownloadAll = async () => {
    if (doneItems.length === 0 || isDownloadingAll) return;
    if (doneItems.length === 1 && doneItems[0].result) {
      triggerBlobDownload(doneItems[0].result.blob, doneItems[0].result.filename);
      return;
    }

    setIsDownloadingAll(true);
    try {
      const payload = doneItems
        .filter((it) => it.result)
        .map((it) => ({ blob: it.result!.blob, filename: it.result!.filename }));
      const zipBlob = await buildZipArchive(payload);
      triggerBlobDownload(zipBlob, `pgbuddy_photos_${payload.length}.zip`);
    } finally {
      if (mountedRef.current) setIsDownloadingAll(false);
    }
  };

  return (
    <div className="animate-enter mx-auto flex w-full max-w-3xl flex-col gap-5 pb-10">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*,.heic,.heif,.avif,.bmp,.webp,.png,.jpg,.jpeg"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) handleAddFiles(files);
        }}
      />

      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to home"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-[#131922] dark:text-slate-200"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              Group Upload
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {items.length === 0
                ? 'Automatically compresses every photo to WebP'
                : busyCount > 0
                ? `Compressing ${busyCount} ${busyCount === 1 ? 'photo' : 'photos'}...`
                : `${doneItems.length} of ${items.length} ready`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (inputRef.current) {
                inputRef.current.value = '';
                inputRef.current.click();
              }
            }}
            className="flex min-h-[42px] items-center gap-1.5 rounded-2xl bg-teal-600 px-4 text-xs font-semibold text-white transition-all hover:bg-teal-700 active:scale-[0.98] dark:bg-teal-500 dark:text-slate-950"
          >
            <ImagePlus className="h-4 w-4" />
            <span>Add Photos</span>
          </button>

          {doneItems.length > 0 && (
            <button
              type="button"
              disabled={isDownloadingAll || busyCount > 0}
              onClick={handleDownloadAll}
              className="flex min-h-[42px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-800 transition-all hover:bg-slate-50 active:scale-[0.98] disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {isDownloadingAll ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>Download All</span>
            </button>
          )}
        </div>
      </div>

      {/* Dropzone Empty State */}
      {items.length === 0 ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingOver(false);
            handleAddFiles(Array.from(e.dataTransfer.files));
          }}
          className={`flex flex-col items-center justify-center rounded-3xl border border-dashed px-6 py-16 text-center transition-colors ${
            isDraggingOver
              ? 'border-teal-500 bg-teal-50/70 dark:border-teal-400 dark:bg-teal-950/40'
              : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-[#131922]'
          }`}
        >
          <div className="mb-3.5 flex h-13 w-13 items-center justify-center rounded-2xl bg-teal-50 text-teal-700 dark:bg-teal-950/70 dark:text-teal-400">
            <ImagePlus className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Select multiple photographs
          </p>
          <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
            Every photograph is automatically compressed to WebP on your device.
          </p>
          <button
            type="button"
            onClick={() => {
              if (inputRef.current) {
                inputRef.current.value = '';
                inputRef.current.click();
              }
            }}
            className="mt-5 flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-teal-600 px-6 text-sm font-semibold text-white transition-all hover:bg-teal-700 active:scale-[0.98] dark:bg-teal-500 dark:text-slate-950"
          >
            <ImagePlus className="h-4 w-4" />
            <span>Select Photos</span>
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-3xl border border-slate-200 bg-white dark:divide-slate-800/80 dark:border-slate-800 dark:bg-[#131922]">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3.5 p-3.5 sm:px-5">
              {/* Thumbnail */}
              <div className="flex h-13 w-13 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                {item.thumbnailUrl ? (
                  <img
                    src={item.thumbnailUrl}
                    alt={item.file.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <ImagePlus className="h-5 w-5 text-slate-400" />
                )}
              </div>

              {/* Status & Sizes */}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                  {item.file.name}
                </p>

                {item.status === 'pending' && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Waiting to compress...
                  </p>
                )}

                {item.status === 'compressing' && (
                  <div className="mt-1.5 flex flex-col gap-1.5">
                    <p className="text-xs text-teal-700 dark:text-teal-400">
                      Compressing...
                    </p>
                    <div className="h-1.5 w-full max-w-[180px] overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className="animate-indeterminate h-full rounded-full bg-teal-600 dark:bg-teal-400" />
                    </div>
                  </div>
                )}

                {item.status === 'done' && item.result && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    <span>{formatBytes(item.file.size)}</span>
                    <span aria-hidden="true"> → </span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {formatBytes(item.result.sizeBytes)}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="font-semibold text-teal-700 dark:text-teal-400">
                      {formatReductionPercent(item.file.size, item.result.sizeBytes)}
                    </span>
                    <span aria-hidden="true"> · WebP</span>
                  </p>
                )}

                {item.status === 'error' && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.error}</span>
                  </p>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex shrink-0 items-center gap-1">
                {item.status === 'done' && item.result && (
                  <>
                    <Check className="mr-1 hidden h-4 w-4 animate-check text-teal-600 sm:block dark:text-teal-400" />
                    <button
                      type="button"
                      onClick={() =>
                        triggerBlobDownload(item.result!.blob, item.result!.filename)
                      }
                      aria-label={`Download ${item.result.filename}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-teal-700 transition-colors hover:bg-teal-50 dark:text-teal-400 dark:hover:bg-teal-950/50"
                    >
                      <Download className="h-4.5 w-4.5" />
                    </button>
                  </>
                )}

                {item.status === 'error' && (
                  <button
                    type="button"
                    onClick={() => handleRetry(item.id)}
                    aria-label={`Retry ${item.file.name}`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-amber-700 transition-colors hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40"
                  >
                    <RefreshCw className="h-4 w-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={item.status === 'compressing'}
                  onClick={() => handleRemove(item.id)}
                  aria-label={`Remove ${item.file.name}`}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
