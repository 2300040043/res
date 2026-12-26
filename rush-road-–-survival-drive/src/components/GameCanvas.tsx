import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { audioEngine } from '../audio/AudioEngine';
import { CanvasRenderer } from '../engine/CanvasRenderer';
import { InputState, PhysicsWorld } from '../engine/PhysicsEngine';
import { HudSnapshot, MapId, RunSummary, VehicleId, VehicleUpgrades } from '../types/game';

export type TouchControlKey = 'gas' | 'brake' | 'handbrake' | 'tiltBack' | 'tiltForward';

export interface GameCanvasHandle {
  setTouchControl: (control: TouchControlKey, pressed: boolean) => void;
  refuelAndResume: () => void;
}

interface GameCanvasProps {
  runKey: number;
  vehicleId: VehicleId;
  mapId: MapId;
  upgrades: Partial<VehicleUpgrades>;
  previousBest: number;
  paused: boolean;
  isGameOver?: boolean;
  onHudUpdate: (hud: HudSnapshot) => void;
  onGameOver: (summary: RunSummary) => void;
  onRequestPause: () => void;
}

const PREVENT_SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

export const GameCanvas = React.forwardRef<GameCanvasHandle, GameCanvasProps>(
  (
    {
      runKey,
      vehicleId,
      mapId,
      upgrades,
      previousBest,
      paused,
      isGameOver = false,
      onHudUpdate,
      onGameOver,
      onRequestPause,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const worldRef = useRef<PhysicsWorld | null>(null);
    const rendererRef = useRef<CanvasRenderer | null>(null);

    const heldKeysRef = useRef<Set<string>>(new Set());
    const touchInputRef = useRef<InputState>({
      gas: false,
      brake: false,
      handbrake: false,
      tiltBack: false,
      tiltForward: false,
    });
    const pausedRef = useRef(paused);
    const isGameOverRef = useRef(isGameOver);

    useEffect(() => {
      pausedRef.current = paused;
      isGameOverRef.current = isGameOver;
      if (paused || isGameOver) {
        heldKeysRef.current.clear();
        touchInputRef.current = {
          gas: false,
          brake: false,
          handbrake: false,
          tiltBack: false,
          tiltForward: false,
        };
        audioEngine.stopDrivingLoops();
      } else if (worldRef.current) {
        audioEngine.startDrivingLoops(worldRef.current.vehicle.engineProfile);
      }
    }, [paused, isGameOver]);

    useImperativeHandle(ref, () => ({
      setTouchControl(control, pressed) {
        audioEngine.unlock();
        touchInputRef.current[control] = pressed;
      },
      refuelAndResume() {
        const world = worldRef.current;
        if (!world) return;
        audioEngine.unlock();
        world.refuelEmergency();
        onHudUpdate(world.getHudSnapshot());
        audioEngine.startDrivingLoops(world.vehicle.engineProfile);
      },
    }));

    // Initialize simulation world on new run
    useEffect(() => {
      const world = new PhysicsWorld(vehicleId, mapId, upgrades, previousBest, onGameOver);
      const renderer = new CanvasRenderer();
      worldRef.current = world;
      rendererRef.current = renderer;

      heldKeysRef.current.clear();
      touchInputRef.current = {
        gas: false,
        brake: false,
        handbrake: false,
        tiltBack: false,
        tiltForward: false,
      };

      onHudUpdate(world.getHudSnapshot());
      audioEngine.startDrivingLoops(world.vehicle.engineProfile);

      return () => {
        audioEngine.stopDrivingLoops();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [runKey]);

    // Keyboard & window blur bindings using held Set (no WASD vs Arrow conflicts)
    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        audioEngine.unlock();
        if (PREVENT_SCROLL_KEYS.has(e.code)) {
          e.preventDefault();
        }
        if (e.code === 'Escape') {
          e.preventDefault();
          onRequestPause();
          return;
        }
        heldKeysRef.current.add(e.code);
      };

      const handleKeyUp = (e: KeyboardEvent) => {
        heldKeysRef.current.delete(e.code);
      };

      const clearAll = () => {
        heldKeysRef.current.clear();
        touchInputRef.current = {
          gas: false,
          brake: false,
          handbrake: false,
          tiltBack: false,
          tiltForward: false,
        };
      };

      const handleVisChange = () => {
        if (document.hidden) clearAll();
      };

      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', handleKeyUp);
      window.addEventListener('blur', clearAll);
      document.addEventListener('visibilitychange', handleVisChange);

      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('blur', clearAll);
        document.removeEventListener('visibilitychange', handleVisChange);
      };
    }, [onRequestPause]);

    // Isolated 60fps simulation & render loop
    useEffect(() => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let width = container.clientWidth;
      let height = container.clientHeight;
      let dpr = Math.min(2, window.devicePixelRatio || 1);

      const resize = () => {
        width = container.clientWidth;
        height = container.clientHeight;
        dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.floor(width * dpr));
        canvas.height = Math.max(1, Math.floor(height * dpr));
      };
      resize();

      const observer = new ResizeObserver(resize);
      observer.observe(container);

      const FIXED_DT = 1 / 60;
      let rafId = 0;
      let lastTime = performance.now();
      let accumulator = 0;
      let hudAccumulator = 0;
      let prevInputSig = '';

      const frame = (now: number) => {
        const frameDt = Math.min(0.08, Math.max(0, (now - lastTime) / 1000));
        lastTime = now;

        const world = worldRef.current;
        const renderer = rendererRef.current;

        if (world && renderer) {
          const keys = heldKeysRef.current;
          const touch = touchInputRef.current;

          const combinedInput: InputState = isGameOverRef.current
            ? {
                gas: false,
                brake: false,
                handbrake: false,
                tiltBack: false,
                tiltForward: false,
              }
            : {
                gas: keys.has('KeyD') || keys.has('ArrowRight') || touch.gas,
                brake: keys.has('KeyA') || keys.has('ArrowLeft') || touch.brake,
                handbrake: keys.has('Space') || touch.handbrake,
                tiltBack: keys.has('KeyW') || keys.has('ArrowUp') || touch.tiltBack,
                tiltForward: keys.has('KeyS') || keys.has('ArrowDown') || touch.tiltForward,
              };

          const inputSig = `${combinedInput.gas ? 1 : 0}${combinedInput.brake ? 1 : 0}${combinedInput.handbrake ? 1 : 0}${combinedInput.tiltBack ? 1 : 0}${combinedInput.tiltForward ? 1 : 0}`;
          const inputChanged = inputSig !== prevInputSig;
          prevInputSig = inputSig;

          let renderAlpha = 1;
          if (isGameOverRef.current) {
            accumulator = 0;
            if (!pausedRef.current) {
              world.updateCrashVisuals(frameDt);
            }
          } else if (!pausedRef.current) {
            accumulator = Math.min(0.1, accumulator + frameDt);
            while (accumulator >= FIXED_DT) {
              world.step(FIXED_DT, combinedInput);
              accumulator -= FIXED_DT;
            }
            renderAlpha = accumulator / FIXED_DT;

            hudAccumulator += frameDt;
            if (inputChanged || hudAccumulator >= 0.033) {
              hudAccumulator = 0;
              onHudUpdate(world.getHudSnapshot(combinedInput));
            }
          } else {
            renderAlpha = accumulator / FIXED_DT;
          }

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderer.render(ctx, width, height, world, combinedInput, renderAlpha);
        }

        rafId = requestAnimationFrame(frame);
      };

      rafId = requestAnimationFrame(frame);

      return () => {
        cancelAnimationFrame(rafId);
        observer.disconnect();
      };
    }, [onHudUpdate]);

    return (
      <div ref={containerRef} className="fixed inset-0 z-10 overflow-hidden bg-slate-950">
        <canvas ref={canvasRef} className="block h-full w-full" />
      </div>
    );
  }
);
