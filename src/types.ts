export type OutputFormat = 'webp' | 'jpeg' | 'png' | 'avif';

export type CompressionMode =
  | 'smart'
  | 'lossless'
  | 'max-quality'
  | 'max-compression'
  | 'custom'
  | 'target-size'
  | 'convert-only';

export type AppTab = 'home' | 'editor' | 'batch' | 'history' | 'settings';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface CompressionSettings {
  outputFormat: OutputFormat;
  mode: CompressionMode;
  quality: number; // 1..100
  lossless: boolean;
  keepOriginalResolution: boolean;
  customWidth: number | null;
  customHeight: number | null;
  maintainAspectRatio: boolean;
  targetSizeValue: number;
  targetSizeUnit: 'KB' | 'MB';
  jpegBackgroundColor: string;
  removeGpsMetadata: boolean;
}

export interface DetectedImageInfo {
  file: File;
  objectUrl: string;
  filename: string;
  detectedFormat: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  isAnimated: boolean;
  hasTransparency: boolean;
  hasGpsExif: boolean;
  hasExif: boolean;
  exifOrientation: number | null;
  originalExifSegment: Uint8Array | null;
}

export interface CompressionResult {
  blob: Blob;
  objectUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  actualFormat: OutputFormat;
  actualMimeType: string;
  extension: string;
  qualityUsed: number | null;
  isExactLossless: boolean;
  largerThanOriginal: boolean;
  targetMet: boolean | null;
  targetBytes: number | null;
  warnings: string[];
  notes: string[];
  metadataPreserved: boolean;
  durationMs: number;
  filename: string;
}

export interface HistoryEntry {
  id: string;
  filename: string;
  originalFormat: string;
  outputFormat: OutputFormat;
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  width: number;
  height: number;
  mode: CompressionMode;
  createdAt: string;
}

export interface AppPreferences {
  theme: ThemePreference;
  defaultOutputFormat: OutputFormat;
  defaultMode: CompressionMode;
  defaultQuality: number;
  removeGpsMetadata: boolean;
  defaultJpegBg: string;
  batchConcurrency: 1 | 2 | 3;
}

export type BatchItemStatus = 'pending' | 'processing' | 'done' | 'error' | 'cancelled';

export interface BatchItem {
  id: string;
  file: File;
  thumbnailUrl: string;
  detectedFormat: string;
  originalSize: number;
  width: number;
  height: number;
  isAnimated: boolean;
  hasTransparency: boolean;
  status: BatchItemStatus;
  progress: number;
  result: CompressionResult | null;
  error: string | null;
}

export interface EncoderSupport {
  webp: boolean;
  jpeg: boolean;
  png: boolean;
  avif: boolean;
}
