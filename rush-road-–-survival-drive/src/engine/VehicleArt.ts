import { VehicleSpec } from '../types/game';

export interface VehicleRenderParams {
  spec: VehicleSpec;
  chassisX: number;
  chassisY: number;
  angle: number;
  rearHubX: number;
  rearHubY: number;
  frontHubX: number;
  frontHubY: number;
  rearAttachX: number;
  rearAttachY: number;
  frontAttachX: number;
  frontAttachY: number;
  rearWheelAngle: number;
  frontWheelAngle: number;
  hpRatio: number; // 0..1
  gasActive: boolean;
  brakeActive: boolean;
  hasHeadlights: boolean;
  driftIntensity?: number; // 0..1 sideways slide visual offset
}

function drawCoilSpring(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  accent: string
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  // Suspension control arm link
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1 - px * 6, y1 - py * 6);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Inner damper piston
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Outer coil zig-zag
  const coils = 5;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  for (let i = 1; i < coils; i++) {
    const t = i / coils;
    const side = i % 2 === 0 ? 5 : -5;
    ctx.lineTo(x1 + dx * t + px * side, y1 + dy * t + py * side);
  }
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawWheel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  angle: number,
  spec: VehicleSpec
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Outer tire
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();

  // Tire tread lugs for off-road / monster / 4x4 / winter snow tires
  const isWinterTire = spec.id === 'arctic_frost' || spec.id === 'ice_slider';
  const isKnobby =
    spec.id === 'ironclad_monster' ||
    spec.id === 'titan_4x4' ||
    spec.id === 'ridgeback_suv' ||
    isWinterTire ||
    spec.id === 'trailblazer';

  if (isKnobby) {
    const lugs = spec.id === 'ironclad_monster' ? 12 : isWinterTire ? 12 : 10;
    ctx.fillStyle = '#09090b';
    for (let i = 0; i < lugs; i++) {
      const a = (i / lugs) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.fillRect(-2.2, -radius - 1.5, 4.4, 3.2);
      if (isWinterTire) {
        // Steel ice-grip studs on winter snow tires
        ctx.fillStyle = '#e0f2fe';
        ctx.fillRect(-0.8, -radius - 2.3, 1.6, 1.4);
        ctx.fillStyle = '#09090b';
      }
      ctx.restore();
    }
  }

  // Sidewall ring
  ctx.strokeStyle = '#3f3f46';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  // Inner brake rotor + caliper
  ctx.fillStyle = '#475569';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.58, 0, Math.PI * 2);
  ctx.fill();

  // Alloy rim
  const rimR = radius * 0.54;
  ctx.fillStyle = spec.rimColor;
  ctx.beginPath();
  ctx.arc(0, 0, rimR, 0, Math.PI * 2);
  ctx.fill();

  // Spokes
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = Math.max(1.8, radius * 0.11);
  const spokes = spec.id === 'volt_x' ? 6 : 5;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * rimR * 0.9, Math.sin(a) * rimR * 0.9);
    ctx.stroke();
  }

  // Center hub cap
  ctx.fillStyle = spec.accentColor;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function drawVehicle(ctx: CanvasRenderingContext2D, p: VehicleRenderParams): void {
  const { spec } = p;
  const damaged = p.hpRatio < 0.72;
  const heavyDamage = p.hpRatio < 0.35;

  // 1. Suspension coilovers behind body
  drawCoilSpring(ctx, p.rearAttachX, p.rearAttachY, p.rearHubX, p.rearHubY, spec.accentColor);
  drawCoilSpring(ctx, p.frontAttachX, p.frontAttachY, p.frontHubX, p.frontHubY, spec.accentColor);

  // 2. Chassis body rotated strictly around physical center of mass (chassisX, chassisY)
  ctx.save();
  ctx.translate(p.chassisX, p.chassisY);
  ctx.rotate(p.angle);

  // Subtle damage rattle when heavily damaged
  if (heavyDamage) {
    ctx.rotate(Math.sin(Date.now() * 0.04) * 0.015);
  }

  const L = spec.length;
  const H = spec.height;
  const halfL = L * 0.5;
  const halfH = H * 0.5;

  // Underbody shadow frame
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-halfL * 0.92, halfH * 0.25, L * 0.92, 8, 3);
  ctx.fill();

  // Driver helmet silhouette inside cockpit
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(halfL * 0.08, -halfH * 0.52, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(halfL * 0.09, -halfH * 0.56, 5, 3);
  ctx.restore();

  // Subtle sideways slide kick-out feel when drifting fast on ice
  const driftOffset = Math.max(0, Math.min(1, p.driftIntensity ?? 0));
  if (driftOffset > 0.05) {
    ctx.translate(-driftOffset * 4, -driftOffset * 1.5);
    ctx.rotate(-driftOffset * 0.055);
  }

  // Headlight beam in dark maps / ice caves / ICE SLIDER rally beam
  if ((p.hasHeadlights || spec.id === 'ice_slider') && p.hpRatio > 0.12) {
    const flicker = heavyDamage && Math.sin(Date.now() * 0.06) > 0.4 ? 0.35 : 1;
    const isColdBeam = spec.id === 'arctic_frost' || spec.id === 'ice_slider';
    const beamRgb = isColdBeam ? '186, 230, 253' : '254, 240, 138';
    const beamAlpha = p.hasHeadlights ? 0.44 : 0.24;
    const beamLen = p.hasHeadlights ? 260 : 185;
    const grad = ctx.createLinearGradient(halfL, 0, halfL + beamLen, 18);
    grad.addColorStop(0, `rgba(${beamRgb}, ${beamAlpha * flicker})`);
    grad.addColorStop(1, `rgba(${beamRgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(halfL - 2, -3);
    ctx.lineTo(halfL + beamLen, -38);
    ctx.lineTo(halfL + beamLen, 44);
    ctx.lineTo(halfL - 2, 8);
    ctx.closePath();
    ctx.fill();
  }

  // Vehicle-specific silhouette
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#090d16';

  if (spec.id === 'trailblazer') {
    // Pickup Truck: cab + open cargo bed + rollbar
    ctx.fillStyle = spec.primaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL, halfH * 0.45);
    ctx.lineTo(-halfL, -halfH * 0.18);
    ctx.lineTo(-halfL * 0.12, -halfH * 0.18);
    ctx.lineTo(-halfL * 0.02, -halfH * 0.98);
    ctx.lineTo(halfL * 0.38, -halfH * 0.98);
    ctx.lineTo(halfL * 0.62, -halfH * 0.22);
    ctx.lineTo(halfL, -halfH * 0.12);
    ctx.lineTo(halfL, halfH * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Racing stripe
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-halfL + 3, 2, L - 6, 4);

    // Roll bar in bed
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.72, -halfH * 0.18);
    ctx.lineTo(-halfL * 0.18, -halfH * 0.85);
    ctx.stroke();

    // Cab window
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -halfH * 0.24);
    ctx.lineTo(halfL * 0.05, -halfH * 0.82);
    ctx.lineTo(halfL * 0.35, -halfH * 0.82);
    ctx.lineTo(halfL * 0.54, -halfH * 0.24);
    ctx.closePath();
    ctx.fill();
  } else if (spec.id === 'apex_gt') {
    // Low sleek sports coupe + rear GT wing
    ctx.fillStyle = spec.primaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL, halfH * 0.45);
    ctx.lineTo(-halfL * 0.96, -halfH * 0.2);
    ctx.lineTo(-halfL * 0.42, -halfH * 0.32);
    ctx.lineTo(-halfL * 0.14, -halfH * 0.96);
    ctx.lineTo(halfL * 0.28, -halfH * 0.96);
    ctx.lineTo(halfL * 0.65, -halfH * 0.22);
    ctx.lineTo(halfL, -halfH * 0.05);
    ctx.lineTo(halfL * 0.96, halfH * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // GT Wing
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(-halfL * 0.95, -halfH * 0.72, 20, 5);
    ctx.fillRect(-halfL * 0.82, -halfH * 0.68, 4, 14);

    // Side aero accent
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-halfL * 0.4, 2, L * 0.45, 4);

    // Canopy glass
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.3, -halfH * 0.32);
    ctx.lineTo(-halfL * 0.1, -halfH * 0.84);
    ctx.lineTo(halfL * 0.26, -halfH * 0.84);
    ctx.lineTo(halfL * 0.56, -halfH * 0.28);
    ctx.closePath();
    ctx.fill();
  } else if (spec.id === 'ridgeback_suv') {
    // Tall expedition SUV + roof rack & spare wheel on rear
    ctx.fillStyle = spec.primaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.9, halfH * 0.45);
    ctx.lineTo(-halfL * 0.9, -halfH * 0.92);
    ctx.lineTo(halfL * 0.35, -halfH * 0.92);
    ctx.lineTo(halfL * 0.62, -halfH * 0.22);
    ctx.lineTo(halfL, -halfH * 0.12);
    ctx.lineTo(halfL, halfH * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rear spare tire
    ctx.fillStyle = '#18181b';
    ctx.fillRect(-halfL, -halfH * 0.55, 8, 22);

    // Roof rack
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(-halfL * 0.78, -halfH * 1.1, L * 0.54, 6);

    // Windows
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(-halfL * 0.76, -halfH * 0.78, L * 0.24, H * 0.26);
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.16, -halfH * 0.78);
    ctx.lineTo(halfL * 0.3, -halfH * 0.78);
    ctx.lineTo(halfL * 0.52, -halfH * 0.26);
    ctx.lineTo(-halfL * 0.16, -halfH * 0.26);
    ctx.closePath();
    ctx.fill();
  } else if (spec.id === 'arctic_frost') {
    // Arctic Frost: Blue & White Snow Expedition SUV with roof light bar, snow bumper, and frost armor
    ctx.fillStyle = spec.primaryColor; // Crisp snow white upper body
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.92, halfH * 0.44);
    ctx.lineTo(-halfL * 0.92, -halfH * 0.94);
    ctx.lineTo(halfL * 0.32, -halfH * 0.94);
    ctx.lineTo(halfL * 0.58, -halfH * 0.24);
    ctx.lineTo(halfL * 0.98, -halfH * 0.14);
    ctx.lineTo(halfL * 0.98, halfH * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glacial blue lower fender & side armor skirt
    ctx.fillStyle = spec.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.92, halfH * 0.44);
    ctx.lineTo(-halfL * 0.92, 0);
    ctx.lineTo(halfL * 0.98, 0);
    ctx.lineTo(halfL * 0.98, halfH * 0.44);
    ctx.closePath();
    ctx.fill();

    // Diagonal arctic stripe accent
    ctx.fillStyle = spec.accentColor;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.6, 2);
    ctx.lineTo(halfL * 0.45, -halfH * 0.24);
    ctx.lineTo(halfL * 0.54, -halfH * 0.1);
    ctx.lineTo(-halfL * 0.52, 9);
    ctx.closePath();
    ctx.fill();

    // Rear spare winter wheel
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-halfL * 1.02, -halfH * 0.58, 9, 24);
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(-halfL * 1.02, -halfH * 0.32, 9, 6);

    // Expedition roof rack + auxiliary LED snow light bar
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 3;
    ctx.strokeRect(-halfL * 0.78, -halfH * 1.12, L * 0.54, 6);
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(halfL * 0.24, -halfH * 1.15, 7, 7);

    // Heavy snow-plow front bull bumper
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(halfL * 0.95, -halfH * 0.1, 8, halfH * 0.56);

    // Frosted blue-tinted expedition windows
    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(-halfL * 0.76, -halfH * 0.78, L * 0.24, H * 0.25);
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.18, -halfH * 0.78);
    ctx.lineTo(halfL * 0.28, -halfH * 0.78);
    ctx.lineTo(halfL * 0.5, -halfH * 0.26);
    ctx.lineTo(-halfL * 0.18, -halfH * 0.26);
    ctx.closePath();
    ctx.fill();
  } else if (spec.id === 'ice_slider') {
    // ICE SLIDER: Sporty blue-and-white snow rally coupe with front splitter, snow wing, mudflaps, and rally light pod
    ctx.fillStyle = spec.primaryColor; // Sporty glacial rally blue body
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.96, halfH * 0.44);
    ctx.lineTo(-halfL * 0.94, -halfH * 0.34);
    ctx.lineTo(-halfL * 0.48, -halfH * 0.38);
    ctx.lineTo(-halfL * 0.24, -halfH * 0.98);
    ctx.lineTo(halfL * 0.24, -halfH * 0.98);
    ctx.lineTo(halfL * 0.56, -halfH * 0.24);
    ctx.lineTo(halfL * 0.98, -halfH * 0.1);
    ctx.lineTo(halfL * 0.96, halfH * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Crisp alpine white two-tone lower snow skirt & hood stripe
    ctx.fillStyle = spec.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.96, halfH * 0.44);
    ctx.lineTo(-halfL * 0.95, 2);
    ctx.lineTo(-halfL * 0.1, 2);
    ctx.lineTo(halfL * 0.22, -halfH * 0.26);
    ctx.lineTo(halfL * 0.97, -halfH * 0.08);
    ctx.lineTo(halfL * 0.96, halfH * 0.44);
    ctx.closePath();
    ctx.fill();

    // Cyan rally speed stripe + winter racing number badge
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-halfL * 0.56, 3, L * 0.52, 3.5);
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(-halfL * 0.12, -halfH * 0.2, 16, 11);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 8px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('07', -halfL * 0.12 + 8, -halfH * 0.2 + 8.5);

    // Front snow-splitter lip + winter mudflaps
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(halfL * 0.88, halfH * 0.34, 9, 5);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-halfL * 0.88, halfH * 0.26, 6, 12);

    // Rear snow-rally wing
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(-halfL * 0.98, -halfH * 0.88, 22, 6);
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(-halfL * 0.86, -halfH * 0.82, 4, 20);

    // Roof scoop + quad rally auxiliary light pod on hood/roof
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(halfL * 0.04, -halfH * 1.12, 10, 5);
    ctx.fillStyle = '#0369a1';
    ctx.fillRect(halfL * 0.56, -halfH * 0.38, 10, 8);
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath();
    ctx.arc(halfL * 0.67, -halfH * 0.34, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Tinted ice-sapphire rally cockpit glass
    ctx.fillStyle = '#0c4a6e';
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.4, -halfH * 0.34);
    ctx.lineTo(-halfL * 0.2, -halfH * 0.84);
    ctx.lineTo(halfL * 0.2, -halfH * 0.84);
    ctx.lineTo(halfL * 0.48, -halfH * 0.28);
    ctx.closePath();
    ctx.fill();
  } else if (spec.id === 'stratos_rally') {
    // Rally hatch with huge wing, mudflaps, hood light pod
    ctx.fillStyle = spec.primaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.95, halfH * 0.45);
    ctx.lineTo(-halfL * 0.92, -halfH * 0.5);
    ctx.lineTo(-halfL * 0.46, -halfH * 0.98);
    ctx.lineTo(halfL * 0.25, -halfH * 0.98);
    ctx.lineTo(halfL * 0.6, -halfH * 0.24);
    ctx.lineTo(halfL, -halfH * 0.12);
    ctx.lineTo(halfL, halfH * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Two-tone rally livery
    ctx.fillStyle = spec.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.95, halfH * 0.45);
    ctx.lineTo(-halfL * 0.1, halfH * 0.45);
    ctx.lineTo(halfL * 0.18, -halfH * 0.15);
    ctx.lineTo(-halfL * 0.92, -halfH * 0.15);
    ctx.closePath();
    ctx.fill();

    // Rally roof scoop + wing
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-halfL * 0.98, -halfH * 0.92, 22, 7);
    ctx.fillRect(halfL * 0.62, -halfH * 0.34, 9, 6);

    // Glass
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.52, -halfH * 0.3);
    ctx.lineTo(-halfL * 0.36, -halfH * 0.84);
    ctx.lineTo(halfL * 0.22, -halfH * 0.84);
    ctx.lineTo(halfL * 0.5, -halfH * 0.3);
    ctx.closePath();
    ctx.fill();
  } else if (spec.id === 'v8_dominator') {
    // Classic muscle car + supercharger blower on hood
    ctx.fillStyle = spec.primaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL, halfH * 0.45);
    ctx.lineTo(-halfL * 0.96, -halfH * 0.32);
    ctx.lineTo(-halfL * 0.45, -halfH * 0.35);
    ctx.lineTo(-halfL * 0.18, -halfH * 0.94);
    ctx.lineTo(halfL * 0.25, -halfH * 0.94);
    ctx.lineTo(halfL * 0.52, -halfH * 0.24);
    ctx.lineTo(halfL, -halfH * 0.16);
    ctx.lineTo(halfL * 0.96, halfH * 0.45);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Racing accent stripe
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-halfL + 4, 0, L - 8, 5);

    // Supercharger blower
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(halfL * 0.6, -halfH * 0.52, 16, 12);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(halfL * 0.72, -halfH * 0.56, 6, 8);

    // Windshield
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.34, -halfH * 0.32);
    ctx.lineTo(-halfL * 0.14, -halfH * 0.8);
    ctx.lineTo(halfL * 0.22, -halfH * 0.8);
    ctx.lineTo(halfL * 0.44, -halfH * 0.3);
    ctx.closePath();
    ctx.fill();
  } else if (spec.id === 'ironclad_monster') {
    // Raised monster truck body + roll cage + flame decal
    ctx.fillStyle = spec.primaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.94, halfH * 0.22);
    ctx.lineTo(-halfL * 0.94, -halfH * 0.28);
    ctx.lineTo(-halfL * 0.25, -halfH * 0.28);
    ctx.lineTo(-halfL * 0.1, -halfH * 0.96);
    ctx.lineTo(halfL * 0.36, -halfH * 0.96);
    ctx.lineTo(halfL * 0.6, -halfH * 0.28);
    ctx.lineTo(halfL * 0.98, -halfH * 0.18);
    ctx.lineTo(halfL * 0.94, halfH * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Heavy tube rollbar + sub-frame
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.75, -halfH * 0.28);
    ctx.lineTo(-halfL * 0.2, -halfH * 0.92);
    ctx.stroke();

    // Glass
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.06, -halfH * 0.32);
    ctx.lineTo(-halfL * 0.04, -halfH * 0.84);
    ctx.lineTo(halfL * 0.32, -halfH * 0.84);
    ctx.lineTo(halfL * 0.52, -halfH * 0.32);
    ctx.closePath();
    ctx.fill();
  } else if (spec.id === 'volt_x') {
    // Futuristic EV hyper-racer
    ctx.fillStyle = spec.primaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL, halfH * 0.44);
    ctx.quadraticCurveTo(-halfL * 0.85, -halfH * 0.48, -halfL * 0.3, -halfH * 0.68);
    ctx.quadraticCurveTo(halfL * 0.1, -halfH * 1.05, halfL * 0.52, -halfH * 0.36);
    ctx.lineTo(halfL, -halfH * 0.06);
    ctx.lineTo(halfL * 0.96, halfH * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cyan energy strip
    ctx.fillStyle = spec.accentColor;
    ctx.fillRect(-halfL * 0.65, 2, L * 0.7, 3.5);

    // Sleek dark canopy
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.35, -halfH * 0.26);
    ctx.quadraticCurveTo(halfL * 0.05, -halfH * 0.92, halfL * 0.45, -halfH * 0.26);
    ctx.closePath();
    ctx.fill();
  } else {
    // Titan 4x4 Heavy-Duty Armored Rig
    ctx.fillStyle = spec.primaryColor;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.96, halfH * 0.4);
    ctx.lineTo(-halfL * 0.96, -halfH * 0.86);
    ctx.lineTo(halfL * 0.34, -halfH * 0.86);
    ctx.lineTo(halfL * 0.58, -halfH * 0.22);
    ctx.lineTo(halfL * 0.94, -halfH * 0.14);
    ctx.lineTo(halfL * 0.94, halfH * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Heavy front bull-bar
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(halfL * 0.94, halfH * 0.4);
    ctx.lineTo(halfL * 1.05, halfH * 0.1);
    ctx.lineTo(halfL * 0.94, -halfH * 0.25);
    ctx.stroke();

    // Armored side plate
    ctx.fillStyle = spec.secondaryColor;
    ctx.fillRect(-halfL * 0.82, -halfH * 0.12, L * 0.62, H * 0.34);

    // Armored cab slit windows
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-halfL * 0.12, -halfH * 0.72, L * 0.24, H * 0.26);
  }

  // Headlight lens (bright visible twin headlights on ICE SLIDER & glacial lens on Arctic Frost) & taillight
  if (spec.id === 'ice_slider') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(halfL - 7, -5, 7, 8);
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(halfL - 3, -4, 4, 6);
  } else {
    ctx.fillStyle = spec.id === 'arctic_frost' ? '#bae6fd' : '#fef08a';
    ctx.fillRect(halfL - 5, -4, 6, 7);
  }

  ctx.fillStyle = p.brakeActive ? '#ff1f1f' : '#991b1b';
  ctx.fillRect(-halfL + 1, -4, 4, 7);

  // Progressive visual damage cracks & dents on body
  if (damaged) {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(halfL * 0.25, -halfH * 0.45);
    ctx.lineTo(halfL * 0.42, -halfH * 0.2);
    ctx.lineTo(halfL * 0.32, -halfH * 0.05);
    ctx.stroke();
  }
  if (heavyDamage) {
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-halfL * 0.25, -halfH * 0.2);
    ctx.lineTo(0, halfH * 0.1);
    ctx.lineTo(-halfL * 0.1, halfH * 0.25);
    ctx.stroke();
  }

  // Acceleration exhaust flame burst
  if (p.gasActive && spec.engineProfile !== 'ev_whine') {
    const flameLen = 7 + Math.random() * 8;
    ctx.fillStyle = '#fb923c';
    ctx.beginPath();
    ctx.moveTo(-halfL, 5);
    ctx.lineTo(-halfL - flameLen, 8);
    ctx.lineTo(-halfL, 11);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();

  // 3. Draw rear & front wheels in world coordinates (with sideways drift wheel offset when sliding on ice)
  const skidShiftX = driftOffset * 7;
  const skidShiftY = driftOffset * 3;
  drawWheel(ctx, p.rearHubX - 3 - skidShiftX, p.rearHubY - 2 - skidShiftY, spec.wheelRadius * 0.94, p.rearWheelAngle, spec);
  drawWheel(ctx, p.frontHubX - 3 - skidShiftX * 0.45, p.frontHubY - 2 - skidShiftY * 0.45, spec.wheelRadius * 0.94, p.frontWheelAngle, spec);
  drawWheel(ctx, p.rearHubX, p.rearHubY, spec.wheelRadius, p.rearWheelAngle, spec);
  drawWheel(ctx, p.frontHubX, p.frontHubY, spec.wheelRadius, p.frontWheelAngle, spec);
}
