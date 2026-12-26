import React, { useState } from 'react';
import { ArrowUpCircle, Coins, X } from 'lucide-react';
import {
  DEFAULT_UPGRADES,
  getEffectiveStats,
  getUpgradeCost,
  UPGRADE_INFO,
  VEHICLES,
} from '../data/vehicles';
import { SaveData, UpgradeKey, VehicleId } from '../types/game';
import { VehiclePreviewCanvas } from './VehiclePreviewCanvas';

interface UpgradeShopModalProps {
  saveData: SaveData;
  onClose: () => void;
  onPurchaseUpgrade: (vehicleId: VehicleId, key: UpgradeKey) => void;
}

const UPGRADE_KEYS: UpgradeKey[] = [
  'engine',
  'suspension',
  'tires',
  'brakes',
  'armor',
  'fuel',
];

export const UpgradeShopModal: React.FC<UpgradeShopModalProps> = ({
  saveData,
  onClose,
  onPurchaseUpgrade,
}) => {
  const [targetVehicle, setTargetVehicle] = useState<VehicleId>(saveData.selectedVehicle);

  const spec = VEHICLES.find((v) => v.id === targetVehicle) || VEHICLES[0];
  const upgrades = saveData.upgrades[targetVehicle] || DEFAULT_UPGRADES;
  const eff = getEffectiveStats(targetVehicle, upgrades);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/90 p-4">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-wide text-white">Upgrade Workshop</h2>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-sm font-bold text-yellow-400">
              <Coins className="h-4 w-4" />
              <span className="font-mono-tabular text-white">{saveData.coins.toLocaleString()}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close upgrade shop"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Owned Vehicle Switcher */}
        <div className="flex items-center gap-2 overflow-x-auto border-b border-slate-800 bg-slate-950/50 px-6 py-3">
          {saveData.unlockedVehicles.map((id) => {
            const v = VEHICLES.find((item) => item.id === id);
            if (!v) return null;
            const active = targetVehicle === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTargetVehicle(id)}
                className={`h-9 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {v.name}
              </button>
            );
          })}
        </div>

        <div className="grid flex-1 overflow-y-auto p-6 md:grid-cols-12 md:gap-6">
          {/* Left: Preview & Resulting Telemetry */}
          <div className="mb-6 space-y-4 md:col-span-4 md:mb-0">
            <div className="h-40 w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
              <VehiclePreviewCanvas vehicleId={spec.id} className="h-full w-full" />
            </div>
            <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-sm">
              <div className="font-display text-xl font-bold text-white">{spec.name}</div>
              <div className="flex justify-between text-xs text-slate-400">
                <span>Top Speed</span>
                <span className="font-mono-tabular font-semibold text-slate-100">{Math.round(eff.topSpeedKmh)} km/h</span>
              </div>
              <div className="flex justify-between text-xs text-slate-400">
                <span>Max Armor HP</span>
                <span className="font-mono-tabular font-semibold text-slate-100">{eff.maxHp} HP</span>
              </div>
              <div className="flex justify-between text-xs text-slate-400">
                <span>Surface Grip</span>
                <span className="font-mono-tabular font-semibold text-slate-100">{Math.round(eff.gripMultiplier * 100)}%</span>
              </div>
              <div className="flex justify-between text-xs text-slate-400">
                <span>Fuel Reserve</span>
                <span className="font-mono-tabular font-semibold text-slate-100">{Math.round(eff.fuelCapacity)}s</span>
              </div>
            </div>
          </div>

          {/* Right: 6 Upgrade Modules */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:col-span-8">
            {UPGRADE_KEYS.map((key) => {
              const info = UPGRADE_INFO[key];
              const level = upgrades[key];
              const maxed = level >= 5;
              const cost = getUpgradeCost(key, level);
              const canAfford = saveData.coins >= cost;

              return (
                <div
                  key={key}
                  className="flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-950/60 p-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{info.label}</span>
                      <span className="font-mono-tabular text-xs font-bold text-amber-400">
                        Lv {level} / 5
                      </span>
                    </div>

                    {/* 5 Tier Pips */}
                    <div className="grid grid-cols-5 gap-1.5">
                      {[0, 1, 2, 3, 4].map((pip) => (
                        <div
                          key={pip}
                          className={`h-2 rounded-sm ${
                            pip < level ? 'bg-amber-500' : 'bg-slate-800'
                          }`}
                        />
                      ))}
                    </div>

                    <p className="text-xs text-slate-400">{info.description}</p>
                    <div className="text-xs font-medium text-emerald-400">
                      Current: {info.effectLabel(level)}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={maxed || !canAfford}
                    onClick={() => onPurchaseUpgrade(targetVehicle, key)}
                    className={`mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-lg text-xs font-bold ${
                      maxed
                        ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 cursor-default'
                        : canAfford
                          ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {maxed ? (
                      'Max Level'
                    ) : (
                      <>
                        <ArrowUpCircle className="h-4 w-4" />
                        <span>Upgrade · {cost.toLocaleString()} Coins</span>
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
