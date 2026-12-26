import { audioEngine } from '../audio/AudioEngine';
import { MAP_BY_ID } from '../data/maps';
import { getEffectiveStats, VEHICLE_MAP } from '../data/vehicles';
import {
  CrashReason,
  EffectiveVehicleStats,
  HudSnapshot,
  MapId,
  MapSpec,
  RunSummary,
  SurfaceType,
  VehicleId,
  VehicleSpec,
  VehicleUpgrades,
} from '../types/game';
import { NODE_STEP, PIXELS_PER_METER, TerrainGenerator } from './TerrainGenerator';

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
  gravity: number;
}

export interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface TireTrackMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  surface: SurfaceType;
  sliding: boolean;
  alpha: number;
}

export interface InputState {
  gas: boolean;
  brake: boolean;
  handbrake: boolean;
  tiltBack: boolean;
  tiltForward: boolean;
}

export interface WheelPhysicsState {
  localX: number;
  localY: number;
  worldX: number;
  worldY: number;
  hubX: number;
  hubY: number;
  compression: number;
  angle: number;
  spinSpeed: number;
  grounded: boolean;
  surface: SurfaceType;
}

const SURFACE_PROPS: Record<SurfaceType, { grip: number; rollingDrag: number }> = {
  road: { grip: 1.38, rollingDrag: 0.018 },
  bridge: { grip: 1.18, rollingDrag: 0.022 },
  dirt: { grip: 1.02, rollingDrag: 0.028 },
  sand: { grip: 0.8, rollingDrag: 0.052 },
  snow: { grip: 0.78, rollingDrag: 0.036 },
  mud: { grip: 0.7, rollingDrag: 0.06 },
  ice: { grip: 0.24, rollingDrag: 0.008 },
};

const MAX_PARTICLES = 260;
const START_X = 140;
const FLIP_RECOVERY_DURATION = 1.1;

function normalizeAngle(a: number): number {
  let res = a;
  while (res > Math.PI) res -= Math.PI * 2;
  while (res < -Math.PI) res += Math.PI * 2;
  return res;
}

export class PhysicsWorld {
  public map: MapSpec;
  public vehicle: VehicleSpec;
  public stats: EffectiveVehicleStats;
  public terrain: TerrainGenerator;

  // Chassis rigid body
  public x = START_X;
  public y = 285;
  public vx = 0;
  public vy = 0;
  public angle = 0;
  public omega = 0;

  public frontWheel: WheelPhysicsState;
  public rearWheel: WheelPhysicsState;

  // Survival metrics
  public hp: number;
  public fuel: number;
  public distanceMeters = 0;
  public peakDistanceMeters = 0;
  public maxDistanceX = START_X;
  public runCoins = 0;
  public maxSpeedKmh = 0;
  public airTime = 0;
  public maxAirTime = 0;
  public obstaclesSmashed = 0;
  public upsideDownTimer = 0;
  public outOfFuelTimer = 0;
  public safeGroundY = 340;
  public stuntCount = 0;

  // Air stunt & landing stabilization state
  private airCumulativeAngle = 0;
  private flipsAwardedThisJump = 0;
  private lastStuntBanner: string | null = null;
  private lastStuntTimer = 0;
  private landingStabilizeTimer = 0;
  private chassisTouchedGround = false;
  private roofTouchedGround = false;
  private wasOverPit = false;
  private lastInput: InputState = {
    gas: false,
    brake: false,
    handbrake: false,
    tiltBack: false,
    tiltForward: false,
  };

  // Interpolation snapshots for fixed-timestep rendering
  public prevX = START_X;
  public prevY = 285;
  public prevAngle = 0;
  public prevCamX = START_X + 72;
  public prevCamY = 260;
  public prevCamZoomScale = 1.0;
  private prevRearWheel = { hubX: 0, hubY: 0, worldX: 0, worldY: 0, angle: 0 };
  private prevFrontWheel = { hubX: 0, hubY: 0, worldX: 0, worldY: 0, angle: 0 };

  // Camera & game feel
  public camOffsetX = 72;
  public camX = START_X + 72;
  public camY = 260;
  public camZoomScale = 1.0;
  public shakeIntensity = 0;
  public hitstopTimer = 0;
  public flashAlpha = 0;

  // Particle pool, tire tracks & popups
  public particles: Particle[] = [];
  private particleCursor = 0;
  public popups: FloatingPopup[] = [];
  public tireTracks: TireTrackMark[] = [];
  private rearTrackPrev: { x: number; y: number } | null = null;
  private frontTrackPrev: { x: number; y: number } | null = null;
  public driftIntensity = 0;
  private smoothedWinterGrip = 1.0;
  private throttleLevel = 0;
  private brakeLevel = 0;
  private wheelSlipVisual = false;
  public ambientTime = 0;

  // State callbacks
  private crashCooldown = 0;
  private lastLandingSoundTime = 0;
  private lowFuelBeepTimer = 0;
  private finished = false;
  private onGameOver: (summary: RunSummary) => void;
  private previousBest: number;

  constructor(
    vehicleId: VehicleId,
    mapId: MapId,
    upgrades: Partial<VehicleUpgrades>,
    previousBest: number,
    onGameOver: (summary: RunSummary) => void
  ) {
    this.map = MAP_BY_ID[mapId];
    this.vehicle = VEHICLE_MAP[vehicleId];
    this.stats = getEffectiveStats(vehicleId, upgrades);
    this.terrain = new TerrainGenerator(mapId);
    this.previousBest = previousBest;
    this.onGameOver = onGameOver;

    this.hp = this.stats.maxHp;
    this.fuel = this.stats.fuelCapacity;

    // Spawn gently right above resting wheel height so car settles immediately
    const restSag = this.stats.suspensionTravel * 0.36;
    const attachY = this.vehicle.height * 0.25;
    this.y = 340 - this.vehicle.wheelRadius - (this.vehicle.suspensionRest - restSag) - attachY;
    this.camY = this.y - 26;

    const halfWB = this.vehicle.wheelBase * 0.5;

    this.frontWheel = {
      localX: halfWB,
      localY: attachY,
      worldX: this.x + halfWB,
      worldY: this.y + attachY + this.vehicle.suspensionRest,
      hubX: this.x + halfWB,
      hubY: this.y + attachY + (this.vehicle.suspensionRest - restSag),
      compression: restSag,
      angle: 0,
      spinSpeed: 0,
      grounded: true,
      surface: this.map.surfacePrimary,
    };

    this.rearWheel = {
      localX: -halfWB,
      localY: attachY,
      worldX: this.x - halfWB,
      worldY: this.y + attachY + this.vehicle.suspensionRest,
      hubX: this.x - halfWB,
      hubY: this.y + attachY + (this.vehicle.suspensionRest - restSag),
      compression: restSag,
      angle: 0,
      spinSpeed: 0,
      grounded: true,
      surface: this.map.surfacePrimary,
    };

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 1,
        color: '#ffffff',
        alpha: 1,
        gravity: 200,
      });
    }

    this.syncWheelPositions();
    this.capturePrevPose();
  }

  public capturePrevPose(): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.prevAngle = this.angle;
    this.prevCamX = this.camX;
    this.prevCamY = this.camY;
    this.prevCamZoomScale = this.camZoomScale;
    this.prevRearWheel.hubX = this.rearWheel.hubX;
    this.prevRearWheel.hubY = this.rearWheel.hubY;
    this.prevRearWheel.worldX = this.rearWheel.worldX;
    this.prevRearWheel.worldY = this.rearWheel.worldY;
    this.prevRearWheel.angle = this.rearWheel.angle;
    this.prevFrontWheel.hubX = this.frontWheel.hubX;
    this.prevFrontWheel.hubY = this.frontWheel.hubY;
    this.prevFrontWheel.worldX = this.frontWheel.worldX;
    this.prevFrontWheel.worldY = this.frontWheel.worldY;
    this.prevFrontWheel.angle = this.frontWheel.angle;
  }

  public getInterpolatedPose(alpha = 1) {
    const t = Math.max(0, Math.min(1, alpha));
    const dAngle = normalizeAngle(this.angle - this.prevAngle);
    return {
      x: this.prevX + (this.x - this.prevX) * t,
      y: this.prevY + (this.y - this.prevY) * t,
      angle: this.prevAngle + dAngle * t,
      camX: this.prevCamX + (this.camX - this.prevCamX) * t,
      camY: this.prevCamY + (this.camY - this.prevCamY) * t,
      camZoomScale: this.prevCamZoomScale + (this.camZoomScale - this.prevCamZoomScale) * t,
      rearHubX: this.prevRearWheel.hubX + (this.rearWheel.hubX - this.prevRearWheel.hubX) * t,
      rearHubY: this.prevRearWheel.hubY + (this.rearWheel.hubY - this.prevRearWheel.hubY) * t,
      rearAttachX: this.prevRearWheel.worldX + (this.rearWheel.worldX - this.prevRearWheel.worldX) * t,
      rearAttachY: this.prevRearWheel.worldY + (this.rearWheel.worldY - this.prevRearWheel.worldY) * t,
      rearWheelAngle: this.prevRearWheel.angle + (this.rearWheel.angle - this.prevRearWheel.angle) * t,
      frontHubX: this.prevFrontWheel.hubX + (this.frontWheel.hubX - this.prevFrontWheel.hubX) * t,
      frontHubY: this.prevFrontWheel.hubY + (this.frontWheel.hubY - this.prevFrontWheel.hubY) * t,
      frontAttachX: this.prevFrontWheel.worldX + (this.frontWheel.worldX - this.prevFrontWheel.worldX) * t,
      frontAttachY: this.prevFrontWheel.worldY + (this.frontWheel.worldY - this.prevFrontWheel.worldY) * t,
      frontWheelAngle: this.prevFrontWheel.angle + (this.frontWheel.angle - this.prevFrontWheel.angle) * t,
    };
  }

  public refuelEmergency(): void {
    this.finished = false;
    this.fuel = this.stats.fuelCapacity * 0.6;
    this.outOfFuelTimer = 0;
    this.upsideDownTimer = 0;
    this.lowFuelBeepTimer = 0;
    this.wasOverPit = false;
    this.addPopup(this.x, this.y - 46, 'REFUELED +60%', '#34d399');
  }

  public spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string,
    gravity = 240
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = 0;
    p.maxLife = maxLife;
    p.color = color;
    p.alpha = 1;
    p.gravity = gravity;
  }

  public addPopup(x: number, y: number, text: string, color: string): void {
    this.popups.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life: 0,
      maxLife: 0.95,
    });
  }

  private syncWheelPositions(): void {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const downX = -sin;
    const downY = cos;

    for (const w of [this.rearWheel, this.frontWheel]) {
      const ax = this.x + w.localX * cos - w.localY * sin;
      const ay = this.y + w.localX * sin + w.localY * cos;
      w.worldX = ax;
      w.worldY = ay;
      const len = Math.max(4, this.vehicle.suspensionRest - w.compression);
      w.hubX = ax + downX * len;
      w.hubY = ay + downY * len;
    }
  }

  public step(rawDt: number, input: InputState): void {
    if (this.finished) return;

    this.capturePrevPose();
    this.lastInput = { ...input };
    const dt = Math.min(rawDt, 0.05);
    this.ambientTime += dt;
    this.crashCooldown = Math.max(0, this.crashCooldown - dt);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 28);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.8);
    this.landingStabilizeTimer = Math.max(0, this.landingStabilizeTimer - dt);
    if (this.lastStuntTimer > 0) {
      this.lastStuntTimer = Math.max(0, this.lastStuntTimer - dt);
      if (this.lastStuntTimer <= 0) {
        this.lastStuntBanner = null;
      }
    }

    // Hitstop freeze on massive collisions
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateParticlesAndPopups(dt * 0.25);
      return;
    }

    // Ensure endless terrain ahead & behind for reversing
    this.terrain.generateUpTo(this.x + 3200);
    this.terrain.pruneBehind(this.x - 3600);

    const substeps = 3;
    const subDt = dt / substeps;

    const prevGrounded = this.frontWheel.grounded || this.rearWheel.grounded || this.chassisTouchedGround;
    this.wheelSlipVisual = false;

    for (let s = 0; s < substeps; s++) {
      this.stepPhysics(subDt, input);
      if (this.finished) return;
    }

    // Update smooth drift intensity: ONLY slide on genuinely slippery ice or explicit handbrake
    const activeGroundSurf = this.frontWheel.grounded
      ? this.frontWheel.surface
      : this.rearWheel.grounded
        ? this.rearWheel.surface
        : this.map.surfacePrimary;
    const anyWheelNow = this.frontWheel.grounded || this.rearWheel.grounded;
    const onSlipperyIce = activeGroundSurf === 'ice' && anyWheelNow;
    const curSpeedPx = Math.hypot(this.vx, this.vy);
    const iceBrakingSlide = onSlipperyIce && (input.brake || input.handbrake) && curSpeedPx > 45;
    const iceCrestSlide = onSlipperyIce && (this.angle > 0.18 || Math.abs(this.omega) > 0.5) && curSpeedPx > 85;
    const winterGripBonus = this.vehicle.winterTractionBonus ? 0.55 : 1.0;
    const targetDrift =
      onSlipperyIce && (this.wheelSlipVisual || iceBrakingSlide || iceCrestSlide)
        ? Math.min(0.85, (0.25 + curSpeedPx / 620) * winterGripBonus)
        : input.handbrake && anyWheelNow && curSpeedPx > 95
          ? 0.36
          : 0;
    const driftBlendRate = targetDrift > this.driftIntensity ? 6.0 : 5.5;
    this.driftIntensity += (targetDrift - this.driftIntensity) * Math.min(1, dt * driftBlendRate);

    const trackSliding = onSlipperyIce || (input.handbrake && curSpeedPx > 95);
    this.recordTireTrack(this.rearWheel, 'rear', trackSliding);
    this.recordTireTrack(this.frontWheel, 'front', trackSliding);

    const nowGrounded = this.frontWheel.grounded || this.rearWheel.grounded;
    const anyContact = nowGrounded || this.chassisTouchedGround;
    if (!anyContact) {
      this.airTime += dt;
      if (this.airTime > this.maxAirTime) {
        this.maxAirTime = this.airTime;
      }

      // Check completed full 360-degree airborne rotations
      const completedFlips = Math.floor(Math.abs(this.airCumulativeAngle) / (Math.PI * 1.92));
      if (completedFlips > this.flipsAwardedThisJump) {
        const newFlips = completedFlips - this.flipsAwardedThisJump;
        this.flipsAwardedThisJump = completedFlips;
        this.stuntCount += newFlips;
        const coinReward = 50 * newFlips;
        this.runCoins += coinReward;
        const dirLabel = this.airCumulativeAngle < 0 ? 'BACKFLIP' : 'FRONTFLIP';
        this.lastStuntBanner =
          completedFlips >= 2 ? `${completedFlips * 360}° ${dirLabel}! +${coinReward}` : `360° STUNT! +${coinReward}`;
        this.lastStuntTimer = 1.85;
        audioEngine.playStunt(completedFlips);
        this.addPopup(this.x, this.y - 62, `360° STUNT +${coinReward}`, '#facc15');
        this.spawnDebris(this.x, this.y, '#fde047', 16);
      }
    } else {
      if (!prevGrounded) {
        this.landingStabilizeTimer = 0.34;
        // Prevent sudden speed slingshot when landing after a jump
        const landMaxPx = (this.stats.topSpeedKmh / 3.6) * PIXELS_PER_METER * 1.02;
        if (Math.abs(this.vx) > landMaxPx) {
          this.vx = Math.sign(this.vx) * (landMaxPx + (Math.abs(this.vx) - landMaxPx) * 0.25);
        }
        const groundSample = this.terrain.sampleAt(this.x);
        const landingErr = Math.abs(normalizeAngle(this.angle - groundSample.slopeAngle));
        if (this.flipsAwardedThisJump > 0 && landingErr < 0.65 && this.frontWheel.grounded && this.rearWheel.grounded) {
          this.runCoins += 25;
          this.addPopup(this.x, this.y - 64, '4-WHEEL LANDING +25', '#34d399');
        } else if (this.airTime > 0.45) {
          const bonus = Math.round(this.airTime * 12);
          if (bonus >= 5) {
            this.runCoins += bonus;
            this.addPopup(this.x, this.y - 52, `AIR TIME +${bonus}`, '#38bdf8');
          }
        }
      }
      this.airTime = 0;
      this.airCumulativeAngle = 0;
      this.flipsAwardedThisJump = 0;
    }

    // Fuel consumption scaled by engine load & speed
    const maxSpeedPx = (this.stats.topSpeedKmh / 3.6) * PIXELS_PER_METER;
    if (this.fuel > 0) {
      const speedRatio = Math.min(1.2, Math.abs(this.vx) / Math.max(1, maxSpeedPx));
      const activeDrive = input.gas || input.brake;
      const usageMult = activeDrive ? 0.85 + speedRatio * 0.75 : 0.1;
      const burn = usageMult * this.vehicle.fuelBurnRate * dt;
      this.fuel = Math.max(0, this.fuel - burn);
    }

    // Low-fuel warning beep
    if (this.fuel > 0 && this.fuel < this.stats.fuelCapacity * 0.22) {
      this.lowFuelBeepTimer -= dt;
      if (this.lowFuelBeepTimer <= 0) {
        audioEngine.playLowFuelBeep();
        this.lowFuelBeepTimer = 1.25;
      }
    } else {
      this.lowFuelBeepTimer = 0;
    }

    // Speed & live distance tracking (strictly based on physical movement)
    const speedPx = Math.hypot(this.vx, this.vy);
    const rawKmh = (speedPx / PIXELS_PER_METER) * 3.6;
    const speedKmh = rawKmh < 1.2 && !input.gas && !input.brake ? 0 : rawKmh;
    if (speedKmh > this.maxSpeedKmh) this.maxSpeedKmh = speedKmh;

    this.distanceMeters = Math.max(0, Math.floor((this.x - START_X) / PIXELS_PER_METER));
    if (this.x > this.maxDistanceX) {
      this.maxDistanceX = this.x;
      this.peakDistanceMeters = Math.max(0, Math.floor((this.maxDistanceX - START_X) / PIXELS_PER_METER));
    }

    // Smoke & sparks if vehicle is heavily damaged
    if (this.hp < this.stats.maxHp * 0.55 && Math.random() < (this.hp < this.stats.maxHp * 0.25 ? 0.55 : 0.25)) {
      const cos = Math.cos(this.angle);
      const sin = Math.sin(this.angle);
      const hoodX = this.x + cos * (this.vehicle.length * 0.34);
      const hoodY = this.y + sin * (this.vehicle.length * 0.34) - 8;
      const dark = this.hp < this.stats.maxHp * 0.28;
      this.spawnParticle(
        hoodX,
        hoodY,
        this.vx * 0.2 + (Math.random() - 0.5) * 30,
        -45 - Math.random() * 55,
        dark ? 6 + Math.random() * 5 : 4 + Math.random() * 4,
        0.55 + Math.random() * 0.35,
        dark ? '#334155' : '#cbd5e1',
        -40
      );
      if (dark && Math.random() < 0.35) {
        this.spawnParticle(
          hoodX,
          hoodY,
          (Math.random() - 0.5) * 140,
          -90 - Math.random() * 80,
          2.5,
          0.3,
          '#fb923c',
          320
        );
      }
    }

    // Exhaust pops when accelerating with fuel
    if (input.gas && this.fuel > 0 && this.vehicle.engineProfile !== 'ev_whine' && Math.random() < 0.25) {
      const cos = Math.cos(this.angle);
      const sin = Math.sin(this.angle);
      const exX = this.x - cos * (this.vehicle.length * 0.48);
      const exY = this.y - sin * (this.vehicle.length * 0.48) + 8;
      this.spawnParticle(
        exX,
        exY,
        -cos * 85 + this.vx * 0.2,
        -sin * 85 - 15 + (Math.random() - 0.5) * 20,
        3.5,
        0.28,
        '#94a3b8',
        -30
      );
    }

    // Audio updates (engine stops when fuel reaches zero)
    const activeSurface = this.frontWheel.grounded
      ? this.frontWheel.surface
      : this.rearWheel.grounded
        ? this.rearWheel.surface
        : this.map.surfacePrimary;

    audioEngine.updateDrivingLoops(
      this.vehicle.engineProfile,
      speedKmh,
      input.gas && this.fuel > 0 ? 1 : 0,
      input.brake || input.handbrake,
      nowGrounded,
      activeSurface,
      this.airTime,
      this.fuel > 0
    );

    // Out-of-fuel downhill coasting: only end run after vehicle becomes stationary
    if (this.fuel <= 0) {
      if (speedKmh < 2.2) {
        this.outOfFuelTimer += dt;
        if (this.outOfFuelTimer >= 1.6) {
          this.triggerGameOver('out_of_fuel');
          return;
        }
      } else {
        this.outOfFuelTimer = 0;
      }
    }

    // Adaptive zero-lag offset camera tracking:
    // - Forward driving: positive offset places car center-left so road ahead is clearly visible
    // - Reversing: negative offset shifts behind car so road behind is visible
    // - Flipping / airborne high jumps: center car and zoom out so car + landing terrain stay visible
    const isFlipping = Math.abs(this.angle) > 1.25 || this.upsideDownTimer > 0.1;
    const groundBelow = this.terrain.sampleAt(this.x);
    const airHeight = groundBelow.isGap ? 140 : Math.max(0, groundBelow.y - this.y);
    const speedRatio = Math.min(1, Math.abs(this.vx) / Math.max(1, maxSpeedPx));

    let targetOffsetX = 72;
    if (isFlipping) {
      targetOffsetX = 0;
    } else if (this.vx > 24) {
      targetOffsetX = Math.min(175, 72 + this.vx * 0.16);
    } else if (this.vx < -24) {
      targetOffsetX = Math.max(-165, -36 + this.vx * 0.34);
    }

    this.camOffsetX += (targetOffsetX - this.camOffsetX) * Math.min(1, dt * 4.8);
    this.camX = this.x + this.camOffsetX;

    const airLookDown = !nowGrounded ? Math.min(95, airHeight * 0.32) : 0;
    const desiredCamY = this.y - 24 + airLookDown + Math.max(-65, Math.min(75, this.vy * 0.08));
    const dyCam = desiredCamY - this.camY;
    const deadZoneY = 12;
    if (Math.abs(dyCam) > deadZoneY) {
      const effectiveTargetY = desiredCamY - Math.sign(dyCam) * deadZoneY;
      this.camY += (effectiveTargetY - this.camY) * Math.min(1, dt * 8.5);
    }

    const targetZoomScale =
      isFlipping || airHeight > 140 ? 0.80 : !nowGrounded ? 0.87 : 1.0 - speedRatio * 0.07;
    this.camZoomScale += (targetZoomScale - this.camZoomScale) * Math.min(1, dt * 3.8);

    this.updateParticlesAndPopups(dt);
  }

  public updateCrashVisuals(rawDt: number): void {
    const dt = Math.min(rawDt, 0.05);
    this.ambientTime += dt;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 24);
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.2);
    this.updateParticlesAndPopups(dt);
  }

  private stepPhysics(dt: number, input: InputState): void {
    const gravity = 980 * this.map.gravityScale;
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);

    let fx = 0;
    let fy = this.vehicle.mass * gravity;
    let torque = 0;

    const inertia = this.vehicle.mass * (this.vehicle.wheelBase * this.vehicle.wheelBase) * 0.44;
    const maxSpeedPx = (this.stats.topSpeedKmh / 3.6) * PIXELS_PER_METER;
    const maxReversePx = maxSpeedPx * 0.28;
    const canDrive = this.fuel > 0;

    // Progressive throttle & brake pedal ramps for smooth, natural driving without sudden jerks
    const targetThrottle = input.gas && canDrive ? 1 : 0;
    this.throttleLevel += (targetThrottle - this.throttleLevel) * Math.min(1, dt * (targetThrottle > this.throttleLevel ? 4.2 : 9.5));
    const targetBrake = input.brake ? 1 : 0;
    this.brakeLevel += (targetBrake - this.brakeLevel) * Math.min(1, dt * (targetBrake > this.brakeLevel ? 6.5 : 10.5));

    // Realistic mass-scaled aerodynamic drag (controls speed naturally on both flat and downhill roads)
    const wheelsWereAir = !this.frontWheel.grounded && !this.rearWheel.grounded;
    const curSpeed = Math.hypot(this.vx, this.vy);
    const aeroX = wheelsWereAir ? 0.08 : 0.1 + 0.00024 * curSpeed;
    const aeroY = wheelsWereAir ? 0.04 : 0.12;
    fx -= this.vx * this.vehicle.mass * aeroX;
    fy -= this.vy * this.vehicle.mass * aeroY;

    // Slightly overdamped suspension so hills and landings settle smoothly without excessive bouncing
    const targetSag = Math.max(5, this.stats.suspensionTravel * 0.36);
    const baseSpringK = (this.vehicle.mass * gravity * 0.5) / targetSag;
    const springK = baseSpringK * this.stats.suspensionStiffness;
    const damperC =
      2 * 1.08 * Math.sqrt(springK * (this.vehicle.mass * 0.5)) * (this.stats.suspensionDamping / this.vehicle.suspensionDamping);

    const wheels: Array<{ w: WheelPhysicsState; isRear: boolean }> = [
      { w: this.rearWheel, isRear: true },
      { w: this.frontWheel, isRear: false },
    ];

    const downX = -sin;
    const downY = cos;

    let anyWheelGrounded = false;
    let wheelsGroundedCount = 0;
    let avgSlopeAngle = 0;

    for (const { w, isRear } of wheels) {
      const ax = this.x + w.localX * cos - w.localY * sin;
      const ay = this.y + w.localX * sin + w.localY * cos;
      w.worldX = ax;
      w.worldY = ay;

      const maxWheelX = ax + downX * this.vehicle.suspensionRest;
      const maxWheelY = ay + downY * this.vehicle.suspensionRest;
      const contact = this.sampleWheelContact(maxWheelX, maxWheelY, this.vehicle.wheelRadius);
      const sample = contact.fallbackSample;

      if (!sample.isGap) {
        this.safeGroundY = this.safeGroundY * 0.92 + sample.y * 0.08;
      }

      const relWheelSlope = Math.abs(normalizeAngle(this.angle - contact.slopeAngle));
      const isWheelUpsideDown = relWheelSlope > 1.72;
      const hitPitWallBelowRim = this.wasOverPit && !contact.isGap && this.y > contact.groundY - 4;
      const cosStrut = Math.max(0.45, -downX * contact.nx - downY * contact.ny);
      const rawPenetration = contact.isGap || hitPitWallBelowRim ? -1 : contact.penetration / cosStrut;
      const penetration = rawPenetration;

      if (penetration > 0 && !isWheelUpsideDown) {
        anyWheelGrounded = true;
        wheelsGroundedCount++;
        avgSlopeAngle += contact.slopeAngle;
        w.grounded = true;
        w.surface = contact.surface;

        const prevComp = w.compression;
        w.compression = Math.min(this.stats.suspensionTravel, penetration);

        // Prevent wheel hub from passing through ground when suspension bottoms out
        if (penetration > this.stats.suspensionTravel) {
          const excess = (penetration - this.stats.suspensionTravel) * cosStrut;
          this.x += contact.nx * excess * 0.72;
          this.y += contact.ny * excess * 0.72;
        }

        // Velocity & torque lever arm at true circular tire-to-terrain contact point
        const activeLen = Math.max(4, this.vehicle.suspensionRest - w.compression);
        const comRaw = this.vehicle.comHeightOffset ?? 6;
        const comScale = relWheelSlope > 0.65
          ? Math.max(0.0, 1 - (relWheelSlope - 0.65) * 1.8)
          : 1.0;
        const comLift = comRaw * comScale;
        const hubOffsetY = w.localY + activeLen;
        const rx = w.localX * cos - hubOffsetY * sin;
        const ry = w.localX * sin + hubOffsetY * cos;
        const bodyContactY = hubOffsetY + comLift;
        const contactRx = (w.localX * cos - bodyContactY * sin) - contact.nx * this.vehicle.wheelRadius;
        const contactRy = (w.localX * sin + bodyContactY * cos) - contact.ny * this.vehicle.wheelRadius;
        const vwX = this.vx - this.omega * ry;
        const vwY = this.vy + this.omega * rx;

        const velNormal = vwX * contact.nx + vwY * contact.ny;
        const velTang = vwX * contact.tx + vwY * contact.ty;

        // Spring + Damper normal force
        const rawNormalForce = springK * w.compression - damperC * velNormal;
        const normalForce = Math.max(0, rawNormalForce);

        // Detect hard bottom-out landing
        const impactVel = -velNormal;
        if (penetration > this.stats.suspensionTravel * 1.08 && impactVel > 210) {
          if (velNormal < 0) {
            this.vx -= velNormal * contact.nx * 0.35;
            this.vy -= velNormal * contact.ny * 0.35;
          }

          if (this.ambientTime - this.lastLandingSoundTime > 0.22) {
            this.lastLandingSoundTime = this.ambientTime;
            const normImpact = Math.min(1, (impactVel - 210) / 480);
            audioEngine.playLanding(normImpact);
            if (impactVel > 490 && this.crashCooldown <= 0) {
              const dmg = ((impactVel - 490) / 40) * 7.5 * this.stats.armorDamageFactor;
              this.applyDamage(dmg, maxWheelX, contact.contactY, 'HARD LANDING');
            }
          }
        } else if (prevComp === 0 && impactVel > 140 && this.ambientTime - this.lastLandingSoundTime > 0.24) {
          this.lastLandingSoundTime = this.ambientTime;
          audioEngine.playLanding(Math.min(0.85, impactVel / 520));
        }

        // Apply normal suspension force to chassis using CoM-to-tire-contact lever arm
        const fnx = normalForce * contact.nx;
        const fny = normalForce * contact.ny;
        fx += fnx;
        fy += fny;
        torque += contactRx * fny - contactRy * fnx;

        // Traction, Acceleration, Braking & Reverse (high grip on roads, controlled sliding on ice only)
        const surf = SURFACE_PROPS[contact.surface];
        let winterBonus = 1.0;
        if (this.vehicle.winterTractionBonus) {
          if (contact.surface === 'ice') {
            winterBonus = this.vehicle.winterTractionBonus;
          } else if (contact.surface === 'snow') {
            winterBonus = Math.min(1.36, this.vehicle.winterTractionBonus);
          }
        }
        const targetGrip = surf.grip * this.stats.gripMultiplier * winterBonus;
        const isSlippery = contact.surface === 'ice';
        const recoverRate = this.vehicle.id === 'ice_slider' || this.vehicle.id === 'arctic_frost' ? 12.0 : 9.0;
        const gripLerpRate = targetGrip < this.smoothedWinterGrip ? 16.0 : recoverRate;
        this.smoothedWinterGrip += (targetGrip - this.smoothedWinterGrip) * Math.min(1, dt * gripLerpRate);
        // Normal roads/dirt/snow keep their full natural grip immediately; only ice lowers traction
        const effectiveGrip = isSlippery
          ? Math.min(targetGrip, this.smoothedWinterGrip)
          : targetGrip;

        const wheelCanMotorize = relWheelSlope < 1.38;
        const isDriven =
          this.vehicle.drivetrain === 'AWD' ||
          (this.vehicle.drivetrain === 'RWD' && isRear) ||
          (this.vehicle.drivetrain === 'FWD' && !isRear) ||
          (wheelsGroundedCount === 1 && input.brake && velTang <= 24);

        let driveForce = 0;

        if (!wheelCanMotorize) {
          driveForce = 0;
        } else if (input.handbrake && isRear) {
          driveForce =
            -Math.sign(velTang) * Math.min(Math.abs(velTang) * 44 * this.vehicle.mass, normalForce * 0.92 * effectiveGrip);
          if (Math.abs(velTang) > 95 && Math.random() < 0.35) {
            this.spawnSurfaceRoost(maxWheelX, contact.contactY, contact.surface, velTang);
            this.spawnTireSmoke(maxWheelX, contact.contactY, velTang);
          }
        } else if (this.brakeLevel > 0.02 && (input.brake || velTang > 18)) {
          if (velTang > 18) {
            driveForce = -this.vehicle.mass * 560 * this.stats.brakePower * this.brakeLevel * Math.min(1.4, effectiveGrip);
            if (isSlippery && velTang > 70 && Math.random() < 0.25) {
              this.spawnSurfaceRoost(maxWheelX, contact.contactY, contact.surface, velTang);
            }
          } else if (input.brake && canDrive && isDriven) {
            if (velTang > -maxReversePx) {
              const revRatio = Math.max(0, -velTang / maxReversePx);
              const revCurve = Math.max(0, 1 - Math.pow(revRatio, 2.2));
              driveForce = -this.vehicle.mass * 380 * this.stats.accelPower * this.brakeLevel * revCurve * effectiveGrip;
            }
          }
        } else if (this.throttleLevel > 0.02 && canDrive && isDriven) {
          const speedRatio = Math.max(0, velTang / maxSpeedPx);
          const torqueCurve = Math.max(0, 1 - Math.pow(Math.min(1, speedRatio), 2.8));
          const hillAssist = contact.slopeAngle < -0.22 ? 1.26 : 1.0;
          const driveMultiplier = this.vehicle.drivetrain === 'AWD' ? 0.65 : 1.1;
          driveForce =
            this.vehicle.mass *
            580 *
            this.stats.accelPower *
            this.throttleLevel *
            torqueCurve *
            hillAssist *
            driveMultiplier *
            Math.min(1.5, effectiveGrip);

          if ((contact.surface !== 'road' || speedRatio < 0.3) && Math.random() < 0.25) {
            this.spawnSurfaceRoost(maxWheelX, contact.contactY, contact.surface, velTang);
          }
        } else if (
          (contact.surface === 'dirt' || contact.surface === 'sand' || contact.surface === 'mud' || contact.surface === 'snow') &&
          Math.abs(velTang) > 130 &&
          Math.random() < 0.16
        ) {
          this.spawnSurfaceRoost(maxWheelX, contact.contactY, contact.surface, velTang);
        }

        // Rolling resistance + gentle engine braking when descending above top speed
        const effectiveRollingDrag =
          contact.surface === 'snow' && this.vehicle.winterTractionBonus ? surf.rollingDrag * 0.58 : surf.rollingDrag;
        let dragForce = -velTang * this.vehicle.mass * effectiveRollingDrag * 11.5;
        if (velTang > maxSpeedPx * 0.92) {
          dragForce -= (velTang - maxSpeedPx * 0.92) * this.vehicle.mass * 3.2;
        }
        if (!input.gas && !input.brake && velTang > 30 && contact.slopeAngle > 0.12) {
          // Mild natural engine braking on downhill slopes
          dragForce -= velTang * this.vehicle.mass * 0.38;
        }
        const totalTang = driveForce + dragForce;

        // High tire grip envelope on normal roads (no unintended sliding); controlled slip only on ice
        const tractionMult = isSlippery ? 1.35 : 2.35;
        const baseTractionFloor = isSlippery ? 18 : 55;
        let maxTraction = normalForce * effectiveGrip * tractionMult + this.vehicle.mass * baseTractionFloor * Math.min(1.2, effectiveGrip);
        const tractionSpinning =
          isSlippery &&
          (input.gas || input.brake) &&
          Math.abs(driveForce) > maxTraction * 0.58;
        if (tractionSpinning) {
          this.wheelSlipVisual = true;
          const spinRetention = this.vehicle.winterTractionBonus ? 0.95 : 0.80;
          maxTraction *= spinRetention;
        }
        const clampedTang = Math.max(-maxTraction, Math.min(maxTraction, totalTang));

        const ftx = clampedTang * contact.tx;
        const fty = clampedTang * contact.ty;
        fx += ftx;
        fy += fty;

        // Smooth pitch torque: stable on flat roads and small hills, natural nose-lift on steep climbs
        const axleShare = this.vehicle.drivetrain === 'AWD' ? 0.58 : 1.0;
        const drivePitchGain = (contact.slopeAngle < -0.24 ? 0.38 : 0.18) * axleShare;
        torque += (contactRx * fty - contactRy * ftx) * drivePitchGain;

        // Wheel spin visual (smooth rotation matching road speed; slip only on ice or handbrake)
        w.spinSpeed = velTang / this.vehicle.wheelRadius;
        if (isSlippery && input.gas && canDrive && isDriven && tractionSpinning) {
          w.spinSpeed = w.spinSpeed * 1.25 + 12;
        } else if (input.brake && velTang > 30 && (isSlippery || input.handbrake)) {
          w.spinSpeed *= 0.3;
        } else if (isSlippery && input.brake && velTang <= 15 && canDrive && isDriven) {
          w.spinSpeed = w.spinSpeed * 1.2 - 8;
        }
        w.angle += w.spinSpeed * dt;
      } else {
        w.grounded = false;
        w.compression = Math.max(0, w.compression - 140 * dt);
        if (input.gas && canDrive) {
          w.spinSpeed = Math.min(48, w.spinSpeed + 26 * dt);
        } else if (input.brake || input.handbrake) {
          w.spinSpeed *= 0.85;
        } else {
          w.spinSpeed *= 0.985;
        }
        w.angle += w.spinSpeed * dt;
      }
    }

    // Pure Newtonian balance physics:
    // Because center of mass (x, y) sits above the wheel contact line, wheel contact
    // normal & tangential forces (rx * fny - ry * fnx) naturally create clockwise torque
    // to drop the nose on landings and counter-clockwise overturning torque once CoM
    // passes behind the rear axle on very steep climbs.
    if (
      wheelsGroundedCount === 1 &&
      !this.rearWheel.grounded &&
      this.frontWheel.grounded &&
      Math.abs(normalizeAngle(this.angle - avgSlopeAngle)) < 0.55 &&
      this.omega > 0
    ) {
      // Gentle nose-settle damping only on mild front-first landings (never stall sideways recovery)
      this.omega *= 0.96;
    }

    // Rotational controls (W/ArrowUp = tilt back / backflip, S/ArrowDown = tilt forward / frontflip):
    const airTorque = this.vehicle.airControlTorque * inertia * 14.5;
    if (!anyWheelGrounded) {
      if (input.tiltBack) {
        torque -= airTorque;
      }
      if (input.tiltForward) {
        torque += airTorque * (0.98 + this.stats.brakePower * 0.12);
      }
      if (input.handbrake) {
        this.omega *= 0.88;
      }
    } else if (Math.abs(this.angle) > 1.45 && Math.abs(this.angle) < 2.25) {
      // Allow realistic rocking recovery attempts when sideways, but not hovering on roof
      if (input.tiltBack) torque -= airTorque * 0.55;
      if (input.tiltForward) torque += airTorque * 0.55;
    } else if (wheelsGroundedCount === 1) {
      if (input.tiltBack) torque -= airTorque * 0.48;
      if (input.tiltForward) torque += airTorque * 0.56;
    }

    // Integrate linear & angular motion
    this.vx += (fx / this.vehicle.mass) * dt;
    this.vy += (fy / this.vehicle.mass) * dt;
    this.omega += (torque / inertia) * dt;

    // Enforce smooth maximum forward/reverse velocity caps on ground (prevents runaway downhill speeds)
    if (anyWheelGrounded) {
      const capFwd = maxSpeedPx * 1.06;
      const capRev = -maxReversePx * 1.15;
      if (this.vx > capFwd) {
        this.vx += (capFwd - this.vx) * Math.min(1, dt * 8.0);
      } else if (this.vx < capRev) {
        this.vx += (capRev - this.vx) * Math.min(1, dt * 8.0);
      }
      // Keep vertical rebound tightly controlled on gentle slopes
      if (wheelsGroundedCount === 2 && this.vy < -280) {
        this.vy = -280 + (this.vy + 280) * 0.25;
      }
    }

    // Time-step independent natural rotational damping (stable on roads/bumps, free momentum in air)
    if (wheelsGroundedCount === 2) {
      avgSlopeAngle /= 2;
      const landingErr = Math.abs(normalizeAngle(this.angle - avgSlopeAngle));
      if (landingErr < 0.62) {
        const settleRate = this.landingStabilizeTimer > 0 ? 9.5 : 5.8;
        this.omega *= Math.exp(-settleRate * dt);
        this.upsideDownTimer = 0;
      } else {
        this.omega *= Math.exp(-1.8 * dt);
      }
      if (!input.gas && !input.brake && Math.abs(this.vx) < 6 && Math.abs(avgSlopeAngle) < 0.1) {
        this.vx *= Math.exp(-26 * dt);
      }
    } else if (anyWheelGrounded) {
      const wheelTiltErr = Math.abs(normalizeAngle(this.angle - avgSlopeAngle));
      this.omega *= Math.exp(-(wheelTiltErr < 0.9 ? 1.1 : 0.35) * dt);
    } else {
      // Airborne: preserve angular velocity naturally so jumps & crests carry real momentum
      this.omega *= Math.exp(-0.35 * dt);
    }
    this.omega = Math.max(-8.2, Math.min(8.2, this.omega));

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const stepAngle = this.omega * dt;
    if (!anyWheelGrounded) {
      this.airCumulativeAngle += stepAngle;
    }
    this.angle = normalizeAngle(this.angle + stepAngle);

    // Out-of-bounds behind road start boundary (-1250) triggers immediate Game Over
    if (this.x < -1250) {
      this.x = -1250;
      this.vx = 0;
      this.spawnDebris(this.x, this.y, '#f97316', 18);
      this.triggerGameOver('out_of_bounds');
      return;
    }

    // Immediate pit, road-gap & world-boundary checks (never drive underneath road or wait to fall deep!)
    if (this.y > this.safeGroundY + 190) {
      this.spawnDebris(this.x, this.y, '#f97316', 20);
      this.triggerGameOver('out_of_bounds');
      return;
    }

    const bodyGround = this.terrain.sampleAt(this.x);
    if (bodyGround.isPit) {
      // Only mark wasOverPit once car actually drops below the pit rim (never when jumping high over it)
      if (this.y > bodyGround.pitRimY - 6) {
        this.wasOverPit = true;
      }
      if (this.y > bodyGround.pitRimY + 18) {
        this.spawnDebris(this.x, this.y, '#94a3b8', 22);
        this.spawnDebris(this.x, this.y, '#f97316', 14);
        this.triggerGameOver('pit');
        return;
      }
    } else if (bodyGround.isGap) {
      this.wasOverPit = false;
      if (this.y > bodyGround.gapRimY + 38) {
        this.spawnDebris(this.x, this.y, '#fb923c', 20);
        this.triggerGameOver('chasm');
        return;
      }
    } else {
      const hullSafetyMargin = this.vehicle.height * 0.55 + 14;
      if (this.y > bodyGround.y + hullSafetyMargin) {
        if (this.wasOverPit) {
          this.spawnDebris(this.x, this.y, '#94a3b8', 22);
          this.spawnDebris(this.x, this.y, '#f97316', 14);
          this.triggerGameOver('pit');
          return;
        }
        if (this.y > bodyGround.y + 125) {
          this.spawnDebris(this.x, this.y, '#f97316', 20);
          this.triggerGameOver('out_of_bounds');
          return;
        }
        this.y = bodyGround.y - this.vehicle.height * 0.45;
        if (this.vy > 0) this.vy *= -0.15;
      }
      if (anyWheelGrounded || this.y < bodyGround.y) {
        this.wasOverPit = false;
      }
    }

    // Roof & chassis hull terrain collision check (rigid-body impulse + rotational torque)
    const hullResult = this.checkChassisTerrainCollisions(dt, inertia, bodyGround.surface);
    this.chassisTouchedGround = hullResult.touched;
    this.roofTouchedGround = hullResult.roofTouched;
    this.syncWheelPositions();
    if (this.finished) return;

    // Check obstacle collisions & pickups
    this.checkObstacles(dt);
    if (this.finished) return;

    this.checkPickups();

    // Rollover & roof-stuck detection relative to actual terrain slope
    const groundSlope = bodyGround.isGap ? 0 : bodyGround.slopeAngle;
    const relAngle = Math.abs(normalizeAngle(this.angle - groundSlope));
    const totalSpeed = Math.hypot(this.vx, this.vy);
    const roofTouching = this.roofTouchedGround || this.checkRoofTouch();
    const hasGroundContact = anyWheelGrounded || this.chassisTouchedGround || roofTouching;

    if (!hasGroundContact) {
      // Airborne (e.g. mid-360° flip or jump): never trigger rollover game over in midair
      this.upsideDownTimer = Math.max(0, this.upsideDownTimer - dt * 2.0);
    } else if (relAngle < 1.25) {
      // Upright on wheels / safely tilted on steep hill
      this.upsideDownTimer = 0;
    } else if (relAngle >= 1.82 && (roofTouching || this.chassisTouchedGround || (anyWheelGrounded && totalSpeed < 120))) {
      // Upside down resting on roof / chassis
      const immobileOnRoof = totalSpeed < 34 && Math.abs(this.omega) < 0.62;
      const timerRate = immobileOnRoof ? 1.65 : 0.92;
      this.upsideDownTimer += dt * timerRate;
      if (this.upsideDownTimer >= FLIP_RECOVERY_DURATION) {
        this.spawnDebris(this.x, this.y, '#f97316', 18);
        this.triggerGameOver('flipped');
        return;
      }
    } else if (
      relAngle >= 1.15 &&
      wheelsGroundedCount < 2 &&
      (this.chassisTouchedGround || roofTouching) &&
      totalSpeed < 24 &&
      Math.abs(this.omega) < 0.28
    ) {
      // Sideways and genuinely wedged without rolling back onto wheels
      this.upsideDownTimer += dt * 0.78;
      if (this.upsideDownTimer >= FLIP_RECOVERY_DURATION) {
        this.spawnDebris(this.x, this.y, '#f97316', 16);
        this.triggerGameOver('flipped');
        return;
      }
    } else {
      // Actively rolling/recovering sideways or near upright
      this.upsideDownTimer = Math.max(0, this.upsideDownTimer - dt * 1.1);
    }
  }

  private sampleWheelContact(cx: number, cy: number, radius: number) {
    const fallbackSample = this.terrain.sampleAt(cx);
    const nodes = this.terrain.nodes;
    if (nodes.length < 2) {
      return {
        penetration: fallbackSample.isGap ? -1 : cy + radius - fallbackSample.y,
        nx: fallbackSample.nx,
        ny: fallbackSample.ny,
        tx: fallbackSample.tx,
        ty: fallbackSample.ty,
        slopeAngle: fallbackSample.slopeAngle,
        surface: fallbackSample.surface,
        isGap: fallbackSample.isGap,
        groundY: fallbackSample.y,
        contactY: fallbackSample.y,
        fallbackSample,
      };
    }

    const firstX = nodes[0].x;
    const i0 = Math.max(0, Math.min(nodes.length - 2, Math.floor((cx - radius - NODE_STEP - firstX) / NODE_STEP)));
    const i1 = Math.max(0, Math.min(nodes.length - 2, Math.ceil((cx + radius + NODE_STEP - firstX) / NODE_STEP)));

    let bestPen = -Infinity;
    let bestNx = fallbackSample.nx;
    let bestNy = fallbackSample.ny;
    let bestTx = fallbackSample.tx;
    let bestTy = fallbackSample.ty;
    let bestSlope = fallbackSample.slopeAngle;
    let bestSurface = fallbackSample.surface;
    let bestContactY = fallbackSample.y;
    let anySolidChecked = false;

    for (let i = i0; i <= i1; i++) {
      const n0 = nodes[i];
      const n1 = nodes[i + 1];
      if (n0.isGap || n1.isGap || n0.isPit || n1.isPit) continue;
      anySolidChecked = true;

      const sx = n1.x - n0.x;
      const sy = n1.y - n0.y;
      const lenSq = sx * sx + sy * sy || 1;
      const len = Math.sqrt(lenSq);
      const tx = sx / len;
      const ty = sy / len;
      const nx = ty;
      const ny = -tx;

      const t = Math.max(0, Math.min(1, ((cx - n0.x) * sx + (cy - n0.y) * sy) / lenSq));
      const px = n0.x + sx * t;
      const py = n0.y + sy * t;
      const dx = cx - px;
      const dy = cy - py;
      const distNormal = dx * nx + dy * ny;
      const radialDist = Math.hypot(dx, dy);

      // Ignore back-side segments far below the road unless wheel center crossed slightly beneath surface
      if (distNormal < -radius * 1.45) continue;

      let cnx = nx;
      let cny = ny;
      let pen: number;

      if (distNormal >= 0) {
        if (radialDist >= radius) continue;
        pen = radius - radialDist;
        if (radialDist > 0.001 && (t <= 0.001 || t >= 0.999)) {
          // Smooth rounded normal across convex hill crests & corner joints
          const rnx = dx / radialDist;
          const rny = dy / radialDist;
          if (rny < -0.15) {
            cnx = rnx;
            cny = rny;
          }
        }
      } else if (t > 0.001 && t < 0.999) {
        // Wheel center crossed below the interior of the road segment: push firmly back out
        pen = radius + Math.abs(distNormal);
      } else {
        // Past segment endpoint (e.g. gap or cliff lip): only collide if wheel circle actually touches the corner vertex
        if (radialDist >= radius) continue;
        pen = radius - radialDist;
        if (radialDist > 0.001) {
          cnx = dx / radialDist;
          cny = dy / radialDist;
        }
      }

      if (pen > bestPen) {
        bestPen = pen;
        bestNx = cnx;
        bestNy = cny;
        bestTx = -cny;
        bestTy = cnx;
        bestSlope = Math.atan2(bestTy, bestTx);
        bestSurface = n0.surface;
        bestContactY = py;
      }
    }

    if (!anySolidChecked || bestPen === -Infinity) {
      return {
        penetration: -1,
        nx: 0,
        ny: -1,
        tx: 1,
        ty: 0,
        slopeAngle: 0,
        surface: fallbackSample.surface,
        isGap: true,
        groundY: fallbackSample.y,
        contactY: fallbackSample.y,
        fallbackSample,
      };
    }

    return {
      penetration: bestPen,
      nx: bestNx,
      ny: bestNy,
      tx: bestTx,
      ty: bestTy,
      slopeAngle: bestSlope,
      surface: bestSurface,
      isGap: false,
      groundY: fallbackSample.y,
      contactY: bestContactY,
      fallbackSample,
    };
  }

  private checkRoofTouch(): boolean {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const rx = this.x + sin * (this.vehicle.height * 0.55);
    const ry = this.y - cos * (this.vehicle.height * 0.55);
    const sample = this.terrain.sampleAt(rx);
    return !sample.isGap && ry >= sample.y - 6;
  }

  private checkChassisTerrainCollisions(
    dt: number,
    inertia: number,
    defaultSurface: SurfaceType
  ): { touched: boolean; roofTouched: boolean } {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const halfL = this.vehicle.length * 0.44;
    const halfH = this.vehicle.height * 0.52;
    let touched = false;
    let roofTouched = false;

    const probes = [
      { lx: 0, ly: -halfH, isRoof: true },
      { lx: halfL * 0.56, ly: -halfH, isRoof: true },
      { lx: -halfL * 0.56, ly: -halfH, isRoof: true },
      { lx: halfL * 0.84, ly: -halfH * 0.42, isRoof: false },
      { lx: -halfL * 0.84, ly: -halfH * 0.42, isRoof: false },
      { lx: halfL * 0.92, ly: halfH * 0.14, isRoof: false },
      { lx: -halfL * 0.92, ly: halfH * 0.14, isRoof: false },
    ];

    for (const p of probes) {
      const wx = this.x + p.lx * cos - p.ly * sin;
      const wy = this.y + p.lx * sin + p.ly * cos;
      const sample = this.terrain.sampleAt(wx);

      if (!sample.isGap && wy > sample.y) {
        if (this.wasOverPit && this.y > sample.y - 4) {
          this.spawnDebris(wx, sample.y, '#94a3b8', 20);
          this.spawnDebris(wx, sample.y, '#f97316', 14);
          this.triggerGameOver('pit');
          return { touched: true, roofTouched: p.isRoof };
        }
        touched = true;
        if (p.isRoof) {
          roofTouched = true;
        }
        const pen = wy - sample.y;
        this.x += sample.nx * pen * 0.68;
        this.y += sample.ny * pen * 0.68;

        const rx = wx - this.x;
        const ry = wy - this.y;
        const rvx = this.vx - this.omega * ry;
        const rvy = this.vy + this.omega * rx;
        const vn = rvx * sample.nx + rvy * sample.ny;
        const vt = rvx * sample.tx + rvy * sample.ty;

        if (vn < 0) {
          const impactSpeed = -vn;
          const rCrossN = rx * sample.ny - ry * sample.nx;
          const invMass = 1 / this.vehicle.mass;
          const invI = 1 / Math.max(1, inertia);
          const denomN = invMass + rCrossN * rCrossN * invI;
          const restitution = impactSpeed > 180 ? 0.14 : 0.02;
          const jn = (-(1 + restitution) * vn) / denomN;

          const jnx = jn * sample.nx;
          const jny = jn * sample.ny;
          this.vx += jnx * invMass;
          this.vy += jny * invMass;
          this.omega += (rx * jny - ry * jnx) * invI;

          // Surface sliding friction (ice slides cleanly; dirt/roof grips enough to tip naturally without freezing)
          const surfKey = sample.surface ?? defaultSurface;
          const mu = surfKey === 'ice' ? 0.12 : p.isRoof ? 0.42 : 0.34;
          const rCrossT = rx * sample.ty - ry * sample.tx;
          const denomT = invMass + rCrossT * rCrossT * invI;
          let jt = -vt / denomT;
          const maxJt = mu * jn;
          jt = Math.max(-maxJt, Math.min(maxJt, jt));

          const jtx = jt * sample.tx;
          const jty = jt * sample.ty;
          this.vx += jtx * invMass;
          this.vy += jty * invMass;
          this.omega += (rx * jty - ry * jtx) * invI;

          if (impactSpeed > 160 && this.crashCooldown <= 0) {
            const mult = p.isRoof ? 1.35 : 0.82;
            const dmg = Math.min(
              48,
              ((impactSpeed - 145) / 36) * 5.2 * mult * this.stats.armorDamageFactor
            );
            this.applyDamage(dmg, wx, sample.y, p.isRoof ? 'ROOF IMPACT' : 'CHASSIS HIT');
          }
        } else {
          // Resting contact on hull/roof: apply gravity-driven tangential friction & natural rolling torque
          const surfKey = sample.surface ?? defaultSurface;
          const mu = surfKey === 'ice' ? 0.1 : p.isRoof ? 0.48 : 0.32;
          const normalWeight = this.vehicle.mass * 980 * this.map.gravityScale * dt * 0.45;
          const slipDir = Math.sign(vt);
          const frictionImpulse = Math.min(Math.abs(vt) * this.vehicle.mass * 0.5, mu * normalWeight);
          this.vx -= (slipDir * frictionImpulse * sample.tx) / this.vehicle.mass;
          this.vy -= (slipDir * frictionImpulse * sample.ty) / this.vehicle.mass;
          const fnx = normalWeight * sample.nx;
          const fny = normalWeight * sample.ny;
          this.omega += ((rx * fny - ry * fnx) / Math.max(1, inertia)) * 0.42;
        }
      }
    }

    // Gravity-driven sideways recovery / roll-over torque when tilted on a bumper or side edge
    if (touched) {
      const centerGround = this.terrain.sampleAt(this.x);
      const slopeAng = centerGround.isGap ? 0 : centerGround.slopeAngle;
      const rel = normalizeAngle(this.angle - slopeAng);
      const absRel = Math.abs(rel);
      const absWorld = Math.abs(this.angle);
      if (absRel > 0.68 && absWorld < 1.50 && absRel < 1.52) {
        // Under tipping point: gravity pulls car smoothly back onto its wheels without somersault overshoot
        const targetPullOmega = -Math.sign(rel) * 2.4 * Math.sin(Math.min(1.4, absRel));
        this.omega += (targetPullOmega - this.omega) * Math.min(1, dt * 6.5);
      } else if (absRel >= 1.52 && absRel < 2.72) {
        // Past tipping point: gravity rolls car naturally onto its roof
        this.omega += Math.sign(rel) * 9.2 * Math.sin(absRel) * dt;
      }
    }

    return { touched, roofTouched };
  }

  private checkObstacles(dt: number): void {
    const carRadius = Math.max(this.vehicle.length, this.vehicle.height) * 0.42;

    for (const obs of this.terrain.obstacles) {
      if (obs.broken) {
        obs.vx *= 0.98;
        obs.vy += 880 * dt;
        obs.x += obs.vx * dt;
        obs.y += obs.vy * dt;
        obs.angle += obs.vAngle * dt;
        continue;
      }

      const dx = obs.x - this.x;
      const dy = obs.y - this.y;
      const dist = Math.hypot(dx, dy);
      const minDist = carRadius + obs.radius * 0.78;

      if (dist < minDist && !obs.hit) {
        obs.hit = true;
        const speed = Math.hypot(this.vx, this.vy);
        const relKmh = (speed / PIXELS_PER_METER) * 3.6;

        if (obs.destructible || this.vehicle.crushPower >= 0.85) {
          obs.broken = true;
          obs.vx = this.vx * 0.85 + 160;
          obs.vy = -240 - Math.random() * 140;
          obs.vAngle = (Math.random() > 0.5 ? 1 : -1) * (6 + Math.random() * 6);
          this.obstaclesSmashed++;

          const slowdown = obs.destructible ? 0.9 : 0.72;
          this.vx *= slowdown;

          const baseDmg = obs.destructible ? 4 : 11;
          const dmg =
            baseDmg *
            (1 - this.vehicle.crushPower * 0.7) *
            this.stats.armorDamageFactor *
            Math.max(0.4, Math.min(1.5, relKmh / 65));

          this.applyDamage(dmg, obs.x, obs.y, obs.destructible ? undefined : 'SMASHED!');
          this.spawnDebris(obs.x, obs.y, obs.kind === 'cone' ? '#f97316' : '#a16207', 10);
        } else {
          const nx = dx / (dist || 1);
          const ny = dy / (dist || 1);
          this.x -= nx * (minDist - dist) * 0.7;
          this.y -= ny * (minDist - dist) * 0.7;

          this.vx = -this.vx * 0.25 - nx * 80;
          this.vy = Math.min(this.vy, -135);
          this.omega += (Math.random() - 0.5) * 2.2;

          const dmg =
            Math.max(8, (relKmh / 4.2) * (1 - this.vehicle.crushPower * 0.45)) *
            this.stats.armorDamageFactor;
          this.applyDamage(dmg, obs.x, obs.y, 'CRASH!');
          this.spawnDebris(obs.x, obs.y, '#94a3b8', 12);
        }
      }
    }
  }

  private checkPickups(): void {
    const collectRadius = this.vehicle.length * 0.52;
    for (const p of this.terrain.pickups) {
      if (p.collected) continue;
      const dx = p.x - this.x;
      const dy = p.y - this.y;
      if (dx * dx + dy * dy <= (collectRadius + p.radius) * (collectRadius + p.radius)) {
        p.collected = true;
        if (p.kind === 'coin') {
          this.runCoins += p.value;
          audioEngine.playCoin();
          this.addPopup(p.x, p.y - 16, `+${p.value}`, '#facc15');
          this.spawnDebris(p.x, p.y, '#fde047', 6);
        } else if (p.kind === 'fuel') {
          this.fuel = Math.min(this.stats.fuelCapacity, this.fuel + this.stats.fuelCapacity * 0.42);
          this.outOfFuelTimer = 0;
          audioEngine.playFuel();
          this.addPopup(p.x, p.y - 20, 'FUEL +42%', '#ef4444');
          this.spawnDebris(p.x, p.y, '#f87171', 8);
        } else if (p.kind === 'repair') {
          const heal = Math.round(this.stats.maxHp * 0.32);
          this.hp = Math.min(this.stats.maxHp, this.hp + heal);
          audioEngine.playRepair();
          this.addPopup(p.x, p.y - 20, `REPAIR +${heal}`, '#34d399');
          this.spawnDebris(p.x, p.y, '#6ee7b7', 8);
        }
      }
    }
  }

  private applyDamage(amount: number, hitX: number, hitY: number, label?: string): void {
    if (this.finished) return;
    const clamped = Math.max(1, amount);
    this.hp = Math.max(0, this.hp - clamped);
    this.crashCooldown = 0.28;

    const intensity = Math.min(1, clamped / 35);
    this.shakeIntensity = Math.min(20, this.shakeIntensity + 5 + intensity * 14);
    this.flashAlpha = Math.min(0.45, 0.14 + intensity * 0.25);

    if (clamped >= 16) {
      this.hitstopTimer = 0.045;
    }

    audioEngine.playCrash(Math.max(0.25, intensity));
    this.spawnDebris(hitX, hitY, '#fb923c', 7);
    this.spawnDebris(hitX, hitY, '#fde047', 6);

    if (label && clamped >= 8) {
      this.addPopup(hitX, hitY - 24, `${label} -${Math.round(clamped)}`, '#f87171');
    }

    if (this.hp <= 0) {
      this.hp = 0;
      this.spawnDebris(this.x, this.y, '#f97316', 24);
      this.triggerGameOver('totaled');
    }
  }

  private spawnTireSmoke(x: number, y: number, velTang: number): void {
    const dir = -Math.sign(velTang || 1);
    this.spawnParticle(
      x,
      y - 4,
      dir * (25 + Math.random() * 55),
      -28 - Math.random() * 45,
      5 + Math.random() * 5,
      0.45 + Math.random() * 0.25,
      '#e2e8f0',
      -35
    );
  }

  private spawnSurfaceRoost(x: number, y: number, surface: SurfaceType, velTang: number): void {
    const colors: Record<SurfaceType, string> = {
      dirt: '#854d0e',
      sand: '#eab308',
      snow: '#f8fafc',
      mud: '#451a03',
      ice: '#bae6fd',
      road: '#475569',
      bridge: '#78350f',
    };
    const dir = -Math.sign(velTang || 1);
    this.spawnParticle(
      x,
      y - 3,
      dir * (40 + Math.random() * 90),
      -35 - Math.random() * 85,
      3 + Math.random() * 3.5,
      0.35 + Math.random() * 0.25,
      colors[surface],
      340
    );
  }

  private spawnDebris(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 70 + Math.random() * 210;
      this.spawnParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 80,
        2.5 + Math.random() * 4,
        0.35 + Math.random() * 0.35,
        color,
        460
      );
    }
  }

  private updateParticlesAndPopups(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha = 1 - p.life / p.maxLife;
    }

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life += dt;
      pop.y += pop.vy * dt;
      if (pop.life >= pop.maxLife) {
        this.popups.splice(i, 1);
      }
    }

    for (let i = this.tireTracks.length - 1; i >= 0; i--) {
      const t = this.tireTracks[i];
      t.alpha -= dt * 0.12;
      if (t.alpha <= 0.02 || Math.abs(t.x2 - this.x) > 2200) {
        this.tireTracks.splice(i, 1);
      }
    }
  }

  private recordTireTrack(w: WheelPhysicsState, side: 'rear' | 'front', sliding: boolean): void {
    const prev = side === 'rear' ? this.rearTrackPrev : this.frontTrackPrev;
    if (!w.grounded) {
      if (side === 'rear') this.rearTrackPrev = null;
      else this.frontTrackPrev = null;
      return;
    }

    const contactX = w.hubX;
    const sample = this.terrain.sampleAt(contactX);
    if (sample.isGap) {
      if (side === 'rear') this.rearTrackPrev = null;
      else this.frontTrackPrev = null;
      return;
    }
    const contactY = sample.y + 1;

    if (!prev) {
      const init = { x: contactX, y: contactY };
      if (side === 'rear') this.rearTrackPrev = init;
      else this.frontTrackPrev = init;
      return;
    }

    const dist = Math.hypot(contactX - prev.x, contactY - prev.y);
    if (dist >= 8 && dist < 120) {
      const showMark =
        sliding ||
        w.surface === 'ice' ||
        w.surface === 'snow' ||
        w.surface === 'sand' ||
        w.surface === 'mud';
      if (showMark) {
        this.tireTracks.push({
          x1: prev.x,
          y1: prev.y,
          x2: contactX,
          y2: contactY,
          surface: w.surface,
          sliding: sliding || w.surface === 'ice',
          alpha: sliding || w.surface === 'ice' ? 0.92 : 0.62,
        });
        if (this.tireTracks.length > 220) {
          this.tireTracks.shift();
        }
      }
      const next = { x: contactX, y: contactY };
      if (side === 'rear') this.rearTrackPrev = next;
      else this.frontTrackPrev = next;
    } else if (dist >= 120) {
      const next = { x: contactX, y: contactY };
      if (side === 'rear') this.rearTrackPrev = next;
      else this.frontTrackPrev = next;
    }
  }

  public getHudSnapshot(liveInput?: InputState): HudSnapshot {
    const activeInput = liveInput ?? this.lastInput;
    const speedPx = Math.hypot(this.vx, this.vy);
    const rawKmh = (speedPx / PIXELS_PER_METER) * 3.6;
    const speedKmh = rawKmh < 1.2 && !activeInput.gas && !activeInput.brake ? 0 : Math.round(rawKmh);
    const signedSpeedKmh =
      Math.abs(this.vx) < 8 && !activeInput.gas && !activeInput.brake
        ? 0
        : Math.round((this.vx / PIXELS_PER_METER) * 3.6);
    const isReversing = this.vx < -8 || (activeInput.brake && this.vx <= 14 && this.fuel > 0);
    const isRedline = speedKmh >= this.stats.topSpeedKmh * 0.85;
    const isAirborne = !this.frontWheel.grounded && !this.rearWheel.grounded;

    let mode: HudSnapshot['controls']['mode'] = 'COASTING';
    if (activeInput.gas && this.fuel > 0) {
      mode = 'ACCELERATING';
    } else if (activeInput.brake) {
      mode = this.vx > 16 ? 'BRAKING' : this.fuel > 0 ? 'REVERSE' : 'BRAKING';
    }

    const surface = this.frontWheel.grounded
      ? this.frontWheel.surface
      : this.rearWheel.grounded
        ? this.rearWheel.surface
        : this.map.surfacePrimary;

    let dangerWarning: string | null = null;
    let flipCountdown: number | null = null;

    if (this.upsideDownTimer > 0.2) {
      flipCountdown = Math.max(0, Number((FLIP_RECOVERY_DURATION - this.upsideDownTimer).toFixed(1)));
      dangerWarning = `VEHICLE FLIPPED · RECOVER IN ${flipCountdown.toFixed(1)}s`;
    } else if (this.fuel <= 0) {
      dangerWarning = 'OUT OF FUEL · ROLLING';
    } else if (this.fuel < this.stats.fuelCapacity * 0.22) {
      dangerWarning = 'LOW FUEL';
    } else if (this.hp < this.stats.maxHp * 0.26) {
      dangerWarning = 'ENGINE / CHASSIS CRITICAL';
    }

    return {
      distanceMeters: this.distanceMeters,
      peakDistanceMeters: this.peakDistanceMeters,
      speedKmh,
      signedSpeedKmh,
      topSpeedKmh: Math.round(this.stats.topSpeedKmh),
      isReversing,
      isRedline,
      isAirborne,
      hp: Math.ceil(this.hp),
      maxHp: this.stats.maxHp,
      fuel: this.fuel,
      maxFuel: this.stats.fuelCapacity,
      runCoins: this.runCoins,
      airTimeSeconds: this.airTime,
      stuntBanner: this.lastStuntBanner,
      stuntCount: this.stuntCount,
      surface,
      dangerWarning,
      flipCountdown,
      controls: {
        gas: activeInput.gas,
        brake: activeInput.brake,
        handbrake: activeInput.handbrake,
        tiltBack: activeInput.tiltBack,
        tiltForward: activeInput.tiltForward,
        mode,
      },
    };
  }

  private triggerGameOver(reason: CrashReason): void {
    if (this.finished) return;
    this.finished = true;
    audioEngine.stopDrivingLoops();

    const finalDist = Math.max(this.distanceMeters, this.peakDistanceMeters);
    const distanceBonusCoins = Math.floor(finalDist / 15);
    const totalCoinsEarned = this.runCoins + distanceBonusCoins;

    this.onGameOver({
      distanceMeters: finalDist,
      isNewBest: finalDist > this.previousBest,
      previousBest: this.previousBest,
      coinsCollected: this.runCoins,
      distanceBonusCoins,
      totalCoinsEarned,
      maxSpeedKmh: Math.round(this.maxSpeedKmh),
      maxAirTime: Number(this.maxAirTime.toFixed(1)),
      obstaclesSmashed: this.obstaclesSmashed,
      crashReason: reason,
      mapId: this.map.id,
      vehicleId: this.vehicle.id,
    });
  }
}
