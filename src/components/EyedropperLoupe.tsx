import React from 'react';
import { describeColor } from '../utils/colorNames';

interface EyedropperLoupeProps {
  screenX: number;
  screenY: number;
  sampledHex: string;
  interactive?: boolean;
  showColorName?: boolean;
  onPointerDownTeardrop?: (e: React.PointerEvent<HTMLDivElement>) => void;
}

/**
 * Sketches-style Eyedropper Loupe:
 * - Precision `⊕` circular crosshair centered directly over the exact sampled pixel `(screenX, screenY)`.
 * - Large solid-fill teardrop color droplet floating cleanly to the left (auto-flips right near the
 *   left edge) with its tapered beak pointing directly at the crosshair so your finger never blocks the target.
 */
export const EyedropperLoupe: React.FC<EyedropperLoupeProps> = ({
  screenX,
  screenY,
  sampledHex,
  interactive = false,
  showColorName = false,
  onPointerDownTeardrop,
}) => {
  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 400;
  // Default: teardrop sits to the left pointing right -> into the crosshair (matches Sketches).
  // Automatically flips to the right pointing left <- when approaching the left viewport edge.
  const flipRight = screenX < 168 && viewportW - screenX > 168;

  const sampledInfo = showColorName ? describeColor(sampledHex) : null;

  // Teardrop SVG geometry: 126 x 108 viewBox
  // Main circle centered at (54, 54), outer radius 48, smooth tangent beak apex at (120, 54)
  const teardropPath =
    'M 88.9 21.1 A 48 48 0 1 0 88.9 86.9 L 116.5 59.8 Q 123 54 116.5 48.2 Z';

  // Horizontal gap from crosshair center (screenX) to the teardrop beak tip
  const crosshairRadius = 21;
  const beakGap = 8;
  const teardropWidth = 126;
  const teardropHeight = 108;

  // Position teardrop container relative to `(screenX, screenY)`
  const teardropLeft = flipRight
    ? screenX + crosshairRadius + beakGap
    : screenX - crosshairRadius - beakGap - teardropWidth;
  const teardropTop = screenY - teardropHeight / 2;

  return (
    <div className="pointer-events-none fixed inset-0 z-50 select-none">
      {/* Precision Crosshair Reticle (`⊕`) right on the sampled pixel */}
      <div
        className="pointer-events-none fixed -translate-x-1/2 -translate-y-1/2"
        style={{ left: screenX, top: screenY }}
        aria-hidden="true"
      >
        <svg width="46" height="46" viewBox="0 0 46 46" className="overflow-visible">
          {/* Outer light contrast halo so crosshair stays razor-sharp on dark ink */}
          <circle
            cx="23"
            cy="23"
            r="19.5"
            fill="none"
            stroke="rgba(255,255,255,0.62)"
            strokeWidth="3.2"
          />
          <line
            x1="23"
            y1="9.5"
            x2="23"
            y2="36.5"
            stroke="rgba(255,255,255,0.62)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <line
            x1="9.5"
            y1="23"
            x2="36.5"
            y2="23"
            stroke="rgba(255,255,255,0.62)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />

          {/* Crisp dark Sketches reticle ring + fine crosshair */}
          <circle
            cx="23"
            cy="23"
            r="19.5"
            fill="none"
            stroke="#16161A"
            strokeWidth="1.9"
          />
          <line
            x1="23"
            y1="10"
            x2="23"
            y2="36"
            stroke="#16161A"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <line
            x1="10"
            y1="23"
            x2="36"
            y2="23"
            stroke="#16161A"
            strokeWidth="1.65"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Iconic Teardrop Color Swatch Loupe pointing into the Crosshair */}
      <div
        onPointerDown={interactive ? onPointerDownTeardrop : undefined}
        className={`fixed flex flex-col items-center ${
          interactive ? 'pointer-events-auto touch-none cursor-grab active:cursor-grabbing' : 'pointer-events-none'
        }`}
        style={{
          left: teardropLeft,
          top: teardropTop,
          width: teardropWidth,
        }}
      >
        <svg
          width={teardropWidth}
          height={teardropHeight}
          viewBox="0 0 126 108"
          className="overflow-visible drop-shadow-[0_10px_22px_rgba(0,0,0,0.4)]"
          style={{
            transform: flipRight ? 'scaleX(-1)' : undefined,
          }}
        >
          {/* Crisp matte light teardrop body with subtle dark rim */}
          <path
            d={teardropPath}
            fill="#FFFFFF"
            stroke="rgba(20,20,24,0.22)"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />

          {/* Large solid live-sampled color circle inside the teardrop */}
          <circle
            cx="54"
            cy="54"
            r="41"
            fill={sampledHex}
            stroke="rgba(20,20,24,0.16)"
            strokeWidth="1"
          />
        </svg>

        {/* Optional Accessibility Color Name readout when Color Notifications are turned on */}
        {sampledInfo && (
          <div className="mt-1 px-2.5 py-1 rounded-xl bg-white/95 border border-black/12 text-center shadow-lg">
            <div className="text-[11px] font-semibold text-[#141418] whitespace-nowrap">
              {sampledInfo.name}
            </div>
            <div className="text-[10px] font-mono text-[#52525E] whitespace-nowrap">
              {sampledHex} · {sampledInfo.luminance}%
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
