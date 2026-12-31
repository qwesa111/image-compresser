export type PGBuddyMode = 'upload' | 'camera';

export interface PGBuddyInitPayload {
  type: 'PGBUDDY_COMPRESSOR_INIT';
  requestId: string;
  mode?: PGBuddyMode;
}

export interface PGBuddyUploadSuccessPayload {
  type: 'PGBUDDY_PHOTO_UPLOAD_SUCCESS';
  requestId: string;
}

export interface PGBuddyUploadErrorPayload {
  type: 'PGBUDDY_PHOTO_UPLOAD_ERROR';
  requestId: string;
  error?: string;
}

export type PGBuddyIncomingMessage =
  | PGBuddyInitPayload
  | PGBuddyUploadSuccessPayload
  | PGBuddyUploadErrorPayload;

export interface PGBuddyPhotoReadyMessage {
  type: 'PGBUDDY_PHOTO_READY';
  requestId: string;
  fileName: string;
  mimeType: 'image/webp';
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
  captureSource: PGBuddyMode;
  blob: Blob;
}

export const PGBUDDY_PRODUCTION_ORIGIN = 'https://pgbuddy.vkishnu141.workers.dev';

// Explicitly configured trusted PGBuddy parent origins (production + local dev)
const DEFAULT_TRUSTED_ORIGINS = [
  PGBUDDY_PRODUCTION_ORIGIN,
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:8787',
  'http://localhost:8788',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:8787',
  'http://127.0.0.1:8788',
];

function buildAllowedOriginsSet(): Set<string> {
  const allowed = new Set<string>(DEFAULT_TRUSTED_ORIGINS);
  const envOrigins = import.meta.env.VITE_PGBUDDY_ALLOWED_ORIGINS as string | undefined;
  if (envOrigins) {
    for (const raw of envOrigins.split(',')) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          allowed.add(parsed.origin);
        }
      } catch {
        // Ignore malformed entries
      }
    }
  }
  return allowed;
}

const TRUSTED_ORIGINS = buildAllowedOriginsSet();

export function isTrustedPGBuddyOrigin(origin: string): boolean {
  if (!origin || origin === 'null') return false;
  return TRUSTED_ORIGINS.has(origin);
}

/**
 * Determine the exact trusted parent origin to use when sending PGBUDDY_COMPRESSOR_READY.
 * Never returns '*' — falls back to the production PGBuddy origin so untrusted frames never receive messages.
 */
export function resolveInitialParentOrigin(): string | null {
  if (typeof window === 'undefined' || window.parent === window) {
    return null;
  }

  if (document.referrer) {
    try {
      const refOrigin = new URL(document.referrer).origin;
      if (isTrustedPGBuddyOrigin(refOrigin)) {
        return refOrigin;
      }
    } catch {
      // Ignore malformed referrer
    }
  }

  // Never use wildcard '*'; target production PGBuddy origin by default when referrer is omitted
  return PGBUDDY_PRODUCTION_ORIGIN;
}

/**
 * Parse integration mode from the current URL query string.
 * Returns 'upload' or 'camera' only when source=pgbuddy is explicitly set.
 */
export function getPGBuddyModeFromUrl(): PGBuddyMode | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const source = params.get('source')?.toLowerCase();
  const mode = params.get('mode')?.toLowerCase();
  if (source !== 'pgbuddy') return null;
  if (mode === 'upload') return 'upload';
  if (mode === 'camera') return 'camera';
  return null;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseIncomingPGBuddyMessage(
  event: MessageEvent,
  expectedOrigin: string | null,
  expectedRequestId: string | null
): PGBuddyIncomingMessage | null {
  // Strictly enforce iframe parent source and trusted origin
  if (typeof window === 'undefined' || window.parent === window) return null;
  if (event.source !== window.parent) return null;
  if (!isTrustedPGBuddyOrigin(event.origin)) return null;
  if (expectedOrigin && event.origin !== expectedOrigin) return null;
  if (!isPlainObject(event.data)) return null;

  const { type } = event.data;

  if (type === 'PGBUDDY_COMPRESSOR_INIT') {
    const requestId = event.data.requestId;
    if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 160) {
      return null;
    }
    const mode =
      event.data.mode === 'upload' || event.data.mode === 'camera'
        ? event.data.mode
        : undefined;
    return {
      type: 'PGBUDDY_COMPRESSOR_INIT',
      requestId: requestId.trim(),
      mode,
    };
  }

  if (type === 'PGBUDDY_PHOTO_UPLOAD_SUCCESS') {
    const requestId = event.data.requestId;
    if (typeof requestId !== 'string' || !requestId.trim()) return null;
    if (!expectedRequestId || requestId !== expectedRequestId) return null;
    return {
      type: 'PGBUDDY_PHOTO_UPLOAD_SUCCESS',
      requestId,
    };
  }

  if (type === 'PGBUDDY_PHOTO_UPLOAD_ERROR') {
    const requestId = event.data.requestId;
    if (typeof requestId !== 'string' || !requestId.trim()) return null;
    if (!expectedRequestId || requestId !== expectedRequestId) return null;
    const error =
      typeof event.data.error === 'string' && event.data.error.trim()
        ? event.data.error.trim().slice(0, 300)
        : undefined;
    return {
      type: 'PGBUDDY_PHOTO_UPLOAD_ERROR',
      requestId,
      error,
    };
  }

  return null;
}

export function postToPGBuddyParent(
  message:
    | { type: 'PGBUDDY_COMPRESSOR_READY'; mode: PGBuddyMode; source: 'pgbuddy' }
    | PGBuddyPhotoReadyMessage
    | { type: 'PGBUDDY_COMPRESSOR_CANCEL'; requestId: string | null; mode: PGBuddyMode; source: 'pgbuddy' },
  targetOrigin: string | null
): boolean {
  if (typeof window === 'undefined' || window.parent === window) return false;
  if (!targetOrigin || !isTrustedPGBuddyOrigin(targetOrigin)) return false;
  window.parent.postMessage(message, targetOrigin);
  return true;
}
