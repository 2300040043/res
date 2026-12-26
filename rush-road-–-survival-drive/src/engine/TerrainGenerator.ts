import { MAP_BY_ID } from '../data/maps';
import {
  MapId,
  MapSpec,
  Obstacle,
  ObstacleKind,
  Pickup,
  RoadSign,
  SurfaceType,
  TerrainNode,
} from '../types/game';

export const PIXELS_PER_METER = 28;
export const NODE_STEP = 28; // 1 meter per node

export interface TerrainSample {
  y: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  slopeAngle: number;
  surface: SurfaceType;
  isGap: boolean;
  gapRimY: number;
  isPit: boolean;
  pitRimY: number;
  isBridge: boolean;
  isLake: boolean;
  inIceCave: boolean;
}

export class TerrainGenerator {
  private map: MapSpec;
  public nodes: TerrainNode[] = [];
  public obstacles: Obstacle[] = [];
  public pickups: Pickup[] = [];
  public signs: RoadSign[] = [];

  private nextNodeX = -1600;
  private entityId = 1;
  private lastFuelMeters = 0;
  private lastRepairMeters = 100;
  private lastFeatureEndNode = 92; // runway ends past -1600..+500
  private currentSurfacePatchEnd = 110;
  private activeSurface: SurfaceType;
  private phaseOffset1: number;
  private phaseOffset2: number;

  // Feature state machine for ramps, bridges, gaps, deep pits, frozen lakes & ice caves
  private activeGapEndNode = -1;
  private activeGapIsBridge = false;
  private activeGapY = 340;
  private activePitEndNode = -1;
  private activePitRimY = 340;
  private activeLakeEndNode = -1;
  private activeLakeY = 340;
  private activeCaveEndNode = -1;
  private activeRampStartNode = -1;
  private activeRampEndNode = -1;
  private activeRampBaseY = 340;

  constructor(mapId: MapId) {
    this.map = MAP_BY_ID[mapId];
    this.activeSurface = this.map.surfacePrimary;
    this.phaseOffset1 = Math.random() * Math.PI * 2;
    this.phaseOffset2 = Math.random() * Math.PI * 2;
    this.generateUpTo(3400);
  }

  private baseElevation(x: number): number {
    const meters = Math.max(0, x / PIXELS_PER_METER);
    if (x < 504) {
      return 340;
    }
    const blend = Math.min(1, (meters - 18) / 26);
    const difficulty = Math.min(1, meters / 2000);

    // Mountain & valley macro profile + sharp crests + rocky bumps
    const mountainAmp = (92 + difficulty * 115) * this.map.hillAmplitude;
    const freq = 0.0038 * this.map.hillFrequency;

    const mountain = Math.sin(x * freq + this.phaseOffset1) * mountainAmp;
    const ridge = Math.sin(x * freq * 2.35 + this.phaseOffset2) * (mountainAmp * 0.44);
    const sharpHill = Math.sin(x * freq * 4.8) * (18 + difficulty * 24);
    const rockyBump = Math.sin(x * 0.032) * (4.5 + difficulty * 5.5);
    const valley = Math.sin(x * 0.00125) * (72 + difficulty * 75);

    return 340 + blend * (mountain + ridge + sharpHill + rockyBump + valley);
  }

  public generateUpTo(targetX: number): void {
    while (this.nextNodeX <= targetX) {
      const idx = this.nodes.length;
      const x = this.nextNodeX;
      const meters = Math.max(0, x / PIXELS_PER_METER);
      const difficulty = Math.min(1, meters / 2000);

      // Update surface patch transitions (Ice map alternates packed snow & slippery black ice)
      if (idx > this.currentSurfacePatchEnd) {
        const useSecondary = Math.random() < (this.map.id === 'snow_mountains' ? 0.46 : 0.34);
        this.activeSurface = useSecondary ? this.map.surfaceSecondary : this.map.surfacePrimary;
        this.currentSurfacePatchEnd = idx + 16 + Math.floor(Math.random() * 24);
        if (this.activeSurface === 'ice' && this.map.id === 'snow_mountains') {
          this.signs.push({
            id: this.entityId++,
            x: x - 56,
            y: this.baseElevation(x - 56),
            kind: 'ice_ahead',
          });
        }
      }

      // Ice Caves & Frozen Lakes on Snow Mountains
      if (this.map.id === 'snow_mountains' && meters > 50 && idx > this.activeCaveEndNode + 45 && idx > this.activeGapEndNode && idx > this.activePitEndNode && Math.random() < 0.032) {
        this.activeCaveEndNode = idx + 18 + Math.floor(Math.random() * 10);
      }

      if (
        this.map.id === 'snow_mountains' &&
        meters > 40 &&
        idx > this.lastFeatureEndNode + 14 &&
        idx > this.activeGapEndNode &&
        idx > this.activePitEndNode &&
        idx > this.activeLakeEndNode &&
        idx > this.activeRampEndNode &&
        Math.random() < 0.038
      ) {
        this.activeLakeEndNode = idx + 11 + Math.floor(Math.random() * 6);
        this.activeLakeY = Math.max(250, Math.min(460, this.nodes.length > 0 ? this.nodes[this.nodes.length - 1].y + 18 : this.baseElevation(x)));
        this.lastFeatureEndNode = this.activeLakeEndNode + 10;
        if (this.nodes.length > 4) {
          const signNode = this.nodes[this.nodes.length - 3];
          if (signNode && !signNode.isGap && !signNode.isPit) {
            this.signs.push({ id: this.entityId++, x: signNode.x, y: signNode.y, kind: 'ice_ahead' });
          }
        }
      }

      // Periodic smooth stunt jump ramps with generous landing zone (great for 360 air stunts!)
      if (
        meters > 32 &&
        idx > this.lastFeatureEndNode + 16 &&
        idx > this.activeGapEndNode &&
        idx > this.activePitEndNode &&
        idx > this.activeLakeEndNode &&
        idx > this.activeRampEndNode &&
        Math.random() < 0.042
      ) {
        const rampLen = 7;
        this.activeRampStartNode = idx;
        this.activeRampEndNode = idx + rampLen;
        this.activeRampBaseY = this.nodes.length > 0 ? this.nodes[this.nodes.length - 1].y : this.baseElevation(x);
        this.lastFeatureEndNode = this.activeRampEndNode + 14;
      }

      // Deep deadly terrain pits (sudden drop-offs / rocky chasms that trap and fail vehicles)
      const pitMinMeters = this.map.id === 'green_hills' ? 120 : 75;
      if (
        meters > pitMinMeters &&
        idx > this.lastFeatureEndNode + 16 &&
        idx > this.activeGapEndNode &&
        idx > this.activePitEndNode &&
        idx > this.activeLakeEndNode &&
        idx > this.activeRampEndNode &&
        Math.random() < 0.026 * (0.7 + this.map.gapFrequency + difficulty * 0.5)
      ) {
        const pitNodes = 6 + Math.floor(Math.random() * 4);
        this.activePitEndNode = idx + pitNodes;
        this.activePitRimY = this.nodes.length > 0 ? this.nodes[this.nodes.length - 1].y : this.baseElevation(x);
        this.lastFeatureEndNode = this.activePitEndNode + 8;

        if (this.nodes.length > 5) {
          const signNode = this.nodes[this.nodes.length - 4];
          if (signNode && !signNode.isGap && !signNode.isPit) {
            this.signs.push({
              id: this.entityId++,
              x: signNode.x,
              y: signNode.y,
              kind: 'gap_ahead',
            });
          }
        }
      }

      // Check if we should start a chasm gap or narrow bridge
      if (
        meters > 65 &&
        idx > this.lastFeatureEndNode + 14 &&
        idx > this.activeGapEndNode &&
        idx > this.activePitEndNode &&
        idx > this.activeLakeEndNode &&
        idx > this.activeRampEndNode &&
        Math.random() < 0.032 * (0.65 + this.map.gapFrequency + difficulty * 0.55)
      ) {
        const isBridge = Math.random() < (this.map.id === 'volcano_valley' ? 0.34 : 0.44);
        const gapNodes = isBridge
          ? 7 + Math.floor(Math.random() * 5)
          : 4 + Math.floor(Math.random() * (3 + difficulty * 2));
        this.activeGapEndNode = idx + gapNodes;
        this.activeGapIsBridge = isBridge;
        this.activeGapY = this.nodes.length > 0 ? this.nodes[this.nodes.length - 1].y : this.baseElevation(x);
        this.lastFeatureEndNode = this.activeGapEndNode + 6;

        // Add warning sign ahead of open chasm
        if (!isBridge && this.nodes.length > 5) {
          const signIdx = this.nodes.length - 4;
          const signNode = this.nodes[signIdx];
          if (signNode && !signNode.isGap && !signNode.isPit) {
            this.signs.push({
              id: this.entityId++,
              x: signNode.x,
              y: signNode.y,
              kind: 'gap_ahead',
            });
          }
          // Create an upward launch ramp on the 3 nodes before the gap
          for (let k = 1; k <= 3; k++) {
            const lipNode = this.nodes[this.nodes.length - k];
            if (lipNode && !lipNode.isGap && !lipNode.isPit) {
              lipNode.y -= (4 - k) * 10;
            }
          }
        }
      }

      let y = this.baseElevation(x);
      // Apply smooth curved stunt launch ramp + gentle downslope landing runout
      if (idx >= this.activeRampStartNode && idx <= this.activeRampEndNode) {
        const t = (idx - this.activeRampStartNode) / Math.max(1, this.activeRampEndNode - this.activeRampStartNode);
        y = this.activeRampBaseY - Math.pow(t, 1.5) * 98;
      } else if (idx > this.activeRampEndNode && idx <= this.activeRampEndNode + 10) {
        const dropT = (idx - this.activeRampEndNode) / 10;
        const landingTarget = this.baseElevation(x) + 22;
        const lipY = this.activeRampBaseY - 98;
        const smoothDrop = Math.min(1, dropT * 1.4);
        y = lipY + (landingTarget - lipY) * smoothDrop + 46;
      }

      // Clamp maximum consecutive step slope (steeper mountain climbs up to ~46 deg past starter runway)
      if (this.nodes.length > 0 && idx > this.activeGapEndNode + 2 && idx > this.activePitEndNode + 2 && idx !== this.activeRampEndNode + 1) {
        const prevY = this.nodes[this.nodes.length - 1].y;
        const maxSlopeFactor = meters > 90 ? 1.04 : 0.92;
        const maxDy = NODE_STEP * maxSlopeFactor;
        y = Math.max(prevY - maxDy, Math.min(prevY + maxDy, y));
      }

      let isGap = false;
      let isPit = false;
      let pitRimY: number | undefined;
      let isBridge = false;
      let isLake = false;
      const inIceCave = this.map.id === 'snow_mountains' && idx <= this.activeCaveEndNode;
      let surface = this.activeSurface;

      if (idx <= this.activeGapEndNode) {
        if (this.activeGapIsBridge) {
          isBridge = true;
          surface = 'bridge';
          const bridgeProgress = (this.activeGapEndNode - idx) / 10;
          y = this.activeGapY + Math.sin(bridgeProgress * Math.PI) * 14;
        } else {
          isGap = true;
          y = this.activeGapY + 28;
        }
      } else if (idx === this.activeGapEndNode + 1 || idx === this.activeGapEndNode + 2) {
        if (!this.activeGapIsBridge) {
          y = Math.max(y, this.activeGapY + 26);
        }
      } else if (idx <= this.activePitEndNode) {
        isPit = true;
        pitRimY = this.activePitRimY;
        y = this.activePitRimY + 260;
      } else if (idx === this.activePitEndNode + 1) {
        y = this.activePitRimY + 24;
      } else if (idx <= this.activeLakeEndNode) {
        isLake = true;
        surface = 'ice';
        y = this.activeLakeY;
      }

      this.nodes.push({ x, y, surface, isGap, isPit, pitRimY, isBridge, isLake, inIceCave });

      // Spawn pickups & obstacles on safe ground past starter runway (keep ramps, pits & lakes clear!)
      const inRampZone = idx >= this.activeRampStartNode && idx <= this.activeRampEndNode + 12;
      if (meters > 24 && !isGap && !isPit && !isLake && !inRampZone) {
        this.maybeSpawnEntities(x, y, meters, difficulty, isBridge, idx);
      }

      this.nextNodeX += NODE_STEP;
    }
  }

  private maybeSpawnEntities(
    x: number,
    y: number,
    meters: number,
    difficulty: number,
    isBridge: boolean,
    idx: number
  ): void {
    // Guaranteed fuel spacing
    if (meters - this.lastFuelMeters >= 185 + Math.random() * 45) {
      this.lastFuelMeters = meters;
      this.pickups.push({
        id: this.entityId++,
        x,
        y: y - 24,
        radius: 18,
        kind: 'fuel',
        value: 38,
        collected: false,
        bobPhase: Math.random() * Math.PI * 2,
      });
      return;
    }

    // Periodic repair wrench
    if (meters - this.lastRepairMeters >= 310 + Math.random() * 90) {
      this.lastRepairMeters = meters;
      this.pickups.push({
        id: this.entityId++,
        x,
        y: y - 24,
        radius: 17,
        kind: 'repair',
        value: 30,
        collected: false,
        bobPhase: Math.random() * Math.PI * 2,
      });
      return;
    }

    // Coin clusters on hills or ahead of ramps
    if (idx % 12 === 0 && Math.random() < 0.58) {
      const count = 3 + Math.floor(Math.random() * 3);
      for (let c = 0; c < count; c++) {
        const cx = x + c * 34;
        const cy = this.baseElevation(cx) - 24 - Math.sin((c / (count - 1)) * Math.PI) * 26;
        this.pickups.push({
          id: this.entityId++,
          x: cx,
          y: cy,
          radius: 13,
          kind: 'coin',
          value: 10,
          collected: false,
          bobPhase: c * 0.6,
        });
      }
      return;
    }

    // Obstacles (never on bridges or right before/after a chasm)
    const nearGap = Math.abs(idx - this.activeGapEndNode) < 6;
    if (!isBridge && !nearGap && idx % 6 === 0) {
      const spawnChance = 0.14 * this.map.obstacleDensity * (0.7 + difficulty * 0.85);
      if (Math.random() < spawnChance) {
        const obs = this.createObstacle(x, y);
        this.obstacles.push(obs);
      }
    }
  }

  private createObstacle(x: number, y: number): Obstacle {
    const table: Record<MapId, ObstacleKind[]> = {
      green_hills: ['rock', 'crate', 'log', 'crate'],
      desert_dunes: ['rock', 'cactus', 'barrel', 'cactus'],
      snow_mountains: ['ice_spike', 'rock', 'log'],
      night_city: ['cone', 'barrier', 'barrel', 'cone'],
      jungle_road: ['totem', 'log', 'rock', 'crate'],
      volcano_valley: ['lava_rock', 'rock', 'barrier'],
      red_canyon: ['rock', 'cactus', 'crate', 'barrel'],
      neon_highway: ['cone', 'barrier', 'barrel', 'cone'],
      lunar_crater: ['rock', 'ice_spike', 'crate'],
    };
    const choices = table[this.map.id];
    const kind = choices[Math.floor(Math.random() * choices.length)];

    let width = 34;
    let height = 30;
    let radius = 16;
    let destructible = false;
    let mass = 120;

    switch (kind) {
      case 'cone':
        width = 22;
        height = 28;
        radius = 13;
        destructible = true;
        mass = 15;
        break;
      case 'crate':
        width = 32;
        height = 32;
        radius = 17;
        destructible = true;
        mass = 35;
        break;
      case 'barrel':
        width = 26;
        height = 34;
        radius = 16;
        destructible = true;
        mass = 45;
        break;
      case 'cactus':
        width = 26;
        height = 44;
        radius = 17;
        destructible = true;
        mass = 40;
        break;
      case 'totem':
        width = 28;
        height = 48;
        radius = 18;
        destructible = true;
        mass = 60;
        break;
      case 'log':
        width = 44;
        height = 24;
        radius = 16;
        destructible = false;
        mass = 150;
        break;
      case 'barrier':
        width = 42;
        height = 30;
        radius = 18;
        destructible = false;
        mass = 180;
        break;
      case 'ice_spike':
      case 'lava_rock':
      case 'rock':
      default:
        width = 38;
        height = 30;
        radius = 18;
        destructible = false;
        mass = 220;
        break;
    }

    return {
      id: this.entityId++,
      x,
      y: y - height * 0.45,
      radius,
      width,
      height,
      kind,
      destructible,
      mass,
      vx: 0,
      vy: 0,
      angle: 0,
      vAngle: 0,
      hit: false,
      broken: false,
    };
  }

  public sampleAt(x: number): TerrainSample {
    if (this.nodes.length < 2) {
      return {
        y: 340,
        nx: 0,
        ny: -1,
        tx: 1,
        ty: 0,
        slopeAngle: 0,
        surface: this.map.surfacePrimary,
        isGap: false,
        gapRimY: 340,
        isPit: false,
        pitRimY: 340,
        isBridge: false,
        isLake: false,
        inIceCave: false,
      };
    }

    const firstX = this.nodes[0].x;
    const rawIdx = (x - firstX) / NODE_STEP;
    const idx = Math.max(0, Math.min(this.nodes.length - 2, Math.floor(rawIdx)));
    const frac = Math.max(0, Math.min(1, rawIdx - idx));

    const n0 = this.nodes[idx];
    const n1 = this.nodes[idx + 1];

    if (n0.isGap || n1.isGap) {
      const gapRimY = Math.min(n0.y, n1.y) - 26;
      return {
        y: Math.max(n0.y, n1.y) + 900,
        nx: 0,
        ny: -1,
        tx: 1,
        ty: 0,
        slopeAngle: 0,
        surface: n0.surface,
        isGap: true,
        gapRimY,
        isPit: false,
        pitRimY: gapRimY,
        isBridge: false,
        isLake: false,
        inIceCave: Boolean(n0.inIceCave || n1.inIceCave),
      };
    }

    if (n0.isPit || n1.isPit) {
      const pitRimY = n0.pitRimY ?? n1.pitRimY ?? Math.min(n0.y, n1.y);
      return {
        y: Math.max(n0.y, n1.y) + 600,
        nx: 0,
        ny: -1,
        tx: 1,
        ty: 0,
        slopeAngle: 0,
        surface: n0.surface,
        isGap: true,
        gapRimY: pitRimY,
        isPit: true,
        pitRimY,
        isBridge: false,
        isLake: false,
        inIceCave: Boolean(n0.inIceCave || n1.inIceCave),
      };
    }

    const y = n0.y + (n1.y - n0.y) * frac;
    const dx = n1.x - n0.x;
    const dy = n1.y - n0.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    // Outward normal pointing UP (negative Y in canvas)
    const nx = ty;
    const ny = -tx;
    const slopeAngle = Math.atan2(dy, dx);

    return {
      y,
      nx,
      ny,
      tx,
      ty,
      slopeAngle,
      surface: n0.surface,
      isGap: false,
      gapRimY: y,
      isPit: false,
      pitRimY: y,
      isBridge: n0.isBridge || n1.isBridge,
      isLake: Boolean(n0.isLake && n1.isLake),
      inIceCave: Boolean(n0.inIceCave || n1.inIceCave),
    };
  }

  public pruneBehind(minX: number): void {
    while (this.nodes.length > 4 && this.nodes[1].x < minX) {
      this.nodes.shift();
    }
    this.obstacles = this.obstacles.filter((o) => o.x >= minX);
    this.pickups = this.pickups.filter((p) => p.x >= minX && !p.collected);
    this.signs = this.signs.filter((s) => s.x >= minX);
  }
}
