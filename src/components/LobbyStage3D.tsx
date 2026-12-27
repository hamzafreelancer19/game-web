import { useEffect, useRef, useState } from 'react';
import {
  HANGAR_MEDIA,
  OPERATOR_MEDIA,
  type LobbyAssetReport,
} from '../game/lobbyAssets.ts';
import { createLobbyScene, type LobbySceneController, type LobbyViewMode } from '../game/lobbyScene.ts';
import type { AvatarId, SkinId, WeaponId, WeaponSkinId } from '../types.ts';

interface LobbyStage3DProps {
  viewMode: LobbyViewMode;
  avatar: AvatarId;
  skin: SkinId;
  weapon: WeaponId;
  weaponSkin: WeaponSkinId;
  inspectTrigger?: number;
  reducedMotion: boolean;
  onAssetStatus?: (report: LobbyAssetReport) => void;
}

/**
 * Fullscreen mobile-first cinematic hangar backdrop + GLB-ready Three.js showcase.
 * - Uses orientation-matched photorealistic human operator + hangar renders whenever
 *   animated `.glb` character models are not yet bundled under `/public/models/`.
 * - Immediately displays the live skeletal GLB character when present.
 * - In Armory mode, darkens the hangar backdrop behind the interactive 3D weapon turntable.
 */
export function LobbyStage3D({
  viewMode,
  avatar,
  skin,
  weapon,
  weaponSkin,
  inspectTrigger = 0,
  reducedMotion,
  onAssetStatus,
}: LobbyStage3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const ctrlRef = useRef<LobbySceneController | null>(null);
  const draggingRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });

  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : true
  );
  const [hasLiveAvatarGlb, setHasLiveAvatarGlb] = useState(false);
  const [hasLiveEnvGlb, setHasLiveEnvGlb] = useState(false);
  const [isLoadingAsset, setIsLoadingAsset] = useState(false);
  const [loadingPct, setLoadingPct] = useState<number | undefined>(undefined);
  const parallaxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const updateOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
    };
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    const ctrl = createLobbyScene(mount, viewMode, avatar, skin, weapon, weaponSkin, reducedMotion, (report) => {
      setHasLiveAvatarGlb(report.characterState === 'loaded_glb');
      setHasLiveEnvGlb(report.environmentState === 'loaded_glb');
      setIsLoadingAsset(
        report.characterState === 'loading' ||
          report.weaponState === 'loading' ||
          report.environmentState === 'loading'
      );
      setLoadingPct(report.weaponProgressPct);
      onAssetStatus?.(report);
    });
    ctrlRef.current = ctrl;
    return () => {
      ctrl.dispose();
      ctrlRef.current = null;
    };
    // Initialize WebGL scene exactly once on mount; prop updates sync via setState below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    ctrlRef.current?.setState(viewMode, avatar, skin, weapon, weaponSkin, reducedMotion);
  }, [viewMode, avatar, skin, weapon, weaponSkin, reducedMotion]);

  useEffect(() => {
    if (inspectTrigger > 0) {
      ctrlRef.current?.triggerInspect();
    }
  }, [inspectTrigger]);

  const media = OPERATOR_MEDIA[avatar];
  const heroBgSrc =
    viewMode === 'weapon'
      ? isPortrait
        ? HANGAR_MEDIA.portrait
        : HANGAR_MEDIA.landscape
      : hasLiveAvatarGlb
        ? isPortrait
          ? HANGAR_MEDIA.portrait
          : HANGAR_MEDIA.landscape
        : isPortrait
          ? media.hangarPortrait
          : media.hangarLandscape;

  return (
    <div
      className="fixed inset-0 z-0 overflow-hidden bg-[#090a0d]"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement)?.closest('button, input, a, label, [data-lobby-ui="true"]')) return;
        draggingRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      }}
      onPointerMove={(e) => {
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        const nx = (e.clientX / w - 0.5) * 2;
        const ny = -(e.clientY / h - 0.5) * 2;
        ctrlRef.current?.setPointerOffset(nx, ny);
        if (parallaxRef.current && !reducedMotion) {
          parallaxRef.current.style.transform = `translate3d(${(-nx * 5).toFixed(1)}px, ${(ny * 3).toFixed(1)}px, 0)`;
        }
        if (draggingRef.current.active) {
          const dx = e.clientX - draggingRef.current.lastX;
          const dy = e.clientY - draggingRef.current.lastY;
          draggingRef.current.lastX = e.clientX;
          draggingRef.current.lastY = e.clientY;
          ctrlRef.current?.addDragRotation(dx, dy);
        }
      }}
      onPointerUp={() => {
        draggingRef.current.active = false;
      }}
      onPointerLeave={() => {
        draggingRef.current.active = false;
      }}
    >
      {/* Orientation-matched photorealistic hangar & operator key-art (replaced automatically by live GLB when bundled) */}
      {!hasLiveEnvGlb && (
        <div
          ref={parallaxRef}
          className="absolute inset-0 w-full h-full transition-transform duration-300 ease-out will-change-transform"
        >
          <img
            key={`${viewMode}-${avatar}-${isPortrait ? 'p' : 'l'}`}
            src={heroBgSrc}
            alt={viewMode === 'weapon' ? 'Industrial military hangar' : 'Motion Strike tactical operator in hangar'}
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover transition-all duration-500 ${
              viewMode === 'weapon'
                ? 'object-center scale-105 brightness-[0.52]'
                : isPortrait
                  ? `object-[50%_20%] brightness-[0.94] ${!reducedMotion ? 'ms-hero-breathe' : ''}`
                  : `object-[44%_24%] brightness-[0.94] ${!reducedMotion ? 'ms-hero-breathe' : ''}`
            }`}
            draggable={false}
          />
        </div>
      )}

      {/* Subtle overhead skylight shimmer (compositor-only, paused under reduced motion) */}
      {!reducedMotion && (
        <div
          className="ms-light-sweep pointer-events-none absolute inset-x-[20%] top-[-10%] h-[76%]"
          style={{
            background:
              'radial-gradient(ellipse 46% 72% at 50% 16%, rgba(255, 224, 194, 0.12), rgba(249, 115, 22, 0.04) 45%, transparent 78%)',
          }}
        />
      )}

      {/* Measured graphite perimeter vignette so top/bottom HUD typography keeps crisp contrast */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            viewMode === 'weapon'
              ? 'radial-gradient(ellipse 68% 66% at 50% 48%, rgba(7,8,11,0.12) 20%, rgba(7,8,11,0.72) 78%, rgba(6,7,10,0.92) 100%)'
              : isPortrait
                ? 'linear-gradient(180deg, rgba(7,8,11,0.78) 0%, rgba(7,8,11,0.08) 18%, rgba(7,8,11,0.05) 58%, rgba(7,8,11,0.88) 88%, rgba(6,7,10,0.97) 100%)'
                : 'radial-gradient(ellipse 52% 72% at 48% 48%, transparent 28%, rgba(7,8,11,0.58) 76%, rgba(6,7,10,0.9) 100%), linear-gradient(180deg, rgba(7,8,11,0.72) 0%, transparent 18%, transparent 76%, rgba(7,8,11,0.88) 100%)',
        }}
      />

      {/* Live WebGL stage mount (dust motes, live GLB character if configured, Armory weapon turntable) */}
      <div
        ref={mountRef}
        className={`absolute inset-0 w-full h-full ${
          viewMode === 'weapon' || hasLiveAvatarGlb ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none'
        }`}
      />

      {/* Subtle GLB loading indicator */}
      {isLoadingAsset && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 px-3 py-1 rounded-sm bg-[#090a0d]/88 border border-white/15 text-[10px] font-mono-num text-orange-300 tracking-wider uppercase">
          Loading 3D Asset{typeof loadingPct === 'number' ? ` · ${loadingPct}%` : '…'}
        </div>
      )}
    </div>
  );
}
