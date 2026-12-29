/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { SuitLab } from './components/SuitLab';
import { ApexDrift3DEngine, BOSS_INTERVAL_SEC } from './game/engine3d';
import { loadSaveData, persistSaveData, presetToConfig } from './game/suits';
import type { CustomRigConfig, GameMode, HudSnapshot, RigPreset, SaveData } from './game/types';

function createInitialHud(totalTokens: number): HudSnapshot {
  return {
    gameState: 'TITLE_MENU',
    gameMode: 'ENDLESS',
    score: 0,
    distance: 0,
    speedKmh: 0,
    combo: 0,
    maxCombo: 0,
    hp: 100,
    maxHp: 100,
    surgeCharges: 2,
    maxSurgeCharges: 2,
    tokensEarned: 0,
    totalTokens,
    environmentName: 'Golden Sunset',
    envBgHex: '#182442',
    bossTimerSec: BOSS_INTERVAL_SEC,
    bossActive: false,
    bossName: '',
    bossKind: null,
    bossLevel: 1,
    bossHp: 0,
    bossMaxHp: 1,
    bossVulnerable: false,
    bossDefeatedCount: 0,
    bannerText: null,
    bannerSubtext: null,
    bannerKind: null,
    isTethered: false,
    isDiving: false,
    isClimbing: false,
    altitudeMeters: 62,
    overdriveRatio: 0,
    hasShieldAura: false,
    ringPowerRatio: 0,
    ringPowerReady: false,
    hyperBoostRatio: 0,
    damageFlashRatio: 0,
    deathReason: '',
    isNewBest: false,
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ApexDrift3DEngine | null>(null);
  const dragOriginRef = useRef<{ x: number; y: number } | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const keysRef = useRef({ left: false, right: false, up: false, down: false });

  const [saveData, setSaveData] = useState<SaveData>(() => loadSaveData());
  const saveRef = useRef<SaveData>(saveData);
  const [hud, setHud] = useState<HudSnapshot>(() => createInitialHud(saveData.tokens));
  const bossVulnerableRef = useRef(false);
  const [hangarOpen, setHangarOpen] = useState(false);

  useEffect(() => {
    bossVulnerableRef.current = hud.bossVulnerable;
  }, [hud.bossVulnerable]);

  useEffect(() => {
    saveRef.current = saveData;
    engineRef.current?.updatePersistedTotals(saveData.highScore, saveData.tokens);
  }, [saveData]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const engine = new ApexDrift3DEngine({
      container: mount,
      rigConfig: saveRef.current.activeRig,
      bestScore: saveRef.current.highScore,
      totalTokens: saveRef.current.tokens,
      muted: saveRef.current.muted,
      onHudUpdate: (snapshot) => setHud(snapshot),
      onRunEnd: (result) => {
        setSaveData((prev) => {
          const next: SaveData = {
            ...prev,
            highScore: Math.max(prev.highScore, result.score),
            bestDistance: Math.max(prev.bestDistance, result.distance),
            bestCombo: Math.max(prev.bestCombo, result.maxCombo),
            bossesDefeated: prev.bossesDefeated + result.bossesDefeated,
            tokens: prev.tokens + result.tokensEarned,
          };
          persistSaveData(next);
          return next;
        });
      },
    });
    engineRef.current = engine;

    const handleResize = () => engine.handleResize();
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Silent fallback keyboard support for desktop testing (zero visible UI clutter)
  useEffect(() => {
    const syncAxes = () => {
      const k = keysRef.current;
      engineRef.current?.setSteerInput((k.right ? 1 : 0) - (k.left ? 1 : 0));
      engineRef.current?.setPitchInput((k.up ? 1 : 0) - (k.down ? 1 : 0));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (hangarOpen) {
        if (e.code === 'Escape') {
          setHangarOpen(false);
          engineRef.current?.setHangarMode(false);
        }
        return;
      }
      const engine = engineRef.current;
      if (!engine) return;

      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        keysRef.current.left = true;
        syncAxes();
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        keysRef.current.right = true;
        syncAxes();
      } else if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        e.preventDefault();
        keysRef.current.up = true;
        syncAxes();
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        e.preventDefault();
        keysRef.current.down = true;
        syncAxes();
      } else if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'ShiftLeft') {
        e.preventDefault();
        if (!e.repeat) {
          if (bossVulnerableRef.current) engine.triggerSurgeOrStrike();
          else engine.triggerHyperBoost();
        }
      } else if (e.code === 'KeyF' || e.code === 'KeyQ') {
        e.preventDefault();
        if (!e.repeat) engine.triggerHyperBoost();
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        e.preventDefault();
        engine.togglePause();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyA' || e.code === 'ArrowLeft') {
        keysRef.current.left = false;
        syncAxes();
      } else if (e.code === 'KeyD' || e.code === 'ArrowRight') {
        keysRef.current.right = false;
        syncAxes();
      } else if (e.code === 'KeyW' || e.code === 'ArrowUp') {
        keysRef.current.up = false;
        syncAxes();
      } else if (e.code === 'KeyS' || e.code === 'ArrowDown') {
        keysRef.current.down = false;
        syncAxes();
      }
    };

    const onBlur = () => {
      keysRef.current = { left: false, right: false, up: false, down: false };
      dragOriginRef.current = null;
      activePointerIdRef.current = null;
      engineRef.current?.setSteerInput(0);
      engineRef.current?.setPitchInput(0);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [hangarOpen]);

  // Smooth mobile-only floating-anchor touch steering:
  // Drag anywhere to glide left/right/up/down, double-tap for 3s Sonic Boom Hyper Boost,
  // tap when a boss is vulnerable to launch a strike.
  const handleStagePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (hangarOpen || hud.gameState !== 'PLAYING') return;
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);

    const now = performance.now();
    const prev = lastTapRef.current;
    const dist = Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
    if (now - prev.time < 300 && dist < 56) {
      lastTapRef.current = { time: 0, x: 0, y: 0 };
      engineRef.current?.triggerHyperBoost();
    } else {
      lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      if (bossVulnerableRef.current) {
        engineRef.current?.triggerSurgeOrStrike();
      }
    }
    dragOriginRef.current = { x: e.clientX, y: e.clientY };
  }, [hangarOpen, hud.gameState]);

  const handleStagePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (
      activePointerIdRef.current !== e.pointerId ||
      !dragOriginRef.current ||
      hangarOpen ||
      hud.gameState !== 'PLAYING'
    ) {
      return;
    }
    const maxRadius = 52;
    let dx = e.clientX - dragOriginRef.current.x;
    let dy = dragOriginRef.current.y - e.clientY; // positive when dragging UP

    // Floating anchor follows excess drag so reversing direction is instant & silky-smooth!
    if (Math.abs(dx) > maxRadius) {
      const signX = Math.sign(dx);
      dragOriginRef.current.x = e.clientX - signX * maxRadius;
      dx = signX * maxRadius;
    }
    if (Math.abs(dy) > maxRadius) {
      const signY = Math.sign(dy);
      dragOriginRef.current.y = e.clientY + signY * maxRadius;
      dy = signY * maxRadius;
    }

    const dead = 3.5;
    const nx = Math.abs(dx) < dead ? 0 : THREE_CLAMP(dx / maxRadius);
    const ny = Math.abs(dy) < dead ? 0 : THREE_CLAMP(dy / maxRadius);
    engineRef.current?.setSteerInput(nx);
    engineRef.current?.setPitchInput(ny);
  }, [hangarOpen, hud.gameState]);

  const handleStagePointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    dragOriginRef.current = null;
    engineRef.current?.setSteerInput(0);
    engineRef.current?.setPitchInput(0);
  }, []);

  const handleSelectRig = useCallback((rig: CustomRigConfig) => {
    engineRef.current?.setRigConfig(rig);
    setSaveData((prev) => {
      const next: SaveData = { ...prev, activeRig: rig };
      persistSaveData(next);
      return next;
    });
  }, []);

  const handleUnlockRig = useCallback((preset: RigPreset) => {
    setSaveData((prev) => {
      if (prev.unlockedRigs.includes(preset.id) || prev.tokens < preset.cost) return prev;
      const newRig = presetToConfig(preset);
      const next: SaveData = {
        ...prev,
        tokens: prev.tokens - preset.cost,
        unlockedRigs: [...prev.unlockedRigs, preset.id],
        activeRig: newRig,
      };
      persistSaveData(next);
      engineRef.current?.setRigConfig(newRig);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setSaveData((prev) => {
      const nextMuted = !prev.muted;
      engineRef.current?.setMuted(nextMuted);
      const next: SaveData = { ...prev, muted: nextMuted };
      persistSaveData(next);
      return next;
    });
  }, []);

  const handleStart = useCallback((mode: GameMode) => {
    setHangarOpen(false);
    engineRef.current?.setHangarMode(false);
    engineRef.current?.startGame(mode);
  }, []);

  const handleOpenHangar = useCallback(() => {
    if (hud.gameState === 'PLAYING') {
      engineRef.current?.togglePause();
    }
    setHangarOpen(true);
    engineRef.current?.setHangarMode(true);
  }, [hud.gameState]);

  const handleCloseHangar = useCallback(() => {
    setHangarOpen(false);
    engineRef.current?.setHangarMode(false);
  }, []);

  return (
    <div
      className="relative w-full h-[100dvh] flex items-center justify-center overflow-hidden transition-colors duration-700 select-none"
      style={{ backgroundColor: '#070a12' }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className="hidden sm:block absolute inset-0 opacity-35 transition-colors duration-1000 pointer-events-none"
        style={{
          background: `radial-gradient(circle at 50% 42%, ${hud.envBgHex}, #05070d 72%)`,
        }}
      />

      <div
        className="relative w-full h-[100dvh] sm:h-[min(100dvh-24px,920px)] sm:w-auto sm:aspect-[9/16] sm:rounded-[28px] sm:border sm:border-white/15 sm:shadow-[0_24px_90px_rgba(0,0,0,0.85)] overflow-hidden bg-slate-950 touch-none"
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
      >
        <div ref={mountRef} className="absolute inset-0 w-full h-full" />

        <HudOverlay
          hud={hud}
          bestScore={saveData.highScore}
          muted={saveData.muted}
          hangarOpen={hangarOpen}
          onStart={handleStart}
          onSelectMode={(mode) => engineRef.current?.setGameMode(mode)}
          onOpenHangar={handleOpenHangar}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleMute={handleToggleMute}
          onReturnTitle={() => engineRef.current?.returnToTitle()}
        />

        <SuitLab
          open={hangarOpen}
          onClose={handleCloseHangar}
          activeRig={saveData.activeRig}
          unlockedRigs={saveData.unlockedRigs}
          tokens={hud.gameState === 'PLAYING' ? hud.totalTokens : saveData.tokens}
          onSelectRig={handleSelectRig}
          onUnlockRig={handleUnlockRig}
          onRotatePreview={(dx) => engineRef.current?.rotateHangar(dx)}
        />
      </div>
    </div>
  );
}

function THREE_CLAMP(v: number): number {
  return Math.max(-1, Math.min(1, v));
}
