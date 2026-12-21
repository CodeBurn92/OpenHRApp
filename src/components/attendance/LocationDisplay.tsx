
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, RefreshCw, AlertTriangle, X } from 'lucide-react';

interface Props {
  location: { lat: number; lng: number; address: string } | null;
  isLocating: boolean;
  error?: string | null;
  onRetry: () => void;
}

/** Step-by-step guides for enabling location on different platforms */
const LocationHelpGuide: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fixed inset-0 z-[10000] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center animate-in fade-in duration-200" onClick={onClose}>
    <div
      className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md max-h-[85vh] overflow-y-auto shadow-2xl animate-in slide-in-from-bottom-4 duration-300"
      onClick={e => e.stopPropagation()}
    >
      <div className="sticky top-0 bg-white rounded-t-3xl px-6 pt-5 pb-3 border-b border-slate-100 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-800">How to Enable Location</h3>
        <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
          <X size={14} className="text-slate-500" />
        </button>
      </div>

      <div className="px-6 py-4 space-y-5 text-xs text-slate-600 leading-relaxed">
        {/* Android Chrome / PWA */}
        <div>
          <p className="text-[10px] font-bold text-slate-800 uppercase tracking-wider mb-2">Android (Chrome / PWA)</p>
          <ol className="list-decimal list-inside space-y-1.5">
            <li>Open <strong>Settings &gt; Location</strong> and turn it <strong>ON</strong></li>
            <li>Go to <strong>Settings &gt; Apps &gt; Chrome</strong> (or the app name)</li>
            <li>Tap <strong>Permissions &gt; Location &gt; Allow</strong></li>
            <li>If using PWA: also check <strong>Settings &gt; Apps &gt; Open HR &gt; Permissions &gt; Location</strong></li>
            <li>Still blocked? Open <strong>Chrome &gt; Settings &gt; Site settings &gt; Location</strong>, find this site and set it to <strong>Allow</strong></li>
            <li>Return to the app and tap <strong>Retry</strong></li>
          </ol>
        </div>

        {/* iOS Safari / PWA */}
        <div>
          <p className="text-[10px] font-bold text-slate-800 uppercase tracking-wider mb-2">iPhone / iPad (Safari / PWA)</p>
          <ol className="list-decimal list-inside space-y-1.5">
            <li>Open <strong>Settings &gt; Privacy &amp; Security &gt; Location Services</strong> and turn it <strong>ON</strong></li>
            <li>Scroll down and tap <strong>Safari Websites</strong> (or the PWA name)</li>
            <li>Select <strong>While Using the App</strong> or <strong>Always</strong></li>
            <li>Return to the app and tap <strong>Retry</strong></li>
          </ol>
        </div>

        {/* Desktop Chrome */}
        <div>
          <p className="text-[10px] font-bold text-slate-800 uppercase tracking-wider mb-2">Desktop Chrome</p>
          <ol className="list-decimal list-inside space-y-1.5">
            <li>Click the <strong>lock/tune icon</strong> in the address bar</li>
            <li>Find <strong>Location</strong> and set it to <strong>Allow</strong></li>
            <li>Reload the page or tap <strong>Retry</strong></li>
          </ol>
        </div>

        <p className="text-[10px] text-slate-400 pt-2 border-t border-slate-100">
          Tip: If location still doesn't work, try turning Wi-Fi ON — it helps with indoor positioning.
        </p>
      </div>
    </div>
  </div>
);

export const LocationDisplay: React.FC<Props> = ({ location, isLocating, error, onRetry }) => {
  const [showHelp, setShowHelp] = useState(false);

  const panelClass = 'w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-sm';

  if (location && !error) {
    return (
      <div className={panelClass}>
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
            <MapPin size={21} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Location detected</p>
            <p className="mt-1 truncate text-sm font-medium text-slate-800">{location.address}</p>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 hover:bg-slate-50"
            aria-label="Refresh location"
          >
            <RefreshCw size={16} />
          </button>
        </div>
        <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
          {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
        </p>
      </div>
    );
  }

  if (isLocating) {
    return (
      <div className={`${panelClass} flex items-center gap-3`} role="status" aria-live="polite">
        <RefreshCw size={20} className="shrink-0 animate-spin text-blue-600" />
        <div>
          <p className="text-sm font-semibold text-slate-800">Detecting your location</p>
          <p className="mt-1 text-xs text-slate-500">Location is required to check in.</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className={panelClass}>
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <AlertTriangle size={19} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">Location required</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {error || 'Location has not been detected yet. Retry when ready.'}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onRetry}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
          >
            <RefreshCw size={15} />
            Retry location
          </button>

          <button
            type="button"
            onClick={() => setShowHelp(true)}
            className="min-h-[44px] rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Location help
          </button>
        </div>
      </div>

      {showHelp && createPortal(
        <LocationHelpGuide onClose={() => setShowHelp(false)} />,
        document.body
      )}
    </>
  );
};
