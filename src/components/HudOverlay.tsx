import { Pause, Play, RotateCcw, Shield, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import type { GameMode, HudSnapshot } from '../game/types';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

interface HudOverlayProps {
  hud: HudSnapshot;
  bestScore: number;
  muted: boolean;
  hangarOpen: boolean;
  onStart: (mode: GameMode) => void;
  onSelectMode: (mode: GameMode) => void;
  onOpenHangar: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onReturnTitle: () => void;
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function HudOverlay({
  hud,
  bestScore,
  muted,
  hangarOpen,
  onStart,
  onSelectMode,
  onOpenHangar,
  onTogglePause,
  onToggleMute,
  onReturnTitle,
}: HudOverlayProps) {
  if (hangarOpen) return null;

  const bossUrgent = !hud.bossActive && hud.bossTimerSec <= 12 && hud.gameState === 'PLAYING';
  const auraActive = hud.overdriveRatio > 0.01;
  const hyperActive = hud.hyperBoostRatio > 0.01;
  const hpPct = Math.max(0, Math.min(100, (hud.hp / Math.max(1, hud.maxHp)) * 100));
  const hpBarColor = hud.hasShieldAura
    ? 'bg-gradient-to-r from-violet-400 to-fuchsia-400'
    : hpPct > 55
    ? 'bg-emerald-400'
    : hpPct > 28
    ? 'bg-amber-400'
    : 'bg-rose-500';

  // ==================== TITLE MENU ====================
  if (hud.gameState === 'TITLE_MENU') {
    return (
      <div className="absolute inset-0 z-20 flex flex-col justify-between pointer-events-none">
        <OfflineIndicator />
        <div className="flex items-center justify-between px-4 pt-safe pointer-events-auto">
          <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-white/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.8)]">
            <span>Best {bestScore.toLocaleString()}</span>
            <span aria-hidden="true">·</span>
            <span>{hud.totalTokens} Tokens</span>
          </div>
          <div className="flex items-center gap-1.5">
            <PWAInstallButton />
            <button
              onClick={onToggleMute}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-slate-950/60 border border-white/10 text-white active:scale-95 transition-transform"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="w-full bg-gradient-to-t from-slate-950/90 via-slate-950/45 to-transparent px-5 pt-16 pb-safe pointer-events-auto">
          <div className="flex flex-col items-center text-center">
            <h1 className="font-display text-6xl font-extrabold tracking-tight text-white leading-[0.88] drop-shadow-lg">
              Apex Swing
            </h1>
            <p className="mt-2 text-xs text-white/80">
              Touch and glide to steer · Double-tap when charged
            </p>

            <div className="mt-4 grid grid-cols-2 gap-1 p-1 bg-slate-950/75 border border-white/12 rounded-xl w-full">
              <button
                onClick={() => onSelectMode('ENDLESS')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  hud.gameMode === 'ENDLESS' ? 'bg-white text-slate-950' : 'text-white/75'
                }`}
              >
                Endless (3:00 Boss)
              </button>
              <button
                onClick={() => onSelectMode('BOSS_RUSH')}
                className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  hud.gameMode === 'BOSS_RUSH' ? 'bg-white text-slate-950' : 'text-white/75'
                }`}
              >
                Boss Rush
              </button>
            </div>

            <div className="mt-3 flex items-center gap-2.5 w-full">
              <button
                onClick={() => onStart(hud.gameMode)}
                className="flex-1 min-h-[50px] rounded-xl bg-cyan-500 active:scale-[0.98] text-slate-950 font-bold text-base flex items-center justify-center gap-2 shadow-lg transition-transform whitespace-nowrap"
              >
                <Play className="w-5 h-5 fill-current" />
                Play
              </button>
              <button
                onClick={onOpenHangar}
                className="min-h-[50px] px-4 rounded-xl bg-slate-900/85 border border-white/15 active:scale-[0.98] text-white font-semibold text-sm flex items-center justify-center gap-1.5 transition-transform whitespace-nowrap"
              >
                <SlidersHorizontal className="w-4 h-4" />
                Hangar
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== ACTIVE MOBILE-FIRST GAMEPLAY HUD ====================
  return (
    <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between overflow-hidden">
      {/* Radial Supersonic Speed-Blur Lines + Edge Warp Vignette (pure CSS, zero backdrop-filter) */}
      {hyperActive && (
        <div
          className="absolute inset-0 pointer-events-none transition-opacity duration-150"
          style={{
            opacity: Math.min(0.92, hud.hyperBoostRatio * 1.45 + 0.22),
            background:
              'radial-gradient(circle at 50% 48%, rgba(56,189,248,0) 34%, rgba(56,189,248,0.22) 74%, rgba(224,242,254,0.52) 100%)',
          }}
        >
          <div
            className="w-full h-full opacity-55"
            style={{
              backgroundImage:
                'repeating-conic-gradient(from 0deg at 50% 48%, transparent 0deg, transparent 4.5deg, rgba(224,242,254,0.65) 5.1deg, transparent 5.7deg)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 48%, transparent 32%, black 72%)',
              maskImage: 'radial-gradient(circle at 50% 48%, transparent 32%, black 72%)',
            }}
          />
        </div>
      )}

      {/* Crimson Damage Flash Vignette on Enemy / Hazard Hit */}
      {hud.damageFlashRatio > 0.01 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            opacity: hud.damageFlashRatio * 0.78,
            background:
              'radial-gradient(circle at 50% 50%, rgba(244,63,94,0) 44%, rgba(225,29,72,0.55) 88%, rgba(190,18,60,0.85) 100%)',
          }}
        />
      )}

      {/* Clean Minimal Top Bar */}
      <div className="px-4 pt-safe">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col">
            <div className="font-display text-3xl font-extrabold leading-none text-white tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]">
              {hud.score.toLocaleString()}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-white/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
              <span>{hud.distance}m</span>
              {hud.combo > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300 font-semibold">{hud.combo}×</span>
                </>
              )}
            </div>
            {/* Slim Hyper / Overdrive Gauge */}
            <div className="mt-1.5 w-24">
              {hyperActive ? (
                <>
                  <div className="text-[10px] font-semibold text-sky-300 leading-none mb-0.5 drop-shadow">
                    Sonic Boom
                  </div>
                  <div className="h-1.5 w-full bg-slate-950/75 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-300 transition-all duration-75"
                      style={{ width: `${Math.max(0, Math.min(100, hud.hyperBoostRatio * 100))}%` }}
                    />
                  </div>
                </>
              ) : auraActive ? (
                <>
                  <div className="text-[10px] font-semibold text-amber-300 leading-none mb-0.5 drop-shadow">
                    Overdrive · 2×
                  </div>
                  <div className="h-1.5 w-full bg-slate-950/75 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-300 transition-all duration-75"
                      style={{ width: `${Math.max(0, Math.min(100, hud.overdriveRatio * 100))}%` }}
                    />
                  </div>
                </>
              ) : (
                <div className="h-1.5 w-full bg-slate-950/65 rounded-full overflow-hidden border border-white/10">
                  <div
                    className={`h-full transition-all duration-150 ${
                      hud.ringPowerReady ? 'bg-cyan-300' : 'bg-sky-500/80'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, hud.ringPowerRatio * 100))}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col items-center pt-0.5">
            {hud.bossActive ? (
              <div className="w-28">
                <div className="flex items-center justify-between text-[10px] font-semibold text-white drop-shadow mb-1">
                  <span className="truncate">{hud.bossName}</span>
                  <span className="font-mono tabular-nums text-amber-300">
                    {hud.bossVulnerable ? 'Tap!' : `${hud.bossHp}/${hud.bossMaxHp}`}
                  </span>
                </div>
                <div className="h-2 w-full bg-slate-950/75 rounded-full overflow-hidden border border-white/15">
                  <div
                    className={`h-full transition-all duration-200 ${
                      hud.bossVulnerable ? 'bg-amber-400' : 'bg-red-500'
                    }`}
                    style={{ width: `${Math.max(0, (hud.bossHp / Math.max(1, hud.bossMaxHp)) * 100)}%` }}
                  />
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                <div
                  className={`font-mono text-[11px] font-semibold tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] ${
                    bossUrgent ? 'text-rose-400' : 'text-white/90'
                  }`}
                >
                  {formatTimer(hud.bossTimerSec)}
                </div>
                <div className="text-[10px] text-white/70 drop-shadow leading-tight">
                  {hud.environmentName}
                </div>
              </div>
            )}
          </div>

          {/* Right: Health Bar + Compact Mute & Pause */}
          <div className="flex flex-col items-end gap-1.5 pointer-events-auto">
            <div className="flex items-center gap-1">
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onToggleMute}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-slate-950/55 border border-white/10 text-white active:scale-95"
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={onTogglePause}
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-slate-950/55 border border-white/10 text-white active:scale-95"
                aria-label="Pause game"
              >
                <Pause className="w-3.5 h-3.5" />
              </button>
            </div>
            {/* Superhero Health Bar */}
            <div className="flex items-center gap-1.5" aria-label={`Health ${Math.round(hud.hp)} of ${hud.maxHp}`}>
              <Shield
                className={`w-3.5 h-3.5 shrink-0 drop-shadow ${
                  hud.hasShieldAura
                    ? 'fill-violet-400 text-fuchsia-100'
                    : hpPct <= 28
                    ? 'fill-rose-500 text-rose-100'
                    : 'fill-emerald-400/90 text-emerald-100'
                }`}
              />
              <div className="w-20 h-2 bg-slate-950/80 rounded-full overflow-hidden border border-white/20">
                <div
                  className={`h-full transition-all duration-150 ${hpBarColor}`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Transient announcements */}
      {hud.bannerText && (
        <div className="absolute top-24 left-0 right-0 flex justify-center px-4 pointer-events-none">
          <div className="px-5 py-1.5 text-center bg-gradient-to-r from-transparent via-slate-950/70 to-transparent">
            <div
              className={`font-display text-3xl font-extrabold tracking-wide leading-none drop-shadow ${
                hud.bannerKind === 'boss'
                  ? 'text-red-400'
                  : hud.bannerKind === 'victory'
                  ? 'text-amber-300'
                  : 'text-white'
              }`}
            >
              {hud.bannerText}
            </div>
            {hud.bannerSubtext && (
              <div className="text-[11px] font-medium text-white/90 mt-1 drop-shadow">
                {hud.bannerSubtext}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Uncluttered Bottom Readout (zero on-screen buttons!) */}
      {hud.gameState === 'PLAYING' && (
        <div className="flex items-end justify-center px-4 pb-safe pointer-events-none">
          <div className="text-[11px] font-mono tabular-nums text-white/70 drop-shadow mb-1 text-center">
            {hud.bossVulnerable
              ? 'Tap screen to strike'
              : hud.ringPowerReady && !hyperActive
              ? 'Double-tap · Sonic Boom ready'
              : `${hud.speedKmh} km/h`}
          </div>
        </div>
      )}

      {/* ==================== PAUSE MODAL ==================== */}
      {hud.gameState === 'PAUSED' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/70 px-6 pointer-events-auto">
          <div className="w-full max-w-xs bg-[#0f1524] border border-white/12 rounded-2xl p-6 text-center shadow-2xl">
            <h2 className="font-display text-3xl font-extrabold text-white tracking-wide">
              Paused
            </h2>
            <p className="mt-1 text-xs font-mono tabular-nums text-slate-400">
              {hud.score.toLocaleString()} pts · {hud.distance}m
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                onClick={onTogglePause}
                className="min-h-[46px] rounded-xl bg-cyan-500 text-slate-950 font-bold text-sm"
              >
                Resume
              </button>
              <button
                onClick={onOpenHangar}
                className="min-h-[42px] rounded-xl bg-white/10 text-white font-medium text-sm"
              >
                Hangar
              </button>
              <button
                onClick={() => onStart(hud.gameMode)}
                className="min-h-[42px] rounded-xl bg-white/10 text-white font-medium text-sm"
              >
                Restart
              </button>
              <button
                onClick={onReturnTitle}
                className="min-h-[40px] rounded-xl text-slate-400 font-medium text-sm"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== GAME OVER MODAL ==================== */}
      {hud.gameState === 'GAME_OVER' && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/78 px-5 pointer-events-auto">
          <div className="w-full bg-[#0f1524] border border-white/12 rounded-2xl p-6 text-center shadow-2xl">
            <h2 className="font-display text-4xl font-extrabold text-white tracking-wide leading-none">
              Run Complete
            </h2>
            {hud.deathReason && (
              <p className="mt-1.5 text-xs text-slate-400">{hud.deathReason}</p>
            )}

            <div className="mt-4 py-3 border-y border-white/10 grid grid-cols-2 gap-y-3 text-center">
              <div>
                <div className="text-[11px] text-slate-400">Score</div>
                <div className="font-display text-3xl font-extrabold text-white tabular-nums leading-tight">
                  {hud.score.toLocaleString()}
                </div>
                {hud.isNewBest && (
                  <div className="text-[11px] font-medium text-amber-300">New Best</div>
                )}
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Distance</div>
                <div className="font-display text-3xl font-extrabold text-white tabular-nums leading-tight">
                  {hud.distance}m
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Best Combo</div>
                <div className="font-mono text-base font-semibold text-white tabular-nums">
                  {hud.maxCombo}×
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-400">Tokens</div>
                <div className="font-mono text-base font-semibold text-amber-300 tabular-nums">
                  +{hud.tokensEarned}
                </div>
              </div>
            </div>

            {hud.bossDefeatedCount > 0 && (
              <div className="mt-2.5 text-xs text-amber-300 font-medium">
                Bosses defeated: {hud.bossDefeatedCount}
              </div>
            )}

            <div className="mt-4 flex items-center gap-2">
              <button
                onClick={() => onStart(hud.gameMode)}
                className="flex-1 min-h-[48px] rounded-xl bg-cyan-500 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Play Again
              </button>
              <button
                onClick={onOpenHangar}
                className="min-h-[48px] px-4 rounded-xl bg-white/10 text-white font-semibold text-sm flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <SlidersHorizontal className="w-4 h-4" />
                Hangar
              </button>
            </div>
            <button
              onClick={onReturnTitle}
              className="mt-2 w-full min-h-[38px] rounded-xl text-xs text-slate-400"
            >
              Main Menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
