import React from 'react';
import { Car, Coins, Fuel, Home, RotateCcw, Trophy, Wrench } from 'lucide-react';
import { MAP_BY_ID } from '../data/maps';
import { VEHICLE_MAP } from '../data/vehicles';
import { CrashReason, RunSummary } from '../types/game';

interface GameOverModalProps {
  summary: RunSummary;
  newlyUnlockedMaps: string[];
  newlyUnlockedVehicles: string[];
  playerCoins: number;
  refuelCost: number;
  onEmergencyRefuel?: () => void;
  onPlayAgain: () => void;
  onOpenGarage: () => void;
  onOpenUpgrades: () => void;
  onMainMenu: () => void;
}

const CRASH_TITLES: Record<CrashReason, { title: string; detail: string }> = {
  totaled: {
    title: 'Vehicle Wrecked',
    detail: 'Chassis integrity reached zero after repeated impacts.',
  },
  flipped: {
    title: 'Rolled Over',
    detail: 'The vehicle overturned and could not recover.',
  },
  pit: {
    title: 'Fell Into a Pit',
    detail: 'The vehicle plunged into a deep terrain pit.',
  },
  chasm: {
    title: 'Lost in the Ravine',
    detail: 'The vehicle dropped off the driving surface into a deep chasm.',
  },
  out_of_bounds: {
    title: 'Off the Trail',
    detail: 'The vehicle went past the safe mountain boundary.',
  },
  out_of_fuel: {
    title: 'Out of Fuel',
    detail: 'Engine stalled and the vehicle came to a complete stop.',
  },
  retired: {
    title: 'Run Ended',
    detail: 'Drive concluded.',
  },
};

export const GameOverModal: React.FC<GameOverModalProps> = ({
  summary,
  newlyUnlockedMaps,
  newlyUnlockedVehicles,
  playerCoins,
  refuelCost,
  onEmergencyRefuel,
  onPlayAgain,
  onOpenGarage,
  onOpenUpgrades,
  onMainMenu,
}) => {
  const crash = CRASH_TITLES[summary.crashReason];
  const mapSpec = MAP_BY_ID[summary.mapId];
  const vehicleSpec = VEHICLE_MAP[summary.vehicleId];
  const showRefuel = summary.crashReason === 'out_of_fuel' && Boolean(onEmergencyRefuel);
  const canAffordRefuel = playerCoins >= refuelCost;
  const bestDistance = Math.max(summary.distanceMeters, summary.previousBest);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-800 bg-slate-900/95 p-6 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="space-y-1 text-center">
          <h2 className="font-display text-4xl font-extrabold tracking-wide text-white">
            {crash.title}
          </h2>
          <p className="text-sm text-slate-400">{crash.detail}</p>
          <p className="text-xs font-medium text-slate-500">
            {vehicleSpec.name} · {mapSpec.name}
          </p>
        </div>

        {/* Distance Hero Stat */}
        <div className="my-5 rounded-lg border border-slate-800 bg-slate-950/80 p-4 text-center">
          <div className="text-xs font-medium text-slate-400">Distance Driven</div>
          <div className="font-mono-tabular text-5xl font-bold text-amber-400">
            {summary.distanceMeters}m
          </div>
          {summary.isNewBest ? (
            <div className="mt-1 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
              <Trophy className="h-3.5 w-3.5" />
              <span>New Best Distance: {bestDistance}m (Previous {summary.previousBest}m)</span>
            </div>
          ) : (
            <div className="mt-1 text-xs text-slate-400">
              Best Distance: <span className="font-mono-tabular text-slate-200">{bestDistance}m</span>
            </div>
          )}
        </div>

        {/* Newly Unlocked Notices */}
        {newlyUnlockedVehicles.length > 0 && (
          <div className="mb-3 rounded-lg border border-sky-500/50 bg-sky-950/50 px-4 py-2.5 text-center text-xs font-semibold text-sky-200">
            New Vehicle Unlocked: {newlyUnlockedVehicles.join(', ')} (Check Garage!)
          </div>
        )}
        {newlyUnlockedMaps.length > 0 && (
          <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-center text-xs font-semibold text-emerald-300">
            New Environment Unlocked: {newlyUnlockedMaps.join(', ')}
          </div>
        )}

        {/* Run Telemetry Breakdown */}
        <div className="mb-6 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-center">
            <div className="text-[11px] text-slate-400">Coins</div>
            <div className="mt-0.5 flex items-center justify-center gap-1 font-mono-tabular font-bold text-yellow-400">
              <Coins className="h-3.5 w-3.5" />
              <span>+{summary.totalCoinsEarned}</span>
            </div>
            <div className="mt-0.5 font-mono-tabular text-[10px] text-slate-400">
              Total {playerCoins.toLocaleString()}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-center">
            <div className="text-[11px] text-slate-400">Top Speed</div>
            <div className="mt-0.5 font-mono-tabular font-bold text-white">
              {summary.maxSpeedKmh} km/h
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-center">
            <div className="text-[11px] text-slate-400">Best Airtime</div>
            <div className="mt-0.5 font-mono-tabular font-bold text-sky-400">
              {summary.maxAirTime}s
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-center">
            <div className="text-[11px] text-slate-400">Smashed</div>
            <div className="mt-0.5 font-mono-tabular font-bold text-slate-200">
              {summary.obstaclesSmashed}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-2.5">
          {showRefuel && (
            <button
              type="button"
              disabled={!canAffordRefuel}
              onClick={onEmergencyRefuel}
              className={`flex h-12 w-full items-center justify-center gap-2 rounded-lg text-base font-bold transition-colors ${
                canAffordRefuel
                  ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  : 'cursor-not-allowed border border-slate-700 bg-slate-800 text-slate-500'
              }`}
            >
              <Fuel className="h-5 w-5" />
              <span>
                {canAffordRefuel
                  ? `Refuel & Continue (${refuelCost} Coins)`
                  : `Refuel & Continue (${refuelCost} Coins needed)`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onPlayAgain}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-amber-500 text-base font-bold text-slate-950 hover:bg-amber-400"
          >
            <RotateCcw className="h-5 w-5" />
            <span>Restart</span>
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onOpenUpgrades}
              className="flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <Wrench className="h-4 w-4 text-sky-400" />
              <span>Upgrades</span>
            </button>
            <button
              type="button"
              onClick={onOpenGarage}
              className="flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <Car className="h-4 w-4 text-amber-400" />
              <span>Garage</span>
            </button>
            <button
              type="button"
              onClick={onMainMenu}
              className="flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 text-xs font-semibold text-slate-300 hover:bg-slate-800"
            >
              <Home className="h-4 w-4" />
              <span>Menu</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
