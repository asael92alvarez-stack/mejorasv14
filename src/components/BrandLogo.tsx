import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
  markOnly?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false, markOnly = false }) => {
  if (markOnly) {
    return (
      <span
        className="w-9 h-9 rounded-full bg-orinoco flex items-center justify-center shrink-0 shadow-sm"
        aria-label="ORINOCO Accesorios"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 48 48"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle cx="24" cy="24" r="9" fill="#FACC15" />
          <g stroke="#FACC15" strokeWidth="3.2" strokeLinecap="round">
            <line x1="24" y1="6" x2="24" y2="11" />
            <line x1="24" y1="37" x2="24" y2="42" />
            <line x1="6" y1="24" x2="11" y2="24" />
            <line x1="37" y1="24" x2="42" y2="24" />
            <line x1="11.3" y1="11.3" x2="14.8" y2="14.8" />
            <line x1="33.2" y1="33.2" x2="36.7" y2="36.7" />
            <line x1="11.3" y1="36.7" x2="14.8" y2="33.2" />
            <line x1="33.2" y1="14.8" x2="36.7" y2="11.3" />
          </g>
        </svg>
      </span>
    );
  }

  const width = compact ? 96 : 138;
  const height = compact ? 32 : 45;

  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 250 82"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="ORINOCO Accesorios"
      className="shrink-0 overflow-visible"
    >
      <text
        x="4"
        y="46"
        className="fill-orinoco"
        fontFamily="Plus Jakarta Sans, sans-serif"
        fontWeight="800"
        fontSize="43"
        letterSpacing="1"
      >
        ORINOC
      </text>
      <g transform="translate(212, 31)">
        <circle cx="0" cy="0" r="12" fill="#FACC15" />
        <g stroke="#FACC15" strokeWidth="3.2" strokeLinecap="round">
          <line x1="0" y1="-17" x2="0" y2="-22.5" />
          <line x1="0" y1="17" x2="0" y2="22.5" />
          <line x1="-17" y1="0" x2="-22.5" y2="0" />
          <line x1="17" y1="0" x2="22.5" y2="0" />
          <line x1="-12" y1="-12" x2="-16" y2="-16" />
          <line x1="12" y1="-12" x2="16" y2="-16" />
          <line x1="-12" y1="12" x2="-16" y2="16" />
          <line x1="12" y1="12" x2="16" y2="16" />
        </g>
      </g>
      <text
        x="234"
        y="73"
        textAnchor="end"
        className="fill-ink-secondary"
        fontFamily="Plus Jakarta Sans, sans-serif"
        fontWeight="600"
        fontSize="20"
        letterSpacing="3"
      >
        ACCESORIOS
      </text>
    </svg>
  );
};
