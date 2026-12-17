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
          <stop offset="100%" stopColor="#1250DC" />
        </linearGradient>
        <linearGradient id={gridId} x1="0%" y1="36%" x2="0%" y2="100%">
          <stop offset="0%" stopColor={gridColor} stopOpacity="0" />
          <stop offset="30%" stopColor={gridColor} stopOpacity={isReversed ? '0.16' : '0.26'} />
          <stop offset="100%" stopColor={gridColor} stopOpacity={isReversed ? '0.2' : '0.32'} />
        </linearGradient>
        <clipPath id={clipId}>
          <rect x="16" y="16" width="480" height="480" rx="112" />
        </clipPath>
      </defs>

      <rect x="16" y="16" width="480" height="480" rx="112" fill={bgFill} />

      <g clipPath={`url(#${clipId})`}>
        {/* Perspective diamond grid in lower half */}
        <g stroke={`url(#${gridId})`} strokeWidth="2.8" strokeLinecap="round">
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

        {/* Sweeping White Ink Stroke */}
        <path
          d="M 54 334
             C 94 276, 134 224, 176 236
             C 212 246, 172 346, 206 360
             C 242 374, 294 246, 456 264
             C 464 265, 464 272, 454 274
             C 304 294, 260 416, 194 406
             C 142 398, 172 284, 148 275
             C 122 266, 86 306, 62 339
             C 56 345, 50 340, 54 334 Z"
          fill={fgFill}
        />

        {/* Tilted White Chisel-Tip Marker */}
        <g transform="translate(310, 198) rotate(37)">
          <rect x="-28" y="-122" width="56" height="152" rx="24" fill={fgFill} />
          <path d="M -25 38 L 25 38 L 16 65 L -16 65 Z" fill={fgFill} />
          <path d="M -11 73 L 11 73 L 11 106 L -11 94 Z" fill={fgFill} />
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
      <InkOverIcon className={`${iconClassName} shrink-0 drop-shadow-xs`} variant="brand" />
      {showWordmark && (
        <span className="inline-flex items-baseline font-bold tracking-[-0.03em] text-[17px] leading-none text-[#142033] dark:text-white">
          {/* Stylized marker "i" matching the logo sheet */}
          <span className="relative inline-flex flex-col items-center -mr-[1.5px] translate-y-[1px]">
            <svg
              viewBox="3 0 10.5 28"
              className="w-[7.5px] h-[18px] overflow-visible"
              aria-hidden="true"
            >
              <circle cx="10.4" cy="4.2" r="2.6" fill="#155DFC" />
              <g transform="translate(8.2, 15.6) rotate(15)">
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

export function DesmosIcon({ className = 'w-5 h-5' }: { className?: string }) {
  const clipId = `desmos-clip-${useId().replace(/:/g, '')}`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <rect x="2" y="2" width="96" height="96" rx="20" />
        </clipPath>
      </defs>
      <rect x="2" y="2" width="96" height="96" rx="20" fill="#117A3C" />
      <g clipPath={`url(#${clipId})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
        {/* White parabola */}
        <path d="M 8 -6 Q 50 156 92 -6" stroke="#FFFFFF" strokeWidth="10.5" />
        {/* Green cutout halo behind sine wave at crossings */}
        <path
          d="M -4 52 Q 16 88 37 56 Q 58 24 76 58 Q 92 84 106 50"
          stroke="#117A3C"
          strokeWidth="16"
        />
        {/* Crisp white sine wave */}
        <path
          d="M -4 52 Q 16 88 37 56 Q 58 24 76 58 Q 92 84 106 50"
          stroke="#FFFFFF"
          strokeWidth="9.5"
        />
      </g>
    </svg>
  );
}

