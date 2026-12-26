import React, { useState } from 'react';
import { Car, Coins, Map as MapIcon, Play, Settings, Trophy, Volume2, VolumeX, Wrench } from 'lucide-react';
import { MAP_BY_ID, TITLE_KEY_ART_PATH } from '../data/maps';
import { VEHICLE_MAP } from '../data/vehicles';
import { ModalView, SaveData } from '../types/game';

interface TitleScreenProps {
  saveData: SaveData;
  onStartGame: () => void;
  onOpenModal: (modal: ModalView) => void;
  onToggleMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  saveData,
  onStartGame,
  onOpenModal,
  onToggleMute,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const activeVehicle = VEHICLE_MAP[saveData.selectedVehicle];
  const activeMap = MAP_BY_ID[saveData.selectedMap];

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      {/* Key Art Backdrop */}
      {!imgFailed ? (
        <img
          src={TITLE_KEY_ART_PATH}
          alt="Rush Road off-road survival rally truck leaping across a canyon ridge"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 75% 35%, rgba(245, 158, 11, 0.28), transparent 55%), linear-gradient(135deg, #090d16 0%, #1e293b 100%)',
          }}
        />
      )}

      {/* Calm Scrim for Left Negative Space & Readability */}
      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/75 to-slate-950/25" />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-slate-950/40" />

      {/* Top-Right Compact Records & Sound Control */}
      <div className="absolute top-5 right-5 z-20 flex items-center gap-4">
        <div className="flex items-center gap-4 rounded-lg bg-slate-900/85 px-4 py-2 text-sm border border-slate-800">
          <div className="flex items-center gap-1.5 text-amber-400">
            <Trophy className="h-4 w-4" />
            <span className="font-mono-tabular font-bold text-slate-100">{saveData.bestDistance}m</span>
          </div>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <div className="flex items-center gap-1.5 text-yellow-400">
            <Coins className="h-4 w-4" />
            <span className="font-mono-tabular font-bold text-slate-100">{saveData.coins.toLocaleString()}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={saveData.settings.muted ? 'Unmute audio' : 'Mute audio'}
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/85 text-slate-200 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          {saveData.settings.muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>
      </div>

      {/* Main Left Hero Lockup */}
      <div className="relative z-10 flex h-full max-w-2xl flex-col justify-between px-6 py-8 sm:px-12 sm:py-12">
        <div />

        <div className="space-y-6">
          {/* Bespoke SVG Title Lockup */}
          <div className="space-y-2">
            <svg
              viewBox="0 0 460 108"
              className="w-full max-w-md drop-shadow-lg"
              aria-label="Rush Road – Survival Drive"
            >
              <polygon points="8,88 32,18 68,18 44,88" fill="#f59e0b" />
              <polygon points="56,88 74,36 90,36 72,88" fill="#fbbf24" opacity="0.85" />
              <text
                x="104"
                y="68"
                fill="#f8fafc"
                fontFamily="'Barlow Condensed', sans-serif"
                fontWeight="800"
                fontStyle="italic"
                fontSize="70"
                letterSpacing="2"
              >
                RUSH ROAD
              </text>
              <text
                x="108"
                y="96"
                fill="#cbd5e1"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontWeight="600"
                fontSize="17"
                letterSpacing="4"
              >
                ENDLESS SURVIVAL DRIVE
              </text>
            </svg>

            <p className="max-w-lg text-base leading-relaxed text-slate-300">
              Conquer brutal hills, black ice, and volcanic chasms. Manage suspension impacts, fuel reserves, and chassis damage to outlast the road.
            </p>
          </div>

          {/* Active Rig & Environment Summary (Unboxed clean metadata) */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium text-slate-300">
            <span className="text-amber-400 font-semibold">{activeVehicle.name}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span>{activeVehicle.category}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-100">{activeMap.name}</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-slate-400">{activeMap.difficultyLabel} Terrain</span>
          </div>

          {/* Primary Play CTA + Secondary Actions */}
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={onStartGame}
              className="flex h-14 w-full max-w-xs items-center justify-center gap-3 rounded-lg bg-amber-500 px-8 text-lg font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition-transform duration-150 hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 whitespace-nowrap shrink-0"
            >
              <Play className="h-5 w-5 fill-slate-950" />
              <span>Drive Now</span>
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenModal('GARAGE')}
                className="flex h-11 items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-4 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Car className="h-4 w-4 text-amber-400" />
                <span>Garage</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenModal('MAPS')}
                className="flex h-11 items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-4 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <MapIcon className="h-4 w-4 text-emerald-400" />
                <span>Maps</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenModal('UPGRADES')}
                className="flex h-11 items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-4 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Wrench className="h-4 w-4 text-sky-400" />
                <span>Upgrades</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenModal('SETTINGS')}
                className="flex h-11 items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/90 px-4 text-sm font-semibold text-slate-100 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Settings className="h-4 w-4 text-slate-400" />
                <span>Settings</span>
              </button>
            </div>
          </div>
        </div>

        {/* Single Flat Control Hint Line */}
        <p className="text-xs font-medium tracking-wide text-slate-400">
          D / → Gas · A / ← Brake · W / S Air Tilt · Space Handbrake · Esc Pause
        </p>
      </div>
    </div>
  );
};
