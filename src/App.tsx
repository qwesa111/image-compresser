import { useEffect, useState } from 'react';
import { Camera, ImagePlus, Layers, Moon, Sun } from 'lucide-react';
import { PGBuddyPopup } from './components/PGBuddyPopup';
import { GroupUploadView } from './components/GroupUploadView';
import { getPGBuddyModeFromUrl } from './lib/pgbuddyBridge';

type StandaloneView = 'home' | 'group';
type PopupMode = 'upload' | 'camera' | null;

export default function App() {
  const pgbuddyMode = getPGBuddyModeFromUrl();
  if (pgbuddyMode) {
    return <PGBuddyPopup mode={pgbuddyMode} embedded={true} />;
  }

  return <StandaloneApp />;
}

function StandaloneApp() {
  const [view, setView] = useState<StandaloneView>('home');
  const [popupMode, setPopupMode] = useState<PopupMode>(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      const saved = localStorage.getItem('pgbuddy_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignore storage access errors
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#0B0F14' : '#0D9488');
    try {
      localStorage.setItem('pgbuddy_theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage access errors
    }
  }, [isDark]);

  return (
    <div className="compressor-app flex min-h-dvh flex-col bg-[#F6F8FA] text-slate-900 dark:bg-[#0B0F14] dark:text-slate-100">
      {/* Minimal Top Bar: Brand + Theme toggle only */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md pt-safe dark:border-slate-800/80 dark:bg-[#0B0F14]/85">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setView('home')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white"
          >
            PGBUDDY
          </button>

          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            aria-label="Toggle light and dark theme"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Sun className="hidden h-4.5 w-4.5 dark:block" />
            <Moon className="block h-4.5 w-4.5 dark:hidden" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="compressor-main mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-8 sm:px-6">
        {view === 'home' ? (
          <div className="animate-enter mx-auto flex w-full max-w-lg flex-col gap-5">
            <div className="text-center">
              <h1 className="text-balance text-[clamp(1.6rem,4vw,2.15rem)] font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
                Automatic Photo Compressor
              </h1>
              <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                Select or capture a photograph to convert it to WebP on your device.
              </p>
            </div>

            {/* Primary Pair: Upload Photo & Live Camera side by side */}
            <div className="grid grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => setPopupMode('upload')}
                className="group flex min-h-[144px] flex-col items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white p-5 text-center transition-all hover:border-teal-500/70 hover:bg-teal-50/40 active:scale-[0.98] dark:border-slate-800 dark:bg-[#131922] dark:hover:border-teal-500/60 dark:hover:bg-teal-950/25"
              >
                <span className="flex h-13 w-13 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm transition-transform duration-150 group-hover:scale-105 dark:bg-teal-500 dark:text-slate-950">
                  <ImagePlus className="h-6 w-6" />
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Upload Photo
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPopupMode('camera')}
                className="group flex min-h-[144px] flex-col items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white p-5 text-center transition-all hover:border-teal-500/70 hover:bg-teal-50/40 active:scale-[0.98] dark:border-slate-800 dark:bg-[#131922] dark:hover:border-teal-500/60 dark:hover:bg-teal-950/25"
              >
                <span className="flex h-13 w-13 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm transition-transform duration-150 group-hover:scale-105 dark:bg-teal-500 dark:text-slate-950">
                  <Camera className="h-6 w-6" />
                </span>
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Live Camera
                </span>
              </button>
            </div>

            {/* Third Option: Group Upload */}
            <button
              type="button"
              onClick={() => setView('group')}
              className="group flex min-h-[76px] w-full items-center justify-center gap-3 rounded-3xl border border-slate-200 bg-white px-6 py-4 transition-all hover:border-teal-500/70 hover:bg-teal-50/40 active:scale-[0.99] dark:border-slate-800 dark:bg-[#131922] dark:hover:border-teal-500/60 dark:hover:bg-teal-950/25"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700 transition-transform duration-150 group-hover:scale-105 dark:bg-teal-950/70 dark:text-teal-400">
                <Layers className="h-5 w-5" />
              </span>
              <span className="text-sm font-semibold text-slate-900 dark:text-white">
                Group Upload
              </span>
            </button>
          </div>
        ) : (
          <GroupUploadView onBack={() => setView('home')} />
        )}
      </main>

      {/* Standalone Upload Photo / Live Camera Popup */}
      {popupMode && (
        <PGBuddyPopup
          mode={popupMode}
          embedded={false}
          onClose={() => setPopupMode(null)}
        />
      )}
    </div>
  );
}
