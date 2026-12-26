import React from 'react';
import { Home, Play, RotateCcw, Settings } from 'lucide-react';

interface PauseModalProps {
  distanceMeters: number;
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onMainMenu: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  distanceMeters,
  onResume,
  onRestart,
  onOpenSettings,
  onMainMenu,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-4">
      <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="mb-6 text-center">
          <h2 className="font-display text-3xl font-extrabold tracking-wide text-white">Run Paused</h2>
          <p className="mt-1 text-xs text-slate-400">
            Current Distance: <span className="font-mono-tabular font-bold text-amber-400">{distanceMeters}m</span>
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-amber-500 text-sm font-bold text-slate-950 hover:bg-amber-400"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            <span>Resume Drive</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 text-sm font-semibold text-white hover:bg-slate-700"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Restart Run</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-700 bg-slate-800 text-sm font-semibold text-white hover:bg-slate-700"
          >
            <Settings className="h-4 w-4" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={onMainMenu}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-800 bg-slate-950 text-sm font-semibold text-slate-300 hover:bg-slate-800"
          >
            <Home className="h-4 w-4" />
            <span>Main Menu</span>
          </button>
        </div>
      </div>
    </div>
  );
};
