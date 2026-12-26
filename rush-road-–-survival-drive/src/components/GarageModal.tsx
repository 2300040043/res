import React, { useState } from 'react';
import { Check, Coins, Lock, X } from 'lucide-react';
import { MAP_BY_ID } from '../data/maps';
import { getEffectiveStats, VEHICLES } from '../data/vehicles';
import { SaveData, VehicleId } from '../types/game';
import { VehiclePreviewCanvas } from './VehiclePreviewCanvas';

interface GarageModalProps {
  saveData: SaveData;
  onClose: () => void;
  onSelectVehicle: (id: VehicleId) => void;
  onUnlockVehicle: (id: VehicleId) => void;
  onOpenUpgrades: () => void;
}

export const GarageModal: React.FC<GarageModalProps> = ({
  saveData,
  onClose,
  onSelectVehicle,
  onUnlockVehicle,
  onOpenUpgrades,
}) => {
  const [inspectId, setInspectId] = useState<VehicleId>(saveData.selectedVehicle);

  const spec = VEHICLES.find((v) => v.id === inspectId) || VEHICLES[0];
  const isUnlocked = saveData.unlockedVehicles.includes(spec.id);
  const isSelected = saveData.selectedVehicle === spec.id;
  const canAfford = saveData.coins >= spec.price;
  const eff = getEffectiveStats(spec.id, saveData.upgrades[spec.id]);
  const unlockMap = spec.unlockMapId ? MAP_BY_ID[spec.unlockMapId] : null;
  const unlockMapProgress = spec.unlockMapId ? saveData.bestDistanceByMap[spec.unlockMapId] || 0 : 0;

  const statRows = [
    { label: 'Top Speed', value: `${Math.round(eff.topSpeedKmh)} km/h`, pct: Math.min(100, (eff.topSpeedKmh / 195) * 100) },
    { label: 'Acceleration', value: `${Math.round(eff.accelPower * 100)}`, pct: Math.min(100, (eff.accelPower / 1.9) * 100) },
    { label: 'Suspension', value: `${Math.round(eff.suspensionDamping * 100)}`, pct: Math.min(100, (eff.suspensionDamping / 1.8) * 100) },
    {
      label: spec.winterTractionBonus ? 'Snow / Ice Grip' : 'Grip',
      value: `${Math.round(eff.gripMultiplier * (spec.winterTractionBonus ?? 1) * 100)}`,
      pct: Math.min(100, ((eff.gripMultiplier * (spec.winterTractionBonus ?? 1)) / 2.6) * 100),
    },
    { label: 'Durability', value: `${eff.maxHp} HP`, pct: Math.min(100, (eff.maxHp / 280) * 100) },
    { label: 'Braking', value: `${Math.round(eff.brakePower * 100)}`, pct: Math.min(100, (eff.brakePower / 1.9) * 100) },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/90 p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-baseline gap-3">
            <h2 className="font-display text-2xl font-extrabold tracking-wide text-white">Vehicle Garage</h2>
            <span className="text-xs font-medium text-slate-400">
              {saveData.unlockedVehicles.length} / {VEHICLES.length} Unlocked
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-sm font-bold text-yellow-400">
              <Coins className="h-4 w-4" />
              <span className="font-mono-tabular text-white">{saveData.coins.toLocaleString()}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close garage"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body: Left Grid + Right Inspector */}
        <div className="grid flex-1 overflow-y-auto md:grid-cols-12">
          {/* Vehicle Roster */}
          <div className="border-b border-slate-800 p-4 md:col-span-5 md:border-r md:border-b-0">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-1">
              {VEHICLES.map((v) => {
                const owned = saveData.unlockedVehicles.includes(v.id);
                const active = saveData.selectedVehicle === v.id;
                const inspected = inspectId === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setInspectId(v.id)}
                    className={`flex items-center justify-between rounded-lg border px-4 py-3 text-left transition-colors ${
                      inspected
                        ? 'border-amber-500 bg-slate-800/90'
                        : 'border-slate-800 bg-slate-950/50 hover:border-slate-700 hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="min-w-0 pr-3">
                      <div className="truncate font-semibold text-white">{v.name}</div>
                      <div className="text-xs text-slate-400">
                        {v.category} · {v.drivetrain} · {v.mass} kg
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      {active ? (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400">
                          <Check className="h-3.5 w-3.5" /> Selected
                        </span>
                      ) : owned ? (
                        <span className="text-xs font-medium text-emerald-400">Owned</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-bold text-yellow-400">
                          <Lock className="h-3 w-3" /> {v.price.toLocaleString()}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Vehicle Showroom & Stats */}
          <div className="flex flex-col justify-between p-6 md:col-span-7">
            <div className="space-y-5">
              {/* Live Animated Preview Canvas */}
              <div className="relative h-44 w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
                <VehiclePreviewCanvas vehicleId={spec.id} className="h-full w-full" />
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display text-3xl font-extrabold text-white">{spec.name}</h3>
                  <span className="text-xs font-medium text-slate-400">
                    {spec.category} · {spec.drivetrain} · {spec.mass} kg
                  </span>
                </div>
                <p className="text-sm text-slate-300">{spec.description}</p>
              </div>

              {/* Stat Bars */}
              <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
                {statRows.map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-400">{row.label}</span>
                      <span className="font-mono-tabular font-semibold text-slate-100">{row.value}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-amber-500 transition-[width] duration-200"
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer Action Buttons */}
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
              {isUnlocked ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectVehicle(spec.id);
                      onOpenUpgrades();
                    }}
                    className="h-11 rounded-lg border border-slate-700 bg-slate-800 px-5 text-sm font-semibold text-slate-100 hover:bg-slate-700 whitespace-nowrap shrink-0"
                  >
                    Upgrade This Vehicle
                  </button>
                  <button
                    type="button"
                    disabled={isSelected}
                    onClick={() => onSelectVehicle(spec.id)}
                    className={`h-11 rounded-lg px-6 text-sm font-bold whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/40 cursor-default'
                        : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                    }`}
                  >
                    {isSelected ? 'Currently Selected' : 'Select Vehicle'}
                  </button>
                </>
              ) : (
                <div className="flex w-full flex-wrap items-center justify-between gap-4">
                  <div className="space-y-0.5 text-sm text-slate-400">
                    <div>
                      Price: <span className="font-mono-tabular font-bold text-yellow-400">{spec.price.toLocaleString()} coins</span>
                    </div>
                    {unlockMap && spec.unlockMapDistanceMeters && (
                      <div className="text-xs text-sky-300">
                        Or reach <span className="font-mono-tabular font-bold">{spec.unlockMapDistanceMeters}m</span> on{' '}
                        {unlockMap.name} ({unlockMapProgress}/{spec.unlockMapDistanceMeters}m)
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!canAfford}
                    onClick={() => onUnlockVehicle(spec.id)}
                    className={`h-11 rounded-lg px-6 text-sm font-bold whitespace-nowrap shrink-0 ${
                      canAfford
                        ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {canAfford ? `Unlock for ${spec.price.toLocaleString()}` : `Need ${(spec.price - saveData.coins).toLocaleString()} More Coins`}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
