import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, Home, Layers, Moon, Settings, Sun } from 'lucide-react';
import type {
  AppPreferences,
  AppTab,
  BatchItem,
  CompressionMode,
  CompressionResult,
  CompressionSettings,
  DetectedImageInfo,
  EncoderSupport,
  HistoryEntry,
  OutputFormat,
} from './types';
import {
  createThumbnailUrl,
  inspectImageFile,
  probeEncoderSupport,
} from './lib/compressionEngine';
import {
  appendHistoryEntry,
  clearHistoryStorage,
  computeHistoryStats,
  createDefaultSettings,
  loadHistory,
  loadPreferences,
  savePreferences,
} from './lib/storage';
import { HomeView } from './components/HomeView';
import { EditorView } from './components/EditorView';
import { BatchView } from './components/BatchView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';

interface ToastState {
  message: string;
  tone: 'default' | 'error';
  id: number;
}

export default function App() {
  const [preferences, setPreferences] = useState<AppPreferences>(() => loadPreferences());
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [encoderSupport, setEncoderSupport] = useState<EncoderSupport>({
    webp: true,
    jpeg: true,
    png: true,
    avif: false,
  });

  // Single image editor state
  const [activeImage, setActiveImage] = useState<DetectedImageInfo | null>(null);
  const [editorSettings, setEditorSettings] = useState<CompressionSettings>(() =>
    createDefaultSettings(loadPreferences())
  );
  const [isInspecting, setIsInspecting] = useState(false);

  // Batch queue state
  const [batchItems, setBatchItems] = useState<BatchItem[]>([]);
  const [batchSettings, setBatchSettings] = useState<CompressionSettings>(() =>
    createDefaultSettings(loadPreferences())
  );

  // Lightweight toast notification
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((message: string, tone: 'default' | 'error' = 'default') => {
    const id = Date.now();
    setToast({ message, tone, id });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 3200);
  }, []);

  // Probe actual browser encoders on mount
  useEffect(() => {
    probeEncoderSupport().then((support) => {
      setEncoderSupport(support);
      if (!support.webp) {
        setEditorSettings((s) =>
          s.outputFormat === 'webp' ? { ...s, outputFormat: 'jpeg' } : s
        );
        setBatchSettings((s) =>
          s.outputFormat === 'webp' ? { ...s, outputFormat: 'jpeg' } : s
        );
      }
    });
  }, []);

  // Sync theme preference to <html class="dark">
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const useDark =
        preferences.theme === 'dark' ||
        (preferences.theme === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', useDark);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', useDark ? '#0B0F14' : '#0D9488');
      }
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [preferences.theme]);

  // Persist preferences
  const handlePreferencesChange = useCallback((next: AppPreferences) => {
    setPreferences(next);
    savePreferences(next);
  }, []);

  const toggleQuickTheme = useCallback(() => {
    const currentlyDark = document.documentElement.classList.contains('dark');
    handlePreferencesChange({
      ...preferences,
      theme: currentlyDark ? 'light' : 'dark',
    });
  }, [preferences, handlePreferencesChange]);

  // Revoke active image URL on unmount
  useEffect(() => {
    return () => {
      if (activeImage?.objectUrl) URL.revokeObjectURL(activeImage.objectUrl);
    };
  }, [activeImage]);

  const stats = useMemo(() => computeHistoryStats(history), [history]);

  const openSingleFileInEditor = useCallback(
    async (
      file: File,
      preset?: { mode?: CompressionMode; outputFormat?: OutputFormat }
    ) => {
      setIsInspecting(true);
      try {
        const info = await inspectImageFile(file);
        setActiveImage((prev) => {
          if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
          return info;
        });
        const base = createDefaultSettings(preferences);
        setEditorSettings({
          ...base,
          mode: preset?.mode ?? base.mode,
          outputFormat: preset?.outputFormat ?? base.outputFormat,
          lossless: preset?.mode === 'lossless' ? true : base.lossless,
          customWidth: info.width,
          customHeight: info.height,
        });
        setActiveTab('editor');
      } catch (err) {
        notify(
          err instanceof Error ? err.message : 'Unable to open this image file.',
          'error'
        );
      } finally {
        setIsInspecting(false);
      }
    },
    [preferences, notify]
  );

  const addFilesToBatch = useCallback(
    async (files: File[]) => {
      const accepted: BatchItem[] = [];
      let skipped = 0;

      for (const file of files) {
        try {
          const info = await inspectImageFile(file);
          URL.revokeObjectURL(info.objectUrl);
          const thumbUrl = await createThumbnailUrl(file, 144);
          accepted.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            file,
            thumbnailUrl: thumbUrl,
            detectedFormat: info.detectedFormat,
            originalSize: info.sizeBytes,
            width: info.width,
            height: info.height,
            isAnimated: info.isAnimated,
            hasTransparency: info.hasTransparency,
            status: 'pending',
            progress: 0,
            result: null,
            error: null,
          });
        } catch {
          skipped++;
        }
      }

      if (accepted.length > 0) {
        setBatchItems((prev) => [...prev, ...accepted]);
        setActiveTab('batch');
      }
      if (skipped > 0) {
        notify(
          `Skipped ${skipped} unsupported or corrupted ${skipped === 1 ? 'file' : 'files'}.`,
          'error'
        );
      }
    },
    [notify]
  );

  const handleSelectFiles = useCallback(
    (
      files: File[],
      preset?: { mode?: CompressionMode; outputFormat?: OutputFormat; forceBatch?: boolean }
    ) => {
      if (preset?.forceBatch || files.length > 1) {
        addFilesToBatch(files);
      } else if (files.length === 1) {
        openSingleFileInEditor(files[0], preset);
      }
    },
    [addFilesToBatch, openSingleFileInEditor]
  );

  const handleUpdateBatchItem = useCallback((id: string, patch: Partial<BatchItem>) => {
    setBatchItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  }, []);

  const handleRemoveBatchItem = useCallback((id: string) => {
    setBatchItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        if (target.thumbnailUrl) URL.revokeObjectURL(target.thumbnailUrl);
        if (target.result?.objectUrl) URL.revokeObjectURL(target.result.objectUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  }, []);

  const handleClearBatch = useCallback(() => {
    setBatchItems((prev) => {
      for (const item of prev) {
        if (item.thumbnailUrl) URL.revokeObjectURL(item.thumbnailUrl);
        if (item.result?.objectUrl) URL.revokeObjectURL(item.result.objectUrl);
      }
      return [];
    });
  }, []);

  const recordEditorHistory = useCallback(
    (info: DetectedImageInfo, result: CompressionResult) => {
      setHistory((prev) =>
        appendHistoryEntry(prev, {
          filename: result.filename,
          originalFormat: info.detectedFormat,
          outputFormat: result.actualFormat,
          originalSize: info.sizeBytes,
          compressedSize: result.sizeBytes,
          savedBytes: info.sizeBytes - result.sizeBytes,
          width: result.width,
          height: result.height,
          mode: editorSettings.mode,
        })
      );
    },
    [editorSettings.mode]
  );

  const recordBatchHistory = useCallback(
    (file: File, detectedFormat: string, result: CompressionResult) => {
      setHistory((prev) =>
        appendHistoryEntry(prev, {
          filename: result.filename,
          originalFormat: detectedFormat,
          outputFormat: result.actualFormat,
          originalSize: file.size,
          compressedSize: result.sizeBytes,
          savedBytes: file.size - result.sizeBytes,
          width: result.width,
          height: result.height,
          mode: batchSettings.mode,
        })
      );
    },
    [batchSettings.mode]
  );

  const handleClearHistory = useCallback(() => {
    clearHistoryStorage();
    setHistory([]);
    notify('Compression history cleared.');
  }, [notify]);

  const navItems: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'batch', label: 'Batch', icon: Layers },
    { id: 'history', label: 'History', icon: History },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const navActiveId: AppTab = activeTab === 'editor' ? 'home' : activeTab;

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F8FA] text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100">
      {/* Top Bar — 3-zone contract, single-line controls, compact 52px mobile height */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md pt-safe dark:border-slate-800/80 dark:bg-[#0B0F14]/85">
        <div className="mx-auto flex h-13 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:h-15">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
          >
            PixelShrink
          </button>

          {/* Zone 2: Desktop Navigation Links */}
          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex dark:text-slate-400"
          >
            {navItems.map((item) => {
              const active = navActiveId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'font-semibold text-teal-700 dark:text-teal-400'
                      : 'hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {item.id === 'batch' && batchItems.length > 0 && (
                    <span className="ml-1.5 font-mono text-[11px] text-slate-400 tabular-nums">
                      ({batchItems.length})
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Theme Switch */}
          <div className="flex shrink-0 items-center">
            <button
              type="button"
              onClick={toggleQuickTheme}
              aria-label="Toggle light and dark theme"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Sun className="hidden h-4.5 w-4.5 dark:block" />
              <Moon className="block h-4.5 w-4.5 dark:hidden" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full flex-1 px-4 pt-5 pb-24 sm:px-6 md:pb-10 lg:pt-7">
        {isInspecting && (
          <div className="mx-auto mb-5 max-w-6xl animate-pulse rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#131922]">
            <div className="h-5 w-48 rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="mt-4 h-64 w-full rounded-2xl bg-slate-100 dark:bg-slate-800/70" />
          </div>
        )}

        {activeTab === 'home' && !isInspecting && (
          <HomeView
            history={history}
            totalCompressed={stats.totalCompressed}
            totalSavedBytes={stats.totalSavedBytes}
            onSelectFiles={handleSelectFiles}
            onOpenHistory={() => setActiveTab('history')}
            onOpenBatch={() => setActiveTab('batch')}
          />
        )}

        {activeTab === 'editor' && activeImage && !isInspecting && (
          <EditorView
            imageInfo={activeImage}
            settings={editorSettings}
            onSettingsChange={setEditorSettings}
            encoderSupport={encoderSupport}
            onBack={() => setActiveTab('home')}
            onPickAnother={(file) => openSingleFileInEditor(file)}
            onRecordHistory={recordEditorHistory}
            onNotify={notify}
          />
        )}

        {activeTab === 'batch' && !isInspecting && (
          <BatchView
            items={batchItems}
            onAddFiles={addFilesToBatch}
            onUpdateItem={handleUpdateBatchItem}
            onRemoveItem={handleRemoveBatchItem}
            onClearAll={handleClearBatch}
            settings={batchSettings}
            onSettingsChange={setBatchSettings}
            encoderSupport={encoderSupport}
            concurrency={preferences.batchConcurrency}
            onRecordHistory={recordBatchHistory}
            onNotify={notify}
          />
        )}

        {activeTab === 'history' && !isInspecting && (
          <HistoryView
            history={history}
            totalCompressed={stats.totalCompressed}
            totalSavedBytes={stats.totalSavedBytes}
            totalOriginalBytes={stats.totalOriginalBytes}
            onClearHistory={handleClearHistory}
          />
        )}

        {activeTab === 'settings' && !isInspecting && (
          <SettingsView
            preferences={preferences}
            onChange={handlePreferencesChange}
            encoderSupport={encoderSupport}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation (Home, Batch, History, Settings) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200/80 bg-white/92 backdrop-blur-md pb-safe md:hidden dark:border-slate-800/80 dark:bg-[#0B0F14]/92"
      >
        <div className="grid h-15 grid-cols-4 items-center">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = navActiveId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                <span className="text-[11px] font-medium leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Lightweight Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2.5 text-xs font-medium shadow-lg transition-all md:bottom-6 ${
            toast.tone === 'error'
              ? 'bg-rose-600 text-white'
              : 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
