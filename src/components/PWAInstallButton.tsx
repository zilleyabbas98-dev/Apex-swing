import { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[40px] px-3 rounded-xl bg-cyan-500/20 border border-cyan-300/45 text-cyan-200 text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-transform whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5" />
        Install
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[40px] px-3 rounded-xl bg-slate-950/60 border border-white/15 text-white/90 text-xs font-semibold flex items-center gap-1.5 active:scale-95 transition-transform whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Install
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-5 pointer-events-auto">
            <div className="w-full max-w-xs rounded-2xl bg-[#0f1524] border border-white/15 p-5 text-center shadow-2xl">
              <h3 className="font-display text-2xl font-bold text-white">Install Apex Swing</h3>
              <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                Tap <strong className="text-white">Share</strong> in Safari, then choose{' '}
                <strong className="text-white">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full min-h-[42px] rounded-xl bg-cyan-500 text-slate-950 font-bold text-sm"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;
  return (
    <div className="absolute top-14 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1.5 rounded-lg bg-amber-500/90 px-2.5 py-1 text-[10px] font-semibold text-slate-950 shadow-lg pointer-events-none whitespace-nowrap">
      <WifiOff className="w-3 h-3" />
      Offline Mode
    </div>
  );
}
