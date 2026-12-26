import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Coins,
  Fuel,
  Hand,
  Pause,
  RotateCcw,
  RotateCw,
  Route,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MAP_BY_ID } from '../data/maps';
import { HudSnapshot, MapId, TouchControlsMode } from '../types/game';
import { TouchControlKey } from './GameCanvas';

interface GameHUDProps {
  hud: HudSnapshot;
  mapId: MapId;
  bestDistance: number;
  muted: boolean;
  touchMode: TouchControlsMode;
  onPause: () => void;
  onToggleMute: () => void;
  onTouchInput: (control: TouchControlKey, pressed: boolean) => void;
}

function formatDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${meters} m`;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  mapId,
  bestDistance,
  muted,
  touchMode,
  onPause,
  onToggleMute,
  onTouchInput,
}) => {
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    const check = () => {
      const hasTouch =
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.innerWidth < 900;
      setIsTouchDevice(hasTouch);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const showTouchPedals =
    touchMode === 'always' || (touchMode === 'auto' && isTouchDevice);

  const mapSpec = MAP_BY_ID[mapId];
  const hpPct = Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100));
  const fuelPct = Math.max(0, Math.min(100, (hud.fuel / hud.maxFuel) * 100));

  const hpStatusText =
    hpPct > 70 ? 'INTACT' : hpPct > 35 ? 'DAMAGED' : 'CRITICAL';
  const hpBarColor =
    hpPct > 60 ? 'bg-emerald-500' : hpPct > 30 ? 'bg-amber-500' : 'bg-red-500';
  const fuelBarColor = fuelPct > 30 ? 'bg-amber-400' : 'bg-red-500';

  // Animated speedometer needle scaled to vehicle top speed + redline zone
  const dialMax = Math.max(150, Math.ceil((hud.topSpeedKmh * 1.15) / 10) * 10);
  const clampedSpeed = Math.max(0, Math.min(dialMax, hud.speedKmh));
  const speedRatio = clampedSpeed / dialMax;
  const needleAngle = -125 + speedRatio * 250;
  const arcTotal = 88;
  const redlineArcLen = arcTotal * 0.18;

  const reverseSpeed = hud.signedSpeedKmh < 0 ? Math.abs(hud.signedSpeedKmh) : 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5">
      {/* Top Perimeter Telemetry Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* Top-Left: Distance, Coins, Map & Surface */}
        <div className="flex items-center gap-4 rounded-lg border border-slate-800/90 bg-slate-950/85 px-4 py-2 text-slate-100 shadow-sm">
          <div className="flex items-center gap-2.5">
            <Route className="h-5 w-5 text-amber-400 shrink-0" />
            <div>
              <div className="text-[11px] font-medium text-slate-400">
                {mapSpec.name} · {hud.surface.toUpperCase()}
              </div>
              <div className="font-mono-tabular text-xl font-bold leading-tight text-white">
                {formatDistance(hud.distanceMeters)}
                <span className="ml-1.5 text-xs font-normal text-slate-400">
                  / Best {formatDistance(Math.max(bestDistance, hud.peakDistanceMeters))}
                </span>
              </div>
            </div>
          </div>

          <div className="h-8 w-px bg-slate-800" />

          <div className="flex items-center gap-2">
            <Coins className="h-5 w-5 text-yellow-400 shrink-0" />
            <div>
              <div className="text-[11px] font-medium text-slate-400">Coins</div>
              <div className="font-mono-tabular text-lg font-bold leading-tight text-yellow-300">
                {hud.runCoins}
              </div>
            </div>
          </div>
        </div>

        {/* Center Alerts: Danger Warning + 360 Stunt Celebration */}
        <div className="flex flex-col items-center gap-1.5">
          {hud.dangerWarning && (
            <div
              className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-xs font-bold tracking-wide text-white shadow-lg ${
                hud.dangerWarning.includes('LOW FUEL')
                  ? 'border-amber-300/60 bg-amber-600/95'
                  : hud.dangerWarning.includes('OUT OF FUEL')
                    ? 'border-orange-300/60 bg-orange-600/95'
                    : 'border-red-400/50 bg-red-600/95'
              }`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{hud.dangerWarning}</span>
            </div>
          )}

          {hud.stuntBanner && (
            <div className="flex animate-bounce items-center gap-2 rounded-lg border border-yellow-300/80 bg-amber-500/95 px-4 py-1.5 text-sm font-extrabold tracking-wide text-slate-950 shadow-lg">
              <Sparkles className="h-4 w-4 shrink-0" />
              <span>{hud.stuntBanner}</span>
            </div>
          )}
        </div>

        {/* Top-Right: Animated Redline Speedometer, Health & Fuel, Mute & Pause */}
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <div className="flex items-center gap-4 rounded-lg border border-slate-800/90 bg-slate-950/85 px-4 py-2">
            {/* Animated SVG Speedometer with Redline & Reverse Readout */}
            <div className="flex items-center gap-2.5">
              <svg viewBox="0 0 48 48" className="h-12 w-12 shrink-0" aria-hidden="true">
                {/* Base Track */}
                <path
                  d="M 8 36 A 18 18 0 1 1 40 36"
                  fill="none"
                  stroke="#334155"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                {/* Redline Danger Zone */}
                <path
                  d="M 8 36 A 18 18 0 1 1 40 36"
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="4"
                  strokeOpacity={hud.isRedline ? '1' : '0.45'}
                  strokeDasharray={`${redlineArcLen} ${arcTotal}`}
                  strokeDashoffset={-(arcTotal - redlineArcLen)}
                  strokeLinecap="round"
                />
                {/* Active Speed Sweep */}
                <path
                  d="M 8 36 A 18 18 0 1 1 40 36"
                  fill="none"
                  stroke={hud.isRedline ? '#ef4444' : hud.isReversing ? '#38bdf8' : '#f59e0b'}
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={arcTotal}
                  strokeDashoffset={arcTotal - speedRatio * arcTotal}
                />
                {/* Smooth Animated Needle */}
                <g
                  transform={`translate(24,24) rotate(${needleAngle})`}
                  style={{ transition: 'transform 65ms linear' }}
                >
                  <line
                    x1="0"
                    y1="3"
                    x2="0"
                    y2="-15"
                    stroke={hud.isRedline ? '#fca5a5' : '#f8fafc'}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <circle
                    cx="0"
                    cy="0"
                    r="3.2"
                    fill={hud.isRedline ? '#ef4444' : hud.isReversing ? '#38bdf8' : '#f59e0b'}
                  />
                </g>
              </svg>
              <div className="min-w-[82px]">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                  <span className="text-slate-400">{hud.isReversing ? 'REVERSE' : 'SPEED'}</span>
                  {hud.isRedline && !hud.isReversing && (
                    <span className="rounded bg-red-600 px-1 py-0.2 text-[9px] font-extrabold text-white">
                      REDLINE
                    </span>
                  )}
                  {hud.isReversing && (
                    <span className="rounded bg-sky-600 px-1 py-0.2 text-[9px] font-extrabold text-white">
                      REV
                    </span>
                  )}
                </div>
                <div
                  className={`font-mono-tabular text-xl font-bold leading-tight ${
                    hud.isRedline
                      ? 'text-red-400'
                      : hud.isReversing
                        ? 'text-sky-300'
                        : 'text-amber-400'
                  }`}
                >
                  {hud.isReversing ? reverseSpeed : hud.speedKmh}{' '}
                  <span className="text-xs font-semibold text-slate-400">km/h</span>
                </div>
              </div>
            </div>

            <div className="h-8 w-px bg-slate-800" />

            {/* Vehicle Health & Fuel */}
            <div className="flex items-center gap-3">
              <div className="w-24 sm:w-32 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="flex items-center gap-1 text-slate-200">
                    <Shield className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{hpStatusText}</span>
                  </span>
                  <span className="font-mono-tabular text-slate-300">
                    {Math.round(hpPct)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-[width] duration-150 ${hpBarColor}`}
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
              </div>

              <div className="w-24 sm:w-28 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span className="flex items-center gap-1 text-slate-200">
                    <Fuel className="h-3.5 w-3.5 text-amber-400" />
                    <span>FUEL</span>
                  </span>
                  <span className="font-mono-tabular text-slate-300">
                    {Math.round(fuelPct)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full transition-[width] duration-150 ${fuelBarColor}`}
                    style={{ width: `${fuelPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-800/90 bg-slate-950/85 text-slate-200 transition-colors hover:bg-slate-800"
            >
              {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={onPause}
              aria-label="Pause game"
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-800/90 bg-slate-950/85 text-slate-100 transition-colors hover:bg-slate-800"
            >
              <Pause className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Live Control Indicators + Pedals */}
      <div className="flex flex-col gap-2">
        {/* Live Pedal & Air-Tilt Status Bar (always reflects real held keys or touch state) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-slate-800/90 bg-slate-950/80 px-3 py-1.5 text-xs shadow-sm">
            {/* Brake / Reverse Pedal Icon */}
            <div
              data-testid="indicator-brake"
              className={`flex items-center gap-1.5 rounded px-2 py-1 font-bold transition-transform duration-75 ${
                hud.controls.brake
                  ? hud.controls.mode === 'REVERSE'
                    ? 'scale-90 border border-sky-400 bg-sky-500/25 text-sky-300'
                    : 'scale-90 border border-red-400 bg-red-500/25 text-red-300'
                  : 'border border-slate-800 bg-slate-900/80 text-slate-500'
              }`}
            >
              <div
                className={`h-4 w-3 rounded-sm border transition-transform duration-75 ${
                  hud.controls.brake
                    ? hud.controls.mode === 'REVERSE'
                      ? 'translate-y-0.5 border-sky-300 bg-sky-400'
                      : 'translate-y-0.5 border-red-300 bg-red-500'
                    : 'border-slate-600 bg-slate-700'
                }`}
              />
              <span>{hud.controls.mode === 'REVERSE' ? 'REVERSE' : 'BRAKE'}</span>
            </div>

            {/* Accelerator Pedal Icon */}
            <div
              data-testid="indicator-gas"
              className={`flex items-center gap-1.5 rounded px-2 py-1 font-bold transition-transform duration-75 ${
                hud.controls.gas
                  ? 'scale-90 border border-emerald-400 bg-emerald-500/25 text-emerald-300'
                  : 'border border-slate-800 bg-slate-900/80 text-slate-500'
              }`}
            >
              <div
                className={`h-5 w-2.5 rounded-sm border transition-transform duration-75 ${
                  hud.controls.gas
                    ? 'translate-y-0.5 border-emerald-300 bg-emerald-400'
                    : 'border-slate-600 bg-slate-700'
                }`}
              />
              <span>ACCELERATING</span>
            </div>

            {/* Active Mode Text */}
            {hud.controls.mode !== 'COASTING' && (
              <span
                className={`hidden sm:inline-block rounded px-2 py-0.5 text-[11px] font-extrabold tracking-wider ${
                  hud.controls.mode === 'ACCELERATING'
                    ? 'bg-emerald-500 text-slate-950'
                    : hud.controls.mode === 'REVERSE'
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-red-500 text-white'
                }`}
              >
                {hud.controls.mode}
              </span>
            )}

            {/* Air Tilt / Handbrake Live Feedback */}
            {hud.controls.tiltBack && (
              <span className="rounded bg-sky-500/25 px-2 py-0.5 text-[11px] font-bold text-sky-300">
                TILT BACK (W)
              </span>
            )}
            {hud.controls.tiltForward && (
              <span className="rounded bg-sky-500/25 px-2 py-0.5 text-[11px] font-bold text-sky-300">
                TILT FWD (S)
              </span>
            )}
            {hud.controls.handbrake && (
              <span className="rounded bg-amber-500/25 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                HANDBRAKE
              </span>
            )}
          </div>

          {hud.airTimeSeconds > 0.25 && (
            <div className="rounded-lg border border-sky-500/40 bg-slate-950/85 px-3 py-1.5 font-mono-tabular text-xs font-bold text-sky-300">
              AIRBORNE {hud.airTimeSeconds.toFixed(1)}s
            </div>
          )}
        </div>

        {/* Touch Pedals OR Desktop Control Legend */}
        {showTouchPedals ? (
          <div className="pointer-events-none flex items-end justify-between gap-3 pb-1">
            {/* Left: Brake / Reverse + Handbrake */}
            <div className="pointer-events-auto flex items-end gap-2">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onTouchInput('brake', true);
                }}
                onPointerUp={() => onTouchInput('brake', false)}
                onPointerCancel={() => onTouchInput('brake', false)}
                className={`flex h-20 w-24 touch-none flex-col items-center justify-center gap-1 rounded-xl border-2 transition-transform ${
                  hud.controls.brake
                    ? hud.controls.mode === 'REVERSE'
                      ? 'scale-95 border-sky-400 bg-sky-600/80 text-white'
                      : 'scale-95 border-red-400 bg-red-600/80 text-white'
                    : 'border-red-500/70 bg-slate-950/85 text-white'
                }`}
              >
                <ArrowLeft className="h-5 w-5 text-red-300" />
                <span className="font-display text-base font-extrabold tracking-wide">
                  {hud.controls.mode === 'REVERSE' ? 'REVERSE' : 'BRAKE'}
                </span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onTouchInput('handbrake', true);
                }}
                onPointerUp={() => onTouchInput('handbrake', false)}
                onPointerCancel={() => onTouchInput('handbrake', false)}
                className={`flex h-16 w-16 touch-none flex-col items-center justify-center gap-0.5 rounded-xl border text-[11px] font-bold transition-transform ${
                  hud.controls.handbrake
                    ? 'scale-95 border-amber-400 bg-amber-600/80 text-white'
                    : 'border-slate-600/80 bg-slate-950/85 text-slate-200'
                }`}
              >
                <Hand className="h-4 w-4 text-amber-400" />
                <span>LOCK</span>
              </button>
            </div>

            {/* Right: Air Tilt Back/Forward + Gas Accelerator */}
            <div className="pointer-events-auto flex items-end gap-2">
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  aria-label="Tilt back"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onTouchInput('tiltBack', true);
                  }}
                  onPointerUp={() => onTouchInput('tiltBack', false)}
                  onPointerCancel={() => onTouchInput('tiltBack', false)}
                  className={`flex h-11 w-14 touch-none items-center justify-center rounded-lg border transition-transform ${
                    hud.controls.tiltBack
                      ? 'scale-95 border-sky-300 bg-sky-600/80 text-white'
                      : 'border-sky-500/50 bg-slate-950/85 text-sky-300'
                  }`}
                >
                  <RotateCcw className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  aria-label="Tilt forward"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    onTouchInput('tiltForward', true);
                  }}
                  onPointerUp={() => onTouchInput('tiltForward', false)}
                  onPointerCancel={() => onTouchInput('tiltForward', false)}
                  className={`flex h-11 w-14 touch-none items-center justify-center rounded-lg border transition-transform ${
                    hud.controls.tiltForward
                      ? 'scale-95 border-sky-300 bg-sky-600/80 text-white'
                      : 'border-sky-500/50 bg-slate-950/85 text-sky-300'
                  }`}
                >
                  <RotateCw className="h-5 w-5" />
                </button>
              </div>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  onTouchInput('gas', true);
                }}
                onPointerUp={() => onTouchInput('gas', false)}
                onPointerCancel={() => onTouchInput('gas', false)}
                className={`flex h-20 w-28 touch-none flex-col items-center justify-center gap-1 rounded-xl border-2 transition-transform ${
                  hud.controls.gas
                    ? 'scale-95 border-emerald-300 bg-emerald-600/85 text-white'
                    : 'border-emerald-500/80 bg-slate-950/85 text-white'
                }`}
              >
                <ArrowRight className="h-5 w-5 text-emerald-300" />
                <span className="font-display text-base font-extrabold tracking-wide">GAS</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="hidden sm:flex items-center justify-between">
            <div className="rounded-md bg-slate-950/70 px-3 py-1 text-[11px] font-medium text-slate-300">
              D / → Accelerate · A / ← Brake &amp; Reverse · W / ↑ Flip Back · S / ↓ Flip Forward · Space Handbrake
            </div>
            {hud.stuntCount > 0 && (
              <div className="rounded-md bg-slate-950/80 px-3 py-1 font-mono-tabular text-xs font-bold text-amber-300">
                360° STUNTS: {hud.stuntCount}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
