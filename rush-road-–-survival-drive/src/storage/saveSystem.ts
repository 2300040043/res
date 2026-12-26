import { MAPS } from '../data/maps';
import { DEFAULT_UPGRADES, VEHICLES } from '../data/vehicles';
import { MapId, SaveData, VehicleId, VehicleUpgrades } from '../types/game';

const STORAGE_KEY = 'rush_road_survival_save_v1';
const CURRENT_VERSION = 1;

const VALID_VEHICLE_IDS = new Set<VehicleId>(VEHICLES.map((v) => v.id));
const VALID_MAP_IDS = new Set<MapId>(MAPS.map((m) => m.id));

function createInitialUpgrades(): Record<VehicleId, VehicleUpgrades> {
  const rec = {} as Record<VehicleId, VehicleUpgrades>;
  for (const v of VEHICLES) {
    rec[v.id] = { ...DEFAULT_UPGRADES };
  }
  return rec;
}

export function createDefaultSaveData(): SaveData {
  return {
    version: CURRENT_VERSION,
    bestDistance: 0,
    totalDistance: 0,
    coins: 150,
    selectedVehicle: 'trailblazer',
    selectedMap: 'green_hills',
    unlockedVehicles: ['trailblazer'],
    unlockedMaps: ['green_hills'],
    upgrades: createInitialUpgrades(),
    bestDistanceByMap: {},
    settings: {
      musicVolume: 0.55,
      sfxVolume: 0.75,
      muted: false,
      touchControls: 'auto',
    },
  };
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function clampFloat(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function loadSaveData(): SaveData {
  const fallback = createDefaultSaveData();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SaveData> | null;
    if (!parsed || typeof parsed !== 'object') return fallback;

    const unlockedVehicles: VehicleId[] = Array.isArray(parsed.unlockedVehicles)
      ? Array.from(new Set(parsed.unlockedVehicles.filter((id): id is VehicleId => VALID_VEHICLE_IDS.has(id as VehicleId))))
      : ['trailblazer'];
    if (!unlockedVehicles.includes('trailblazer')) unlockedVehicles.unshift('trailblazer');

    const unlockedMaps: MapId[] = Array.isArray(parsed.unlockedMaps)
      ? Array.from(new Set(parsed.unlockedMaps.filter((id): id is MapId => VALID_MAP_IDS.has(id as MapId))))
      : ['green_hills'];
    if (!unlockedMaps.includes('green_hills')) unlockedMaps.unshift('green_hills');

    const selectedVehicle: VehicleId =
      parsed.selectedVehicle && unlockedVehicles.includes(parsed.selectedVehicle)
        ? parsed.selectedVehicle
        : 'trailblazer';

    const selectedMap: MapId =
      parsed.selectedMap && unlockedMaps.includes(parsed.selectedMap)
        ? parsed.selectedMap
        : 'green_hills';

    const upgrades = createInitialUpgrades();
    if (parsed.upgrades && typeof parsed.upgrades === 'object') {
      for (const v of VEHICLES) {
        const savedU = parsed.upgrades[v.id];
        if (savedU && typeof savedU === 'object') {
          upgrades[v.id] = {
            engine: clampInt(savedU.engine, 0, 5, 0),
            suspension: clampInt(savedU.suspension, 0, 5, 0),
            tires: clampInt(savedU.tires, 0, 5, 0),
            brakes: clampInt(savedU.brakes, 0, 5, 0),
            armor: clampInt(savedU.armor, 0, 5, 0),
            fuel: clampInt(savedU.fuel, 0, 5, 0),
          };
        }
      }
    }

    const bestDistanceByMap: Partial<Record<MapId, number>> = {};
    if (parsed.bestDistanceByMap && typeof parsed.bestDistanceByMap === 'object') {
      for (const m of MAPS) {
        const val = parsed.bestDistanceByMap[m.id];
        if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
          bestDistanceByMap[m.id] = Math.round(val);
        }
      }
    }

    const parsedTotalDistance = clampInt(parsed.totalDistance, 0, 99999999, 0);
    for (const m of MAPS) {
      if (parsedTotalDistance >= m.unlockDistanceMeters && !unlockedMaps.includes(m.id)) {
        unlockedMaps.push(m.id);
      }
    }

    for (const v of VEHICLES) {
      if (
        v.unlockMapId &&
        v.unlockMapDistanceMeters &&
        (bestDistanceByMap[v.unlockMapId] || 0) >= v.unlockMapDistanceMeters &&
        !unlockedVehicles.includes(v.id)
      ) {
        unlockedVehicles.push(v.id);
      }
    }

    const s = parsed.settings;
    const touchMode =
      s?.touchControls === 'always' || s?.touchControls === 'off' || s?.touchControls === 'auto'
        ? s.touchControls
        : 'auto';

    return {
      version: CURRENT_VERSION,
      bestDistance: clampInt(parsed.bestDistance, 0, 9999999, 0),
      totalDistance: parsedTotalDistance,
      coins: clampInt(parsed.coins, 0, 99999999, 150),
      selectedVehicle,
      selectedMap,
      unlockedVehicles,
      unlockedMaps,
      upgrades,
      bestDistanceByMap,
      settings: {
        musicVolume: clampFloat(s?.musicVolume, 0, 1, 0.55),
        sfxVolume: clampFloat(s?.sfxVolume, 0, 1, 0.75),
        muted: typeof s?.muted === 'boolean' ? s.muted : false,
        touchControls: touchMode,
      },
    };
  } catch {
    return fallback;
  }
}

export function saveGameData(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota or storage restriction errors safely
  }
}

export function resetSaveData(): SaveData {
  const fresh = createDefaultSaveData();
  saveGameData(fresh);
  return fresh;
}
