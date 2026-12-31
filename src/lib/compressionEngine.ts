import JSZip from 'jszip';
import type {
  CompressionResult,
  CompressionSettings,
  DetectedImageInfo,
  EncoderSupport,
  OutputFormat,
} from '../types';
import {
  buildOutputFilename,
  formatBytes,
  getExtensionForFormat,
  getMimeTypeForFormat,
  targetToBytes,
} from './formatters';

// Probe actual browser encoder support once and cache result
let cachedSupport: EncoderSupport | null = null;

export async function probeEncoderSupport(): Promise<EncoderSupport> {
  if (cachedSupport) return cachedSupport;

  const testCanvas = document.createElement('canvas');
  testCanvas.width = 4;
  testCanvas.height = 4;
  const ctx = testCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#0d9488';
    ctx.fillRect(0, 0, 4, 4);
  }

  const checkMime = (mime: string): Promise<boolean> =>
    new Promise((resolve) => {
      try {
        testCanvas.toBlob(
          (blob) => resolve(Boolean(blob && blob.type === mime)),
          mime,
          0.8
        );
      } catch {
        resolve(false);
      }
    });

  const [webp, jpeg, png, avif] = await Promise.all([
    checkMime('image/webp'),
    checkMime('image/jpeg'),
    checkMime('image/png'),
    checkMime('image/avif'),
  ]);

  cachedSupport = { webp, jpeg, png, avif };
  return cachedSupport;
}

// Detect true image format using file header magic bytes (not file extension)
export function detectFormatFromBytes(bytes: Uint8Array): {
  format: string;
  mimeType: string;
} {
  if (bytes.length < 4) {
    return { format: 'Unknown', mimeType: 'application/octet-stream' };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { format: 'JPEG', mimeType: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { format: 'PNG', mimeType: 'image/png' };
  }

  // GIF: GIF87a or GIF89a
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { format: 'GIF', mimeType: 'image/gif' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { format: 'WebP', mimeType: 'image/webp' };
  }

  // BMP: BM
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return { format: 'BMP', mimeType: 'image/bmp' };
  }

  // TIFF: II*\0 or MM\0*
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
  ) {
    return { format: 'TIFF', mimeType: 'image/tiff' };
  }

  // ISO BMFF (HEIC / HEIF / AVIF): ....ftyp<brand>
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (brand === 'avif' || brand === 'avis') {
      return { format: 'AVIF', mimeType: 'image/avif' };
    }
    if (
      brand === 'heic' ||
      brand === 'heix' ||
      brand === 'hevc' ||
      brand === 'hevx' ||
      brand === 'heim' ||
      brand === 'heis' ||
      brand === 'hevm' ||
      brand === 'hevs'
    ) {
      return { format: 'HEIC', mimeType: 'image/heic' };
    }
    if (brand === 'mif1' || brand === 'msf1') {
      // Check compatible brands for avif vs heif
      const textSlice = String.fromCharCode(...bytes.slice(8, Math.min(bytes.length, 64))).toLowerCase();
      if (textSlice.includes('avif')) return { format: 'AVIF', mimeType: 'image/avif' };
      return { format: 'HEIF', mimeType: 'image/heif' };
    }
  }

  // SVG check (text prefix)
  if (bytes.length >= 5) {
    const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 128)).trimStart().toLowerCase();
    if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
      return { format: 'SVG', mimeType: 'image/svg+xml' };
    }
  }

  return { format: 'Unknown', mimeType: 'application/octet-stream' };
}

// Detect animated GIF (multiple graphic frames)
function isAnimatedGif(bytes: Uint8Array): boolean {
  if (bytes.length < 14) return false;
  if (bytes[0] !== 0x47 || bytes[1] !== 0x49 || bytes[2] !== 0x46) return false;

  // Packed byte for Global Color Table
  const packed = bytes[10];
  let pos = 13;
  if (packed & 0x80) {
    const gctSize = 3 * Math.pow(2, (packed & 0x07) + 1);
    pos += gctSize;
  }

  let frameCount = 0;
  const maxScan = Math.min(bytes.length, 512 * 1024);

  while (pos < maxScan) {
    const introducer = bytes[pos++];
    if (introducer === 0x3b) break; // Trailer

    if (introducer === 0x2c) {
      // Image Descriptor
      frameCount++;
      if (frameCount >= 2) return true;
      if (pos + 9 > maxScan) break;
      const imgPacked = bytes[pos + 8];
      pos += 9;
      if (imgPacked & 0x80) {
        pos += 3 * Math.pow(2, (imgPacked & 0x07) + 1);
      }
      if (pos >= maxScan) break;
      pos++; // LZW min code size
      // Skip sub-blocks
      while (pos < maxScan) {
        const blockLen = bytes[pos++];
        if (blockLen === 0) break;
        pos += blockLen;
      }
    } else if (introducer === 0x21) {
      // Extension block
      if (pos >= maxScan) break;
      pos++; // label
      while (pos < maxScan) {
        const blockLen = bytes[pos++];
        if (blockLen === 0) break;
        pos += blockLen;
      }
    } else {
      break;
    }
  }
  return false;
}

// Detect animated WebP via VP8X animation flag (bit 1) or ANIM chunk
function isAnimatedWebP(bytes: Uint8Array): boolean {
  if (bytes.length < 30) return false;
  let pos = 12;
  const limit = Math.min(bytes.length, 256);
  while (pos + 8 <= limit) {
    const chunkId = String.fromCharCode(
      bytes[pos],
      bytes[pos + 1],
      bytes[pos + 2],
      bytes[pos + 3]
    );
    const chunkSize =
      bytes[pos + 4] |
      (bytes[pos + 5] << 8) |
      (bytes[pos + 6] << 16) |
      (bytes[pos + 7] << 24);
    if (chunkId === 'VP8X' && pos + 9 <= bytes.length) {
      const flags = bytes[pos + 8];
      if (flags & 0x02) return true;
    }
    if (chunkId === 'ANIM') return true;
    pos += 8 + chunkSize + (chunkSize & 1);
  }
  return false;
}

// Parse JPEG APP1 EXIF segment for orientation, GPS tag presence, and raw segment bytes
function parseJpegExif(bytes: Uint8Array): {
  hasExif: boolean;
  hasGpsExif: boolean;
  orientation: number | null;
  rawSegment: Uint8Array | null;
} {
  const empty = { hasExif: false, hasGpsExif: false, orientation: null, rawSegment: null };
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return empty;

  let offset = 2;
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (segLen < 2 || offset + 2 + segLen > bytes.length) break;

    if (marker === 0xe1 && segLen >= 8) {
      // Check "Exif\0\0"
      if (
        bytes[offset + 4] === 0x45 &&
        bytes[offset + 5] === 0x78 &&
        bytes[offset + 6] === 0x69 &&
        bytes[offset + 7] === 0x66 &&
        bytes[offset + 8] === 0x00 &&
        bytes[offset + 9] === 0x00
      ) {
        const tiffStart = offset + 10;
        const tiffEnd = offset + 2 + segLen;
        const rawSegment = bytes.slice(offset, offset + 2 + segLen);
        let orientation: number | null = null;
        let hasGpsExif = false;

        if (tiffStart + 8 <= tiffEnd) {
          const isLittle =
            bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49;
          const readU16 = (pos: number) =>
            isLittle
              ? bytes[pos] | (bytes[pos + 1] << 8)
              : (bytes[pos] << 8) | bytes[pos + 1];
          const readU32 = (pos: number) =>
            isLittle
              ? (bytes[pos] |
                  (bytes[pos + 1] << 8) |
                  (bytes[pos + 2] << 16) |
                  (bytes[pos + 3] << 24)) >>> 0
              : ((bytes[pos] << 24) |
                  (bytes[pos + 1] << 16) |
                  (bytes[pos + 2] << 8) |
                  bytes[pos + 3]) >>> 0;

          const ifdOffset = readU32(tiffStart + 4);
          const ifdPos = tiffStart + ifdOffset;
          if (ifdPos + 2 <= tiffEnd) {
            const count = readU16(ifdPos);
            for (let i = 0; i < count; i++) {
              const entry = ifdPos + 2 + i * 12;
              if (entry + 12 > tiffEnd) break;
              const tag = readU16(entry);
              if (tag === 0x0112) {
                orientation = readU16(entry + 8);
              }
              if (tag === 0x8825) {
                hasGpsExif = true;
              }
            }
          }
        }
        return { hasExif: true, hasGpsExif, orientation, rawSegment };
      }
    }
    offset += 2 + segLen;
  }
  return empty;
}

// Re-insert raw APP1 EXIF segment (with Orientation reset to 1 because canvas pixels are already rotated)
async function insertExifIntoJpeg(jpegBlob: Blob, rawExifSegment: Uint8Array): Promise<Blob> {
  const buf = new Uint8Array(await jpegBlob.arrayBuffer());
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return jpegBlob;

  // Clone segment and neutralize Orientation tag to 1 so viewer doesn't rotate twice
  const seg = rawExifSegment.slice();
  if (seg.length > 18) {
    const tiffStart = 10;
    const isLittle = seg[tiffStart] === 0x49 && seg[tiffStart + 1] === 0x49;
    const readU16 = (pos: number) =>
      isLittle ? seg[pos] | (seg[pos + 1] << 8) : (seg[pos] << 8) | seg[pos + 1];
    const readU32 = (pos: number) =>
      isLittle
        ? (seg[pos] | (seg[pos + 1] << 8) | (seg[pos + 2] << 16) | (seg[pos + 3] << 24)) >>> 0
        : ((seg[pos] << 24) | (seg[pos + 1] << 16) | (seg[pos + 2] << 8) | seg[pos + 3]) >>> 0;
    const ifdPos = tiffStart + readU32(tiffStart + 4);
    if (ifdPos + 2 <= seg.length) {
      const count = readU16(ifdPos);
      for (let i = 0; i < count; i++) {
        const entry = ifdPos + 2 + i * 12;
        if (entry + 12 > seg.length) break;
        if (readU16(entry) === 0x0112) {
          if (isLittle) {
            seg[entry + 8] = 1;
            seg[entry + 9] = 0;
          } else {
            seg[entry + 8] = 0;
            seg[entry + 9] = 1;
          }
          break;
        }
      }
    }
  }

  // Insert right after SOI (FF D8), keeping JFIF/other APP0 if present
  let insertAt = 2;
  if (buf[2] === 0xff && buf[3] === 0xe0 && buf.length > 6) {
    const app0Len = (buf[4] << 8) | buf[5];
    if (2 + 2 + app0Len <= buf.length) {
      insertAt = 2 + 2 + app0Len;
    }
  }

  const out = new Uint8Array(buf.length + seg.length);
  out.set(buf.slice(0, insertAt), 0);
  out.set(seg, insertAt);
  out.set(buf.slice(insertAt), insertAt + seg.length);
  return new Blob([out], { type: 'image/jpeg' });
}

// Fast decode using createImageBitmap (respects EXIF orientation) with <img> fallback
async function decodeImageBitmap(file: File): Promise<{ bitmap: ImageBitmap | HTMLImageElement; width: number; height: number; isBitmap: boolean }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      return {
        bitmap,
        width: bitmap.width,
        height: bitmap.height,
        isBitmap: true,
      };
    } catch {
      // Fallback to HTMLImageElement
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Browser could not decode this image format.'));
      el.src = url;
    });
    return {
      bitmap: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      isBitmap: false,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Fast alpha/transparency probe on a downsampled canvas
function detectTransparency(
  source: ImageBitmap | HTMLImageElement,
  width: number,
  height: number,
  format: string
): boolean {
  if (format === 'JPEG' || format === 'BMP') return false;
  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(source, 0, 0, w, h);
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 252) return true;
    }
  } catch {
    return false;
  }
  return false;
}

export async function inspectImageFile(file: File): Promise<DetectedImageInfo> {
  if (file.size === 0) {
    throw new Error('This file is empty and cannot be compressed.');
  }

  const headSlice = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const detected = detectFormatFromBytes(headSlice);

  // Read extra header bytes for animation / EXIF detection without holding full multi-MB images needlessly
  let isAnimated = false;
  let hasExif = false;
  let hasGpsExif = false;
  let exifOrientation: number | null = null;
  let originalExifSegment: Uint8Array | null = null;

  if (detected.format === 'GIF') {
    const gifBytes = new Uint8Array(await file.slice(0, 512 * 1024).arrayBuffer());
    isAnimated = isAnimatedGif(gifBytes);
  } else if (detected.format === 'WebP') {
    const webpHead = new Uint8Array(await file.slice(0, 256).arrayBuffer());
    isAnimated = isAnimatedWebP(webpHead);
  } else if (detected.format === 'JPEG') {
    const jpegHead = new Uint8Array(await file.slice(0, 128 * 1024).arrayBuffer());
    const exif = parseJpegExif(jpegHead);
    hasExif = exif.hasExif;
    hasGpsExif = exif.hasGpsExif;
    exifOrientation = exif.orientation;
    originalExifSegment = exif.rawSegment;
  }

  let decoded;
  try {
    decoded = await decodeImageBitmap(file);
  } catch {
    const hint =
      detected.format === 'HEIC' || detected.format === 'HEIF' || detected.format === 'TIFF'
        ? `${detected.format} decoding is not supported by this browser. Try JPEG, PNG, WebP, or AVIF.`
        : detected.format === 'Unknown'
        ? 'Unsupported or corrupted image file.'
        : `Could not decode ${detected.format} file. It may be corrupted or unsupported on this device.`;
    throw new Error(hint);
  }

  const hasTransparency = detectTransparency(
    decoded.bitmap,
    decoded.width,
    decoded.height,
    detected.format
  );

  if (decoded.isBitmap) {
    (decoded.bitmap as ImageBitmap).close();
  }

  const objectUrl = URL.createObjectURL(file);

  return {
    file,
    objectUrl,
    filename: file.name,
    detectedFormat: detected.format,
    mimeType: detected.mimeType,
    width: decoded.width,
    height: decoded.height,
    sizeBytes: file.size,
    isAnimated,
    hasTransparency,
    hasGpsExif,
    hasExif,
    exifOrientation,
    originalExifSegment,
  };
}

// Create a small thumbnail data/object URL for batch items without keeping full-res bitmaps in memory
export async function createThumbnailUrl(file: File, maxSize = 144): Promise<string> {
  const decoded = await decodeImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(decoded.width, decoded.height));
  const w = Math.max(1, Math.round(decoded.width * scale));
  const h = Math.max(1, Math.round(decoded.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(decoded.bitmap, 0, 0, w, h);
  }
  if (decoded.isBitmap) {
    (decoded.bitmap as ImageBitmap).close();
  }
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', 0.72)
  );
  if (blob) return URL.createObjectURL(blob);
  return URL.createObjectURL(file);
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality?: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) reject(new Error(`Encoding failed for ${mimeType}.`));
          else resolve(blob);
        },
        mimeType,
        quality
      );
    } catch (err) {
      reject(err instanceof Error ? err : new Error('Encoding error.'));
    }
  });
}

function computeTargetDimensions(
  info: Pick<DetectedImageInfo, 'width' | 'height'>,
  settings: CompressionSettings
): { width: number; height: number } {
  if (settings.keepOriginalResolution) {
    return { width: info.width, height: info.height };
  }
  const reqW = settings.customWidth && settings.customWidth > 0 ? Math.round(settings.customWidth) : null;
  const reqH = settings.customHeight && settings.customHeight > 0 ? Math.round(settings.customHeight) : null;

  if (!reqW && !reqH) {
    return { width: info.width, height: info.height };
  }

  const ratio = info.width / info.height;
  if (settings.maintainAspectRatio) {
    if (reqW && !reqH) {
      return { width: reqW, height: Math.max(1, Math.round(reqW / ratio)) };
    }
    if (!reqW && reqH) {
      return { width: Math.max(1, Math.round(reqH * ratio)), height: reqH };
    }
    if (reqW && reqH) {
      const fitScale = Math.min(reqW / info.width, reqH / info.height);
      return {
        width: Math.max(1, Math.round(info.width * fitScale)),
        height: Math.max(1, Math.round(info.height * fitScale)),
      };
    }
  }

  return {
    width: reqW ?? info.width,
    height: reqH ?? info.height,
  };
}

// Compute fast Mean Squared Error between original sample pixels and compressed sample pixels
async function estimatePsnrDb(
  originalPixels: Uint8ClampedArray,
  candidateBlob: Blob,
  sampleW: number,
  sampleH: number
): Promise<number> {
  const url = URL.createObjectURL(candidateBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('PSNR probe failed'));
      el.src = url;
    });
    const c = document.createElement('canvas');
    c.width = sampleW;
    c.height = sampleH;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return 0;
    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
    let mse = 0;
    const len = originalPixels.length;
    for (let i = 0; i < len; i += 4) {
      const dr = originalPixels[i] - data[i];
      const dg = originalPixels[i + 1] - data[i + 1];
      const db = originalPixels[i + 2] - data[i + 2];
      mse += dr * dr + dg * dg + db * db;
    }
    const pixels = (len / 4) * 3;
    mse = mse / pixels;
    if (mse <= 0.0001) return 60;
    return 10 * Math.log10((255 * 255) / mse);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function compressImage(
  info: DetectedImageInfo,
  settings: CompressionSettings,
  options?: {
    signal?: AbortSignal;
    onProgress?: (pct: number) => void;
  }
): Promise<CompressionResult> {
  const start = performance.now();
  const warnings: string[] = [];
  const notes: string[] = [];
  const signal = options?.signal;
  const onProgress = options?.onProgress;

  const checkAbort = () => {
    if (signal?.aborted) {
      throw new DOMException('Compression cancelled.', 'AbortError');
    }
  };

  onProgress?.(10);
  checkAbort();

  const support = await probeEncoderSupport();
  let effectiveFormat: OutputFormat = settings.outputFormat;

  if (effectiveFormat === 'avif' && !support.avif) {
    effectiveFormat = support.webp ? 'webp' : 'jpeg';
    warnings.push('AVIF encoding is unavailable in this browser; switched to ' + effectiveFormat.toUpperCase() + '.');
  } else if (effectiveFormat === 'webp' && !support.webp) {
    effectiveFormat = 'jpeg';
    warnings.push('WebP encoding is unavailable in this browser; switched to JPEG.');
  }

  // Exact lossless mode: browser canvas WebP encoding is not guaranteed lossless across engines.
  // Use PNG when exact pixel preservation is requested so we never falsely claim lossless on lossy bytes.
  const requestLossless = settings.mode === 'lossless' || settings.lossless;
  let isExactLossless = false;
  if (requestLossless) {
    if (effectiveFormat !== 'png') {
      notes.push(
        `Switched to PNG for exact lossless pixel preservation (${effectiveFormat.toUpperCase()} canvas export in browsers may apply lossy encoding).`
      );
      effectiveFormat = 'png';
    }
    isExactLossless = true;
  }

  if (info.isAnimated) {
    warnings.push(
      `This ${info.detectedFormat} contains animation frames. Local browser export encodes a static first frame only.`
    );
  }

  const decoded = await decodeImageBitmap(info.file);
  checkAbort();
  onProgress?.(25);

  const dims = computeTargetDimensions(info, settings);
  const canvas = document.createElement('canvas');
  canvas.width = dims.width;
  canvas.height = dims.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    if (decoded.isBitmap) (decoded.bitmap as ImageBitmap).close();
    throw new Error('Could not initialize image canvas.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // Composite matte background if exporting transparent image to JPEG
  if (effectiveFormat === 'jpeg') {
    ctx.fillStyle = settings.jpegBackgroundColor || '#FFFFFF';
    ctx.fillRect(0, 0, dims.width, dims.height);
    if (info.hasTransparency) {
      notes.push(`Transparent areas filled with ${settings.jpegBackgroundColor.toUpperCase()} for JPEG output.`);
    }
  }

  ctx.drawImage(decoded.bitmap, 0, 0, dims.width, dims.height);
  if (decoded.isBitmap) {
    (decoded.bitmap as ImageBitmap).close();
  }

  checkAbort();
  onProgress?.(40);

  const mimeType = getMimeTypeForFormat(effectiveFormat);
  let finalBlob: Blob;
  let qualityUsed: number | null = null;
  let targetMet: boolean | null = null;
  let targetBytes: number | null = null;

  if (effectiveFormat === 'png') {
    finalBlob = await encodeCanvas(canvas, 'image/png');
    isExactLossless = true;
    qualityUsed = null;
    if (settings.mode === 'target-size') {
      targetBytes = targetToBytes(settings.targetSizeValue, settings.targetSizeUnit);
      targetMet = finalBlob.size <= targetBytes;
      if (!targetMet) {
        warnings.push(
          `Lossless PNG is ${formatBytes(finalBlob.size)}, above the ${formatBytes(targetBytes)} target. Try WebP or JPEG, or enable resizing.`
        );
      }
    }
    onProgress?.(85);
  } else if (settings.mode === 'smart') {
    // Evaluate multiple quality steps with a downsampled PSNR perceptual guard
    const sampleMax = 200;
    const sScale = Math.min(1, sampleMax / Math.max(dims.width, dims.height));
    const sw = Math.max(1, Math.round(dims.width * sScale));
    const sh = Math.max(1, Math.round(dims.height * sScale));
    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = sw;
    sampleCanvas.height = sh;
    const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    let origPixels: Uint8ClampedArray | null = null;
    if (sCtx) {
      sCtx.drawImage(canvas, 0, 0, sw, sh);
      origPixels = sCtx.getImageData(0, 0, sw, sh).data;
    }

    const candidates = [88, 78, 68, 58];
    let bestBlob: Blob | null = null;
    let bestQ = 78;
    let bestScore = -Infinity;

    for (let i = 0; i < candidates.length; i++) {
      checkAbort();
      const q = candidates[i];
      const blob = await encodeCanvas(canvas, mimeType, q / 100);
      let psnr = 38;
      if (origPixels) {
        psnr = await estimatePsnrDb(origPixels, blob, sw, sh);
      }
      // Prefer strong byte savings while keeping perceptual fidelity high (PSNR >= 33 dB favored)
      const savingsRatio = 1 - blob.size / Math.max(1, info.sizeBytes);
      const fidelityPenalty = psnr < 33 ? (33 - psnr) * 0.25 : 0;
      const score = savingsRatio * 1.15 + Math.min(psnr, 44) / 80 - fidelityPenalty;

      if (bestBlob === null || score > bestScore) {
        bestBlob = blob;
        bestQ = q;
        bestScore = score;
      }
      onProgress?.(40 + Math.round(((i + 1) / candidates.length) * 45));
    }

    finalBlob = bestBlob!;
    qualityUsed = bestQ;
    notes.push(`Smart mode evaluated 4 quality levels and selected Q${bestQ}.`);
  } else if (settings.mode === 'target-size') {
    targetBytes = targetToBytes(settings.targetSizeValue, settings.targetSizeUnit);
    let low = 1;
    let high = 98;
    let bestFitBlob: Blob | null = null;
    let bestFitQ = 0;
    let smallestBlob: Blob | null = null;
    let smallestQ = 1;

    // Check quality 98 first so we don't needlessly binary-search if already small enough
    const qMaxBlob = await encodeCanvas(canvas, mimeType, 0.98);
    smallestBlob = qMaxBlob;
    smallestQ = 98;
    if (qMaxBlob.size <= targetBytes) {
      bestFitBlob = qMaxBlob;
      bestFitQ = 98;
    } else {
      for (let iter = 0; iter < 8; iter++) {
        checkAbort();
        if (low > high) break;
        const mid = Math.floor((low + high) / 2);
        const blob = await encodeCanvas(canvas, mimeType, mid / 100);
        if (!smallestBlob || blob.size < smallestBlob.size) {
          smallestBlob = blob;
          smallestQ = mid;
        }
        if (blob.size <= targetBytes) {
          bestFitBlob = blob;
          bestFitQ = mid;
          low = mid + 1; // try higher quality
        } else {
          high = mid - 1;
        }
        onProgress?.(40 + Math.round(((iter + 1) / 8) * 45));
      }
    }

    if (bestFitBlob) {
      finalBlob = bestFitBlob;
      qualityUsed = bestFitQ;
      targetMet = true;
      notes.push(`Matched target using highest fitting quality (Q${bestFitQ}).`);
    } else {
      finalBlob = smallestBlob!;
      qualityUsed = smallestQ;
      targetMet = false;
      warnings.push(
        `Could not reach ${formatBytes(targetBytes)} at ${dims.width} × ${dims.height}. Smallest achieved is ${formatBytes(finalBlob.size)} (Q${smallestQ}). Enable resizing to shrink further.`
      );
    }
  } else {
    let q = settings.quality;
    switch (settings.mode) {
      case 'max-quality':
        q = 95;
        break;
      case 'max-compression':
        q = effectiveFormat === 'webp' ? 46 : 42;
        break;
      case 'convert-only':
        q = 92;
        break;
      case 'custom':
        q = Math.min(100, Math.max(1, Math.round(settings.quality)));
        break;
    }
    qualityUsed = q;
    finalBlob = await encodeCanvas(canvas, mimeType, q / 100);
    onProgress?.(85);
  }

  checkAbort();

  // Preserve original JPEG EXIF segment when user explicitly opts out of stripping metadata
  let metadataPreserved = false;
  if (!settings.removeGpsMetadata && info.originalExifSegment) {
    if (effectiveFormat === 'jpeg' && info.detectedFormat === 'JPEG') {
      finalBlob = await insertExifIntoJpeg(finalBlob, info.originalExifSegment);
      metadataPreserved = true;
      notes.push('Original EXIF metadata preserved.');
    } else {
      notes.push('EXIF metadata preservation is only available for JPEG → JPEG exports in the browser.');
    }
  } else if (info.hasGpsExif && settings.removeGpsMetadata) {
    notes.push('GPS location metadata removed from output.');
  }

  const largerThanOriginal = finalBlob.size > info.sizeBytes;
  if (largerThanOriginal) {
    warnings.push(
      `Output (${formatBytes(finalBlob.size)}) is larger than the original (${formatBytes(info.sizeBytes)}). Try lowering quality or switching to WebP.`
    );
  }

  onProgress?.(100);

  return {
    blob: finalBlob,
    objectUrl: URL.createObjectURL(finalBlob),
    sizeBytes: finalBlob.size,
    width: dims.width,
    height: dims.height,
    actualFormat: effectiveFormat,
    actualMimeType: finalBlob.type || mimeType,
    extension: getExtensionForFormat(effectiveFormat),
    qualityUsed,
    isExactLossless,
    largerThanOriginal,
    targetMet,
    targetBytes,
    warnings,
    notes,
    metadataPreserved,
    durationMs: Math.round(performance.now() - start),
    filename: buildOutputFilename(info.filename, effectiveFormat),
  };
}

// Download a single blob cleanly
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// Share a file via Web Share API when supported (Android share sheet: WhatsApp, Telegram, email, etc.)
export async function shareCompressedFile(blob: Blob, filename: string): Promise<'shared' | 'unsupported' | 'cancelled'> {
  if (typeof navigator === 'undefined' || !navigator.share) {
    return 'unsupported';
  }
  const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare && !navigator.canShare({ files: [file] })) {
    return 'unsupported';
  }
  try {
    await navigator.share({
      files: [file],
      title: filename,
    });
    return 'shared';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

// Save directly to a user-selected folder using File System Access API (where supported)
export async function saveToSelectedFolder(
  items: Array<{ blob: Blob; filename: string }>
): Promise<'saved' | 'unsupported' | 'cancelled'> {
  const win = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: string }) => Promise<{
      getFileHandle: (name: string, opts?: { create?: boolean }) => Promise<{
        createWritable: () => Promise<{
          write: (data: Blob) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }>;
    }>;
  };
  if (typeof win.showDirectoryPicker !== 'function') {
    return 'unsupported';
  }
  try {
    const dirHandle = await win.showDirectoryPicker({ mode: 'readwrite' });
    const usedNames = new Map<string, number>();
    for (const item of items) {
      const uniqueName = makeUniqueFilename(item.filename, usedNames);
      const fileHandle = await dirHandle.getFileHandle(uniqueName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(item.blob);
      await writable.close();
    }
    return 'saved';
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return 'cancelled';
    }
    return 'unsupported';
  }
}

function makeUniqueFilename(name: string, tracker: Map<string, number>): string {
  const count = tracker.get(name) ?? 0;
  tracker.set(name, count + 1);
  if (count === 0) return name;
  const dot = name.lastIndexOf('.');
  if (dot > 0) {
    return `${name.slice(0, dot)}_${count + 1}${name.slice(dot)}`;
  }
  return `${name}_${count + 1}`;
}

// Export multiple compressed results as a real ZIP archive
export async function buildZipArchive(
  items: Array<{ blob: Blob; filename: string }>,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const zip = new JSZip();
  const usedNames = new Map<string, number>();
  for (const item of items) {
    const unique = makeUniqueFilename(item.filename, usedNames);
    zip.file(unique, item.blob);
  }
  return zip.generateAsync(
    { type: 'blob', compression: 'STORE' }, // images are already compressed
    (meta) => onProgress?.(Math.round(meta.percent))
  );
}

export const PGBUDDY_MAX_BYTES = 3_145_728; // 3 MB strict limit

/**
 * Automatic WebP photograph compression pipeline for PGBuddy integration.
 * Reuses inspectImageFile + compressImage, preserves facial clarity and orientation,
 * strips EXIF/GPS metadata, reduces resolution only when needed to stay <= 3 MB,
 * and strictly verifies the final Blob size and image/webp MIME type.
 */
export async function compressPhotoForPGBuddy(
  file: File,
  options?: { signal?: AbortSignal; maxBytes?: number }
): Promise<{
  info: { width: number; height: number; sizeBytes: number; filename: string };
  result: CompressionResult;
}> {
  const signal = options?.signal;
  const maxBytes = options?.maxBytes ?? PGBUDDY_MAX_BYTES;
  const checkAbort = () => {
    if (signal?.aborted) {
      throw new DOMException('Compression cancelled.', 'AbortError');
    }
  };

  checkAbort();
  const support = await probeEncoderSupport();
  if (!support.webp) {
    throw new Error('This browser cannot encode WebP images. Please use a modern browser.');
  }

  const info = await inspectImageFile(file);
  const originalMeta = {
    width: info.width,
    height: info.height,
    sizeBytes: info.sizeBytes,
    filename: info.filename,
  };

  const baseSettings: CompressionSettings = {
    outputFormat: 'webp',
    mode: 'smart',
    quality: 84,
    lossless: false,
    keepOriginalResolution: true,
    customWidth: null,
    customHeight: null,
    maintainAspectRatio: true,
    targetSizeValue: maxBytes / 1024,
    targetSizeUnit: 'KB',
    jpegBackgroundColor: '#FFFFFF',
    removeGpsMetadata: true,
  };

  const verifyWebP = (res: CompressionResult): boolean =>
    res.blob.type === 'image/webp' && res.blob.size > 0 && res.blob.size <= maxBytes;

  try {
    checkAbort();
    // Pass 1: Original resolution, Smart quality (evaluates Q88/Q78/Q68/Q58 with PSNR guard)
    const smartRes = await compressImage(info, baseSettings, { signal });
    if (verifyWebP(smartRes)) {
      return { info: originalMeta, result: smartRes };
    }
    URL.revokeObjectURL(smartRes.objectUrl);

    checkAbort();
    // Pass 2: Original resolution, adaptive target-size search keeping acceptable facial clarity (Q >= 50)
    const targetRes = await compressImage(
      info,
      {
        ...baseSettings,
        mode: 'target-size',
        targetSizeValue: maxBytes / 1024,
        targetSizeUnit: 'KB',
      },
      { signal }
    );
    if (verifyWebP(targetRes) && (targetRes.qualityUsed === null || targetRes.qualityUsed >= 50)) {
      return { info: originalMeta, result: targetRes };
    }
    URL.revokeObjectURL(targetRes.objectUrl);

    // Pass 3: Proportionally reduce resolution only as needed to meet the 3 MB limit cleanly
    let scale = 0.85;
    for (let attempt = 0; attempt < 8; attempt++) {
      checkAbort();
      const targetW = Math.max(1, Math.round(info.width * scale));
      const targetH = Math.max(1, Math.round(info.height * scale));
      if (Math.max(targetW, targetH) < 320 && attempt > 0) {
        break;
      }

      const scaledRes = await compressImage(
        info,
        {
          ...baseSettings,
          mode: 'custom',
          quality: 80,
          keepOriginalResolution: false,
          customWidth: targetW,
          customHeight: targetH,
          maintainAspectRatio: true,
        },
        { signal }
      );
      if (verifyWebP(scaledRes)) {
        return { info: originalMeta, result: scaledRes };
      }
      URL.revokeObjectURL(scaledRes.objectUrl);

      const scaledTargetRes = await compressImage(
        info,
        {
          ...baseSettings,
          mode: 'target-size',
          keepOriginalResolution: false,
          customWidth: targetW,
          customHeight: targetH,
          maintainAspectRatio: true,
          targetSizeValue: maxBytes / 1024,
          targetSizeUnit: 'KB',
        },
        { signal }
      );
      if (verifyWebP(scaledTargetRes)) {
        return { info: originalMeta, result: scaledTargetRes };
      }
      URL.revokeObjectURL(scaledTargetRes.objectUrl);

      scale *= 0.82;
    }

    throw new Error(`Could not optimize this photograph under the ${Math.round(maxBytes / 1024 / 1024)} MB WebP limit.`);
  } finally {
    // Always release the temporary original object URL immediately
    URL.revokeObjectURL(info.objectUrl);
  }
}

