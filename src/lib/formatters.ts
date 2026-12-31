import type { CompressionMode, OutputFormat } from '../types';

export function formatBytes(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  if (bytes < k) return `${Math.round(bytes)} B`;
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), units.length - 1);
  const value = bytes / Math.pow(k, i);
  const precision = value >= 100 || i === 0 ? 0 : decimals;
  return `${value.toFixed(precision)} ${units[i]}`;
}

export function formatReductionPercent(original: number, compressed: number): string {
  if (original <= 0) return '0%';
  const diff = original - compressed;
  const pct = (diff / original) * 100;
  if (Math.abs(pct) < 0.05) return '0%';
  if (pct > 0) return `-${pct.toFixed(pct >= 10 ? 0 : 1)}%`;
  return `+${Math.abs(pct).toFixed(Math.abs(pct) >= 10 ? 0 : 1)}%`;
}

export function formatDimensions(width: number, height: number): string {
  if (!width || !height) return '—';
  return `${width} × ${height}`;
}

export function formatDateShort(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24 && d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  } catch {
    return iso;
  }
}

export function getExtensionForFormat(format: OutputFormat): string {
  switch (format) {
    case 'webp':
      return 'webp';
    case 'jpeg':
      return 'jpg';
    case 'png':
      return 'png';
    case 'avif':
      return 'avif';
  }
}

export function getMimeTypeForFormat(format: OutputFormat): string {
  switch (format) {
    case 'webp':
      return 'image/webp';
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'avif':
      return 'image/avif';
  }
}

export function buildOutputFilename(originalName: string, format: OutputFormat): string {
  const ext = getExtensionForFormat(format);
  const trimmed = originalName.trim() || 'image';
  const lastDot = trimmed.lastIndexOf('.');
  const base = lastDot > 0 ? trimmed.slice(0, lastDot) : trimmed;
  const cleanBase = base.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 120);
  return `${cleanBase || 'image'}.${ext}`;
}

export function getModeLabel(mode: CompressionMode): string {
  switch (mode) {
    case 'smart':
      return 'Smart';
    case 'lossless':
      return 'Lossless';
    case 'max-quality':
      return 'Max Quality';
    case 'max-compression':
      return 'Max Compression';
    case 'custom':
      return 'Custom';
    case 'target-size':
      return 'Target Size';
    case 'convert-only':
      return 'Convert Only';
  }
}

export function targetToBytes(value: number, unit: 'KB' | 'MB'): number {
  const safe = Number.isFinite(value) && value > 0 ? value : 100;
  return unit === 'MB' ? Math.round(safe * 1024 * 1024) : Math.round(safe * 1024);
}
