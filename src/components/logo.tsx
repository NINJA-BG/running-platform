// Wing logo: slanted geometric "W" with a pace block. Same shape as public/icons/mark.svg.
export function WingMark({ size = 28, color = "currentColor", className }: { size?: number; color?: string; className?: string }) {
  return (
    <svg viewBox="40 120 440 270" width={size * 1.63} height={size} aria-hidden="true" className={className}>
      <g fill={color} transform="translate(30 8) skewX(-11) translate(6 0)">
        <path d="M92 140H152L190 278L224 172H272L306 278L344 140H404L340 362H284L248 248L212 362H156Z" />
        <rect x="372" y="310" width="52" height="52" />
      </g>
    </svg>
  );
}

export function WingLogo({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-display font-extrabold italic text-lime ${className ?? ""}`} style={{ fontSize: size }}>
      <WingMark size={size * 0.95} />
      Wing
    </span>
  );
}
