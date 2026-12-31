import { Lock, Unlock } from 'lucide-react';
import type { CompressionMode, CompressionSettings, EncoderSupport, OutputFormat } from '../types';

interface SettingsControlsProps {
  settings: CompressionSettings;
  onChange: (next: CompressionSettings) => void;
  encoderSupport: EncoderSupport;
  naturalWidth?: number;
  naturalHeight?: number;
  showTransparencyBg?: boolean;
  compact?: boolean;
}

const MODES: Array<{ id: CompressionMode; label: string; desc: string }> = [
  { id: 'smart', label: 'Smart', desc: 'Balanced quality & size' },
  { id: 'target-size', label: 'Target Size', desc: 'Fit under KB/MB limit' },
  { id: 'custom', label: 'Custom', desc: 'Manual quality slider' },
  { id: 'lossless', label: 'Lossless', desc: 'Exact pixel values' },
  { id: 'max-quality', label: 'Max Quality', desc: 'Minimal compression' },
  { id: 'max-compression', label: 'Max Shrink', desc: 'Smallest file size' },
  { id: 'convert-only', label: 'Convert Only', desc: 'Change format cleanly' },
];

const TARGET_PRESETS: Array<{ label: string; value: number; unit: 'KB' | 'MB' }> = [
  { label: '50 KB', value: 50, unit: 'KB' },
  { label: '100 KB', value: 100, unit: 'KB' },
  { label: '200 KB', value: 200, unit: 'KB' },
  { label: '500 KB', value: 500, unit: 'KB' },
  { label: '1 MB', value: 1, unit: 'MB' },
  { label: '2 MB', value: 2, unit: 'MB' },
  { label: '3 MB', value: 3, unit: 'MB' },
];

const MATTE_COLORS = [
  { label: 'White', hex: '#FFFFFF' },
  { label: 'Light Gray', hex: '#F1F5F9' },
  { label: 'Black', hex: '#000000' },
];

export function SettingsControls({
  settings,
  onChange,
  encoderSupport,
  naturalWidth,
  naturalHeight,
  showTransparencyBg = true,
  compact = false,
}: SettingsControlsProps) {
  const formats: Array<{ id: OutputFormat; label: string; supported: boolean }> = [
    { id: 'webp', label: 'WebP', supported: encoderSupport.webp },
    { id: 'jpeg', label: 'JPEG', supported: encoderSupport.jpeg },
    { id: 'png', label: 'PNG', supported: encoderSupport.png },
    ...(encoderSupport.avif ? [{ id: 'avif' as OutputFormat, label: 'AVIF', supported: true }] : []),
  ];

  const update = (patch: Partial<CompressionSettings>) => {
    onChange({ ...settings, ...patch });
  };

  const handleModeSelect = (mode: CompressionMode) => {
    if (mode === 'lossless') {
      update({ mode, lossless: true, outputFormat: 'png' });
    } else if (mode === 'max-quality') {
      update({ mode, lossless: false, quality: 95 });
    } else if (mode === 'max-compression') {
      update({ mode, lossless: false, quality: 46 });
    } else if (mode === 'convert-only') {
      update({ mode, lossless: false, quality: 92 });
    } else {
      update({ mode, lossless: false });
    }
  };

  const handleLosslessToggle = () => {
    const nextLossless = !settings.lossless;
    if (nextLossless) {
      update({ lossless: true, mode: 'lossless', outputFormat: 'png' });
    } else {
      update({
        lossless: false,
        mode: settings.mode === 'lossless' ? 'custom' : settings.mode,
      });
    }
  };

  const handleWidthChange = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!raw || Number.isNaN(parsed) || parsed <= 0) {
      update({ customWidth: null, ...(settings.maintainAspectRatio ? { customHeight: null } : {}) });
      return;
    }
    const clamped = Math.min(16384, parsed);
    if (settings.maintainAspectRatio && naturalWidth && naturalHeight) {
      const nextH = Math.max(1, Math.round((clamped * naturalHeight) / naturalWidth));
      update({ customWidth: clamped, customHeight: nextH });
    } else {
      update({ customWidth: clamped });
    }
  };

  const handleHeightChange = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!raw || Number.isNaN(parsed) || parsed <= 0) {
      update({ customHeight: null, ...(settings.maintainAspectRatio ? { customWidth: null } : {}) });
      return;
    }
    const clamped = Math.min(16384, parsed);
    if (settings.maintainAspectRatio && naturalWidth && naturalHeight) {
      const nextW = Math.max(1, Math.round((clamped * naturalWidth) / naturalHeight));
      update({ customHeight: clamped, customWidth: nextW });
    } else {
      update({ customHeight: clamped });
    }
  };

  const sliderDisabled = settings.outputFormat === 'png' || settings.lossless;
  const activeQuality =
    settings.mode === 'max-quality'
      ? 95
      : settings.mode === 'max-compression'
      ? settings.outputFormat === 'webp'
        ? 46
        : 42
      : settings.mode === 'convert-only'
      ? 92
      : settings.quality;

  return (
    <div className={`flex flex-col ${compact ? 'gap-5' : 'gap-6'}`}>
      {/* Output Format */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Output format
          </label>
          {settings.outputFormat === 'webp' && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Default · Best ratio</span>
          )}
          {settings.outputFormat === 'png' && (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Exact lossless</span>
          )}
        </div>
        <div className={`grid gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/80 ${formats.length === 4 ? 'grid-cols-4' : 'grid-cols-3'}`}>
          {formats.map((f) => {
            const active = settings.outputFormat === f.id;
            return (
              <button
                key={f.id}
                type="button"
                disabled={!f.supported}
                onClick={() =>
                  update({
                    outputFormat: f.id,
                    lossless: f.id === 'png' ? true : false,
                    mode:
                      f.id !== 'png' && settings.mode === 'lossless' ? 'smart' : settings.mode,
                  })
                }
                className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-white text-teal-700 shadow-sm dark:bg-slate-900 dark:text-teal-400'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                } disabled:opacity-40`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compression Mode */}
      <div>
        <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300">
          Compression mode
        </label>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-2">
          {MODES.map((m) => {
            const active = settings.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => handleModeSelect(m.id)}
                className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-all min-h-[48px] ${
                  active
                    ? 'border-teal-600 bg-teal-50/70 text-teal-900 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-200'
                    : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:border-slate-700'
                }`}
              >
                <span className="text-xs font-semibold leading-tight">{m.label}</span>
                <span className="mt-0.5 text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                  {m.desc}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Target File Size Section */}
      {settings.mode === 'target-size' && (
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="mb-2.5 flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Target file size
            </label>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Highest fitting quality
            </span>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {TARGET_PRESETS.map((p) => {
              const active =
                settings.targetSizeValue === p.value && settings.targetSizeUnit === p.unit;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => update({ targetSizeValue: p.value, targetSizeUnit: p.unit })}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium tabular-nums transition-colors ${
                    active
                      ? 'bg-teal-600 text-white dark:bg-teal-500 dark:text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={10000}
              step={settings.targetSizeUnit === 'MB' ? 0.1 : 10}
              value={settings.targetSizeValue}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (!Number.isNaN(v) && v > 0) update({ targetSizeValue: v });
              }}
              aria-label="Custom target size"
              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <div className="flex shrink-0 rounded-lg bg-slate-200/80 p-0.5 dark:bg-slate-800">
              {(['KB', 'MB'] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => update({ targetSizeUnit: unit })}
                  className={`h-9 min-w-[44px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                    settings.targetSizeUnit === unit
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {unit}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Quality Slider + Lossless Toggle */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <label
            htmlFor="quality-range"
            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Quality
          </label>
          <span className="font-mono text-sm font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
            {sliderDisabled ? 'Lossless' : settings.mode === 'smart' ? 'Auto' : settings.mode === 'target-size' ? 'Auto' : `${activeQuality}%`}
          </span>
        </div>

        <input
          id="quality-range"
          type="range"
          min={1}
          max={100}
          value={activeQuality}
          disabled={sliderDisabled}
          onChange={(e) =>
            update({
              quality: Number(e.target.value),
              mode: 'custom',
              lossless: false,
            })
          }
          className="ps-slider disabled:opacity-40"
          style={{
            background: sliderDisabled
              ? undefined
              : `linear-gradient(to right, #0d9488 0%, #0d9488 ${activeQuality}%, rgba(148,163,184,0.35) ${activeQuality}%, rgba(148,163,184,0.35) 100%)`,
          }}
        />
        <div className="flex justify-between text-[11px] text-slate-400 tabular-nums">
          <span>1 · Smaller</span>
          <span>100 · Finer detail</span>
        </div>

        <ToggleRow
          label="Lossless encoding"
          description="Preserves exact pixels (uses PNG)"
          checked={settings.lossless}
          onChange={handleLosslessToggle}
        />
      </div>

      {/* Transparency Background Color (only relevant for JPEG) */}
      {settings.outputFormat === 'jpeg' && showTransparencyBg && (
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Transparency background (JPEG)
          </label>
          <div className="flex items-center gap-2">
            {MATTE_COLORS.map((c) => {
              const active = settings.jpegBackgroundColor.toUpperCase() === c.hex;
              return (
                <button
                  key={c.hex}
                  type="button"
                  onClick={() => update({ jpegBackgroundColor: c.hex })}
                  className={`flex h-9 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-teal-600 text-teal-800 dark:border-teal-400 dark:text-teal-300'
                      : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span
                    className="h-4 w-4 rounded-sm border border-slate-300 dark:border-slate-600"
                    style={{ backgroundColor: c.hex }}
                  />
                  <span>{c.label}</span>
                </button>
              );
            })}
            <label
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
              title="Custom background color"
            >
              <input
                type="color"
                value={settings.jpegBackgroundColor}
                onChange={(e) => update({ jpegBackgroundColor: e.target.value })}
                className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span>Custom</span>
            </label>
          </div>
        </div>
      )}

      {/* Resolution / Resize */}
      <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
        <ToggleRow
          label="Keep original resolution"
          description={
            naturalWidth && naturalHeight
              ? `Preserves ${naturalWidth} × ${naturalHeight} px`
              : 'Do not resize dimensions'
          }
          checked={settings.keepOriginalResolution}
          onChange={() =>
            update({
              keepOriginalResolution: !settings.keepOriginalResolution,
              customWidth: settings.customWidth ?? naturalWidth ?? null,
              customHeight: settings.customHeight ?? naturalHeight ?? null,
            })
          }
        />

        {!settings.keepOriginalResolution && (
          <div className="flex flex-col gap-2.5 rounded-xl bg-slate-50 p-3 dark:bg-slate-900/70">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Width (px)
                </label>
                <input
                  type="number"
                  min={1}
                  max={16384}
                  value={settings.customWidth ?? ''}
                  placeholder={naturalWidth ? String(naturalWidth) : 'Auto'}
                  onChange={(e) => handleWidthChange(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                onClick={() => update({ maintainAspectRatio: !settings.maintainAspectRatio })}
                aria-label={
                  settings.maintainAspectRatio ? 'Unlock aspect ratio' : 'Lock aspect ratio'
                }
                title={settings.maintainAspectRatio ? 'Aspect ratio locked' : 'Aspect ratio free'}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                  settings.maintainAspectRatio
                    ? 'border-teal-600 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-300'
                    : 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {settings.maintainAspectRatio ? (
                  <Lock className="h-4 w-4" />
                ) : (
                  <Unlock className="h-4 w-4" />
                )}
              </button>
              <div className="flex-1">
                <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Height (px)
                </label>
                <input
                  type="number"
                  min={1}
                  max={16384}
                  value={settings.customHeight ?? ''}
                  placeholder={naturalHeight ? String(naturalHeight) : 'Auto'}
                  onChange={(e) => handleHeightChange(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 font-mono text-sm text-slate-900 tabular-nums focus:border-teal-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {settings.maintainAspectRatio
                ? 'Aspect ratio locked to prevent stretching.'
                : 'Custom dimensions may alter aspect ratio.'}
            </p>
          </div>
        )}
      </div>

      {/* Metadata Privacy */}
      <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
        <ToggleRow
          label="Remove GPS & EXIF metadata"
          description="Recommended for privacy (preserves JPEG EXIF when off)"
          checked={settings.removeGpsMetadata}
          onChange={() => update({ removeGpsMetadata: !settings.removeGpsMetadata })}
        />
      </div>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: () => void;
}

export function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="flex w-full items-center justify-between gap-3 py-1 text-left min-h-[44px]"
    >
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">{label}</div>
        <div className="text-[11px] text-slate-500 dark:text-slate-400">{description}</div>
      </div>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 ${
          checked ? 'bg-teal-600 dark:bg-teal-500' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow transition-transform duration-150 ${
            checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
          }`}
        />
      </span>
    </button>
  );
}
