import React, { useEffect, useRef } from 'react';
import { VEHICLE_MAP } from '../data/vehicles';
import { drawVehicle } from '../engine/VehicleArt';
import { VehicleId } from '../types/game';

interface VehiclePreviewCanvasProps {
  vehicleId: VehicleId;
  className?: string;
  animate?: boolean;
}

export const VehiclePreviewCanvas: React.FC<VehiclePreviewCanvasProps> = ({
  vehicleId,
  className = '',
  animate = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const spec = VEHICLE_MAP[vehicleId];
    let rafId = 0;
    let wheelAngle = 0;
    let lastTime = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(200, Math.round(rect.width));
      const h = Math.max(100, Math.round(rect.height));

      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (animate) {
        wheelAngle += dt * 4.5;
      }

      const bounce = animate ? Math.sin(now * 0.004) * 1.6 : 0;
      const scale = Math.min(w / 195, h / 110);
      const cx = w * 0.5;
      const cy = h * 0.56 + bounce;

      // Ground line
      const groundY = cy + (spec.height * 0.25 + spec.suspensionRest + spec.wheelRadius) * scale;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.1, groundY);
      ctx.lineTo(w * 0.9, groundY);
      ctx.stroke();

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.ellipse(cx, groundY + 1, spec.length * 0.48 * scale, 5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      const halfWB = spec.wheelBase * 0.5;
      const attachY = spec.height * 0.25;
      const hubY = attachY + spec.suspensionRest - bounce * 0.5;

      drawVehicle(ctx, {
        spec,
        chassisX: 0,
        chassisY: 0,
        angle: 0,
        rearHubX: -halfWB,
        rearHubY: hubY,
        frontHubX: halfWB,
        frontHubY: hubY,
        rearAttachX: -halfWB,
        rearAttachY: attachY,
        frontAttachX: halfWB,
        frontAttachY: attachY,
        rearWheelAngle: wheelAngle,
        frontWheelAngle: wheelAngle,
        hpRatio: 1,
        gasActive: false,
        brakeActive: false,
        hasHeadlights: spec.id === 'ice_slider',
      });

      ctx.restore();

      if (animate) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [vehicleId, animate]);

  return <canvas ref={canvasRef} className={className} />;
};
