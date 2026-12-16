import { useId } from 'react';

interface InkOverIconProps {
  className?: string;
  variant?: 'brand' | 'reversed' | 'monochrome';
}

export function InkOverIcon({ className = 'w-8 h-8', variant = 'brand' }: InkOverIconProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `inkover-bg-${uid}`;
  const gridId = `inkover-grid-${uid}`;
  const clipId = `inkover-clip-${uid}`;

  const isBrand = variant === 'brand';
  const isReversed = variant === 'reversed';

  const bgFill = isBrand ? `url(#${bgId})` : isReversed ? '#FFFFFF' : '#0F172A';
  const fgFill = isReversed ? '#0F172A' : '#FFFFFF';
  const gridColor = isReversed ? '#0F172A' : '#FFFFFF';

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1A65FF" />
          <stop offset="100%" stopColor="#1352DF" />
        </linearGradient>
        <linearGradient id={gridId} x1="0%" y1="35%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={gridColor} stopOpacity="0" />
          <stop offset="32%" stopColor={gridColor} stopOpacity={isReversed ? '0.14' : '0.24'} />
          <stop offset="100%" stopColor={gridColor} stopOpacity={isReversed ? '0.18' : '0.28'} />
        </linearGradient>
        <clipPath id={clipId}>
          <rect x="16" y="16" width="480" height="480" rx="112" />
        </clipPath>
      </defs>

      <rect x="16" y="16" width="480" height="480" rx="112" fill={bgFill} />

      <g clipPath={`url(#${clipId})`}>
        <g stroke={`url(#${gridId})`} strokeWidth="2.6" strokeLinecap="round">
          <line x1="-20" y1="320" x2="220" y2="496" />
          <line x1="20" y1="278" x2="310" y2="496" />
          <line x1="76" y1="242" x2="404" y2="496" />
          <line x1="138" y1="210" x2="496" y2="486" />
          <line x1="205" y1="184" x2="528" y2="428" />
          <line x1="278" y1="168" x2="540" y2="365" />
          <line x1="272" y1="172" x2="-24" y2="395" />
          <line x1="352" y1="184" x2="12" y2="440" />
          <line x1="432" y1="198" x2="64" y2="478" />
          <line x1="504" y1="216" x2="144" y2="498" />
          <line x1="532" y1="268" x2="244" y2="498" />
          <line x1="532" y1="336" x2="344" y2="498" />
        </g>

        <path
          d="M 62 326
             C 96 276, 134 228, 174 238
             C 208 247, 174 342, 206 355
             C 238 368, 286 246, 448 256
             C 456 256.5, 456 263, 447 265
             C 298 286, 260 402, 198 394
             C 148 387, 174 282, 150 274
             C 126 266, 92 302, 68 331
             C 63 336, 58 331, 62 326 Z"
          fill={fgFill}
        />

        <g transform="translate(310, 202) rotate(33)">
          <rect x="-28" y="-118" width="56" height="148" rx="24" fill={fgFill} />
          <path d="M -25 38 L 25 38 L 16 64 L -16 64 Z" fill={fgFill} />
          <path d="M -11 72 L 11 72 L 11 94 L -11 106 Z" fill={fgFill} />
        </g>
      </g>
    </svg>
  );
}

interface InkOverLockupProps {
  iconClassName?: string;
  showWordmark?: boolean;
}

export function InkOverLockup({
  iconClassName = 'w-7 h-7',
  showWordmark = true,
}: InkOverLockupProps) {
  return (
    <span className="inline-flex items-center gap-2 select-none shrink-0">
      <img
        src="/icon-192.png"
        alt=""
        aria-hidden="true"
        className={`${iconClassName} shrink-0 rounded-[22%] shadow-xs`}
      />
      {showWordmark && (
        <span className="inline-flex items-baseline font-bold tracking-[-0.03em] text-[17px] leading-none text-[#142033] dark:text-white">
          {/* Stylized marker "i" matching the logo sheet */}
          <span className="relative inline-flex flex-col items-center mr-[0.5px] translate-y-[1px]">
            <svg
              viewBox="0 0 18 28"
              className="w-[11px] h-[18px] overflow-visible"
              aria-hidden="true"
            >
              {/* Cobalt blue tittle dot */}
              <circle cx="10.8" cy="4.2" r="2.7" fill="#155DFC" />
              {/* Tilted mini marker pen stem */}
              <g transform="translate(8.4, 15.6) rotate(16)">
                <rect
                  x="-2.4"
                  y="-6.5"
                  width="4.8"
                  height="10.6"
                  rx="1.6"
                  className="fill-[#142033] dark:fill-white"
                />
                <path
                  d="M -2.1 4.6 L 2.1 4.6 L 1.4 7.1 L -1.4 7.1 Z"
                  className="fill-[#142033] dark:fill-white"
                />
                <path
                  d="M -0.9 7.6 L 0.9 7.6 L 0.9 9.5 L -0.9 10.6 Z"
                  className="fill-[#142033] dark:fill-white"
                />
              </g>
            </svg>
          </span>
          <span>nkOver</span>
        </span>
      )}
    </span>
  );
}
