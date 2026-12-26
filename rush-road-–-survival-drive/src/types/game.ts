export type GameState =
  | 'LOADING'
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'PAUSED'
  | 'GAME_OVER';

export type ModalView =
  | 'NONE'
  | 'GARAGE'
  | 'MAPS'
  | 'UPGRADES'
  | 'SETTINGS';

export type VehicleId =
  | 'trailblazer'
  | 'apex_gt'
  | 'ridgeback_suv'
  | 'arctic_frost'
  | 'ice_slider'
  | 'stratos_rally'
  | 'ironclad_monster'
  | 'v8_dominator'
  | 'volt_x'
  | 'titan_4x4';

export type MapId =
  | 'green_hills'
  | 'desert_dunes'
  | 'snow_mountains'
  | 'night_city'
  | 'jungle_road'
  | 'volcano_valley'
  | 'red_canyon'
  | 'neon_highway'
  | 'lunar_crater';

export type UpgradeKey =
  | 'engine'
  | 'suspension'
  | 'tires'
  | 'brakes'
  | 'armor'
  | 'fuel';

export type SurfaceType = 'road' | 'dirt' | 'sand' | 'snow' | 'ice' | 'bridge' | 'mud';

export type Drivetrain = 'FWD' | 'RWD' | 'AWD';

export type EngineProfile =
  | 'pickup_i4'
  | 'sports_twin'
  | 'suv_v6'
  | 'frost_diesel'
  | 'turbo_rally'
  | 'diesel_monster'
  | 'v8_muscle'
  | 'ev_whine'
  | 'heavy_4x4';

export interface VehicleUpgrades {
  engine: number; // 0..5
  suspension: number; // 0..5
  tires: number; // 0..5
  brakes: number; // 0..5
  armor: number; // 0..5
  fuel: number; // 0..5
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  category: string;
  description: string;
  price: number;
  drivetrain: Drivetrain;
  engineProfile: EngineProfile;
  // Base visual & chassis geometry (world px, 28px = 1m)
  length: number;
  height: number;
  wheelBase: number;
  wheelRadius: number;
  suspensionRest: number;
  suspensionTravel: number;
  // Base physics stats
  topSpeedKmh: number;
  accelPower: number; // drive torque factor
  suspensionStiffness: number;
  suspensionDamping: number;
  mass: number; // kg-equivalent
  gripMultiplier: number;
  maxHp: number;
  brakePower: number;
  airControlTorque: number;
  fuelCapacity: number; // seconds-equivalent
  fuelBurnRate: number;
  crushPower: number; // obstacle resistance 0..1
  // Physics & specialty traits
  winterTractionBonus?: number; // extra grip multiplier on snow & ice
  comHeightOffset?: number; // vertical Center of Mass lift for realistic hill balance
  // Unlock metadata
  unlockMapId?: MapId;
  unlockMapDistanceMeters?: number;
  // Visual styling
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  rimColor: string;
}

export interface EffectiveVehicleStats {
  topSpeedKmh: number;
  accelPower: number;
  suspensionStiffness: number;
  suspensionDamping: number;
  suspensionTravel: number;
  gripMultiplier: number;
  maxHp: number;
  brakePower: number;
  fuelCapacity: number;
  armorDamageFactor: number; // multiplier < 1 reduces damage
}

export type ObstacleKind =
  | 'rock'
  | 'crate'
  | 'barrel'
  | 'cone'
  | 'cactus'
  | 'ice_spike'
  | 'log'
  | 'totem'
  | 'lava_rock'
  | 'barrier';

export type PickupKind = 'coin' | 'fuel' | 'repair';

export interface TerrainNode {
  x: number;
  y: number;
  surface: SurfaceType;
  isGap: boolean;
  isPit?: boolean;
  pitRimY?: number;
  isBridge: boolean;
  isLake?: boolean;
  inIceCave?: boolean;
}

export interface Obstacle {
  id: number;
  x: number;
  y: number;
  radius: number;
  width: number;
  height: number;
  kind: ObstacleKind;
  destructible: boolean;
  mass: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  hit: boolean;
  broken: boolean;
}

export interface Pickup {
  id: number;
  x: number;
  y: number;
  radius: number;
  kind: PickupKind;
  value: number;
  collected: boolean;
  bobPhase: number;
}

export interface RoadSign {
  id: number;
  x: number;
  y: number;
  kind: 'gap_ahead' | 'steep_ahead' | 'ice_ahead';
}

export interface MapSpec {
  id: MapId;
  name: string;
  subtitle: string;
  description: string;
  difficultyLabel: 'Easy' | 'Medium' | 'Hard' | 'Extreme';
  difficultyRank: number; // 1..4
  unlockDistanceMeters: number; // accumulated distance required
  unlockCoins: number; // alternative coin unlock
  imagePath: string | null; // null for procedural-only Jungle Road
  skyTop: string;
  skyBottom: string;
  horizonColor: string;
  soilTop: string;
  soilDeep: string;
  surfacePrimary: SurfaceType;
  surfaceSecondary: SurfaceType;
  gravityScale: number;
  hillAmplitude: number;
  hillFrequency: number;
  gapFrequency: number; // 0..1
  obstacleDensity: number;
  ambientParticle: 'leaves' | 'sand' | 'snow' | 'city_lights' | 'fireflies' | 'embers';
  hasHeadlights: boolean;
  musicTheme: MapId;
}

export type TouchControlsMode = 'auto' | 'always' | 'off';

export interface GameSettings {
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  muted: boolean;
  touchControls: TouchControlsMode;
}

export interface SaveData {
  version: number;
  bestDistance: number;
  totalDistance: number;
  coins: number;
  selectedVehicle: VehicleId;
  selectedMap: MapId;
  unlockedVehicles: VehicleId[];
  unlockedMaps: MapId[];
  upgrades: Record<VehicleId, VehicleUpgrades>;
  bestDistanceByMap: Partial<Record<MapId, number>>;
  settings: GameSettings;
}

export type CrashReason =
  | 'totaled'
  | 'flipped'
  | 'pit'
  | 'chasm'
  | 'out_of_bounds'
  | 'out_of_fuel'
  | 'retired';

export interface LiveControlsSnapshot {
  gas: boolean;
  brake: boolean;
  handbrake: boolean;
  tiltBack: boolean;
  tiltForward: boolean;
  mode: 'ACCELERATING' | 'BRAKING' | 'REVERSE' | 'COASTING';
}

export interface HudSnapshot {
  distanceMeters: number;
  peakDistanceMeters: number;
  speedKmh: number;
  signedSpeedKmh: number;
  topSpeedKmh: number;
  isReversing: boolean;
  isRedline: boolean;
  isAirborne: boolean;
  hp: number;
  maxHp: number;
  fuel: number;
  maxFuel: number;
  runCoins: number;
  airTimeSeconds: number;
  stuntBanner: string | null;
  stuntCount: number;
  surface: SurfaceType;
  dangerWarning: string | null;
  flipCountdown: number | null;
  controls: LiveControlsSnapshot;
}

export interface RunSummary {
  distanceMeters: number;
  isNewBest: boolean;
  previousBest: number;
  coinsCollected: number;
  distanceBonusCoins: number;
  totalCoinsEarned: number;
  maxSpeedKmh: number;
  maxAirTime: number;
  obstaclesSmashed: number;
  crashReason: CrashReason;
  mapId: MapId;
  vehicleId: VehicleId;
}
