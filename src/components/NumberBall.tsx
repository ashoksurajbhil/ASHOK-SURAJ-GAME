import React from 'react';

interface NumberBallProps {
  num: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  highlighted?: boolean;
  className?: string;
}

const SIZE_PX: Record<'xs' | 'sm' | 'md' | 'lg', number> = {
  xs: 26,
  sm: 34,
  md: 54,
  lg: 72,
};

export const NumberBall: React.FC<NumberBallProps> = ({
  num,
  size = 'md',
  highlighted = false,
  className = '',
}) => {
  const px = SIZE_PX[size];
  const uid = `ball-${num}-${size}-${React.useId().replace(/:/g, '')}`;

  const isZero = num === 0;
  const isFive = num === 5;
  const isGreen = num === 1 || num === 3 || num === 7 || num === 9;

  // Primary and secondary colors
  const primaryLight = isGreen || isFive ? '#3CE082' : '#FF6B6B';
  const primaryMain = isGreen || isFive ? '#17B15E' : '#EE3E3E';
  const primaryDark = isGreen || isFive ? '#0C7D40' : '#B91C1C';

  const violetLight = '#C084FC';
  const violetMain = '#9333EA';
  const violetDark = '#6B21A8';

  const textColor = isZero
    ? '#D92D20'
    : isFive
    ? '#129A50'
    : isGreen
    ? '#129A50'
    : '#DC2626';

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none transition-transform duration-150 ${
        highlighted ? 'scale-110 ring-4 ring-amber-400/80 rounded-full' : ''
      } ${className}`}
      style={{ width: px, height: px }}
    >
      <svg
        width={px}
        height={px}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="drop-shadow-[0_3px_4px_rgba(0,0,0,0.22)]"
      >
        <defs>
          <radialGradient id={`${uid}-base`} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor={primaryLight} />
            <stop offset="55%" stopColor={primaryMain} />
            <stop offset="100%" stopColor={primaryDark} />
          </radialGradient>

          <radialGradient id={`${uid}-violet`} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor={violetLight} />
            <stop offset="55%" stopColor={violetMain} />
            <stop offset="100%" stopColor={violetDark} />
          </radialGradient>

          <linearGradient id={`${uid}-gloss`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.72" />
            <stop offset="60%" stopColor="#FFFFFF" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
          </linearGradient>

          <radialGradient id={`${uid}-inner`} cx="45%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="82%" stopColor="#F4F5F8" />
            <stop offset="100%" stopColor="#DCE0E8" />
          </radialGradient>

          <clipPath id={`${uid}-circle`}>
            <circle cx="32" cy="32" r="29" />
          </clipPath>

          <clipPath id={`${uid}-half`}>
            <polygon points="0,64 64,0 64,64" />
          </clipPath>
        </defs>

        {/* Outer bevel ring */}
        <circle cx="32" cy="32" r="30.5" fill="rgba(255,255,255,0.45)" />

        {/* Main sphere */}
        <g clipPath={`url(#${uid}-circle)`}>
          <circle cx="32" cy="32" r="29" fill={`url(#${uid}-base)`} />

          {/* Diagonal Violet Split for 0 and 5 */}
          {(isZero || isFive) && (
            <circle
              cx="32"
              cy="32"
              r="29"
              fill={`url(#${uid}-violet)`}
              clipPath={`url(#${uid}-half)`}
            />
          )}

          {/* Subtle bottom rim bounce light */}
          <ellipse cx="32" cy="56" rx="18" ry="6" fill="#FFFFFF" fillOpacity="0.18" />

          {/* Top specular crescent gloss */}
          <ellipse cx="32" cy="15" rx="20" ry="11" fill={`url(#${uid}-gloss)`} />
        </g>

        {/* Inner white ceramic medallion */}
        <circle
          cx="32"
          cy="32"
          r="17.5"
          fill={`url(#${uid}-inner)`}
          stroke="rgba(0,0,0,0.08)"
          strokeWidth="1"
        />

        {/* Crisp number */}
        <text
          x="32"
          y="33.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill={textColor}
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontWeight="800"
          fontSize="24"
        >
          {num}
        </text>
      </svg>
    </div>
  );
};
