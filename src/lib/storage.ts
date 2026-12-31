import type { AppPreferences, CompressionSettings, HistoryEntry } from '../types';

const HISTORY_KEY = 'pixelshrink_history_v1';
const PREFS_KEY = 'pixelshrink_prefs_v1';
const MAX_HISTORY_ENTRIES = 100;

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'system',
  defaultOutputFormat: 'webp',
  defaultMode: 'smart',
  defaultQuality: 80,
  removeGpsMetadata: true,
  defaultJpegBg: '#FFFFFF',
  batchConcurrency: 2,
};

export function createDefaultSettings(prefs: AppPreferences): CompressionSettings {
  return {
    outputFormat: prefs.defaultOutputFormat,
    mode: prefs.defaultMode,
    quality: prefs.defaultQuality,
    lossless: prefs.defaultMode === 'lossless',
    keepOriginalResolution: true,
    customWidth: null,
    customHeight: null,
    maintainAspectRatio: true,
    targetSizeValue: 200,
    targetSizeUnit: 'KB',
    jpegBackgroundColor: prefs.defaultJpegBg,
    removeGpsMetadata: prefs.removeGpsMetadata,
  };
}

export function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      theme:
        parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
          ? parsed.theme
          : DEFAULT_PREFERENCES.theme,
      defaultOutputFormat:
        parsed.defaultOutputFormat === 'webp' ||
        parsed.defaultOutputFormat === 'jpeg' ||
        parsed.defaultOutputFormat === 'png' ||
        parsed.defaultOutputFormat === 'avif'
          ? parsed.defaultOutputFormat
          : DEFAULT_PREFERENCES.defaultOutputFormat,
      defaultMode: parsed.defaultMode ?? DEFAULT_PREFERENCES.defaultMode,
      defaultQuality:
        typeof parsed.defaultQuality === 'number'
          ? Math.min(100, Math.max(1, parsed.defaultQuality))
          : DEFAULT_PREFERENCES.defaultQuality,
      removeGpsMetadata:
        typeof parsed.removeGpsMetadata === 'boolean'
          ? parsed.removeGpsMetadata
          : DEFAULT_PREFERENCES.removeGpsMetadata,
      defaultJpegBg:
        typeof parsed.defaultJpegBg === 'string' && parsed.defaultJpegBg.startsWith('#')
          ? parsed.defaultJpegBg
          : DEFAULT_PREFERENCES.defaultJpegBg,
      batchConcurrency:
        parsed.batchConcurrency === 1 || parsed.batchConcurrency === 2 || parsed.batchConcurrency === 3
          ? parsed.batchConcurrency
          : DEFAULT_PREFERENCES.batchConcurrency,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendHistoryEntry(
  current: HistoryEntry[],
  entry: Omit<HistoryEntry, 'id' | 'createdAt'>
): HistoryEntry[] {
  const newEntry: HistoryEntry = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  const updated = [newEntry, ...current].slice(0, MAX_HISTORY_ENTRIES);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
  return updated;
}

export function clearHistoryStorage(): void {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // Ignore
  }
}

export function computeHistoryStats(history: HistoryEntry[]): {
  totalCompressed: number;
  totalSavedBytes: number;
  totalOriginalBytes: number;
} {
  let totalSavedBytes = 0;
  let totalOriginalBytes = 0;
  for (const item of history) {
    if (item.savedBytes > 0) {
      totalSavedBytes += item.savedBytes;
    }
    totalOriginalBytes += item.originalSize;
  }
  return {
    totalCompressed: history.length,
    totalSavedBytes,
    totalOriginalBytes,
  };
}
