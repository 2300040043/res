import { MAP_BY_ID, TITLE_KEY_ART_PATH } from '../data/maps';
import { MapId } from '../types/game';

const imageCache = new Map<string, HTMLImageElement>();
const loadingPromises = new Map<string, Promise<HTMLImageElement | null>>();

export function getLoadedImage(path: string | null): HTMLImageElement | null {
  if (!path) return null;
  const img = imageCache.get(path);
  if (img && img.complete && img.naturalWidth > 0) {
    return img;
  }
  return null;
}

export function loadImageAsset(path: string): Promise<HTMLImageElement | null> {
  const existing = imageCache.get(path);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  const pending = loadingPromises.get(path);
  if (pending) return pending;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      imageCache.set(path, img);
      loadingPromises.delete(path);
      resolve(img);
    };
    img.onerror = () => {
      loadingPromises.delete(path);
      resolve(null);
    };
    img.src = path;
  });

  loadingPromises.set(path, promise);
  return promise;
}

export function preloadMapAsset(mapId: MapId): Promise<HTMLImageElement | null> {
  const map = MAP_BY_ID[mapId];
  if (!map || !map.imagePath) return Promise.resolve(null);
  return loadImageAsset(map.imagePath);
}

export async function preloadInitialBundle(
  initialMapId: MapId,
  onProgress: (percent: number, label: string) => void
): Promise<void> {
  const tasks: Array<{ label: string; run: () => Promise<unknown> }> = [
    {
      label: 'Loading typography & engine systems...',
      run: () => (document.fonts ? document.fonts.ready : Promise.resolve()),
    },
    {
      label: 'Loading title key art...',
      run: () => loadImageAsset(TITLE_KEY_ART_PATH),
    },
  ];

  const initialMap = MAP_BY_ID[initialMapId];
  if (initialMap?.imagePath) {
    tasks.push({
      label: `Loading ${initialMap.name} terrain backdrop...`,
      run: () => loadImageAsset(initialMap.imagePath!),
    });
  }

  let completed = 0;
  onProgress(5, tasks[0].label);

  for (let i = 0; i < tasks.length; i++) {
    onProgress(Math.round((completed / tasks.length) * 90) + 5, tasks[i].label);
    await tasks[i].run();
    completed++;
    onProgress(Math.round((completed / tasks.length) * 95), tasks[i].label);
  }

  onProgress(100, 'Ready to drive');
}
