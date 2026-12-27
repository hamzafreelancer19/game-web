import { useEffect, useState } from 'react';
import { TitleLogo } from './TitleLogo.tsx';

/**
 * Brief obsidian loading curtain shown on initial boot so the animated emblem
 * and WebGL scene settle smoothly before revealing the title screen.
 * Exits automatically after ~580ms (instant under reduced-motion).
 */
export function LoadingScreen({ reducedMotion = false }: { reducedMotion?: boolean }) {
  const [phase, setPhase] = useState<'visible' | 'fading' | 'gone'>(
    reducedMotion ? 'gone' : 'visible'
  );
  const [stageLabel, setStageLabel] = useState('Initializing Renderer');

  useEffect(() => {
    if (reducedMotion) {
      setPhase('gone');
      return;
    }
    const tMid = window.setTimeout(() => setStageLabel('Preparing Loadout'), 260);
    const tReady = window.setTimeout(() => setStageLabel('Hangar Ready'), 490);
    const tFade = window.setTimeout(() => setPhase('fading'), 620);
    const tGone = window.setTimeout(() => setPhase('gone'), 940);
    return () => {
      window.clearTimeout(tMid);
      window.clearTimeout(tReady);
      window.clearTimeout(tFade);
      window.clearTimeout(tGone);
    };
  }, [reducedMotion]);

  if (phase === 'gone') return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090a0d] transition-opacity duration-300 ${
        phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      aria-label="Loading Motion Strike"
    >
      <div className="flex flex-col items-center gap-6 px-6">
        <TitleLogo animate={!reducedMotion} />
        <div className="w-56 sm:w-64 space-y-2">
          <div className="h-[2px] w-full bg-white/12 overflow-hidden">
            <div className="h-full w-full bg-orange-500 ms-loading-bar" />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono-num text-zinc-400">
            <span>{stageLabel}</span>
            <span className="text-orange-400">
              {stageLabel === 'Hangar Ready' ? '100%' : stageLabel === 'Preparing Loadout' ? '65%' : '20%'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
