import React, { useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { SPenPressureCurve } from '../types/studio';
import { clamp } from '../utils/color';
import {
  DEFAULT_SPEN_CURVE,
  SPEN_CURVE_PRESETS,
  computeSPenTiltMetrics,
  evaluateSPenPressureCurve,
  normalizeSPenHardwarePressure,
} from '../utils/sPenUtils';

interface SPenPressureCurveEditorProps {
  curve: SPenPressureCurve;
  disabled?: boolean;
  onChange: (curve: SPenPressureCurve) => void;
}

interface LiveSensorReading {
  active: boolean;
  pointerType: string;
  rawPressure: number;
  mappedPressure: number;
  tiltDeg: number;
  azimuthDeg: number;
}

const SVG_W = 280;
const SVG_H = 148;
const PAD_L = 16;
const PAD_R = 14;
const PAD_T = 14;
const PAD_B = 16;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

function toSvgX(nx: number): number {
  return PAD_L + clamp(nx, 0, 1) * PLOT_W;
}

function toSvgY(ny: number): number {
  return PAD_T + (1 - clamp(ny, 0, 1)) * PLOT_H;
}

export const SPenPressureCurveEditor: React.FC<SPenPressureCurveEditorProps> = ({
  curve,
  disabled = false,
  onChange,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null);
  const [liveSensor, setLiveSensor] = useState<LiveSensorReading>({
    active: false,
    pointerType: '',
    rawPressure: 0,
    mappedPressure: 0,
    tiltDeg: 0,
    azimuthDeg: 0,
  });

  const c = curve ?? DEFAULT_SPEN_CURVE;

  // Build smooth sampled polyline of actual evaluated pressure curve
  const pathPoints: string[] = [];
  const samples = 40;
  for (let i = 0; i <= samples; i++) {
    const xNorm = i / samples;
    const yNorm = evaluateSPenPressureCurve(xNorm, c);
    pathPoints.push(`${i === 0 ? 'M' : 'L'} ${toSvgX(xNorm).toFixed(1)} ${toSvgY(yNorm).toFixed(1)}`);
  }
  const curvePathD = pathPoints.join(' ');
  const fillPathD = `${curvePathD} L ${toSvgX(1).toFixed(1)} ${toSvgY(0).toFixed(1)} L ${toSvgX(0).toFixed(1)} ${toSvgY(0).toFixed(1)} Z`;

  const updateHandleFromClient = (handle: 'p1' | 'p2', clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * SVG_W;
    const relY = ((clientY - rect.top) / Math.max(1, rect.height)) * SVG_H;
    const nx = clamp((relX - PAD_L) / PLOT_W, 0.04, 0.96);
    const ny = clamp(1 - (relY - PAD_T) / PLOT_H, 0, 1);

    if (handle === 'p1') {
      onChange({ ...c, x1: Number(nx.toFixed(2)), y1: Number(ny.toFixed(2)) });
    } else {
      onChange({ ...c, x2: Number(nx.toFixed(2)), y2: Number(ny.toFixed(2)) });
    }
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (disabled) return;
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * SVG_W;
    const relY = ((e.clientY - rect.top) / Math.max(1, rect.height)) * SVG_H;

    const d1 = Math.hypot(relX - toSvgX(c.x1), relY - toSvgY(c.y1));
    const d2 = Math.hypot(relX - toSvgX(c.x2), relY - toSvgY(c.y2));
    const nearest: 'p1' | 'p2' = d1 <= d2 ? 'p1' : 'p2';
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingHandle(nearest);
    updateHandleFromClient(nearest, e.clientX, e.clientY);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle || disabled) return;
    e.stopPropagation();
    updateHandleFromClient(draggingHandle, e.clientX, e.clientY);
  };

  const handleSvgPointerUp = () => {
    setDraggingHandle(null);
  };

  const updateSensorTest = (e: React.PointerEvent<HTMLDivElement>, active: boolean) => {
    const rawP =
      e.pointerType === 'pen'
        ? normalizeSPenHardwarePressure(e.pressure)
        : active
        ? 0.5
        : 0;
    const mapped = evaluateSPenPressureCurve(rawP, c);
    const tilt = computeSPenTiltMetrics(e.tiltX || 0, e.tiltY || 0);
    setLiveSensor({
      active,
      pointerType: e.pointerType,
      rawPressure: rawP,
      mappedPressure: mapped,
      tiltDeg: Math.round(tilt.tiltDeg),
      azimuthDeg: Math.round(((tilt.azimuthRad * 180) / Math.PI + 360) % 360),
    });
  };

  const isPresetActive = (preset: SPenPressureCurve) =>
    Math.abs(c.x1 - preset.x1) < 0.03 &&
    Math.abs(c.y1 - preset.y1) < 0.03 &&
    Math.abs(c.x2 - preset.x2) < 0.03 &&
    Math.abs(c.y2 - preset.y2) < 0.03;

  return (
    <div className={`space-y-2.5 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
      <div className="flex items-center justify-between">
        <div>
          <div className="text-xs font-semibold text-[#F4F4F6]">Pressure Curve</div>
          <div className="text-[10.5px] text-[#9898A6]">
            Drag handles to tune Galaxy S Pen force response
          </div>
        </div>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_SPEN_CURVE)}
          title="Reset pressure curve to linear"
          className="min-h-[32px] px-2 rounded-lg bg-white/[0.05] hover:bg-white/10 text-[11px] text-[#9898A6] hover:text-[#F4F4F6] flex items-center gap-1 transition"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>

      {/* Interactive Cubic Bezier Pressure Graph */}
      <div className="rounded-xl bg-[#121215] border border-white/10 p-1.5">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full h-[142px] block touch-none cursor-crosshair select-none"
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
          role="application"
          aria-label="S Pen pressure sensitivity curve editor"
        >
          {/* 4x4 Studio Grid */}
          {[0, 0.25, 0.5, 0.75, 1].map((g) => (
            <React.Fragment key={g}>
              <line
                x1={toSvgX(g)}
                y1={PAD_T}
                x2={toSvgX(g)}
                y2={PAD_T + PLOT_H}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
              />
              <line
                x1={PAD_L}
                y1={toSvgY(g)}
                x2={PAD_L + PLOT_W}
                y2={toSvgY(g)}
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="1"
              />
            </React.Fragment>
          ))}

          {/* Linear Reference Diagonal */}
          <line
            x1={toSvgX(0)}
            y1={toSvgY(0)}
            x2={toSvgX(1)}
            y2={toSvgY(1)}
            stroke="rgba(255,255,255,0.16)"
            strokeWidth="1"
            strokeDasharray="3 3"
          />

          {/* Subtle Area Fill */}
          <path d={fillPathD} fill="rgba(232, 93, 63, 0.14)" />

          {/* Control Tangent Guides */}
          <line
            x1={toSvgX(0)}
            y1={toSvgY(0)}
            x2={toSvgX(c.x1)}
            y2={toSvgY(c.y1)}
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1"
          />
          <line
            x1={toSvgX(1)}
            y1={toSvgY(1)}
            x2={toSvgX(c.x2)}
            y2={toSvgY(c.y2)}
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1"
          />

          {/* Active Mapped Curve */}
          <path
            d={curvePathD}
            fill="none"
            stroke="#E85D3F"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Live S Pen Pressure Position Marker */}
          {liveSensor.active && (
            <g>
              <line
                x1={toSvgX(liveSensor.rawPressure)}
                y1={toSvgY(0)}
                x2={toSvgX(liveSensor.rawPressure)}
                y2={toSvgY(liveSensor.mappedPressure)}
                stroke="rgba(56, 189, 248, 0.65)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={toSvgX(liveSensor.rawPressure)}
                cy={toSvgY(liveSensor.mappedPressure)}
                r="5"
                fill="#38BDF8"
                stroke="#121215"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* Control Handle P1 */}
          <circle
            cx={toSvgX(c.x1)}
            cy={toSvgY(c.y1)}
            r={draggingHandle === 'p1' ? 8.5 : 7}
            fill={draggingHandle === 'p1' ? '#E85D3F' : '#F4F4F6'}
            stroke="#121215"
            strokeWidth="2"
          />

          {/* Control Handle P2 */}
          <circle
            cx={toSvgX(c.x2)}
            cy={toSvgY(c.y2)}
            r={draggingHandle === 'p2' ? 8.5 : 7}
            fill={draggingHandle === 'p2' ? '#E85D3F' : '#F4F4F6'}
            stroke="#121215"
            strokeWidth="2"
          />

          {/* Axis Labels */}
          <text
            x={PAD_L + 2}
            y={PAD_T + 10}
            fill="rgba(255,255,255,0.45)"
            fontSize="8.5"
            fontFamily="monospace"
          >
            Max Output
          </text>
          <text
            x={PAD_L + PLOT_W - 2}
            y={PAD_T + PLOT_H - 4}
            textAnchor="end"
            fill="rgba(255,255,255,0.45)"
            fontSize="8.5"
            fontFamily="monospace"
          >
            Hard Press →
          </text>
        </svg>
      </div>

      {/* One-Tap Galaxy S Pen Curve Presets */}
      <div className="grid grid-cols-4 gap-1">
        {SPEN_CURVE_PRESETS.map((preset) => {
          const active = isPresetActive(preset.curve);
          return (
            <button
              key={preset.id}
              type="button"
              title={preset.desc}
              onClick={() => onChange({ ...preset.curve })}
              className={`min-h-[34px] px-1.5 rounded-lg border text-[10.5px] font-medium transition whitespace-nowrap ${
                active
                  ? 'bg-[#E85D3F]/22 border-[#E85D3F]/65 text-[#F4F4F6]'
                  : 'bg-[#121215] border-white/8 text-[#9898A6] hover:text-[#F4F4F6]'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Live S Pen Pressure & Tilt Calibration Test Pad */}
      <div
        className="rounded-xl bg-[#121215] border border-dashed border-white/16 px-3 py-2.5 touch-none select-none cursor-crosshair"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          updateSensorTest(e, true);
        }}
        onPointerMove={(e) => {
          if (e.buttons > 0 || e.pointerType === 'pen') {
            updateSensorTest(e, e.buttons > 0 || e.pressure > 0);
          }
        }}
        onPointerUp={(e) => updateSensorTest(e, false)}
        onPointerCancel={(e) => updateSensorTest(e, false)}
        onPointerLeave={() =>
          setLiveSensor((prev) => (prev.active ? { ...prev, active: false } : prev))
        }
      >
        <div className="flex items-center justify-between text-[10.5px] mb-1.5">
          <span className="font-medium text-[#F4F4F6]">
            {liveSensor.active
              ? liveSensor.pointerType === 'pen'
                ? 'S Pen Detected'
                : 'Touch / Mouse Test'
              : 'Press or tilt S Pen here to test'}
          </span>
          <span className="font-mono tabular-nums text-[#E85D3F]">
            {Math.round(liveSensor.mappedPressure * 100)}% Out
          </span>
        </div>
        <div className="h-2 rounded-full bg-white/10 overflow-hidden mb-1.5">
          <div
            className="h-full bg-[#E85D3F] transition-[width] duration-75"
            style={{ width: `${Math.round(liveSensor.mappedPressure * 100)}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#9898A6]">
          <span>Force {Math.round(liveSensor.rawPressure * 100)}%</span>
          <span>Tilt {liveSensor.tiltDeg}°</span>
          <span>Azimuth {liveSensor.azimuthDeg}°</span>
        </div>
      </div>
    </div>
  );
};
