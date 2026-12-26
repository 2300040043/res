import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  GalleryHorizontal,
  LayoutGrid,
  Lock,
  MapPin,
  Unlock,
  X,
} from 'lucide-react';
import { MAPS } from '../data/maps';
import { preloadMapAsset } from '../engine/AssetLoader';
import { MapId, MapSpec, SaveData } from '../types/game';

interface MapSelectModalProps {
  saveData: SaveData;
  onClose: () => void;
  onSelectMap: (id: MapId) => void;
  onUnlockMapWithCoins: (id: MapId) => void;
}

export const MapSelectModal: React.FC<MapSelectModalProps> = ({
  saveData,
  onClose,
  onSelectMap,
  onUnlockMapWithCoins,
}) => {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [scrollOpenMode, setScrollOpenMode] = useState<boolean>(false);
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const carouselContainerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    // Preload map previews smoothly in background when Map Select opens
    MAPS.forEach((m) => {
      if (m.imagePath) {
        preloadMapAsset(m.id).catch(() => {});
      }
    });
  }, []);

  const scrollVerticalBy = (delta: number) => {
    gridContainerRef.current?.scrollBy({ top: delta, behavior: 'smooth' });
  };

  const scrollHorizontalBy = (delta: number) => {
    carouselContainerRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const scrollToMap = (id: MapId) => {
    const el = cardRefs.current[id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    }
  };

  const renderPreview = (m: MapSpec, unlocked: boolean) => {
    const showFallback = !m.imagePath || failedImages[m.id];
    return (
      <div
        className="relative h-full w-full"
        style={{
          background: `linear-gradient(180deg, ${m.skyTop} 0%, ${m.skyBottom} 65%, ${m.soilTop} 100%)`,
        }}
      >
        {!showFallback ? (
          <img
            src={m.imagePath!}
            alt={`${m.name} terrain preview`}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailedImages((prev) => ({ ...prev, [m.id]: true }))}
            className={`h-full w-full object-cover ${!unlocked ? 'brightness-60 grayscale-[35%]' : ''}`}
          />
        ) : (
          <svg
            viewBox="0 0 320 144"
            className={`h-full w-full ${!unlocked ? 'brightness-65 saturate-75' : ''}`}
            preserveAspectRatio="xMidYMid slice"
          >
            <defs>
              <linearGradient id={`grad-${m.id}-${scrollOpenMode ? 's' : 'g'}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={m.skyTop} />
                <stop offset="100%" stopColor={m.skyBottom} />
              </linearGradient>
            </defs>
            <rect width="320" height="144" fill={`url(#grad-${m.id}-${scrollOpenMode ? 's' : 'g'})`} />
            <path d="M0 144 L0 94 Q80 70 160 96 T320 82 L320 144 Z" fill={m.horizonColor} opacity="0.85" />
            <path d="M0 144 L0 120 Q160 108 320 124 L320 144 Z" fill={m.soilTop} />
          </svg>
        )}
      </div>
    );
  };

  const renderMapCard = (m: MapSpec, index: number, carouselCard: boolean) => {
    const unlocked =
      m.unlockCoins === 0 ||
      saveData.unlockedMaps.includes(m.id) ||
      saveData.totalDistance >= m.unlockDistanceMeters;
    const selected = saveData.selectedMap === m.id;
    const canAfford = saveData.coins >= m.unlockCoins;
    const mapBest = saveData.bestDistanceByMap[m.id] || 0;
    const priceText = m.unlockCoins === 0 ? 'FREE' : `${m.unlockCoins.toLocaleString()} Coins`;

    return (
      <div
        key={m.id}
        ref={(el) => {
          cardRefs.current[m.id] = el;
        }}
        className={`flex flex-col overflow-hidden rounded-xl border transition-all ${
          carouselCard ? 'w-[285px] shrink-0 snap-center sm:w-[320px]' : ''
        } ${
          selected
            ? 'border-2 border-amber-400 bg-slate-800/90 shadow-lg shadow-amber-500/15 ring-2 ring-amber-400/25'
            : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
        }`}
      >
        {/* Artwork Banner */}
        <div className="relative h-40 w-full overflow-hidden bg-slate-950">
          {renderPreview(m, unlocked)}

          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/25 to-transparent" />

          {/* Top Card Markers: Map Order & Price / Active Status */}
          <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2">
            <span className="rounded bg-slate-950/80 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-slate-200 border border-slate-700/70">
              MAP {index + 1}
            </span>

            {selected ? (
              <span className="inline-flex items-center gap-1 rounded bg-amber-400 px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-slate-950 shadow">
                <Check className="h-3 w-3 stroke-[3]" /> SELECTED
              </span>
            ) : m.unlockCoins === 0 ? (
              <span className="rounded bg-emerald-500/90 px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-slate-950">
                FREE
              </span>
            ) : unlocked ? (
              <span className="rounded bg-slate-900/90 px-2 py-0.5 text-[11px] font-bold text-emerald-400 border border-emerald-500/40">
                UNLOCKED
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded bg-slate-950/85 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-yellow-400 border border-yellow-500/40">
                <Coins className="h-3 w-3" /> {priceText}
              </span>
            )}
          </div>

          <div className="absolute bottom-2.5 left-3 right-3">
            <h3 className="font-display text-xl font-extrabold tracking-wide text-white drop-shadow">{m.name}</h3>
            <p className="truncate text-xs text-slate-300">{m.subtitle}</p>
          </div>
        </div>

        {/* Details */}
        <div className="flex flex-1 flex-col justify-between space-y-4 p-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
              <span className="font-semibold text-slate-200">{m.difficultyLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">
                {m.surfacePrimary} & {m.surfaceSecondary}
              </span>
              <span aria-hidden="true">·</span>
              <span className={m.unlockCoins === 0 ? 'font-bold text-emerald-400' : 'font-mono-tabular font-semibold text-yellow-400'}>
                {priceText}
              </span>
              {mapBest > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular text-amber-400">Best {mapBest}m</span>
                </>
              )}
            </div>
            <p className="text-xs leading-relaxed text-slate-300">{m.description}</p>
          </div>

          {/* Action Footer */}
          {unlocked ? (
            <button
              type="button"
              onClick={() => {
                onSelectMap(m.id);
                onClose();
              }}
              className={`flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-bold transition-colors ${
                selected
                  ? 'border border-amber-400/60 bg-amber-500/20 text-amber-300'
                  : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
              }`}
            >
              {selected ? (
                <>
                  <Check className="h-4 w-4" /> Selected Map
                </>
              ) : (
                <>
                  <MapPin className="h-4 w-4" /> Select Map
                </>
              )}
            </button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="flex items-center gap-1">
                  <Lock className="h-3.5 w-3.5" /> Or reach {m.unlockDistanceMeters.toLocaleString()}m total
                </span>
                <span className="font-mono-tabular">
                  {Math.min(100, Math.round((saveData.totalDistance / m.unlockDistanceMeters) * 100))}%
                </span>
              </div>
              <button
                type="button"
                disabled={!canAfford}
                onClick={() => onUnlockMapWithCoins(m.id)}
                className={`flex h-10 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold tracking-wide transition-colors ${
                  canAfford
                    ? 'border border-yellow-400/60 bg-yellow-500/15 text-yellow-300 hover:bg-yellow-500 hover:text-slate-950'
                    : 'cursor-not-allowed border border-slate-800 bg-slate-900 text-slate-500'
                }`}
              >
                <Unlock className="h-3.5 w-3.5" />
                <span>UNLOCK · {m.unlockCoins.toLocaleString()} COINS</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/90 p-2.5 sm:p-4">
      <div className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="font-display text-2xl font-extrabold tracking-wide text-white">Select Environment</h2>
            <span className="text-xs font-medium text-slate-400">
              {MAPS.length} Maps · Driven:{' '}
              <span className="font-mono-tabular text-slate-200">{saveData.totalDistance.toLocaleString()}m</span>
            </span>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setScrollOpenMode((prev) => !prev)}
              className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                scrollOpenMode
                  ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {scrollOpenMode ? (
                <>
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>Grid View</span>
                </>
              ) : (
                <>
                  <GalleryHorizontal className="h-3.5 w-3.5" />
                  <span>Scroll View</span>
                </>
              )}
            </button>

            <div className="flex items-center gap-1.5 text-sm font-bold text-yellow-400">
              <Coins className="h-4 w-4" />
              <span className="font-mono-tabular text-white">{saveData.coins.toLocaleString()}</span>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close map selection"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 sm:h-10 sm:w-10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Quick-Scroll Map Strip & Scroll Controls */}
        <div className="flex shrink-0 items-center gap-2 border-b border-slate-800/80 bg-slate-950/50 px-4 py-2 sm:px-6">
          <div className="rush-scrollbar flex flex-1 items-center gap-1.5 overflow-x-auto touch-pan-x pb-0.5">
            {MAPS.map((m) => {
              const unlocked =
                m.unlockCoins === 0 ||
                saveData.unlockedMaps.includes(m.id) ||
                saveData.totalDistance >= m.unlockDistanceMeters;
              const selected = saveData.selectedMap === m.id;
              return (
                <button
                  key={`jump-${m.id}`}
                  type="button"
                  onClick={() => scrollToMap(m.id)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    selected
                      ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                      : unlocked
                        ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-slate-500'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {!unlocked && <Lock className="h-3 w-3 text-slate-500" />}
                  <span>{m.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {scrollOpenMode ? (
              <>
                <button
                  type="button"
                  aria-label="Scroll maps left"
                  onClick={() => scrollHorizontalBy(-340)}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Scroll maps right"
                  onClick={() => scrollHorizontalBy(340)}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-label="Scroll maps up"
                  onClick={() => scrollVerticalBy(-320)}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Scroll maps down"
                  onClick={() => scrollVerticalBy(320)}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Map Browser Body: Smooth Horizontal Carousel OR Smooth Vertical Scroll Grid */}
        {scrollOpenMode ? (
          <div className="relative flex flex-1 min-h-0 items-start overflow-y-auto overscroll-contain touch-pan-y p-4 sm:items-center sm:p-6">
            <button
              type="button"
              aria-label="Previous maps"
              onClick={() => scrollHorizontalBy(-340)}
              className="mr-3 hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/90 text-white hover:bg-slate-700 sm:flex"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <div
              ref={carouselContainerRef}
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
              className="rush-scrollbar flex flex-1 gap-4 overflow-x-auto overscroll-contain touch-pan-x snap-x snap-mandatory scroll-smooth pb-3"
            >
              {MAPS.map((m, idx) => renderMapCard(m, idx, true))}
            </div>

            <button
              type="button"
              aria-label="Next maps"
              onClick={() => scrollHorizontalBy(340)}
              className="ml-3 hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-800/90 text-white hover:bg-slate-700 sm:flex"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        ) : (
          <div
            ref={gridContainerRef}
            style={{ WebkitOverflowScrolling: 'touch' }}
            className="rush-scrollbar grid flex-1 min-h-0 grid-cols-1 gap-4 overflow-y-auto overscroll-contain touch-pan-y scroll-smooth p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3"
          >
            {MAPS.map((m, idx) => renderMapCard(m, idx, false))}
          </div>
        )}
      </div>
    </div>
  );
};
