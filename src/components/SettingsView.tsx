import { Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import type {
  AppPreferences,
  CompressionMode,
  EncoderSupport,
  OutputFormat,
  ThemePreference,
} from '../types';
import { ToggleRow } from './SettingsControls';

interface SettingsViewProps {
  preferences: AppPreferences;
  onChange: (next: AppPreferences) => void;
  encoderSupport: EncoderSupport;
}

export function SettingsView({ preferences, onChange, encoderSupport }: SettingsViewProps) {
  const update = (patch: Partial<AppPreferences>) => {
    onChange({ ...preferences, ...patch });
  };

  const themes: Array<{ id: ThemePreference; label: string; icon: typeof Sun }> = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor },
  ];

  const formats: OutputFormat[] = encoderSupport.avif
    ? ['webp', 'jpeg', 'png', 'avif']
    : ['webp', 'jpeg', 'png'];

  const modes: Array<{ id: CompressionMode; label: string }> = [
    { id: 'smart', label: 'Smart' },
    { id: 'lossless', label: 'Lossless' },
    { id: 'max-quality', label: 'Max Quality' },
    { id: 'max-compression', label: 'Max Shrink' },
    { id: 'custom', label: 'Custom' },
    { id: 'target-size', label: 'Target Size' },
    { id: 'convert-only', label: 'Convert Only' },
  ];

  return (
    <div className="animate-enter mx-auto flex w-full max-w-4xl flex-col gap-5 pb-10">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Customize appearance, default compression behavior, and privacy preferences.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131922]">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Appearance
        </h2>
        <div className="grid grid-cols-3 gap-2">
          {themes.map((t) => {
            const Icon = t.icon;
            const active = preferences.theme === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => update({ theme: t.id })}
                className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-all ${
                  active
                    ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Defaults */}
      <section className="flex flex-col gap-5 rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131922]">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Compression defaults
        </h2>

        <div>
          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Default output format
          </label>
          <div className="flex flex-wrap gap-2">
            {formats.map((f) => {
              const active = preferences.defaultOutputFormat === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => update({ defaultOutputFormat: f })}
                  className={`min-h-[40px] rounded-xl border px-4 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                      : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {f.toUpperCase()}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Default compression mode
          </label>
          <div className="flex flex-wrap gap-2">
            {modes.map((m) => {
              const active = preferences.defaultMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => update({ defaultMode: m.id })}
                  className={`min-h-[38px] rounded-xl border px-3 text-xs font-medium transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                      : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Default custom quality
            </label>
            <span className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
              {preferences.defaultQuality}%
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={100}
            value={preferences.defaultQuality}
            onChange={(e) => update({ defaultQuality: Number(e.target.value) })}
            className="ps-slider"
            style={{
              background: `linear-gradient(to right, #0d9488 0%, #0d9488 ${preferences.defaultQuality}%, rgba(148,163,184,0.35) ${preferences.defaultQuality}%, rgba(148,163,184,0.35) 100%)`,
            }}
          />
        </div>

        <div>
          <label className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300">
            Batch parallel workers
          </label>
          <div className="grid grid-cols-3 gap-2">
            {([1, 2, 3] as const).map((n) => {
              const active = preferences.batchConcurrency === n;
              return (
                <button
                  key={n}
                  type="button"
                  onClick={() => update({ batchConcurrency: n })}
                  className={`min-h-[40px] rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-800 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-300'
                      : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {n} {n === 1 ? 'worker (low RAM)' : n === 2 ? 'workers' : 'workers (fast)'}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Privacy & Metadata */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131922]">
        <h2 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Privacy & metadata
        </h2>
        <ToggleRow
          label="Strip GPS & EXIF metadata by default"
          description="Removes camera and location tags during compression"
          checked={preferences.removeGpsMetadata}
          onChange={() => update({ removeGpsMetadata: !preferences.removeGpsMetadata })}
        />

        <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-xs text-slate-600 dark:bg-slate-900/70 dark:text-slate-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
          <p>
            PixelShrink processes every image locally inside your browser using native canvas encoders. No accounts, logins, analytics, or external servers are used.
          </p>
        </div>
      </section>

      {/* Detected Device Codecs */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131922]">
        <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Detected output encoders
        </h2>
        <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
          {[
            { name: 'WebP', ok: encoderSupport.webp },
            { name: 'JPEG', ok: encoderSupport.jpeg },
            { name: 'PNG (lossless)', ok: encoderSupport.png },
            { name: 'AVIF', ok: encoderSupport.avif },
          ].map((c) => (
            <div key={c.name} className="flex items-center justify-between py-2.5">
              <span className="font-medium text-slate-800 dark:text-slate-200">{c.name}</span>
              <span
                className={
                  c.ok
                    ? 'font-medium text-teal-700 dark:text-teal-400'
                    : 'text-slate-400 dark:text-slate-500'
                }
              >
                {c.ok ? 'Available' : 'Unavailable on this browser'}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
