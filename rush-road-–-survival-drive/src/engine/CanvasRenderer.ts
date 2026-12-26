import { getLoadedImage } from './AssetLoader';
import { InputState, PhysicsWorld } from './PhysicsEngine';
import { Obstacle, Pickup, RoadSign, SurfaceType } from '../types/game';
import { drawVehicle } from './VehicleArt';

interface AmbientMote {
  x: number;
  y: number;
  speedX: number;
  speedY: number;
  size: number;
  phase: number;
}

const SURFACE_CRUST_COLORS: Record<SurfaceType, { top: string; stripe: string }> = {
  road: { top: '#334155', stripe: '#facc15' },
  dirt: { top: '#65a30d', stripe: '#854d0e' },
  sand: { top: '#f59e0b', stripe: '#fde68a' },
  snow: { top: '#f8fafc', stripe: '#cbd5e1' },
  ice: { top: '#7dd3fc', stripe: '#e0f2fe' },
  bridge: { top: '#78350f', stripe: '#b45309' },
  mud: { top: '#422006', stripe: '#365314' },
};

export class CanvasRenderer {
  private ambientMotes: AmbientMote[] = [];

  constructor() {
    for (let i = 0; i < 42; i++) {
      this.ambientMotes.push({
        x: Math.random(),
        y: Math.random(),
        speedX: -0.04 - Math.random() * 0.08,
        speedY: 0.03 + Math.random() * 0.09,
        size: 2 + Math.random() * 3.5,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    world: PhysicsWorld,
    input: InputState,
    alpha = 1
  ): void {
    const pose = world.getInterpolatedPose(alpha);

    ctx.save();

    // 1. Sky gradient + Parallax Background Image (or procedural rainforest for Jungle Road)
    this.drawBackground(ctx, width, height, world);

    // 2. Ambient environment motes (snow, sand, embers, fireflies, leaves)
    this.drawAmbientWeather(ctx, width, height, world);

    // 3. Camera Transform + Screen Shake with responsive framing & guaranteed visibility clamp
    const shakeX = world.shakeIntensity > 0.2 ? (Math.random() - 0.5) * world.shakeIntensity : 0;
    const shakeY = world.shakeIntensity > 0.2 ? (Math.random() - 0.5) * world.shakeIntensity : 0;

    const baseZoom = Math.max(0.68, Math.min(1.1, width / 1140));
    const zoom = baseZoom * pose.camZoomScale;
    const screenAnchorX = width * 0.5;
    const screenAnchorY = height * 0.54;

    const halfViewW = width / (2 * zoom);
    const halfViewH = height / (2 * zoom);
    const maxOffsetX = Math.min(halfViewW * 0.46, Math.max(24, halfViewW - 95));
    const maxOffsetY = Math.min(halfViewH * 0.46, Math.max(24, halfViewH - 85));
    const renderCamX = Math.max(
      pose.x - maxOffsetX,
      Math.min(pose.x + maxOffsetX, pose.camX)
    );
    const renderCamY = Math.max(
      pose.y - maxOffsetY,
      Math.min(pose.y + maxOffsetY, pose.camY)
    );

    ctx.save();
    ctx.translate(screenAnchorX + shakeX, screenAnchorY + shakeY);
    ctx.scale(zoom, zoom);
    ctx.translate(-renderCamX, -renderCamY);

    const viewLeft = renderCamX - screenAnchorX / zoom - 220;
    const viewRight = renderCamX + (width - screenAnchorX) / zoom + 220;
    const viewBottom = renderCamY + (height - screenAnchorY) / zoom + 420;

    // 4. Lava / Chasm deep glow
    if (world.map.id === 'volcano_valley') {
      const lavaGrad = ctx.createLinearGradient(0, world.safeGroundY + 120, 0, viewBottom);
      lavaGrad.addColorStop(0, 'rgba(234, 88, 12, 0)');
      lavaGrad.addColorStop(0.55, 'rgba(234, 88, 12, 0.38)');
      lavaGrad.addColorStop(1, 'rgba(249, 115, 22, 0.85)');
      ctx.fillStyle = lavaGrad;
      ctx.fillRect(viewLeft, world.safeGroundY + 120, viewRight - viewLeft, viewBottom - world.safeGroundY);
    }

    // 5. Ice caves backdrop & snow-covered trees behind road
    if (world.map.id === 'snow_mountains') {
      this.drawSnowScenery(ctx, world, viewLeft, viewRight);
    }

    // 6. Terrain, bridges, frozen lakes, deep pits, and road markings
    this.drawTerrain(ctx, world, viewLeft, viewRight, viewBottom);

    // 7. Rear world boundary warning wall
    if (viewLeft < -1180) {
      this.drawBoundaryBarrier(ctx, -1250, 340);
    }

    // 8. Road warning signs
    for (const sign of world.terrain.signs) {
      if (sign.x < viewLeft || sign.x > viewRight) continue;
      this.drawRoadSign(ctx, sign);
    }

    // 7. Pickups
    for (const pickup of world.terrain.pickups) {
      if (pickup.collected || pickup.x < viewLeft || pickup.x > viewRight) continue;
      this.drawPickup(ctx, pickup, world.ambientTime);
    }

    // 8. Obstacles
    for (const obs of world.terrain.obstacles) {
      if (obs.x < viewLeft - 60 || obs.x > viewRight + 60) continue;
      this.drawObstacle(ctx, obs);
    }

    // 9. Player Vehicle (interpolated rigid-body pose)
    drawVehicle(ctx, {
      spec: world.vehicle,
      chassisX: pose.x,
      chassisY: pose.y,
      angle: pose.angle,
      rearHubX: pose.rearHubX,
      rearHubY: pose.rearHubY,
      frontHubX: pose.frontHubX,
      frontHubY: pose.frontHubY,
      rearAttachX: pose.rearAttachX,
      rearAttachY: pose.rearAttachY,
      frontAttachX: pose.frontAttachX,
      frontAttachY: pose.frontAttachY,
      rearWheelAngle: pose.rearWheelAngle,
      frontWheelAngle: pose.frontWheelAngle,
      hpRatio: world.hp / world.stats.maxHp,
      gasActive: input.gas && world.fuel > 0,
      brakeActive: input.brake || input.handbrake,
      hasHeadlights: world.map.hasHeadlights,
      driftIntensity: world.driftIntensity,
    });

    // 10. Pooled Particles
    for (const p of world.particles) {
      if (!p.active || p.x < viewLeft || p.x > viewRight) continue;
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 11. World Floating Popups
    ctx.textAlign = 'center';
    ctx.font = '700 15px "Barlow Condensed", sans-serif';
    for (const pop of world.popups) {
      const alpha = Math.max(0, 1 - pop.life / pop.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#090d16';
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // End world camera transform

    // 12. Impact damage flash vignette
    if (world.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(220, 38, 38, ${world.flashAlpha})`;
      ctx.fillRect(0, 0, width, height);
    }

    ctx.restore();
  }

  private drawBackground(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    world: PhysicsWorld
  ): void {
    const map = world.map;
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, map.skyTop);
    skyGrad.addColorStop(1, map.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    const bgImg = getLoadedImage(map.imagePath);
    if (bgImg) {
      // Seamless mirrored parallax scrolling supporting forward and reverse motion
      const scale = Math.max(height / bgImg.height, width / bgImg.width);
      const drawW = bgImg.width * scale;
      const drawH = bgImg.height * scale;
      const period = drawW * 2;
      const scroll = (((world.camX * 0.14) % period) + period) % period;

      ctx.globalAlpha = map.id === 'night_city' ? 0.92 : 0.88;
      for (let i = -1; i <= 3; i++) {
        const tileX = i * drawW - scroll;
        if (tileX > width || tileX + drawW < -drawW) continue;
        const mirror = ((i % 2) + 2) % 2 === 1;
        ctx.save();
        if (mirror) {
          ctx.translate(tileX + drawW, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(bgImg, 0, height - drawH, drawW, drawH);
        } else {
          ctx.drawImage(bgImg, tileX, height - drawH, drawW, drawH);
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    } else if (map.id === 'red_canyon') {
      this.drawProceduralCanyonBackdrop(ctx, width, height, world.camX);
    } else if (map.id === 'neon_highway') {
      this.drawProceduralNeonBackdrop(ctx, width, height, world.camX, world.ambientTime);
    } else if (map.id === 'lunar_crater') {
      this.drawProceduralLunarBackdrop(ctx, width, height, world.camX, world.ambientTime);
    } else {
      // Procedural Jungle Road lush multi-layer rainforest canopy
      this.drawProceduralJungleBackdrop(ctx, width, height, world.camX);
    }
  }

  private drawProceduralJungleBackdrop(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    camX: number
  ): void {
    // Sunbeams through canopy
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#fef08a';
    const sunPeriod = width + 400;
    for (let i = 0; i < 4; i++) {
      const bx = ((((i * 380 - camX * 0.05) % sunPeriod) + sunPeriod) % sunPeriod) - 100;
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx + 90, 0);
      ctx.lineTo(bx + 260, height);
      ctx.lineTo(bx + 120, height);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Distant misty mountains
    const drawHillLayer = (parallax: number, baseH: number, amp: number, freq: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let sx = 0; sx <= width + 32; sx += 32) {
        const wx = sx + camX * parallax;
        const hy = height * baseH + Math.sin(wx * freq) * amp + Math.cos(wx * freq * 2.1) * (amp * 0.4);
        ctx.lineTo(sx, hy);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
    };

    drawHillLayer(0.08, 0.48, 48, 0.004, '#065f46');
    drawHillLayer(0.16, 0.58, 36, 0.006, '#047857');

    // Foreground rainforest tree trunks & canopies
    const spacing = 220;
    const offset = (((camX * 0.28) % spacing) + spacing) % spacing;
    for (let x = -spacing; x < width + spacing; x += spacing) {
      const tx = x - offset;
      ctx.fillStyle = '#14532d';
      ctx.fillRect(tx, height * 0.32, 22, height * 0.68);
      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.arc(tx + 11, height * 0.32, 62, 0, Math.PI * 2);
      ctx.arc(tx - 24, height * 0.37, 44, 0, Math.PI * 2);
      ctx.arc(tx + 44, height * 0.36, 46, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawProceduralCanyonBackdrop(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    camX: number
  ): void {
    // Blazing desert sun with warm halo
    const sunX = width * 0.76;
    const sunY = height * 0.24;
    const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 120);
    halo.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
    halo.addColorStop(0.35, 'rgba(251, 146, 60, 0.35)');
    halo.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 120, 0, Math.PI * 2);
    ctx.fill();

    // Distant sandstone mesas
    const drawMesaLayer = (parallax: number, baseH: number, color: string, stepW: number, seed: number) => {
      ctx.fillStyle = color;
      const offset = (((camX * parallax) % stepW) + stepW) % stepW;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let sx = -stepW; sx <= width + stepW; sx += stepW) {
        const bx = sx - offset;
        const idx = Math.floor((sx + camX * parallax - offset) / stepW);
        const mesaH = 42 + Math.abs(Math.sin(idx * 1.7 + seed)) * 78;
        ctx.lineTo(bx + stepW * 0.14, height * baseH);
        ctx.lineTo(bx + stepW * 0.26, height * baseH - mesaH);
        ctx.lineTo(bx + stepW * 0.68, height * baseH - mesaH);
        ctx.lineTo(bx + stepW * 0.84, height * baseH);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
    };

    drawMesaLayer(0.06, 0.68, '#9a3412', 260, 1.2);
    drawMesaLayer(0.14, 0.76, '#7c2d12', 210, 3.8);
  }

  private drawProceduralNeonBackdrop(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    camX: number,
    time: number
  ): void {
    // Synthwave sun at horizon
    const sunX = width * 0.5;
    const sunY = height * 0.52;
    const sunGrad = ctx.createLinearGradient(0, sunY - 95, 0, sunY + 55);
    sunGrad.addColorStop(0, '#fde047');
    sunGrad.addColorStop(0.55, '#f43f5e');
    sunGrad.addColorStop(1, '#a855f7');
    ctx.save();
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 92, 0, Math.PI * 2);
    ctx.fill();
    // Horizontal synth scanlines across lower half of sun
    ctx.fillStyle = '#2e1065';
    for (let i = 0; i < 6; i++) {
      const sy = sunY + 8 + i * 13;
      ctx.fillRect(sunX - 96, sy, 192, 3 + i * 0.6);
    }
    ctx.restore();

    // Cyber skyline silhouettes with glowing neon windows
    const spacing = 110;
    const offset = (((camX * 0.16) % spacing) + spacing) % spacing;
    for (let x = -spacing; x < width + spacing; x += spacing) {
      const bx = x - offset;
      const col = Math.floor((x + camX * 0.16 - offset) / spacing);
      const bh = 70 + Math.abs(Math.sin(col * 2.31)) * 135;
      const by = height * 0.74 - bh;
      ctx.fillStyle = '#09051a';
      ctx.fillRect(bx, by, spacing - 14, bh + height * 0.28);
      ctx.strokeStyle = col % 2 === 0 ? 'rgba(56, 189, 248, 0.45)' : 'rgba(236, 72, 153, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx + 0.5, by + 0.5, spacing - 15, bh);

      const pulse = 0.45 + 0.35 * Math.sin(time * 2.5 + col);
      ctx.fillStyle = col % 2 === 0 ? `rgba(34, 211, 238, ${pulse})` : `rgba(244, 114, 182, ${pulse})`;
      for (let wy = by + 12; wy < height * 0.72; wy += 16) {
        ctx.fillRect(bx + 12, wy, spacing - 38, 3);
      }
    }
  }

  private drawProceduralLunarBackdrop(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    camX: number,
    time: number
  ): void {
    // Deep-space starfield
    for (let i = 0; i < 48; i++) {
      const sx = ((((i * 197 - camX * 0.02) % width) + width) % width);
      const sy = ((i * 89) % Math.max(120, Math.floor(height * 0.65)));
      const tw = 0.45 + 0.55 * Math.sin(time * 2.2 + i);
      ctx.fillStyle = `rgba(248, 250, 252, ${tw.toFixed(2)})`;
      ctx.fillRect(sx, sy, i % 4 === 0 ? 2.5 : 1.5, i % 4 === 0 ? 2.5 : 1.5);
    }

    // Glowing blue Earth hanging in lunar sky
    const ex = width * 0.78;
    const ey = height * 0.22;
    const earthHalo = ctx.createRadialGradient(ex, ey, 26, ex, ey, 68);
    earthHalo.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
    earthHalo.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = earthHalo;
    ctx.beginPath();
    ctx.arc(ex, ey, 68, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(ex, ey, 34, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(ex - 36, ey - 36, 72, 72);
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(ex - 10, ey - 6, 14, 0, Math.PI * 2);
    ctx.arc(ex + 14, ey + 10, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.fillRect(ex - 34, ey - 18, 42, 6);
    ctx.fillRect(ex - 12, ey + 6, 44, 5);
    ctx.restore();

    // Distant silver crater ridges
    const drawMoonRidge = (parallax: number, baseH: number, amp: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, height);
      for (let sx = 0; sx <= width + 32; sx += 32) {
        const wx = sx + camX * parallax;
        const hy = height * baseH + Math.sin(wx * 0.004) * amp + Math.abs(Math.cos(wx * 0.009)) * (amp * 0.5);
        ctx.lineTo(sx, hy);
      }
      ctx.lineTo(width, height);
      ctx.closePath();
      ctx.fill();
    };
    drawMoonRidge(0.06, 0.56, 36, '#1e293b');
    drawMoonRidge(0.14, 0.68, 28, '#334155');
  }

  private drawAmbientWeather(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    world: PhysicsWorld
  ): void {
    const kind = world.map.ambientParticle;
    const dtFactor = world.ambientTime;

    for (const m of this.ambientMotes) {
      const x = (((m.x + dtFactor * m.speedX - world.camX * 0.0003) % 1) + 1) % 1 * width;
      const y = (((m.y + dtFactor * (kind === 'embers' ? -m.speedY : m.speedY)) % 1) + 1) % 1 * height;

      if (kind === 'snow') {
        const driftX = x + Math.sin(dtFactor * 2.2 + m.phase) * 14;
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(driftX, y, m.size * 0.88, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'sand') {
        ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
        ctx.fillRect(x, y, m.size * 4, 1.5);
      } else if (kind === 'embers') {
        ctx.fillStyle = Math.sin(dtFactor * 6 + m.phase) > 0 ? 'rgba(251, 146, 60, 0.8)' : 'rgba(239, 68, 68, 0.65)';
        ctx.beginPath();
        ctx.arc(x, y, m.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'fireflies') {
        const glow = 0.3 + 0.7 * Math.abs(Math.sin(dtFactor * 3 + m.phase));
        ctx.fillStyle = `rgba(190, 242, 100, ${glow})`;
        ctx.beginPath();
        ctx.arc(x, y, m.size * 0.75, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'leaves') {
        ctx.fillStyle = 'rgba(74, 222, 128, 0.55)';
        ctx.fillRect(x, y, m.size * 1.6, m.size * 0.9);
      } else if (kind === 'city_lights') {
        const palette =
          world.map.id === 'neon_highway'
            ? m.phase > Math.PI
              ? 'rgba(34, 211, 238, 0.55)'
              : 'rgba(244, 114, 182, 0.55)'
            : world.map.id === 'lunar_crater'
              ? 'rgba(226, 232, 240, 0.45)'
              : 'rgba(250, 204, 21, 0.45)';
        ctx.fillStyle = palette;
        ctx.beginPath();
        ctx.arc(x, y, m.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawTerrain(
    ctx: CanvasRenderingContext2D,
    world: PhysicsWorld,
    viewLeft: number,
    viewRight: number,
    viewBottom: number
  ): void {
    const nodes = world.terrain.nodes;
    if (nodes.length < 2) return;

    // Render Deep Deadly Pit drops & hazard markers first
    for (let i = 0; i < nodes.length - 1; i++) {
      const n = nodes[i];
      if (!n.isPit || n.x < viewLeft - 60 || n.x > viewRight + 60) continue;
      const next = nodes[i + 1];
      const rim = n.pitRimY ?? n.y - 240;
      ctx.fillStyle = world.map.id === 'snow_mountains' ? '#0c4a6e' : world.map.id === 'volcano_valley' ? '#7c2d12' : '#090d16';
      ctx.fillRect(n.x, rim + 8, next.x - n.x + 1, viewBottom - rim);
      // Hazard pit teeth/icicles at bottom
      ctx.fillStyle = world.map.id === 'snow_mountains' ? '#38bdf8' : world.map.id === 'volcano_valley' ? '#f97316' : '#475569';
      ctx.beginPath();
      ctx.moveTo(n.x, rim + 240);
      ctx.lineTo((n.x + next.x) * 0.5, rim + 195);
      ctx.lineTo(next.x, rim + 240);
      ctx.closePath();
      ctx.fill();
    }

    // Split terrain into contiguous solid segments separated by gaps & pits
    let segment: typeof nodes = [];
    const flushSegment = (seg: typeof nodes) => {
      if (seg.length < 2) return;

      const minY = seg.reduce((best, n) => (n.y < best ? n.y : best), seg[0].y);
      const soilGrad = ctx.createLinearGradient(0, minY - 60, 0, viewBottom);
      soilGrad.addColorStop(0, world.map.soilTop);
      soilGrad.addColorStop(1, world.map.soilDeep);
      ctx.fillStyle = soilGrad;

      ctx.beginPath();
      ctx.moveTo(seg[0].x, viewBottom);
      for (const n of seg) {
        ctx.lineTo(n.x, n.y);
      }
      ctx.lineTo(seg[seg.length - 1].x, viewBottom);
      ctx.closePath();
      ctx.fill();

      // Surface crust strips colored by SurfaceType (+ frozen lake water basins)
      for (let i = 0; i < seg.length - 1; i++) {
        const a = seg[i];
        const b = seg[i + 1];
        const palette = SURFACE_CRUST_COLORS[a.surface];

        if (a.isLake) {
          // Deep blue glacier lake water underneath translucent ice crust
          ctx.fillStyle = 'rgba(2, 132, 199, 0.58)';
          ctx.fillRect(a.x, a.y + 4, b.x - a.x + 1, 34);
        }

        ctx.strokeStyle = palette.top;
        ctx.lineWidth = a.isBridge ? 12 : 11;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y + 3);
        ctx.lineTo(b.x, b.y + 3);
        ctx.stroke();

        // Surface highlights (road dashes, neon edge strips, snow drift glints, translucent ice shine, bridge planks)
        if (a.surface === 'road' && i % 2 === 0) {
          ctx.strokeStyle = world.map.id === 'neon_highway' ? '#22d3ee' : palette.stripe;
          ctx.lineWidth = world.map.id === 'neon_highway' ? 3 : 2.5;
          ctx.beginPath();
          ctx.moveTo(a.x + 4, a.y + 3);
          ctx.lineTo(b.x - 4, b.y + 3);
          ctx.stroke();
        } else if (world.map.id === 'neon_highway' && a.surface === 'road' && i % 2 === 1) {
          ctx.strokeStyle = '#ec4899';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(a.x + 4, a.y + 1);
          ctx.lineTo(b.x - 4, b.y + 1);
          ctx.stroke();
        } else if (a.surface === 'snow') {
          ctx.strokeStyle = 'rgba(255,255,255,0.95)';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y + 1);
          ctx.lineTo(b.x, b.y + 1);
          ctx.stroke();
        } else if (a.surface === 'ice') {
          // Distinct glossy cyan-cobalt glacial ice sheet vs matte white snow
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y + 6);
          ctx.lineTo(b.x, b.y + 6);
          ctx.stroke();

          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 7;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y + 2);
          ctx.lineTo(b.x, b.y + 2);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(224,242,254,0.92)';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();

          // Diagonal ice shine glint
          if (i % 2 === 0) {
            ctx.strokeStyle = 'rgba(255,255,255,0.72)';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(a.x + 5, a.y + 1);
            ctx.lineTo(a.x + 14, a.y + 7);
            ctx.stroke();
          }
        } else if (a.isBridge) {
          if (i % 2 === 0) {
            ctx.fillStyle = '#451a03';
            ctx.fillRect(a.x - 3, a.y - 14, 6, 16);
          }
          ctx.strokeStyle = '#92400e';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y - 12);
          ctx.lineTo(b.x, b.y - 12);
          ctx.stroke();
        }
      }
    };

    for (const n of nodes) {
      if (n.x < viewLeft - 60 || n.x > viewRight + 60) continue;
      if ((n.isGap || n.isPit) && !n.isBridge) {
        flushSegment(segment);
        segment = [];
      } else {
        segment.push(n);
      }
    }
    flushSegment(segment);

    // Tire tracks & dual-offset ice drifting/sliding marks along the ground
    for (const track of world.tireTracks) {
      if (track.x2 < viewLeft || track.x1 > viewRight) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, track.alpha));
      ctx.lineCap = 'round';
      if (track.surface === 'ice' || track.sliding) {
        // Primary frosted ice gouge + parallel drift skid line
        ctx.strokeStyle = track.surface === 'ice' ? 'rgba(240, 249, 255, 0.92)' : 'rgba(51, 65, 85, 0.72)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(track.x1, track.y1);
        ctx.lineTo(track.x2, track.y2);
        ctx.stroke();

        ctx.strokeStyle = track.surface === 'ice' ? 'rgba(186, 230, 253, 0.75)' : 'rgba(100, 116, 139, 0.55)';
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(track.x1 - 3, track.y1 + 3.5);
        ctx.lineTo(track.x2 - 3, track.y2 + 3.5);
        ctx.stroke();
      } else {
        // Normal snow / dirt / sand / mud tire groove
        ctx.strokeStyle =
          track.surface === 'snow'
            ? 'rgba(100, 116, 139, 0.55)'
            : track.surface === 'sand'
              ? 'rgba(146, 64, 14, 0.5)'
              : 'rgba(28, 25, 23, 0.5)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(track.x1, track.y1 + 1);
        ctx.lineTo(track.x2, track.y2 + 1);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawSnowScenery(
    ctx: CanvasRenderingContext2D,
    world: PhysicsWorld,
    viewLeft: number,
    viewRight: number
  ): void {
    const nodes = world.terrain.nodes;
    for (let i = 0; i < nodes.length - 1; i++) {
      const n = nodes[i];
      if (n.x < viewLeft - 120 || n.x > viewRight + 120) continue;
      if (n.isGap || n.isPit) continue;

      // Overhead Ice Cave arches & hanging icicles
      if (n.inIceCave) {
        const next = nodes[i + 1];
        const ceilingY = n.y - 155;
        ctx.fillStyle = 'rgba(12, 74, 110, 0.78)';
        ctx.fillRect(n.x - 1, ceilingY - 90, next.x - n.x + 2, 100);

        ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.fillRect(n.x - 1, ceilingY + 8, next.x - n.x + 2, 160);

        if (i % 2 === 0) {
          ctx.fillStyle = '#bae6fd';
          ctx.beginPath();
          ctx.moveTo(n.x - 6, ceilingY + 10);
          ctx.lineTo(n.x, ceilingY + 34 + (i % 3) * 8);
          ctx.lineTo(n.x + 6, ceilingY + 10);
          ctx.closePath();
          ctx.fill();
        }
        continue;
      }

      // Snow-covered alpine pine trees along snowy hills (skip lakes & bridges)
      if (!n.isLake && !n.isBridge && n.x > 460 && i % 9 === 0) {
        const tx = n.x;
        const ty = n.y;
        ctx.fillStyle = '#451a03';
        ctx.fillRect(tx - 4, ty - 28, 8, 28);

        ctx.fillStyle = '#065f46';
        ctx.beginPath();
        ctx.moveTo(tx - 24, ty - 22);
        ctx.lineTo(tx, ty - 76);
        ctx.lineTo(tx + 24, ty - 22);
        ctx.closePath();
        ctx.fill();

        // Snow cap on tree branches
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(tx - 14, ty - 48);
        ctx.lineTo(tx, ty - 78);
        ctx.lineTo(tx + 14, ty - 48);
        ctx.lineTo(tx + 6, ty - 52);
        ctx.lineTo(tx, ty - 45);
        ctx.lineTo(tx - 6, ty - 52);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawBoundaryBarrier(ctx: CanvasRenderingContext2D, x: number, y: number): void {
    ctx.save();
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(x - 10, y - 95, 16, 95);
    ctx.fillStyle = '#facc15';
    for (let k = 0; k < 4; k++) {
      ctx.fillRect(x - 10, y - 90 + k * 22, 16, 9);
    }
    ctx.restore();
  }

  private drawRoadSign(ctx: CanvasRenderingContext2D, sign: RoadSign): void {
    ctx.save();
    ctx.translate(sign.x, sign.y);

    // Post
    ctx.fillStyle = '#475569';
    ctx.fillRect(-2.5, -52, 5, 52);

    // Diamond warning sign
    ctx.translate(0, -56);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = sign.kind === 'ice_ahead' ? '#38bdf8' : '#facc15';
    ctx.strokeStyle = '#090d16';
    ctx.lineWidth = 2.5;
    ctx.fillRect(-13, -13, 26, 26);
    ctx.strokeRect(-13, -13, 26, 26);
    ctx.rotate(-Math.PI / 4);

    ctx.fillStyle = '#090d16';
    ctx.font = '800 15px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sign.kind === 'ice_ahead' ? 'ICE' : '!', 0, 1);

    ctx.restore();
  }

  private drawPickup(ctx: CanvasRenderingContext2D, pickup: Pickup, time: number): void {
    const bob = Math.sin(time * 4 + pickup.bobPhase) * 4;
    ctx.save();
    ctx.translate(pickup.x, pickup.y + bob);

    if (pickup.kind === 'coin') {
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, pickup.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(-3, -3, pickup.radius * 0.42, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#92400e';
      ctx.font = '800 13px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 1);
    } else if (pickup.kind === 'fuel') {
      // Red Jerry Can
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-13, -16, 26, 32, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.fillRect(-10, -19, 8, 4);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 11px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FUEL', 0, 2);
    } else {
      // Repair box
      ctx.fillStyle = '#059669';
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-14, -14, 28, 28, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-3, -8, 6, 16);
      ctx.fillRect(-8, -3, 16, 6);
    }

    ctx.restore();
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle): void {
    ctx.save();
    ctx.translate(obs.x, obs.y);
    ctx.rotate(obs.angle);

    switch (obs.kind) {
      case 'cone': {
        ctx.fillStyle = '#f97316';
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-10, 13);
        ctx.lineTo(-3, -13);
        ctx.lineTo(3, -13);
        ctx.lineTo(10, 13);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-6, -2, 12, 5);
        break;
      }
      case 'crate': {
        ctx.fillStyle = '#b45309';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 2.2;
        ctx.fillRect(-16, -16, 32, 32);
        ctx.strokeRect(-16, -16, 32, 32);
        ctx.beginPath();
        ctx.moveTo(-16, -16);
        ctx.lineTo(16, 16);
        ctx.moveTo(16, -16);
        ctx.lineTo(-16, 16);
        ctx.stroke();
        break;
      }
      case 'barrel': {
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-12, -17, 24, 34, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-12, -4, 24, 8);
        break;
      }
      case 'cactus': {
        ctx.fillStyle = '#16a34a';
        ctx.strokeStyle = '#052e16';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-6, -22, 12, 44, 6);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(-15, -10, 10, 6, 3);
        ctx.roundRect(5, -14, 10, 6, 3);
        ctx.fill();
        break;
      }
      case 'ice_spike': {
        ctx.fillStyle = '#7dd3fc';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-17, 15);
        ctx.lineTo(-4, -18);
        ctx.lineTo(7, -8);
        ctx.lineTo(17, 15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'lava_rock': {
        ctx.fillStyle = '#292524';
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-18, 14);
        ctx.lineTo(-14, -9);
        ctx.lineTo(2, -16);
        ctx.lineTo(17, -4);
        ctx.lineTo(18, 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'barrier': {
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-20, 14);
        ctx.lineTo(-13, -14);
        ctx.lineTo(13, -14);
        ctx.lineTo(20, 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(-13, -11, 26, 5);
        break;
      }
      case 'totem': {
        ctx.fillStyle = '#78350f';
        ctx.strokeStyle = '#292524';
        ctx.lineWidth = 2;
        ctx.fillRect(-12, -24, 24, 48);
        ctx.strokeRect(-12, -24, 24, 48);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(-7, -14, 5, 5);
        ctx.fillRect(2, -14, 5, 5);
        break;
      }
      case 'log': {
        ctx.fillStyle = '#78350f';
        ctx.strokeStyle = '#451a03';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-21, -11, 42, 22, 10);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.arc(13, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'rock':
      default: {
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-18, 14);
        ctx.lineTo(-15, -6);
        ctx.lineTo(0, -15);
        ctx.lineTo(16, -7);
        ctx.lineTo(18, 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
    }

    ctx.restore();
  }
}
