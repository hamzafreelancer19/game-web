export function TitleLogo({
  compact = false,
  animate = true,
  showArTag = true,
}: {
  compact?: boolean;
  animate?: boolean;
  showArTag?: boolean;
}) {
  const size = compact ? 34 : 50;
  return (
    <div className="flex items-center gap-2.5 select-none shrink-0">
      <svg
        width={size}
        height={size}
        viewBox="0 0 52 52"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        {/* Chamfered graphite armor shield */}
        <path
          d="M14 3H38L49 14V38L38 49H14L3 38V14L14 3Z"
          fill="#0c0e13"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1.4"
        />
        {/* Inner tactical framing brackets */}
        <path
          d="M10 18V12H16M36 12H42V18M42 34V40H36M16 40H10V34"
          stroke="rgba(249,115,22,0.6)"
          strokeWidth="1.35"
          strokeLinecap="square"
          className={animate ? 'ms-logo-reticle' : undefined}
        />
        {/* Crisp angular ballistic M-chevron */}
        <path
          d="M13.5 34L20 17L26 27.5L32 17L38.5 34"
          stroke="#f8fafc"
          strokeWidth="2.9"
          strokeLinecap="square"
          strokeLinejoin="miter"
          className={animate ? 'ms-logo-draw' : undefined}
        />
        {/* Restrained warm-orange strike bar */}
        <path
          d="M15 38.5H37"
          stroke="#f97316"
          strokeWidth="2.4"
          strokeLinecap="square"
          className={animate ? 'ms-logo-draw' : undefined}
        />
        {/* Precision apex diamond */}
        <rect
          x="24.5"
          y="10.2"
          width="3"
          height="3"
          fill="#f97316"
          transform="rotate(45 26 11.7)"
        />
      </svg>

      <div className="flex flex-col leading-none">
        <div className="flex items-baseline gap-1.5 whitespace-nowrap">
          <span
            className={`font-display font-bold uppercase tracking-[0.06em] text-white ${
              compact ? 'text-[1.45rem]' : 'text-[2.3rem] sm:text-[2.85rem]'
            }`}
          >
            MOTION <span className="text-orange-500">STRIKE</span>
          </span>
          {showArTag && (
            <span
              className={`font-display font-semibold uppercase tracking-[0.14em] text-zinc-400 ${
                compact ? 'text-xs' : 'text-sm sm:text-base'
              }`}
            >
              AR
            </span>
          )}
        </div>
        {!compact && (
          <span className="mt-1 text-[11px] font-medium text-zinc-400 tracking-[0.16em] uppercase">
            First-Person Camera Combat
          </span>
        )}
      </div>
    </div>
  );
}
