import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FolderDown,
  ImagePlus,
  Play,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BatchItem,
  CompressionResult,
  CompressionSettings,
  EncoderSupport,
} from '../types';
import {
  buildZipArchive,
  compressImage,
  inspectImageFile,
  saveToSelectedFolder,
  triggerBlobDownload,
} from '../lib/compressionEngine';
import { formatBytes, formatReductionPercent } from '../lib/formatters';
import { SettingsControls } from './SettingsControls';

interface BatchViewProps {
  items: BatchItem[];
  onAddFiles: (files: File[]) => void;
  onUpdateItem: (id: string, patch: Partial<BatchItem>) => void;
  onRemoveItem: (id: string) => void;
  onClearAll: () => void;
  settings: CompressionSettings;
  onSettingsChange: (next: CompressionSettings) => void;
  encoderSupport: EncoderSupport;
  concurrency: 1 | 2 | 3;
  onRecordHistory: (
    file: File,
    detectedFormat: string,
    result: CompressionResult
  ) => void;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

export function BatchView({
  items,
  onAddFiles,
  onUpdateItem,
  onRemoveItem,
  onClearAll,
  settings,
  onSettingsChange,
  encoderSupport,
  concurrency,
  onRecordHistory,
  onNotify,
}: BatchViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [zipProgress, setZipProgress] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const doneItems = items.filter((i) => i.status === 'done' && i.result);
  const failedItems = items.filter((i) => i.status === 'error');
  const pendingOrRetryItems = items.filter(
    (i) => i.status === 'pending' || i.status === 'error' || i.status === 'cancelled'
  );

  const totalOriginal = items.reduce((sum, i) => sum + i.originalSize, 0);
  const totalCompressed = doneItems.reduce((sum, i) => sum + (i.result?.sizeBytes ?? 0), 0);
  const doneOriginal = doneItems.reduce((sum, i) => sum + i.originalSize, 0);
  const overallProgress =
    items.length === 0
      ? 0
      : Math.round(
          items.reduce((sum, i) => sum + (i.status === 'done' ? 100 : i.progress), 0) /
            items.length
        );

  // Bounded concurrency queue runner (never holds all full-res bitmaps at once)
  const runBatch = async (targets: BatchItem[]) => {
    if (targets.length === 0 || isRunning) return;
    setIsRunning(true);
    const controller = new AbortController();
    abortRef.current = controller;

    // Reset statuses for targets
    for (const t of targets) {
      if (t.result?.objectUrl) URL.revokeObjectURL(t.result.objectUrl);
      onUpdateItem(t.id, { status: 'pending', progress: 0, error: null, result: null });
    }

    let cursor = 0;
    const workerCount = Math.min(concurrency, targets.length);

    const worker = async () => {
      while (cursor < targets.length) {
        if (controller.signal.aborted) break;
        const idx = cursor++;
        const item = targets[idx];
        onUpdateItem(item.id, { status: 'processing', progress: 5, error: null });

        let infoUrl: string | null = null;
        try {
          const info = await inspectImageFile(item.file);
          infoUrl = info.objectUrl;
          const res = await compressImage(info, settings, {
            signal: controller.signal,
            onProgress: (p) => onUpdateItem(item.id, { progress: p }),
          });
          URL.revokeObjectURL(info.objectUrl);
          infoUrl = null;
          onUpdateItem(item.id, { status: 'done', progress: 100, result: res, error: null });
          onRecordHistory(item.file, info.detectedFormat, res);
        } catch (err) {
          if (infoUrl) URL.revokeObjectURL(infoUrl);
          if (err instanceof DOMException && err.name === 'AbortError') {
            onUpdateItem(item.id, { status: 'cancelled', progress: 0 });
            break;
          }
          onUpdateItem(item.id, {
            status: 'error',
            progress: 0,
            error: err instanceof Error ? err.message : 'Compression failed.',
          });
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    setIsRunning(false);
    abortRef.current = null;
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    onNotify('Batch processing cancelled.');
  };

  const handleSaveAll = () => {
    if (doneItems.length === 0) return;
    doneItems.forEach((item, idx) => {
      if (!item.result) return;
      window.setTimeout(() => {
        triggerBlobDownload(item.result!.blob, item.result!.filename);
      }, idx * 140);
    });
    onNotify(`Downloading ${doneItems.length} compressed images…`);
  };

  const handleSaveFolder = async () => {
    if (doneItems.length === 0) return;
    const payload = doneItems
      .filter((i) => i.result)
      .map((i) => ({ blob: i.result!.blob, filename: i.result!.filename }));
    const outcome = await saveToSelectedFolder(payload);
    if (outcome === 'saved') {
      onNotify(`Saved ${payload.length} images to folder.`);
    } else if (outcome === 'unsupported') {
      handleSaveAll();
      onNotify('Folder picker unavailable in this browser; downloaded individually.');
    }
  };

  const handleExportZip = async () => {
    if (doneItems.length === 0 || zipProgress !== null) return;
    setZipProgress(0);
    try {
      const payload = doneItems
        .filter((i) => i.result)
        .map((i) => ({ blob: i.result!.blob, filename: i.result!.filename }));
      const zipBlob = await buildZipArchive(payload, (pct) => setZipProgress(pct));
      triggerBlobDownload(zipBlob, `pixelshrink_batch_${payload.length}.zip`);
      onNotify(`Exported ZIP with ${payload.length} images (${formatBytes(zipBlob.size)})`);
    } catch {
      onNotify('Failed to build ZIP archive.', 'error');
    } finally {
      setZipProgress(null);
    }
  };

  const handleRetryFailed = () => {
    runBatch(failedItems);
  };

  const handleRecompressAll = () => {
    runBatch(items);
  };

  return (
    <div className="animate-enter mx-auto flex w-full max-w-6xl flex-col gap-5 pb-10">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*,.heic,.heif,.avif,.tif,.tiff,.bmp,.webp,.png,.jpg,.jpeg,.gif"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) onAddFiles(files);
        }}
      />

      {/* Top Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Batch compression
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {items.length === 0
              ? 'Select multiple images to compress with shared settings'
              : `${items.length} queued · ${doneItems.length} complete · ${formatBytes(totalOriginal)} total`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSettings((s) => !s)}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${
              showSettings
                ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>Common settings</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (inputRef.current) {
                inputRef.current.value = '';
                inputRef.current.click();
              }
            }}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400"
          >
            <ImagePlus className="h-4 w-4" />
            <span>Add images</span>
          </button>
        </div>
      </div>

      {/* Collapsible Shared Settings Panel */}
      {showSettings && (
        <div className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131922]">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Shared batch settings
            </h2>
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              aria-label="Close settings"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <SettingsControls
            settings={settings}
            onChange={onSettingsChange}
            encoderSupport={encoderSupport}
            compact
          />
          {items.length > 0 && (
            <div className="mt-4 flex justify-end border-t border-slate-200 pt-3 dark:border-slate-800">
              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  setShowSettings(false);
                  handleRecompressAll();
                }}
                className="min-h-[40px] rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-500 dark:text-slate-950"
              >
                Apply & recompress all
              </button>
            </div>
          )}
        </div>
      )}

      {/* Overall Batch Controls Bar */}
      {items.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#131922]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              <span>Overall progress: {overallProgress}%</span>
              {doneItems.length > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-teal-700 dark:text-teal-400">
                    {formatBytes(doneOriginal)} → {formatBytes(totalCompressed)} (
                    {formatReductionPercent(doneOriginal, totalCompressed)})
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              disabled={isRunning}
              onClick={onClearAll}
              className="text-xs font-medium text-slate-500 hover:text-rose-600 disabled:opacity-40 dark:text-slate-400 dark:hover:text-rose-400"
            >
              Clear queue
            </button>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-teal-600 transition-all duration-200 dark:bg-teal-500"
              style={{ width: `${overallProgress}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {isRunning ? (
              <button
                type="button"
                onClick={handleCancel}
                className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <X className="h-4 w-4" />
                <span>Cancel</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() =>
                    runBatch(pendingOrRetryItems.length > 0 ? pendingOrRetryItems : items)
                  }
                  className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-teal-600 px-4 text-xs font-semibold text-white hover:bg-teal-700 dark:bg-teal-500 dark:text-slate-950"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>
                    {pendingOrRetryItems.length > 0
                      ? `Compress (${pendingOrRetryItems.length})`
                      : 'Recompress all'}
                  </span>
                </button>
                {failedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={handleRetryFailed}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 text-xs font-semibold text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>Retry failed ({failedItems.length})</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              disabled={doneItems.length === 0 || isRunning}
              onClick={handleSaveAll}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <Download className="h-4 w-4" />
              <span>Save all</span>
            </button>

            <button
              type="button"
              disabled={doneItems.length === 0 || isRunning}
              onClick={handleSaveFolder}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <FolderDown className="h-4 w-4" />
              <span>Folder</span>
            </button>

            <button
              type="button"
              disabled={doneItems.length === 0 || isRunning || zipProgress !== null}
              onClick={handleExportZip}
              className="flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <Archive className="h-4 w-4" />
              <span>{zipProgress !== null ? `Zipping ${zipProgress}%` : 'Export ZIP'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Empty State or Queue List */}
      {items.length === 0 ? (
        <button
          type="button"
          onClick={() => {
            if (inputRef.current) {
              inputRef.current.value = '';
              inputRef.current.click();
            }
          }}
          className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center transition-colors hover:border-teal-500 hover:bg-teal-50/30 dark:border-slate-700 dark:bg-[#131922] dark:hover:border-teal-500/60"
        >
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 dark:bg-teal-950/60 dark:text-teal-400">
            <ImagePlus className="h-6 w-6" />
          </div>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Add multiple photos to start a batch
          </p>
          <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
            Processed locally with bounded concurrency ({concurrency} at a time) so large batches stay smooth on mobile devices.
          </p>
        </button>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-3xl border border-slate-200 bg-white dark:divide-slate-800/80 dark:border-slate-800 dark:bg-[#131922]">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3.5 p-3.5 sm:px-5">
              {/* Thumbnail */}
              <div className="h-13 w-13 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                <img
                  src={item.thumbnailUrl}
                  alt={item.file.name}
                  className="h-full w-full object-cover"
                />
              </div>

              {/* Meta + progress */}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                  {item.file.name}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{item.detectedFormat}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(item.originalSize)}</span>
                  {item.result && (
                    <>
                      <span aria-hidden="true">→</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {formatBytes(item.result.sizeBytes)}
                      </span>
                      <span
                        className={`font-semibold ${
                          item.result.largerThanOriginal
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-teal-700 dark:text-teal-400'
                        }`}
                      >
                        ({formatReductionPercent(item.originalSize, item.result.sizeBytes)})
                      </span>
                    </>
                  )}
                </div>

                {item.status === 'processing' && (
                  <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-teal-600 transition-all duration-150 dark:bg-teal-500"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}

                {item.error && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.error}</span>
                  </p>
                )}

                {item.result && item.result.largerThanOriginal && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                    Output is larger than original
                  </p>
                )}
              </div>

              {/* Status & Actions */}
              <div className="flex shrink-0 items-center gap-1">
                {item.status === 'done' && item.result && (
                  <>
                    <CheckCircle2 className="mr-1 hidden h-4 w-4 text-teal-600 sm:block dark:text-teal-400" />
                    <button
                      type="button"
                      onClick={() =>
                        triggerBlobDownload(item.result!.blob, item.result!.filename)
                      }
                      aria-label={`Download ${item.result.filename}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                  </>
                )}
                {item.status === 'error' && (
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => runBatch([item])}
                    aria-label={`Retry ${item.file.name}`}
                    className="flex h-10 w-10 items-center justify-center rounded-xl text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40"
                  >
                    <RotateCw className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => onRemoveItem(item.id)}
                  aria-label={`Remove ${item.file.name}`}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-rose-400"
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
