import React, { useState } from 'react';
import { RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { GameSettings, TouchControlsMode } from '../types/game';

interface SettingsModalProps {
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onResetSave: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdateSettings,
  onResetSave,
  onClose,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  const touchOptions: Array<{ value: TouchControlsMode; label: string }> = [
    { value: 'auto', label: 'Auto' },
    { value: 'always', label: 'Always Show' },
    { value: 'off', label: 'Hide' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-slate-800 bg-slate-900 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <h2 className="font-display text-2xl font-extrabold tracking-wide text-white">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-6 p-6">
          {/* Master Mute */}
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-semibold text-white">Audio Output</div>
              <div className="text-xs text-slate-400">Mute all engine, crash, and music audio</div>
            </div>
            <button
              type="button"
              onClick={() => onUpdateSettings({ ...settings, muted: !settings.muted })}
              className={`flex h-10 items-center gap-2 rounded-lg px-4 text-xs font-bold ${
                settings.muted
                  ? 'border border-red-500/40 bg-red-500/15 text-red-400'
                  : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
              }`}
            >
              {settings.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span>{settings.muted ? 'Muted' : 'Active'}</span>
            </button>
          </div>

          {/* Music Volume */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-200">Music Volume</span>
              <span className="font-mono-tabular text-xs font-bold text-amber-400">
                {Math.round(settings.musicVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.musicVolume * 100)}
              onChange={(e) =>
                onUpdateSettings({ ...settings, musicVolume: Number(e.target.value) / 100 })
              }
              className="h-2 w-full cursor-pointer accent-amber-500"
            />
          </div>

          {/* SFX Volume */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-200">Sound Effects Volume</span>
              <span className="font-mono-tabular text-xs font-bold text-amber-400">
                {Math.round(settings.sfxVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.sfxVolume * 100)}
              onChange={(e) =>
                onUpdateSettings({ ...settings, sfxVolume: Number(e.target.value) / 100 })
              }
              className="h-2 w-full cursor-pointer accent-amber-500"
            />
          </div>

          {/* On-Screen Touch Pedals */}
          <div className="space-y-2">
            <div className="text-sm font-medium text-slate-200">On-Screen Pedals</div>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-950 p-1">
              {touchOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, touchControls: opt.value })}
                  className={`h-9 rounded-md text-xs font-semibold transition-colors ${
                    settings.touchControls === opt.value
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Reset Save Progress */}
          <div className="border-t border-slate-800 pt-4">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-red-500/30 bg-red-950/30 text-xs font-semibold text-red-400 hover:bg-red-950/60"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Reset Saved Progress</span>
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-center text-xs text-red-300">
                  Erase all coins, unlocked vehicles, upgrades, and best distances?
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="h-10 rounded-lg bg-slate-800 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetSave();
                      setConfirmReset(false);
                    }}
                    className="h-10 rounded-lg bg-red-600 text-xs font-bold text-white hover:bg-red-500"
                  >
                    Confirm Reset
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
