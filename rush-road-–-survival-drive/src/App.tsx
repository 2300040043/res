import { useCallback, useEffect, useRef, useState } from 'react';
import { audioEngine } from './audio/AudioEngine';
import { GameCanvas, GameCanvasHandle } from './components/GameCanvas';
import { GameHUD } from './components/GameHUD';
import { GameOverModal } from './components/GameOverModal';
import { GarageModal } from './components/GarageModal';
import { LoadingScreen } from './components/LoadingScreen';
import { MapSelectModal } from './components/MapSelectModal';
import { PauseModal } from './components/PauseModal';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { UpgradeShopModal } from './components/UpgradeShopModal';
import { MAP_BY_ID, MAPS } from './data/maps';
import { DEFAULT_UPGRADES, getUpgradeCost, VEHICLE_MAP, VEHICLES } from './data/vehicles';
import { preloadInitialBundle, preloadMapAsset } from './engine/AssetLoader';
import { loadSaveData, resetSaveData, saveGameData } from './storage/saveSystem';
import {
  GameSettings,
  GameState,
  HudSnapshot,
  MapId,
  ModalView,
  RunSummary,
  SaveData,
  UpgradeKey,
  VehicleId,
} from './types/game';

const INITIAL_HUD: HudSnapshot = {
  distanceMeters: 0,
  peakDistanceMeters: 0,
  speedKmh: 0,
  signedSpeedKmh: 0,
  topSpeedKmh: 110,
  isReversing: false,
  isRedline: false,
  isAirborne: false,
  hp: 100,
  maxHp: 100,
  fuel: 50,
  maxFuel: 50,
  runCoins: 0,
  airTimeSeconds: 0,
  stuntBanner: null,
  stuntCount: 0,
  surface: 'dirt',
  dangerWarning: null,
  flipCountdown: null,
  controls: {
    gas: false,
    brake: false,
    handbrake: false,
    tiltBack: false,
    tiltForward: false,
    mode: 'COASTING',
  },
};

export default function App() {
  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const [gameState, setGameState] = useState<GameState>('LOADING');
  const [modalView, setModalView] = useState<ModalView>('NONE');
  const [loadProgress, setLoadProgress] = useState(0);
  const [loadLabel, setLoadLabel] = useState('Initializing engine...');

  const [runKey, setRunKey] = useState(1);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);
  const [newlyUnlockedMaps, setNewlyUnlockedMaps] = useState<string[]>([]);
  const [newlyUnlockedVehicles, setNewlyUnlockedVehicles] = useState<string[]>([]);

  const canvasHandleRef = useRef<GameCanvasHandle | null>(null);
  const bankedThisRunRef = useRef<{ coins: number; distance: number }>({ coins: 0, distance: 0 });
  const EMERGENCY_REFUEL_COST = 50;

  // Sync audio settings
  useEffect(() => {
    audioEngine.updateSettings(saveData.settings);
  }, [saveData.settings]);

  // Initial progressive preload (only Title key art + selected/first map)
  useEffect(() => {
    let active = true;
    preloadInitialBundle(saveData.selectedMap, (pct, label) => {
      if (!active) return;
      setLoadProgress(pct);
      setLoadLabel(label);
    }).then(() => {
      if (!active) return;
      setTimeout(() => {
        if (active) setGameState('TITLE_MENU');
      }, 180);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Unlock Web Audio on first user interaction anywhere
  useEffect(() => {
    const unlock = () => {
      audioEngine.unlock();
      if (gameState === 'TITLE_MENU') {
        audioEngine.setMusicMode('menu');
      }
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [gameState]);

  // Music state synchronization
  useEffect(() => {
    if (gameState === 'TITLE_MENU') {
      audioEngine.setMusicMode('menu');
    } else if (gameState === 'PLAYING') {
      audioEngine.setMusicMode(saveData.selectedMap);
    } else if (gameState === 'GAME_OVER') {
      audioEngine.setMusicMode('gameover');
    }
  }, [gameState, saveData.selectedMap]);

  const updateSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSaveData((prev) => {
      const next = updater(prev);
      saveGameData(next);
      return next;
    });
  }, []);

  const startRun = useCallback(() => {
    audioEngine.unlock();
    audioEngine.playUiClick();
    preloadMapAsset(saveData.selectedMap).catch(() => {});
    bankedThisRunRef.current = { coins: 0, distance: 0 };
    setRunSummary(null);
    setNewlyUnlockedMaps([]);
    setNewlyUnlockedVehicles([]);
    setModalView('NONE');
    setRunKey((k) => k + 1);
    setGameState('PLAYING');
  }, [saveData.selectedMap]);

  // Keyboard shortcuts on Title Screen / Game Over
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (gameState === 'TITLE_MENU' && modalView === 'NONE') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          startRun();
        }
      } else if (gameState === 'GAME_OVER' && modalView === 'NONE') {
        if (e.code === 'Enter' || e.code === 'KeyR') {
          e.preventDefault();
          startRun();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gameState, modalView, startRun]);

  const handleGameOver = useCallback(
    (summary: RunSummary) => {
      const unlockedMapNames: string[] = [];
      const unlockedVehicleNames: string[] = [];
      const coinDelta = Math.max(0, summary.totalCoinsEarned - bankedThisRunRef.current.coins);
      const distDelta = Math.max(0, summary.distanceMeters - bankedThisRunRef.current.distance);
      bankedThisRunRef.current = {
        coins: summary.totalCoinsEarned,
        distance: summary.distanceMeters,
      };

      updateSave((prev) => {
        const nextTotalDist = prev.totalDistance + distDelta;
        const nextBest = Math.max(prev.bestDistance, summary.distanceMeters);
        const prevMapBest = prev.bestDistanceByMap[summary.mapId] || 0;
        const nextBestByMap = {
          ...prev.bestDistanceByMap,
          [summary.mapId]: Math.max(prevMapBest, summary.distanceMeters),
        };

        const nextUnlockedMaps = [...prev.unlockedMaps];
        for (const m of MAPS) {
          if (!nextUnlockedMaps.includes(m.id) && nextTotalDist >= m.unlockDistanceMeters) {
            nextUnlockedMaps.push(m.id);
            unlockedMapNames.push(m.name);
          }
        }

        const nextUnlockedVehicles = [...prev.unlockedVehicles];
        for (const v of VEHICLES) {
          if (
            !nextUnlockedVehicles.includes(v.id) &&
            v.unlockMapId &&
            v.unlockMapDistanceMeters &&
            (nextBestByMap[v.unlockMapId] || 0) >= v.unlockMapDistanceMeters
          ) {
            nextUnlockedVehicles.push(v.id);
            unlockedVehicleNames.push(v.name);
          }
        }

        return {
          ...prev,
          coins: prev.coins + coinDelta,
          bestDistance: nextBest,
          totalDistance: nextTotalDist,
          unlockedMaps: nextUnlockedMaps,
          unlockedVehicles: nextUnlockedVehicles,
          bestDistanceByMap: nextBestByMap,
        };
      });

      setNewlyUnlockedMaps(unlockedMapNames);
      setNewlyUnlockedVehicles(unlockedVehicleNames);
      setRunSummary(summary);
      setGameState('GAME_OVER');
    },
    [updateSave]
  );

  const handleEmergencyRefuel = useCallback(() => {
    if (saveData.coins < EMERGENCY_REFUEL_COST) return;
    audioEngine.playFuel();
    updateSave((prev) => {
      if (prev.coins < EMERGENCY_REFUEL_COST) return prev;
      return {
        ...prev,
        coins: prev.coins - EMERGENCY_REFUEL_COST,
      };
    });
    setRunSummary(null);
    setGameState('PLAYING');
    canvasHandleRef.current?.refuelAndResume();
  }, [saveData.coins, updateSave]);

  const handleSelectVehicle = (id: VehicleId) => {
    audioEngine.playUiClick();
    updateSave((prev) => ({ ...prev, selectedVehicle: id }));
  };

  const handleUnlockVehicle = (id: VehicleId) => {
    const spec = VEHICLE_MAP[id];
    if (!spec) return;
    updateSave((prev) => {
      if (prev.unlockedVehicles.includes(id) || prev.coins < spec.price) return prev;
      audioEngine.playUpgrade();
      return {
        ...prev,
        coins: prev.coins - spec.price,
        unlockedVehicles: [...prev.unlockedVehicles, id],
        selectedVehicle: id,
      };
    });
  };

  const handleSelectMap = (id: MapId) => {
    audioEngine.playUiClick();
    preloadMapAsset(id).catch(() => {});
    updateSave((prev) => ({ ...prev, selectedMap: id }));
  };

  const handleUnlockMapWithCoins = (id: MapId) => {
    const spec = MAP_BY_ID[id];
    if (!spec) return;
    preloadMapAsset(id).catch(() => {});
    updateSave((prev) => {
      const alreadyDistanceUnlocked = prev.totalDistance >= spec.unlockDistanceMeters;
      if (prev.unlockedMaps.includes(id) || alreadyDistanceUnlocked || prev.coins < spec.unlockCoins) {
        return prev;
      }
      audioEngine.playUpgrade();
      return {
        ...prev,
        coins: prev.coins - spec.unlockCoins,
        unlockedMaps: [...prev.unlockedMaps, id],
        selectedMap: id,
      };
    });
  };

  const handlePurchaseUpgrade = (vehicleId: VehicleId, key: UpgradeKey) => {
    updateSave((prev) => {
      const current = prev.upgrades[vehicleId] || DEFAULT_UPGRADES;
      const lvl = current[key];
      if (lvl >= 5) return prev;
      const cost = getUpgradeCost(key, lvl);
      if (prev.coins < cost) return prev;
      audioEngine.playUpgrade();
      return {
        ...prev,
        coins: prev.coins - cost,
        upgrades: {
          ...prev.upgrades,
          [vehicleId]: {
            ...current,
            [key]: lvl + 1,
          },
        },
      };
    });
  };

  const handleUpdateSettings = (nextSettings: GameSettings) => {
    updateSave((prev) => ({ ...prev, settings: nextSettings }));
  };

  const handleToggleMute = () => {
    audioEngine.unlock();
    handleUpdateSettings({
      ...saveData.settings,
      muted: !saveData.settings.muted,
    });
  };

  const handleResetSave = () => {
    const fresh = resetSaveData();
    setSaveData(fresh);
    audioEngine.playUiClick();
  };

  const handleRequestPause = useCallback(() => {
    setGameState((curr) => {
      if (curr === 'PLAYING') return 'PAUSED';
      if (curr === 'PAUSED') return 'PLAYING';
      return curr;
    });
  }, []);

  if (gameState === 'LOADING') {
    return <LoadingScreen progress={loadProgress} statusLabel={loadLabel} />;
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950">
      {gameState === 'TITLE_MENU' && (
        <TitleScreen
          saveData={saveData}
          onStartGame={startRun}
          onOpenModal={(m) => {
            audioEngine.unlock();
            audioEngine.playUiClick();
            setModalView(m);
          }}
          onToggleMute={handleToggleMute}
        />
      )}

      {(gameState === 'PLAYING' || gameState === 'PAUSED' || gameState === 'GAME_OVER') && (
        <>
          <GameCanvas
            ref={canvasHandleRef}
            runKey={runKey}
            vehicleId={saveData.selectedVehicle}
            mapId={saveData.selectedMap}
            upgrades={saveData.upgrades[saveData.selectedVehicle]}
            previousBest={saveData.bestDistance}
            paused={gameState === 'PAUSED' || modalView !== 'NONE'}
            isGameOver={gameState === 'GAME_OVER'}
            onHudUpdate={setHud}
            onGameOver={handleGameOver}
            onRequestPause={handleRequestPause}
          />

          {gameState === 'PLAYING' && (
            <GameHUD
              hud={hud}
              mapId={saveData.selectedMap}
              bestDistance={saveData.bestDistance}
              muted={saveData.settings.muted}
              touchMode={saveData.settings.touchControls}
              onPause={() => {
                audioEngine.playUiClick();
                setGameState('PAUSED');
              }}
              onToggleMute={handleToggleMute}
              onTouchInput={(ctrl, pressed) =>
                canvasHandleRef.current?.setTouchControl(ctrl, pressed)
              }
            />
          )}
        </>
      )}

      {gameState === 'PAUSED' && modalView === 'NONE' && (
        <PauseModal
          distanceMeters={hud.distanceMeters}
          onResume={() => {
            audioEngine.playUiClick();
            setGameState('PLAYING');
          }}
          onRestart={startRun}
          onOpenSettings={() => {
            audioEngine.playUiClick();
            setModalView('SETTINGS');
          }}
          onMainMenu={() => {
            audioEngine.playUiClick();
            audioEngine.stopDrivingLoops();
            setGameState('TITLE_MENU');
          }}
        />
      )}

      {gameState === 'GAME_OVER' && runSummary && modalView === 'NONE' && (
        <GameOverModal
          summary={runSummary}
          newlyUnlockedMaps={newlyUnlockedMaps}
          newlyUnlockedVehicles={newlyUnlockedVehicles}
          playerCoins={saveData.coins}
          refuelCost={EMERGENCY_REFUEL_COST}
          onEmergencyRefuel={handleEmergencyRefuel}
          onPlayAgain={startRun}
          onOpenGarage={() => {
            audioEngine.playUiClick();
            setModalView('GARAGE');
          }}
          onOpenUpgrades={() => {
            audioEngine.playUiClick();
            setModalView('UPGRADES');
          }}
          onMainMenu={() => {
            audioEngine.playUiClick();
            setGameState('TITLE_MENU');
          }}
        />
      )}

      {modalView === 'GARAGE' && (
        <GarageModal
          saveData={saveData}
          onClose={() => {
            audioEngine.playUiClick();
            setModalView('NONE');
          }}
          onSelectVehicle={handleSelectVehicle}
          onUnlockVehicle={handleUnlockVehicle}
          onOpenUpgrades={() => {
            audioEngine.playUiClick();
            setModalView('UPGRADES');
          }}
        />
      )}

      {modalView === 'MAPS' && (
        <MapSelectModal
          saveData={saveData}
          onClose={() => {
            audioEngine.playUiClick();
            setModalView('NONE');
          }}
          onSelectMap={handleSelectMap}
          onUnlockMapWithCoins={handleUnlockMapWithCoins}
        />
      )}

      {modalView === 'UPGRADES' && (
        <UpgradeShopModal
          saveData={saveData}
          onClose={() => {
            audioEngine.playUiClick();
            setModalView('NONE');
          }}
          onPurchaseUpgrade={handlePurchaseUpgrade}
        />
      )}

      {modalView === 'SETTINGS' && (
        <SettingsModal
          settings={saveData.settings}
          onUpdateSettings={handleUpdateSettings}
          onResetSave={handleResetSave}
          onClose={() => {
            audioEngine.playUiClick();
            setModalView('NONE');
          }}
        />
      )}
    </div>
  );
}
