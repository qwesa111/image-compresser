import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Download,
  FolderDown,
  ImagePlus,
  Info,
  Share2,
} from 'lucide-react';
import type {
  CompressionResult,
  CompressionSettings,
  DetectedImageInfo,
  EncoderSupport,
} from '../types';
import {
  compressImage,
  saveToSelectedFolder,
  shareCompressedFile,
  triggerBlobDownload,
} from '../lib/compressionEngine';
import { formatBytes, formatDimensions, formatReductionPercent } from '../lib/formatters';
import { AnimatedBytes } from './AnimatedCounter';
import { ComparisonSlider } from './ComparisonSlider';
import { SettingsControls } from './SettingsControls';

interface EditorViewProps {
  imageInfo: DetectedImageInfo;
  settings: CompressionSettings;
  onSettingsChange: (next: CompressionSettings) => void;
  encoderSupport: EncoderSupport;
  onBack: () => void;
  onPickAnother: (file: File) => void;
  onRecordHistory: (info: DetectedImageInfo, result: CompressionResult) => void;
  onNotify: (message: string, tone?: 'default' | 'error') => void;
}

export function EditorView({
  imageInfo,
  settings,
  onSettingsChange,
  encoderSupport,
  onBack,
  onPickAnother,
  onRecordHistory,
  onNotify,
}: EditorViewProps) {
  const [result, setResult] = useState<CompressionResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(true);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const prevResultUrlRef = useRef<string | null>(null);
  const recordedIdsRef = useRef<Set<string>>(new Set());

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (prevResultUrlRef.current) {
        URL.revokeObjectURL(prevResultUrlRef.current);
      }
    };
  }, []);

  // Debounced real compression whenever imageInfo or settings change
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsProcessing(true);
      setProgress(5);
      setError(null);

      try {
        const next = await compressImage(imageInfo, settings, {
          signal: controller.signal,
          onProgress: (p) => {
            if (active) setProgress(p);
          },
        });
        if (!active || controller.signal.aborted) {
          URL.revokeObjectURL(next.objectUrl);
          return;
        }
        if (prevResultUrlRef.current) {
          URL.revokeObjectURL(prevResultUrlRef.current);
        }
        prevResultUrlRef.current = next.objectUrl;
        setResult(next);
        setIsProcessing(false);
        setSavedFeedback(false);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!active) return;
        setIsProcessing(false);
        setError(err instanceof Error ? err.message : 'Failed to compress image.');
      }
    }, 180);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [imageInfo, settings]);

  const markSavedInHistory = (res: CompressionResult) => {
    const key = `${imageInfo.filename}-${imageInfo.sizeBytes}-${res.sizeBytes}-${res.actualFormat}`;
    if (!recordedIdsRef.current.has(key)) {
      recordedIdsRef.current.add(key);
      onRecordHistory(imageInfo, res);
    }
  };

  const handleSave = () => {
    if (!result) return;
    triggerBlobDownload(result.blob, result.filename);
    markSavedInHistory(result);
    setSavedFeedback(true);
    onNotify(`Saved ${result.filename} (${formatBytes(result.sizeBytes)})`);
    window.setTimeout(() => setSavedFeedback(false), 2200);
  };

  const handleSaveToFolder = async () => {
    if (!result) return;
    const outcome = await saveToSelectedFolder([{ blob: result.blob, filename: result.filename }]);
    if (outcome === 'saved') {
      markSavedInHistory(result);
      setSavedFeedback(true);
      onNotify(`Saved ${result.filename} to selected folder`);
      window.setTimeout(() => setSavedFeedback(false), 2200);
    } else if (outcome === 'unsupported') {
      handleSave();
      onNotify('Folder picker unavailable in this browser; downloaded instead.');
    }
  };

  const handleShare = async () => {
    if (!result) return;
    const outcome = await shareCompressedFile(result.blob, result.filename);
    if (outcome === 'shared') {
      markSavedInHistory(result);
    } else if (outcome === 'unsupported') {
      triggerBlobDownload(result.blob, result.filename);
      markSavedInHistory(result);
      onNotify('Direct sharing unavailable here; file downloaded instead.');
    }
  };

  const reductionStr = result
    ? formatReductionPercent(imageInfo.sizeBytes, result.sizeBytes)
    : '—';

  return (
    <div className="animate-enter mx-auto flex w-full max-w-7xl flex-col gap-5 pb-10">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif,.avif,.tif,.tiff,.bmp,.webp,.png,.jpg,.jpeg,.gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPickAnother(f);
        }}
      />

      {/* Editor Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to home"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-slate-900 dark:text-white">
              {imageInfo.filename}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {imageInfo.detectedFormat} · {formatDimensions(imageInfo.width, imageInfo.height)} ·{' '}
              {formatBytes(imageInfo.sizeBytes)}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            if (fileInputRef.current) {
              fileInputRef.current.value = '';
              fileInputRef.current.click();
            }
          }}
          className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <ImagePlus className="h-4 w-4" />
          <span>Change image</span>
        </button>
      </div>

      {/* Main Split Layout: Preview + Controls */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left: Comparison Slider + Real Size Metrics + Notices */}
        <div className="flex flex-col gap-4 lg:col-span-7 xl:col-span-8">
          <ComparisonSlider
            originalUrl={imageInfo.objectUrl}
            compressedUrl={result?.objectUrl ?? null}
            originalLabel={`Original · ${formatBytes(imageInfo.sizeBytes)}`}
            compressedLabel={
              result
                ? `${result.actualFormat.toUpperCase()} · ${formatBytes(result.sizeBytes)}`
                : 'Preparing'
            }
            isProcessing={isProcessing}
            naturalWidth={imageInfo.width}
            naturalHeight={imageInfo.height}
          />

          {/* Compact Encoding Progress Bar */}
          {isProcessing && (
            <div className="flex items-center gap-3 px-1">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-teal-600 transition-all duration-150 dark:bg-teal-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {progress}%
              </span>
            </div>
          )}

          {/* Output Metrics Row */}
          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-[#131922]">
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Original</p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {formatBytes(imageInfo.sizeBytes)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Compressed
              </p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-slate-100">
                {result ? <AnimatedBytes bytes={result.sizeBytes} /> : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Change</p>
              <p
                className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                  result?.largerThanOriginal
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-teal-700 dark:text-teal-400'
                }`}
              >
                {reductionStr}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Output</p>
              <p className="mt-1 truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {result
                  ? `${result.actualFormat.toUpperCase()} · ${result.width}×${result.height}`
                  : '—'}
              </p>
            </div>
          </div>

          {/* Errors */}
          {error && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Warnings (animated GIF, larger-than-original, target unmet, etc.) */}
          {result && result.warnings.length > 0 && (
            <div className="flex flex-col gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              {result.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Informational Notes (smart Q chosen, lossless PNG switch, GPS stripped, etc.) */}
          {result && result.notes.length > 0 && (
            <div className="flex flex-col gap-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-400">
              {result.notes.map((n, i) => (
                <div key={i} className="flex items-start gap-2">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600 dark:text-teal-400" />
                  <span>{n}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Controls Panel + Action Buttons */}
        <aside className="flex flex-col gap-5 rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131922] lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20">
          <SettingsControls
            settings={settings}
            onChange={onSettingsChange}
            encoderSupport={encoderSupport}
            naturalWidth={imageInfo.width}
            naturalHeight={imageInfo.height}
            showTransparencyBg={true}
            compact
          />

          {/* Primary Save & Share Actions */}
          <div className="flex flex-col gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled={!result || isProcessing}
              onClick={handleSave}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 px-5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-teal-700 active:scale-[0.99] disabled:opacity-50 dark:bg-teal-500 dark:text-slate-950 dark:hover:bg-teal-400"
            >
              {savedFeedback ? (
                <>
                  <Check className="h-4.5 w-4.5 animate-check" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Download className="h-4.5 w-4.5" />
                  <span>
                    Save {result ? result.actualFormat.toUpperCase() : 'image'}
                  </span>
                </>
              )}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!result || isProcessing}
                onClick={handleShare}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <Share2 className="h-4 w-4" />
                <span>Share</span>
              </button>
              <button
                type="button"
                disabled={!result || isProcessing}
                onClick={handleSaveToFolder}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <FolderDown className="h-4 w-4" />
                <span>Save to folder</span>
              </button>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
