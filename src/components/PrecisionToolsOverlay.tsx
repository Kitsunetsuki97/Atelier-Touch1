import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Circle,
  Compass,
  Hexagon,
  Layers,
  Minus,
  Move,
  PenTool,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { ViewportTransform } from '../types/studio';
import { useCanvasAdjustFade } from '../hooks/useCanvasAdjustFade';
import {
  CanvasPoint,
  CurveAnchorNode,
  PrecisionCommitPayload,
  PrecisionDraftGeometry,
  PrecisionToolMode,
  PrecisionToolStyle,
  StrokeDashStyle,
  constrainBoxAspect,
  getPrecisionToolLabel,
  renderPrecisionGeometry,
  snapPointToAngle,
} from '../utils/precisionTools';
import { canvasToClientPoint, clientToCanvasPoint } from '../utils/viewport';

interface PrecisionToolsOverlayProps {
  open: boolean;
  initialMode?: PrecisionToolMode;
  activeColor: string;
  secondaryColor: string;
  canvasSize: { width: number; height: number };
  viewport: ViewportTransform;
  stageRect: { left: number; top: number; width: number; height: number };
  mirrorView: boolean;
  canUndo: boolean;
  insetLeft?: number;
  insetRight?: number;
  onStampGeometry: (payload: PrecisionCommitPayload) => void;
  onUndo: () => void;
  onClose: () => void;
}

type DragTarget =
  | { type: 'new'; start: CanvasPoint }
  | { type: 'line-p1' }
  | { type: 'line-p2' }
  | { type: 'line-move'; start: CanvasPoint; orig: { x1: number; y1: number; x2: number; y2: number } }
  | { type: 'box-p1' }
  | { type: 'box-p2' }
  | { type: 'box-move'; start: CanvasPoint; orig: { x1: number; y1: number; x2: number; y2: number } }
  | { type: 'poly-center'; start: CanvasPoint; orig: { cx: number; cy: number; edgeX: number; edgeY: number } }
  | { type: 'poly-edge' }
  | { type: 'grad-p1' }
  | { type: 'grad-p2' }
  | { type: 'curve-node'; nodeId: string; downClientX: number; downClientY: number; moved: boolean };

const TOOL_TABS: { id: PrecisionToolMode; label: string; icon: React.ReactNode }[] = [
  { id: 'line', label: 'Line', icon: <Minus className="w-4 h-4 -rotate-45" /> },
  { id: 'curve', label: 'Curve', icon: <PenTool className="w-4 h-4" /> },
  { id: 'rect', label: 'Rect', icon: <Square className="w-4 h-4" /> },
  { id: 'ellipse', label: 'Circle', icon: <Circle className="w-4 h-4" /> },
  { id: 'polygon', label: 'Star', icon: <Hexagon className="w-4 h-4" /> },
  { id: 'gradient', label: 'Blend', icon: <Sparkles className="w-4 h-4" /> },
];

const THICKNESS_DOTS = [
  { px: 4, dot: 5, label: 'Fine' },
  { px: 10, dot: 8, label: 'Medium' },
  { px: 22, dot: 12, label: 'Bold' },
  { px: 44, dot: 16, label: 'Chunky' },
] as const;

const DASH_OPTIONS: { id: StrokeDashStyle; label: string }[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'dashed', label: 'Dash' },
  { id: 'dotted', label: 'Dot' },
];

export const PrecisionToolsOverlay: React.FC<PrecisionToolsOverlayProps> = ({
  open,
  initialMode = 'line',
  activeColor,
  secondaryColor,
  canvasSize,
  viewport,
  stageRect,
  mirrorView,
  canUndo,
  insetLeft = 0,
  insetRight = 0,
  onStampGeometry,
  onUndo,
  onClose,
}) => {
  const [mode, setMode] = useState<PrecisionToolMode>(initialMode);
  const [draft, setDraft] = useState<PrecisionDraftGeometry | null>(null);
  const [styleSheetOpen, setStyleSheetOpen] = useState<boolean>(false);
  const { fadeProps, fadeClassName } = useCanvasAdjustFade({ fadeOpacityClass: 'opacity-30' });
  const [style, setStyle] = useState<PrecisionToolStyle>({
    strokeEnabled: true,
    strokeColor: activeColor,
    strokeWidth: 8,
    dashStyle: 'solid',
    fillEnabled: false,
    fillColor: activeColor,
    opacity: 1,
    angleSnap: false,
    lockAspect: false,
    startArrow: false,
    endArrow: false,
    curveClosed: false,
    cornerRadius: 0,
    polygonSides: 6,
    starMode: false,
    starInnerRatio: 0.48,
    gradientType: 'linear',
    gradientEndColor: secondaryColor || '#1C1C21',
    gradientFadeTransparent: false,
    createNewLayer: false,
  });

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<DragTarget | null>(null);
  const shiftDownRef = useRef<boolean>(false);
  const nodeSeqRef = useRef<number>(1);

  // Sync active colors & mode whenever overlay opens
  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setDraft(null);
    setStyle((prev) => ({
      ...prev,
      strokeColor: activeColor,
      fillColor: activeColor,
      gradientEndColor:
        secondaryColor && secondaryColor.toLowerCase() !== activeColor.toLowerCase()
          ? secondaryColor
          : '#1C1C24',
    }));
  }, [open, initialMode, activeColor, secondaryColor]);

  // Coordinate helpers respecting viewport scale, rotation, and Mirror View
  const toCanvasPoint = useCallback(
    (clientX: number, clientY: number): CanvasPoint => {
      const pt = clientToCanvasPoint(clientX, clientY, stageRect, viewport);
      return {
        x: mirrorView ? canvasSize.width - pt.x : pt.x,
        y: pt.y,
      };
    },
    [canvasSize.width, mirrorView, stageRect, viewport]
  );

  const toClientPoint = useCallback(
    (cx: number, cy: number): CanvasPoint => {
      const mx = mirrorView ? canvasSize.width - cx : cx;
      return canvasToClientPoint(mx, cy, stageRect, viewport);
    },
    [canvasSize.width, mirrorView, stageRect, viewport]
  );

  const hasStampableDraft = useMemo(() => {
    if (!draft) return false;
    if (draft.kind === 'curve') return draft.nodes.length >= 2;
    if (draft.kind === 'polygon') {
      return Math.hypot(draft.edgeX - draft.cx, draft.edgeY - draft.cy) >= 2;
    }
    return Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) >= 2;
  }, [draft]);

  const handleStamp = useCallback(() => {
    if (!draft || !hasStampableDraft) return;
    onStampGeometry({ geometry: draft, style });
    setDraft(null);
  }, [draft, hasStampableDraft, onStampGeometry, style]);

  // Keyboard shortcuts while Precision Tools are active
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftDownRef.current = true;
      if (e.key === 'Enter' && hasStampableDraft) {
        e.preventDefault();
        handleStamp();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (draft) {
          setDraft(null);
        } else {
          onClose();
        }
      } else if ((e.key === 'Backspace' || e.key === 'Delete') && draft) {
        e.preventDefault();
        if (draft.kind === 'curve' && draft.nodes.length > 1) {
          setDraft({ kind: 'curve', nodes: draft.nodes.slice(0, -1) });
        } else {
          setDraft(null);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') shiftDownRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [draft, handleStamp, hasStampableDraft, onClose, open]);

  // Render live WYSIWYG preview onto full-stage transparent canvas
  useEffect(() => {
    if (!open) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(stageRect.width));
    const h = Math.max(1, Math.round(stageRect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!draft) return;

    const docW = canvasSize.width * viewport.scale;
    const docH = canvasSize.height * viewport.scale;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(viewport.x, viewport.y);
    if (viewport.rotation) {
      ctx.rotate(viewport.rotation);
    }
    if (mirrorView) {
      ctx.translate(docW, 0);
      ctx.scale(-1, 1);
    }
    ctx.beginPath();
    ctx.rect(0, 0, docW, docH);
    ctx.clip();

    ctx.scale(viewport.scale, viewport.scale);
    renderPrecisionGeometry(ctx, draft, style, canvasSize.width, canvasSize.height);
    ctx.restore();

    // Subtle vector guide overlay in screen space (gradient vector line, curve control hull, box outline)
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const toStage = (cx: number, cy: number) => {
      const c = toClientPoint(cx, cy);
      return { x: c.x - stageRect.left, y: c.y - stageRect.top };
    };

    if (draft.kind === 'gradient') {
      const p1 = toStage(draft.x1, draft.y1);
      const p2 = toStage(draft.x2, draft.y2);
      ctx.strokeStyle = 'rgba(20,20,24,0.78)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (draft.kind === 'polygon') {
      const pc = toStage(draft.cx, draft.cy);
      const pe = toStage(draft.edgeX, draft.edgeY);
      ctx.strokeStyle = 'rgba(232,93,63,0.75)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pc.x, pc.y);
      ctx.lineTo(pe.x, pe.y);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (draft.kind === 'curve' && draft.nodes.length >= 2) {
      ctx.strokeStyle = 'rgba(232,93,63,0.38)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      draft.nodes.forEach((node, idx) => {
        const sp = toStage(node.x, node.y);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      if (style.curveClosed && draft.nodes.length >= 3) {
        const first = toStage(draft.nodes[0].x, draft.nodes[0].y);
        ctx.lineTo(first.x, first.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }, [
    canvasSize.height,
    canvasSize.width,
    draft,
    mirrorView,
    open,
    stageRect.height,
    stageRect.left,
    stageRect.top,
    stageRect.width,
    style,
    toClientPoint,
    viewport.rotation,
    viewport.scale,
    viewport.x,
    viewport.y,
  ]);

  if (!open) return null;

  const shouldSnap = (e?: React.PointerEvent) =>
    style.angleSnap || Boolean(e?.shiftKey) || shiftDownRef.current;

  const shouldLockAspect = (e?: React.PointerEvent) =>
    style.lockAspect || Boolean(e?.shiftKey) || shiftDownRef.current;

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    if (styleSheetOpen) setStyleSheetOpen(false);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic/non-capturable pointer events
    }
    const pt = toCanvasPoint(e.clientX, e.clientY);

    if (mode === 'curve') {
      const nextNode: CurveAnchorNode = {
        id: `cn-${nodeSeqRef.current++}`,
        x: pt.x,
        y: pt.y,
        corner: false,
      };
      setDraft((prev) => {
        const existing = prev && prev.kind === 'curve' ? prev.nodes : [];
        return { kind: 'curve', nodes: [...existing, nextNode] };
      });
      dragRef.current = {
        type: 'curve-node',
        nodeId: nextNode.id,
        downClientX: e.clientX,
        downClientY: e.clientY,
        moved: true, // newly placed node won't immediately flip to corner on release
      };
      return;
    }

    dragRef.current = { type: 'new', start: pt };
    if (mode === 'line') {
      setDraft({ kind: 'line', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
    } else if (mode === 'rect') {
      setDraft({ kind: 'rect', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
    } else if (mode === 'ellipse') {
      setDraft({ kind: 'ellipse', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
    } else if (mode === 'polygon') {
      setDraft({ kind: 'polygon', cx: pt.x, cy: pt.y, edgeX: pt.x, edgeY: pt.y });
    } else if (mode === 'gradient') {
      setDraft({ kind: 'gradient', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const activeDrag = dragRef.current;
    if (!activeDrag) return;
    e.stopPropagation();
    const pt = toCanvasPoint(e.clientX, e.clientY);

    if (activeDrag.type === 'curve-node') {
      const dist = Math.hypot(e.clientX - activeDrag.downClientX, e.clientY - activeDrag.downClientY);
      if (dist > 4) {
        activeDrag.moved = true;
      }
      if (!activeDrag.moved) return;
      setDraft((prev) => {
        if (!prev || prev.kind !== 'curve') return prev;
        return {
          kind: 'curve',
          nodes: prev.nodes.map((n) => (n.id === activeDrag.nodeId ? { ...n, x: pt.x, y: pt.y } : n)),
        };
      });
      return;
    }

    if (activeDrag.type === 'new') {
      const { start } = activeDrag;
      if (mode === 'line' || mode === 'gradient') {
        const end = shouldSnap(e) ? snapPointToAngle(start.x, start.y, pt.x, pt.y, 15) : pt;
        setDraft({ kind: mode, x1: start.x, y1: start.y, x2: end.x, y2: end.y });
      } else if (mode === 'rect' || mode === 'ellipse') {
        const end = shouldLockAspect(e) ? constrainBoxAspect(start.x, start.y, pt.x, pt.y) : { x2: pt.x, y2: pt.y };
        setDraft({ kind: mode, x1: start.x, y1: start.y, x2: end.x2, y2: end.y2 });
      } else if (mode === 'polygon') {
        const end = shouldSnap(e) ? snapPointToAngle(start.x, start.y, pt.x, pt.y, 15) : pt;
        setDraft({ kind: 'polygon', cx: start.x, cy: start.y, edgeX: end.x, edgeY: end.y });
      }
      return;
    }

    if (activeDrag.type === 'line-p1') {
      setDraft((prev) => {
        if (!prev || prev.kind !== 'line') return prev;
        const nextP1 = shouldSnap(e) ? snapPointToAngle(prev.x2, prev.y2, pt.x, pt.y, 15) : pt;
        return { ...prev, x1: nextP1.x, y1: nextP1.y };
      });
    } else if (activeDrag.type === 'line-p2') {
      setDraft((prev) => {
        if (!prev || prev.kind !== 'line') return prev;
        const nextP2 = shouldSnap(e) ? snapPointToAngle(prev.x1, prev.y1, pt.x, pt.y, 15) : pt;
        return { ...prev, x2: nextP2.x, y2: nextP2.y };
      });
    } else if (activeDrag.type === 'line-move') {
      const dx = pt.x - activeDrag.start.x;
      const dy = pt.y - activeDrag.start.y;
      setDraft({
        kind: 'line',
        x1: activeDrag.orig.x1 + dx,
        y1: activeDrag.orig.y1 + dy,
        x2: activeDrag.orig.x2 + dx,
        y2: activeDrag.orig.y2 + dy,
      });
    } else if (activeDrag.type === 'box-p1') {
      setDraft((prev) => {
        if (!prev || (prev.kind !== 'rect' && prev.kind !== 'ellipse')) return prev;
        const nextP1 = shouldLockAspect(e)
          ? constrainBoxAspect(prev.x2, prev.y2, pt.x, pt.y)
          : { x2: pt.x, y2: pt.y };
        return { ...prev, x1: nextP1.x2, y1: nextP1.y2 };
      });
    } else if (activeDrag.type === 'box-p2') {
      setDraft((prev) => {
        if (!prev || (prev.kind !== 'rect' && prev.kind !== 'ellipse')) return prev;
        const nextP2 = shouldLockAspect(e)
          ? constrainBoxAspect(prev.x1, prev.y1, pt.x, pt.y)
          : { x2: pt.x, y2: pt.y };
        return { ...prev, x2: nextP2.x2, y2: nextP2.y2 };
      });
    } else if (activeDrag.type === 'box-move') {
      const dx = pt.x - activeDrag.start.x;
      const dy = pt.y - activeDrag.start.y;
      setDraft((prev) => {
        if (!prev || (prev.kind !== 'rect' && prev.kind !== 'ellipse')) return prev;
        return {
          ...prev,
          x1: activeDrag.orig.x1 + dx,
          y1: activeDrag.orig.y1 + dy,
          x2: activeDrag.orig.x2 + dx,
          y2: activeDrag.orig.y2 + dy,
        };
      });
    } else if (activeDrag.type === 'poly-center') {
      const dx = pt.x - activeDrag.start.x;
      const dy = pt.y - activeDrag.start.y;
      setDraft({
        kind: 'polygon',
        cx: activeDrag.orig.cx + dx,
        cy: activeDrag.orig.cy + dy,
        edgeX: activeDrag.orig.edgeX + dx,
        edgeY: activeDrag.orig.edgeY + dy,
      });
    } else if (activeDrag.type === 'poly-edge') {
      setDraft((prev) => {
        if (!prev || prev.kind !== 'polygon') return prev;
        const nextEdge = shouldSnap(e) ? snapPointToAngle(prev.cx, prev.cy, pt.x, pt.y, 15) : pt;
        return { ...prev, edgeX: nextEdge.x, edgeY: nextEdge.y };
      });
    } else if (activeDrag.type === 'grad-p1') {
      setDraft((prev) => {
        if (!prev || prev.kind !== 'gradient') return prev;
        const nextP1 = shouldSnap(e) ? snapPointToAngle(prev.x2, prev.y2, pt.x, pt.y, 15) : pt;
        return { ...prev, x1: nextP1.x, y1: nextP1.y };
      });
    } else if (activeDrag.type === 'grad-p2') {
      setDraft((prev) => {
        if (!prev || prev.kind !== 'gradient') return prev;
        const nextP2 = shouldSnap(e) ? snapPointToAngle(prev.x1, prev.y1, pt.x, pt.y, 15) : pt;
        return { ...prev, x2: nextP2.x, y2: nextP2.y };
      });
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const activeDrag = dragRef.current;
    if (!activeDrag) return;
    e.stopPropagation();
    if (activeDrag.type === 'curve-node' && !activeDrag.moved) {
      // Tap on existing curve anchor toggles Smooth <-> Sharp Corner
      setDraft((prev) => {
        if (!prev || prev.kind !== 'curve') return prev;
        return {
          kind: 'curve',
          nodes: prev.nodes.map((n) =>
            n.id === activeDrag.nodeId ? { ...n, corner: !n.corner } : n
          ),
        };
      });
    }
    dragRef.current = null;
  };

  const beginHandleDrag = (e: React.PointerEvent, target: DragTarget) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = target;
  };

  const handleSwitchMode = (nextMode: PrecisionToolMode) => {
    setMode(nextMode);
    setDraft(null);
    if (nextMode === 'rect' || nextMode === 'ellipse' || nextMode === 'polygon') {
      // Ensure at least stroke or fill is visible
      setStyle((prev) =>
        !prev.strokeEnabled && !prev.fillEnabled ? { ...prev, strokeEnabled: true } : prev
      );
    }
  };

  // Warm, friendly status hint (concise on phones)
  let readoutText = '';
  if (!draft) {
    readoutText =
      mode === 'curve'
        ? 'Tap points to curve'
        : mode === 'gradient'
        ? 'Drag to blend'
        : `Drag to draw ${getPrecisionToolLabel(mode).toLowerCase()}`;
  } else if (draft.kind === 'line') {
    const len = Math.round(Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1));
    const deg = Math.round((Math.atan2(draft.y2 - draft.y1, draft.x2 - draft.x1) * 180) / Math.PI);
    readoutText = `${len}px · ${deg}°`;
  } else if (draft.kind === 'curve') {
    readoutText = `${draft.nodes.length} ${draft.nodes.length === 1 ? 'point' : 'points'}`;
  } else if (draft.kind === 'rect' || draft.kind === 'ellipse') {
    const w = Math.round(Math.abs(draft.x2 - draft.x1));
    const h = Math.round(Math.abs(draft.y2 - draft.y1));
    readoutText = `${w} × ${h}`;
  } else if (draft.kind === 'polygon') {
    readoutText = `${style.polygonSides} ${style.starMode ? 'points' : 'sides'}`;
  } else if (draft.kind === 'gradient') {
    readoutText = `${style.gradientType === 'radial' ? 'Radial' : 'Linear'} blend`;
  }

  // Render draggable handle nodes in viewport client coordinates
  const renderHandles = () => {
    if (!draft) return null;

    if (draft.kind === 'line') {
      const p1 = toClientPoint(draft.x1, draft.y1);
      const p2 = toClientPoint(draft.x2, draft.y2);
      const mid = toClientPoint((draft.x1 + draft.x2) * 0.5, (draft.y1 + draft.y2) * 0.5);
      return (
        <>
          <button
            type="button"
            aria-label="Drag line start point"
            onPointerDown={(e) => beginHandleDrag(e, { type: 'line-p1' })}
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-8 h-8 -ml-4 -mt-4 rounded-full flex items-center justify-center cursor-move touch-none"
            style={{ left: p1.x, top: p1.y }}
          >
            <span className="w-4 h-4 rounded-full bg-white border-2 border-[#E85D3F] shadow-md" />
          </button>
          <button
            type="button"
            aria-label="Drag line midpoint to move"
            onPointerDown={(e) =>
              beginHandleDrag(e, {
                type: 'line-move',
                start: toCanvasPoint(e.clientX, e.clientY),
                orig: { x1: draft.x1, y1: draft.y1, x2: draft.x2, y2: draft.y2 },
              })
            }
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-8 h-8 -ml-4 -mt-4 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
            style={{ left: mid.x, top: mid.y }}
          >
            <span className="w-5 h-5 rounded-full bg-[#1C1C21]/90 border border-white/60 text-white flex items-center justify-center shadow">
              <Move className="w-2.5 h-2.5" />
            </span>
          </button>
          <button
            type="button"
            aria-label="Drag line end point"
            onPointerDown={(e) => beginHandleDrag(e, { type: 'line-p2' })}
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-8 h-8 -ml-4 -mt-4 rounded-full flex items-center justify-center cursor-move touch-none"
            style={{ left: p2.x, top: p2.y }}
          >
            <span className="w-4 h-4 rounded-full bg-[#E85D3F] border-2 border-white shadow-md" />
          </button>
        </>
      );
    }

    if (draft.kind === 'curve') {
      return draft.nodes.map((node, idx) => {
        const pt = toClientPoint(node.x, node.y);
        return (
          <button
            key={node.id}
            type="button"
            aria-label={`Curve anchor ${idx + 1} (${node.corner ? 'sharp corner' : 'smooth'})`}
            title="Drag to reshape · Tap to toggle Smooth / Corner"
            onPointerDown={(e) =>
              beginHandleDrag(e, {
                type: 'curve-node',
                nodeId: node.id,
                downClientX: e.clientX,
                downClientY: e.clientY,
                moved: false,
              })
            }
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-9 h-9 -ml-[18px] -mt-[18px] rounded-full flex items-center justify-center cursor-move touch-none"
            style={{ left: pt.x, top: pt.y }}
          >
            <span
              className={`w-4 h-4 border-2 shadow-md transition-transform ${
                node.corner
                  ? 'rotate-45 rounded-[3px] bg-amber-300 border-[#18181D]'
                  : idx === 0
                  ? 'rounded-full bg-[#E85D3F] border-white'
                  : 'rounded-full bg-white border-[#E85D3F]'
              }`}
            />
          </button>
        );
      });
    }

    if (draft.kind === 'rect' || draft.kind === 'ellipse') {
      const p1 = toClientPoint(draft.x1, draft.y1);
      const p2 = toClientPoint(draft.x2, draft.y2);
      const mid = toClientPoint((draft.x1 + draft.x2) * 0.5, (draft.y1 + draft.y2) * 0.5);
      return (
        <>
          <button
            type="button"
            aria-label="Drag top-left corner"
            onPointerDown={(e) => beginHandleDrag(e, { type: 'box-p1' })}
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-8 h-8 -ml-4 -mt-4 rounded-full flex items-center justify-center cursor-nwse-resize touch-none"
            style={{ left: p1.x, top: p1.y }}
          >
            <span className="w-4 h-4 rounded-[4px] bg-white border-2 border-[#E85D3F] shadow-md" />
          </button>
          <button
            type="button"
            aria-label="Drag center to move shape"
            onPointerDown={(e) =>
              beginHandleDrag(e, {
                type: 'box-move',
                start: toCanvasPoint(e.clientX, e.clientY),
                orig: { x1: draft.x1, y1: draft.y1, x2: draft.x2, y2: draft.y2 },
              })
            }
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-8 h-8 -ml-4 -mt-4 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
            style={{ left: mid.x, top: mid.y }}
          >
            <span className="w-5 h-5 rounded-full bg-[#1C1C21]/90 border border-white/60 text-white flex items-center justify-center shadow">
              <Move className="w-2.5 h-2.5" />
            </span>
          </button>
          <button
            type="button"
            aria-label="Drag bottom-right corner"
            onPointerDown={(e) => beginHandleDrag(e, { type: 'box-p2' })}
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-8 h-8 -ml-4 -mt-4 rounded-full flex items-center justify-center cursor-nwse-resize touch-none"
            style={{ left: p2.x, top: p2.y }}
          >
            <span className="w-4 h-4 rounded-[4px] bg-[#E85D3F] border-2 border-white shadow-md" />
          </button>
        </>
      );
    }

    if (draft.kind === 'polygon') {
      const pc = toClientPoint(draft.cx, draft.cy);
      const pe = toClientPoint(draft.edgeX, draft.edgeY);
      return (
        <>
          <button
            type="button"
            aria-label="Move polygon center"
            onPointerDown={(e) =>
              beginHandleDrag(e, {
                type: 'poly-center',
                start: toCanvasPoint(e.clientX, e.clientY),
                orig: { cx: draft.cx, cy: draft.cy, edgeX: draft.edgeX, edgeY: draft.edgeY },
              })
            }
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-8 h-8 -ml-4 -mt-4 rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing touch-none"
            style={{ left: pc.x, top: pc.y }}
          >
            <span className="w-5 h-5 rounded-full bg-[#1C1C21]/90 border border-white/60 text-white flex items-center justify-center shadow">
              <Move className="w-2.5 h-2.5" />
            </span>
          </button>
          <button
            type="button"
            aria-label="Resize and rotate polygon"
            onPointerDown={(e) => beginHandleDrag(e, { type: 'poly-edge' })}
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-8 h-8 -ml-4 -mt-4 rounded-full flex items-center justify-center cursor-move touch-none"
            style={{ left: pe.x, top: pe.y }}
          >
            <span className="w-4 h-4 rounded-full bg-[#E85D3F] border-2 border-white shadow-md" />
          </button>
        </>
      );
    }

    if (draft.kind === 'gradient') {
      const p1 = toClientPoint(draft.x1, draft.y1);
      const p2 = toClientPoint(draft.x2, draft.y2);
      return (
        <>
          <button
            type="button"
            aria-label="Drag gradient start stop"
            onPointerDown={(e) => beginHandleDrag(e, { type: 'grad-p1' })}
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-9 h-9 -ml-[18px] -mt-[18px] rounded-full flex items-center justify-center cursor-move touch-none"
            style={{ left: p1.x, top: p1.y }}
          >
            <span
              className="w-5 h-5 rounded-full border-2 border-white shadow-lg"
              style={{ backgroundColor: style.strokeColor }}
            />
          </button>
          <button
            type="button"
            aria-label="Drag gradient end stop"
            onPointerDown={(e) => beginHandleDrag(e, { type: 'grad-p2' })}
            onPointerMove={handleStagePointerMove as unknown as React.PointerEventHandler<HTMLButtonElement>}
            onPointerUp={handleStagePointerUp as unknown as React.PointerEventHandler<HTMLButtonElement>}
            className="fixed z-40 w-9 h-9 -ml-[18px] -mt-[18px] rounded-full flex items-center justify-center cursor-move touch-none"
            style={{ left: p2.x, top: p2.y }}
          >
            <span
              className="w-5 h-5 rounded-full border-2 border-white shadow-lg"
              style={{
                background: style.gradientFadeTransparent
                  ? 'repeating-conic-gradient(#555 0% 25%, #999 0% 50%) 50% / 8px 8px'
                  : style.gradientEndColor,
              }}
            />
          </button>
        </>
      );
    }

    return null;
  };

  return (
    <>
      {/* Full-Stage Interactive Drawing Surface + Live WYSIWYG Preview Canvas */}
      <div
        className="fixed z-30 touch-none cursor-crosshair select-none"
        style={{
          left: stageRect.left,
          top: stageRect.top,
          width: stageRect.width,
          height: stageRect.height,
        }}
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
      >
        <canvas
          ref={previewCanvasRef}
          className="w-full h-full pointer-events-none block"
        />
      </div>

      {/* Interactive Anchor & Vertex Handles */}
      {renderHandles()}

      {/* Top Compact Floating Pill: Undo, Friendly Hint, Stamp & Close */}
      <div
        data-studio-toolbar=""
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          left: `calc(50% + ${(insetLeft - insetRight) / 2}px)`,
          maxWidth: `calc(100vw - ${insetLeft + insetRight + 16}px)`,
        }}
        className={`fixed top-[max(10px,env(safe-area-inset-top))] -translate-x-1/2 z-40 flex items-center gap-1 px-1.5 py-1 rounded-full bg-white/95 backdrop-blur-2xl border border-black/12 shadow-2xl ${fadeClassName}`}
      >
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo last stamped shape"
          aria-label="Undo"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-black/[0.06] text-[#141418] disabled:opacity-30 flex items-center justify-center transition active:scale-95 shrink-0"
        >
          <Undo2 className="w-4 h-4" />
        </button>

        <span className="min-w-0 flex-1 px-1.5 text-[11px] sm:text-xs font-medium text-[#141418] truncate max-w-[115px] sm:max-w-[230px]">
          {readoutText}
        </span>

        {draft && draft.kind === 'curve' && draft.nodes.length > 0 && (
          <button
            type="button"
            onClick={() =>
              setDraft((prev) =>
                prev && prev.kind === 'curve' && prev.nodes.length > 1
                  ? { kind: 'curve', nodes: prev.nodes.slice(0, -1) }
                  : null
              )
            }
            title="Remove last curve point"
            aria-label="Remove last curve point"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#141418] flex items-center justify-center transition shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}

        {draft && (
          <button
            type="button"
            onClick={() => setDraft(null)}
            title="Clear draft"
            aria-label="Clear draft"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          disabled={!hasStampableDraft}
          onClick={handleStamp}
          className="h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-full bg-[#E85D3F] hover:bg-[#d85033] disabled:opacity-35 text-white text-xs font-semibold flex items-center gap-1 transition active:scale-95 whitespace-nowrap shrink-0"
        >
          <Check className="w-4 h-4" />
          <span>Stamp</span>
        </button>

        <button
          type="button"
          onClick={onClose}
          title="Done"
          aria-label="Exit shape tools"
          className="w-9 h-9 sm:w-10 sm:h-10 rounded-full hover:bg-black/[0.06] text-[#52525E] hover:text-[#141418] flex items-center justify-center transition shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Lightweight Art-First Shape Capsule + Expandable Style Sheet */}
      <div
        data-studio-toolbar=""
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          left: `calc(50% + ${(insetLeft - insetRight) / 2}px)`,
          maxWidth: `calc(100vw - ${insetLeft + insetRight + 16}px)`,
        }}
        {...fadeProps}
        className={`fixed bottom-[max(10px,env(safe-area-inset-bottom,0px))] -translate-x-1/2 z-40 w-[min(calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)),436px)] flex flex-col gap-2 ${fadeClassName}`}
      >
        {/* Expandable Style Sheet (keeps main dock light & joyful, all pro options 1 tap away) */}
        {styleSheetOpen && (
          <div className="rounded-3xl bg-white/96 backdrop-blur-2xl border border-black/12 shadow-2xl p-3 space-y-2.5 text-xs text-[#141418] max-h-[34dvh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#141418]">
                {getPrecisionToolLabel(mode)} Style
              </span>
              <button
                type="button"
                onClick={() => setStyleSheetOpen(false)}
                aria-label="Close style options"
                className="w-7 h-7 rounded-full bg-black/[0.06] hover:bg-black/[0.12] text-[#52525E] flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {mode !== 'gradient' && (
              <>
                <label className="flex items-center gap-2.5">
                  <span className="text-[#52525E] w-14">Width</span>
                  <input
                    type="range"
                    min={1}
                    max={80}
                    value={style.strokeWidth}
                    onChange={(e) => setStyle((p) => ({ ...p, strokeWidth: Number(e.target.value) }))}
                    aria-label="Stroke width"
                    className="flex-1 studio-slider h-6"
                  />
                  <span className="font-mono tabular-nums w-9 text-right">{style.strokeWidth}px</span>
                </label>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#52525E]">Line</span>
                  <div className="flex items-center gap-1 bg-[#EEF0F4] rounded-full p-0.5">
                    {DASH_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStyle((p) => ({ ...p, dashStyle: opt.id }))}
                        className={`h-8 px-3 rounded-full text-[11px] font-semibold transition ${
                          style.dashStyle === opt.id
                            ? 'bg-[#E85D3F] text-white'
                            : 'text-[#52525E] hover:text-[#141418]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            <label className="flex items-center gap-2.5">
              <span className="text-[#52525E] w-14">Opacity</span>
              <input
                type="range"
                min={5}
                max={100}
                value={Math.round(style.opacity * 100)}
                onChange={(e) => setStyle((p) => ({ ...p, opacity: Number(e.target.value) / 100 }))}
                aria-label="Opacity"
                className="flex-1 studio-slider h-6"
              />
              <span className="font-mono tabular-nums w-9 text-right">
                {Math.round(style.opacity * 100)}%
              </span>
            </label>

            {/* Contextual Fine Controls */}
            {mode === 'line' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStyle((p) => ({ ...p, angleSnap: !p.angleSnap }))}
                  aria-pressed={style.angleSnap}
                  className={`h-9 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1 transition ${
                    style.angleSnap
                      ? 'bg-[#E85D3F] text-white'
                      : 'bg-black/[0.06] text-[#52525E]'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>15° Snap</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStyle((p) => ({ ...p, startArrow: !p.startArrow }))}
                  aria-pressed={style.startArrow}
                  className={`h-9 px-3 rounded-full text-[11px] font-semibold transition ${
                    style.startArrow
                      ? 'bg-[#E85D3F] text-white'
                      : 'bg-black/[0.06] text-[#52525E]'
                  }`}
                >
                  ← Start Arrow
                </button>
                <button
                  type="button"
                  onClick={() => setStyle((p) => ({ ...p, endArrow: !p.endArrow }))}
                  aria-pressed={style.endArrow}
                  className={`h-9 px-3 rounded-full text-[11px] font-semibold transition ${
                    style.endArrow
                      ? 'bg-[#E85D3F] text-white'
                      : 'bg-black/[0.06] text-[#52525E]'
                  }`}
                >
                  End Arrow →
                </button>
              </div>
            )}

            {mode === 'rect' && (
              <div className="space-y-2">
                <label className="flex items-center gap-2.5">
                  <span className="text-[#52525E] w-14">Corners</span>
                  <input
                    type="range"
                    min={0}
                    max={180}
                    value={style.cornerRadius}
                    onChange={(e) => setStyle((p) => ({ ...p, cornerRadius: Number(e.target.value) }))}
                    aria-label="Corner radius"
                    className="flex-1 studio-slider h-6"
                  />
                  <span className="font-mono tabular-nums w-9 text-right">{style.cornerRadius}</span>
                </label>
                <button
                  type="button"
                  onClick={() => setStyle((p) => ({ ...p, lockAspect: !p.lockAspect }))}
                  aria-pressed={style.lockAspect}
                  className={`h-9 px-3 rounded-full text-[11px] font-semibold transition ${
                    style.lockAspect
                      ? 'bg-[#E85D3F] text-white'
                      : 'bg-black/[0.06] text-[#52525E]'
                  }`}
                >
                  Perfect Square (1:1)
                </button>
              </div>
            )}

            {mode === 'ellipse' && (
              <button
                type="button"
                onClick={() => setStyle((p) => ({ ...p, lockAspect: !p.lockAspect }))}
                aria-pressed={style.lockAspect}
                className={`h-9 px-3 rounded-full text-[11px] font-semibold transition ${
                  style.lockAspect
                    ? 'bg-[#E85D3F] text-white'
                    : 'bg-black/[0.06] text-[#52525E]'
                }`}
              >
                Perfect Circle (1:1)
              </button>
            )}

            {mode === 'polygon' && (
              <div className="space-y-2">
                <label className="flex items-center gap-2.5">
                  <span className="text-[#52525E] w-14">Points</span>
                  <input
                    type="range"
                    min={3}
                    max={12}
                    value={style.polygonSides}
                    onChange={(e) => setStyle((p) => ({ ...p, polygonSides: Number(e.target.value) }))}
                    aria-label="Polygon sides"
                    className="flex-1 studio-slider h-6"
                  />
                  <span className="font-mono tabular-nums w-9 text-right">{style.polygonSides}</span>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setStyle((p) => ({ ...p, starMode: !p.starMode }))}
                    aria-pressed={style.starMode}
                    className={`h-9 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1 transition ${
                      style.starMode
                        ? 'bg-[#E85D3F] text-white'
                        : 'bg-black/[0.06] text-[#52525E]'
                    }`}
                  >
                    <Star className="w-3.5 h-3.5" />
                    <span>Star Shape</span>
                  </button>
                  {style.starMode && (
                    <label className="flex items-center gap-2 flex-1">
                      <span className="text-[#52525E]">Depth</span>
                      <input
                        type="range"
                        min={20}
                        max={80}
                        value={Math.round(style.starInnerRatio * 100)}
                        onChange={(e) =>
                          setStyle((p) => ({ ...p, starInnerRatio: Number(e.target.value) / 100 }))
                        }
                        aria-label="Star inner depth"
                        className="flex-1 studio-slider h-6"
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {mode === 'gradient' && (
              <button
                type="button"
                onClick={() => setStyle((p) => ({ ...p, angleSnap: !p.angleSnap }))}
                aria-pressed={style.angleSnap}
                className={`h-9 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1 transition ${
                  style.angleSnap
                    ? 'bg-[#E85D3F] text-white'
                    : 'bg-black/[0.06] text-[#52525E]'
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>15° Angle Snap</span>
              </button>
            )}

            {/* Stroke / Layer footer toggles */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/10">
              {mode !== 'line' && mode !== 'gradient' ? (
                <button
                  type="button"
                  onClick={() =>
                    setStyle((p) => ({
                      ...p,
                      strokeEnabled: !p.strokeEnabled,
                      fillEnabled: !p.strokeEnabled ? p.fillEnabled : true,
                    }))
                  }
                  className={`h-9 px-3 rounded-full text-[11px] font-semibold transition ${
                    style.strokeEnabled
                      ? 'bg-[#141418] text-white'
                      : 'bg-black/[0.06] text-[#646472]'
                  }`}
                >
                  {style.strokeEnabled ? 'Outline On' : 'Outline Off'}
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setStyle((p) => ({ ...p, createNewLayer: !p.createNewLayer }))}
                aria-pressed={style.createNewLayer}
                className={`h-9 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1.5 transition ${
                  style.createNewLayer
                    ? 'bg-[#E85D3F]/14 text-[#C84023] border border-[#E85D3F]/50'
                    : 'bg-black/[0.06] text-[#52525E]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{style.createNewLayer ? 'New Layer' : 'Active Layer'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Main Compact Rounded-3xl Art Capsule */}
        <div className="rounded-3xl bg-white/96 backdrop-blur-2xl border border-black/12 shadow-2xl p-2 flex flex-col gap-2">
          {/* Row 1: 6 Tactile Tool Pills */}
          <div className="grid grid-cols-6 gap-1">
            {TOOL_TABS.map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSwitchMode(tab.id)}
                  className={`min-h-[44px] px-1 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
                    active
                      ? 'bg-[#E85D3F] text-white shadow-sm'
                      : 'bg-[#F3F4F6] text-[#3C3C46] hover:text-[#141418] hover:bg-black/[0.08]'
                  }`}
                >
                  {tab.icon}
                  <span className="text-[10px] font-semibold leading-none truncate max-w-full">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Row 2: Visual Swatches, Quick Marker Dots & Style Sheet Button */}
          <div className="flex items-center justify-between gap-1.5 px-0.5">
            {mode !== 'gradient' ? (
              <div className="flex-1 flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
                {/* Stroke Color Swatch */}
                <label
                  title="Line color"
                  className="w-9 h-9 rounded-full border-2 border-black/20 overflow-hidden cursor-pointer shrink-0 shadow"
                >
                  <input
                    type="color"
                    value={style.strokeColor}
                    onChange={(e) => setStyle((p) => ({ ...p, strokeColor: e.target.value }))}
                    aria-label="Stroke color"
                    className="w-11 h-11 -m-1 cursor-pointer bg-transparent border-0"
                  />
                </label>

                {/* Quick Visual Thickness Dots */}
                <div className="flex items-center gap-0.5 sm:gap-1 bg-[#EEF0F4] rounded-full p-1 shrink-0">
                  {THICKNESS_DOTS.map((preset) => {
                    const isClose = Math.abs(style.strokeWidth - preset.px) <= 4;
                    return (
                      <button
                        key={preset.px}
                        type="button"
                        onClick={() => setStyle((p) => ({ ...p, strokeWidth: preset.px }))}
                        aria-label={`${preset.label} thickness (${preset.px}px)`}
                        title={`${preset.label} (${preset.px}px)`}
                        className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center transition ${
                          isClose ? 'bg-[#E85D3F]/20 ring-1 ring-[#E85D3F]' : 'hover:bg-black/[0.08]'
                        }`}
                      >
                        <span
                          className="rounded-full bg-[#141418]"
                          style={{ width: preset.dot, height: preset.dot }}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* 1-Tap Fill Swatch (for Shapes & Curve) */}
                {mode !== 'line' && (
                  <div className="flex items-center gap-1 bg-[#EEF0F4] rounded-full p-1 pr-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setStyle((p) => ({
                          ...p,
                          fillEnabled: !p.fillEnabled,
                          curveClosed: mode === 'curve' && !p.fillEnabled ? true : p.curveClosed,
                        }))
                      }
                      className={`h-7 px-2.5 rounded-full text-[11px] font-semibold transition ${
                        style.fillEnabled ? 'bg-[#E85D3F] text-white' : 'text-[#52525E]'
                      }`}
                    >
                      Fill
                    </button>
                    {style.fillEnabled && (
                      <label className="w-6 h-6 rounded-full border border-black/25 overflow-hidden cursor-pointer shrink-0">
                        <input
                          type="color"
                          value={style.fillColor}
                          onChange={(e) => setStyle((p) => ({ ...p, fillColor: e.target.value }))}
                          aria-label="Fill color"
                          className="w-8 h-8 -m-1 cursor-pointer bg-transparent border-0"
                        />
                      </label>
                    )}
                  </div>
                )}

                {/* 1-Tap Arrow Toggle (for Line) */}
                {mode === 'line' && (
                  <button
                    type="button"
                    onClick={() => setStyle((p) => ({ ...p, endArrow: !p.endArrow }))}
                    aria-pressed={style.endArrow}
                    className={`h-9 px-2.5 rounded-full text-[11px] font-semibold transition shrink-0 ${
                      style.endArrow
                        ? 'bg-[#E85D3F]/14 text-[#C84023] border border-[#E85D3F]/50'
                        : 'bg-[#F3F4F6] text-[#3C3C46]'
                    }`}
                  >
                    Arrow →
                  </button>
                )}

                {/* 1-Tap Close Loop (for Curve) */}
                {mode === 'curve' && (
                  <button
                    type="button"
                    onClick={() => setStyle((p) => ({ ...p, curveClosed: !p.curveClosed }))}
                    aria-pressed={style.curveClosed}
                    className={`h-9 px-2.5 rounded-full text-[11px] font-semibold transition shrink-0 ${
                      style.curveClosed
                        ? 'bg-[#E85D3F]/14 text-[#C84023] border border-[#E85D3F]/50'
                        : 'bg-[#F3F4F6] text-[#3C3C46]'
                    }`}
                  >
                    {style.curveClosed ? 'Loop' : 'Open'}
                  </button>
                )}
              </div>
            ) : (
              /* Playful Gradient Controls */
              <div className="flex-1 flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
                <div className="flex items-center bg-[#EEF0F4] rounded-full p-0.5 shrink-0">
                  {(['linear', 'radial'] as const).map((gType) => (
                    <button
                      key={gType}
                      type="button"
                      onClick={() => setStyle((p) => ({ ...p, gradientType: gType }))}
                      className={`h-8 px-2.5 rounded-full text-[11px] font-semibold capitalize transition ${
                        style.gradientType === gType
                          ? 'bg-[#E85D3F] text-white'
                          : 'text-[#52525E]'
                      }`}
                    >
                      {gType}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1 bg-[#EEF0F4] rounded-full p-1 shrink-0">
                  <label className="w-7 h-7 rounded-full border-2 border-black/20 overflow-hidden cursor-pointer shrink-0">
                    <input
                      type="color"
                      value={style.strokeColor}
                      onChange={(e) => setStyle((p) => ({ ...p, strokeColor: e.target.value }))}
                      aria-label="Gradient start color"
                      className="w-9 h-9 -m-1 cursor-pointer bg-transparent border-0"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setStyle((p) => ({
                        ...p,
                        strokeColor: p.gradientEndColor,
                        gradientEndColor: p.strokeColor,
                      }))
                    }
                    title="Swap colors"
                    aria-label="Swap gradient colors"
                    className="w-7 h-7 rounded-full hover:bg-black/[0.08] text-[#3C3C46] flex items-center justify-center"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  </button>
                  <label
                    className={`w-7 h-7 rounded-full border-2 border-black/20 overflow-hidden cursor-pointer shrink-0 ${
                      style.gradientFadeTransparent ? 'opacity-35 pointer-events-none' : ''
                    }`}
                  >
                    <input
                      type="color"
                      value={style.gradientEndColor}
                      onChange={(e) => setStyle((p) => ({ ...p, gradientEndColor: e.target.value }))}
                      aria-label="Gradient end color"
                      className="w-9 h-9 -m-1 cursor-pointer bg-transparent border-0"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setStyle((p) => ({ ...p, gradientFadeTransparent: !p.gradientFadeTransparent }))
                  }
                  aria-pressed={style.gradientFadeTransparent}
                  className={`h-8 px-2.5 rounded-full text-[11px] font-semibold transition shrink-0 ${
                    style.gradientFadeTransparent
                      ? 'bg-[#E85D3F]/14 text-[#C84023] border border-[#E85D3F]/50'
                      : 'bg-[#F3F4F6] text-[#3C3C46]'
                  }`}
                >
                  Fade
                </button>
              </div>
            )}

            {/* Expandable Style Sheet Trigger */}
            <button
              type="button"
              onClick={() => setStyleSheetOpen((v) => !v)}
              aria-expanded={styleSheetOpen}
              className={`h-9 px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 transition shrink-0 ${
                styleSheetOpen
                  ? 'bg-[#E85D3F] text-white'
                  : 'bg-[#F3F4F6] hover:bg-black/[0.08] text-[#141418]'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Style</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
