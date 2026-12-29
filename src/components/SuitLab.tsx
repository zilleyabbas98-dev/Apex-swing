import { useState } from 'react';
import { Check, Lock, X } from 'lucide-react';
import {
  ACCENT_SWATCHES,
  BACK_RIG_STYLES,
  FINISH_STYLES,
  PRIMARY_SWATCHES,
  RIG_PRESETS,
  SECONDARY_SWATCHES,
  VISOR_STYLES,
  presetToConfig,
} from '../game/suits';
import type { BackRigStyle, CustomRigConfig, RigPreset, VisorStyle } from '../game/types';

interface SuitLabProps {
  open: boolean;
  onClose: () => void;
  activeRig: CustomRigConfig;
  unlockedRigs: string[];
  tokens: number;
  onSelectRig: (rig: CustomRigConfig) => void;
  onUnlockRig: (preset: RigPreset) => void;
  onRotatePreview: (deltaX: number) => void;
}

export function SuitLab({
  open,
  onClose,
  activeRig,
  unlockedRigs,
  tokens,
  onSelectRig,
  onUnlockRig,
  onRotatePreview,
}: SuitLabProps) {
  const [tab, setTab] = useState<'rigs' | 'custom'>('rigs');

  if (!open) return null;

  const updateCustom = (patch: Partial<CustomRigConfig>) => {
    onSelectRig({ ...activeRig, ...patch });
  };

  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-between pointer-events-none">
      {/* Top interactive 3D orbit zone — lets user spin the real 3D character */}
      <div
        className="flex-1 pointer-events-auto cursor-grab active:cursor-grabbing flex flex-col justify-between p-4 pt-safe"
        onPointerMove={(e) => {
          if (e.buttons === 1) {
            onRotatePreview(e.movementX);
          }
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-2.5 bg-slate-950/75 px-3 py-1.5 rounded-xl border border-white/10">
            <span className="font-display text-xl font-bold text-white tracking-wide leading-none">
              Hangar
            </span>
            <span className="font-mono text-xs tabular-nums text-amber-300">
              {tokens} Tokens
            </span>
          </div>
          <button
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-slate-950/75 border border-white/10 text-white hover:bg-slate-900 transition-colors"
            aria-label="Close Hangar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="self-center text-[11px] font-medium text-white/80 bg-slate-950/60 px-3 py-1 rounded-lg pointer-events-none">
          Drag to rotate · {RIG_PRESETS.find((p) => p.id === activeRig.presetId)?.name ?? 'Custom Rig'}
        </div>
      </div>

      {/* Bottom customization dock (solid translucent bg — no backdrop-filter over WebGL!) */}
      <div className="pointer-events-auto w-full bg-[#0c111d]/95 border-t border-white/12 rounded-t-3xl max-h-[50%] flex flex-col overflow-hidden">
        <div className="px-4 pt-3 pb-2 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 bg-white/8 rounded-xl">
            <button
              onClick={() => setTab('rigs')}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'rigs' ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Chassis
            </button>
            <button
              onClick={() => setTab('custom')}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === 'custom' ? 'bg-white text-slate-950' : 'text-slate-300 hover:text-white'
              }`}
            >
              Customize
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-3 space-y-3.5">
          {tab === 'rigs' ? (
            <div className="grid grid-cols-2 gap-2">
              {RIG_PRESETS.map((preset) => {
                const unlocked = unlockedRigs.includes(preset.id);
                const selected = activeRig.presetId === preset.id;
                const canAfford = tokens >= preset.cost;
                return (
                  <button
                    key={preset.id}
                    onClick={() => {
                      if (unlocked) onSelectRig(presetToConfig(preset));
                      else if (canAfford) onUnlockRig(preset);
                    }}
                    className={`min-h-[64px] p-2.5 rounded-xl text-left border transition-colors flex flex-col justify-between ${
                      selected
                        ? 'bg-white/14 border-cyan-400/75'
                        : 'bg-white/[0.04] border-white/8 hover:bg-white/[0.08]'
                    } ${!unlocked && !canAfford ? 'opacity-55' : ''}`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="flex items-center">
                        <span
                          className="w-4 h-4 rounded-full border border-white/30"
                          style={{ backgroundColor: preset.primary }}
                        />
                        <span
                          className="w-4 h-4 rounded-full border border-white/30 -ml-1.5"
                          style={{ backgroundColor: preset.secondary }}
                        />
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/30 -ml-1.5"
                          style={{ backgroundColor: preset.accent }}
                        />
                      </div>
                      {selected ? (
                        <Check className="w-4 h-4 text-cyan-300" />
                      ) : !unlocked ? (
                        <Lock className="w-3.5 h-3.5 text-slate-400" />
                      ) : null}
                    </div>
                    <div className="mt-1.5">
                      <div className="text-xs font-semibold text-white leading-tight truncate">
                        {preset.name}
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400">
                        {unlocked ? (selected ? 'Equipped' : 'Unlocked') : `${preset.cost} Tokens`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="space-y-3 pb-1">
              <div>
                <div className="text-[11px] font-medium text-slate-400 mb-1.5">Armor Shell</div>
                <div className="flex flex-wrap gap-1.5">
                  {PRIMARY_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => updateCustom({ primary: hex })}
                      className={`w-8 h-8 rounded-full border-2 transition-transform active:scale-95 ${
                        activeRig.primary === hex ? 'border-white scale-110' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Armor ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-400 mb-1.5">Undersuit</div>
                <div className="flex flex-wrap gap-1.5">
                  {SECONDARY_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => updateCustom({ secondary: hex })}
                      className={`w-8 h-8 rounded-full border-2 transition-transform active:scale-95 ${
                        activeRig.secondary === hex ? 'border-white scale-110' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Undersuit ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-slate-400 mb-1.5">Energy & Tether Glow</div>
                <div className="flex flex-wrap gap-1.5">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => updateCustom({ accent: hex })}
                      className={`w-8 h-8 rounded-full border-2 transition-transform active:scale-95 ${
                        activeRig.accent === hex ? 'border-white scale-110' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Energy ${hex}`}
                    />
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <div className="text-[11px] font-medium text-slate-400 mb-1.5">Finish</div>
                  <div className="grid grid-cols-1 gap-1">
                    {FINISH_STYLES.map((f) => (
                      <button
                        key={f.id}
                        onClick={() => updateCustom({ finish: f.id })}
                        className={`min-h-[34px] rounded-lg text-[11px] font-semibold ${
                          activeRig.finish === f.id ? 'bg-white text-slate-950' : 'bg-white/8 text-slate-300'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-400 mb-1.5">Visor</div>
                  <div className="grid grid-cols-2 gap-1">
                    {VISOR_STYLES.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => updateCustom({ visorStyle: v.id as VisorStyle })}
                        className={`min-h-[34px] rounded-lg text-[11px] font-semibold ${
                          activeRig.visorStyle === v.id ? 'bg-white text-slate-950' : 'bg-white/8 text-slate-300'
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-400 mb-1.5">Back Rig</div>
                  <div className="grid grid-cols-2 gap-1">
                    {BACK_RIG_STYLES.map((b) => (
                      <button
                        key={b.id}
                        onClick={() => updateCustom({ backRig: b.id as BackRigStyle })}
                        className={`min-h-[34px] rounded-lg text-[11px] font-semibold ${
                          activeRig.backRig === b.id ? 'bg-white text-slate-950' : 'bg-white/8 text-slate-300'
                        }`}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-white/10 pb-safe shrink-0">
          <button
            onClick={onClose}
            className="w-full min-h-[46px] rounded-xl bg-cyan-500 hover:bg-cyan-400 active:scale-[0.99] text-slate-950 font-bold text-sm transition-all"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
