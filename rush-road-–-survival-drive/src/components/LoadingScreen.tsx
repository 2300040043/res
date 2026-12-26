import React from 'react';

interface LoadingScreenProps {
  progress: number;
  statusLabel: string;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ progress, statusLabel }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 px-6 text-slate-50">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <svg
            viewBox="0 0 340 64"
            className="mx-auto h-14 w-auto"
            aria-label="Rush Road"
          >
            <path
              d="M8 52 L28 12 H76 L68 24 H38 L32 35 H62 L55 47 H26 L20 52 Z"
              fill="#f59e0b"
            />
            <text
              x="86"
              y="46"
              fill="#f8fafc"
              fontFamily="'Barlow Condensed', sans-serif"
              fontWeight="800"
              fontStyle="italic"
              fontSize="44"
              letterSpacing="2"
            >
              RUSH ROAD
            </text>
          </svg>
          <p className="text-sm font-medium text-slate-400">Survival Drive</p>
        </div>

        <div className="space-y-2">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-amber-500 transition-[width] duration-200 ease-out"
              style={{ width: `${clamped}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="truncate pr-4">{statusLabel}</span>
            <span className="font-mono-tabular font-semibold text-slate-200">{clamped}%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
