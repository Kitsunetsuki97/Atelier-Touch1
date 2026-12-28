import {
  CanvasBgMode,
  DirtyRect,
  LayerMeta,
  PaperTextureMode,
  ViewportTransform,
} from '../types/studio';
import { hexToRgb } from './color';
import { subscribePaperHeightmapLoaded } from '../assets/textures/paperManifest';
import {
  PAPER_DOCUMENT_REPEAT_PX,
  getPaperTextureTiles,
  isDarkPaperHex,
} from './paperTexture';

/**
 * WebGL2 (#version 300 es) Sparse 256×256 Tiled Canvas, Paper Tooth & Pigment Compositor
 *
 * Architecture:
 *  - Every artwork layer is partitioned into sparse 256×256 GPU textures.
 *  - Only tiles containing visible pixels (alpha > 0) allocate VRAM; erased or blank
 *    tiles are pooled/freed to stay lean on mobile/tablet GPUs.
 *  - Dirty-tile invalidation uploads ONLY touched 256×256 tiles via texSubImage2D/texImage2D
 *    and culls offscreen tiles against the viewport AABB.
 *  - Live stroke overlay is tiled incrementally inside the active stroke dirty rect.
 *  - GLSL ES 3.00 shaders support full pan/zoom/rotation/Mirror View, Kubelka-Munk spectral
 *    pigment glazing, and dual-pass Watercolor Paper Grain (Multiply + Color Burn + Soft Light)
 *    completely on GPU at 60–120fps with zero CPU pixel readbacks.
 */

export const GPU_TILE_SIZE = 256;
const LIVE_LAYER_ID = '__live_stroke__';
const MAX_POOLED_256_TEXTURES = 64;

interface GpuTile {
  tx: number;
  ty: number;
  x: number;
  y: number;
  w: number;
  h: number;
  texture: WebGLTexture;
  magFilter: number;
}

interface GpuLayerEntry {
  tiles: Map<string, GpuTile>;
  dirtyTiles: Set<string>;
  fullDirty: boolean;
}

interface GpuPaperPair {
  baseTex: WebGLTexture;
  reliefTex: WebGLTexture;
}

export interface WebGLRenderFrameOptions {
  layers: LayerMeta[];
  layerCanvases: Map<string, HTMLCanvasElement>;
  activeLayerId: string;
  liveStrokeCanvas: HTMLCanvasElement | null;
  liveStrokeOpacity: number;
  liveStrokeDirtyRect: DirtyRect | null;
  liveStrokeTileMask?: Uint8Array | null;
  liveStrokeTileCols?: number;
  liveStrokeTileRows?: number;
  liveStrokeIsEraser: boolean;
  liveStrokeAlphaLock?: boolean;
  liveStrokePigmentGlaze: boolean;
  canvasWidth: number;
  canvasHeight: number;
  viewport: ViewportTransform;
  dpr: number;
  cssWidth: number;
  cssHeight: number;
  background: CanvasBgMode;
  paperTexture?: PaperTextureMode;
  paperTextureStrength?: number;
  paperReliefEnabled?: boolean;
  paperReliefIntensity?: number;
  mirrorView: boolean;
  borderColor?: [number, number, number, number];
}

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

uniform vec2 uViewportCss;
uniform vec2 uDocSize;
uniform vec2 uPan;
uniform float uScale;
uniform float uRotation;
uniform float uMirror;
uniform vec4 uRect; // x, y, w, h in document pixel space

out vec2 vUv;
out vec2 vDocPos;

void main() {
  vec2 docPos = uRect.xy + aPos * uRect.zw;
  vDocPos = docPos;
  vUv = aUv;

  // Apply Mirror View around document width in scaled CSS space
  vec2 scaled = docPos * uScale;
  if (uMirror > 0.5) {
    scaled.x = uDocSize.x * uScale - scaled.x;
  }

  float c = cos(uRotation);
  float s = sin(uRotation);
  vec2 rotated = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);
  vec2 screenCss = rotated + uPan;

  vec2 ndc = (screenCss / uViewportCss) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const PAPER_GLSL_HELPERS = `
vec3 blendSoftLight(vec3 Cb, vec3 Cs) {
  vec3 lo = Cb - (1.0 - 2.0 * Cs) * Cb * (1.0 - Cb);
  vec3 D = mix(
    sqrt(max(Cb, vec3(0.0))),
    ((16.0 * Cb - 12.0) * Cb + 4.0) * Cb,
    step(Cb, vec3(0.25))
  );
  vec3 hi = Cb + (2.0 * Cs - 1.0) * (D - Cb);
  return mix(hi, lo, step(Cs, vec3(0.5)));
}

vec3 blendColorBurn(vec3 Cb, vec3 Cs) {
  return vec3(1.0) - min(vec3(1.0), (vec3(1.0) - Cb) / max(Cs, vec3(0.004)));
}
`;

const BACKDROP_FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vDocPos;

uniform vec4 uBgColor;
uniform float uIsTransparent;
uniform float uScale;
uniform float uHasPaperBase;
uniform float uPaperBaseAlpha;
uniform float uIsDarkBg;
uniform sampler2D uPaperBaseTex;

${PAPER_GLSL_HELPERS}

out vec4 outColor;

void main() {
  if (uIsTransparent > 0.5) {
    vec2 cell = floor((vDocPos * uScale) / 12.0);
    float checker = mod(cell.x + cell.y, 2.0);
    vec3 c1 = vec3(0.9529, 0.9569, 0.9647); // #F3F4F6
    vec3 c2 = vec3(0.8980, 0.9059, 0.9216); // #E5E7EB
    outColor = vec4(mix(c1, c2, checker), 1.0);
  } else if (uHasPaperBase > 0.5) {
    const float repeatDoc = ${PAPER_DOCUMENT_REPEAT_PX.toFixed(1)};
    vec3 texRgb = texture(uPaperBaseTex, vDocPos / repeatDoc).rgb;
    vec3 base = uBgColor.rgb;
    vec3 blended = uIsDarkBg > 0.5 ? blendSoftLight(base, texRgb) : (base * texRgb);
    outColor = vec4(mix(base, blended, uPaperBaseAlpha), 1.0);
  } else {
    outColor = uBgColor;
  }
}
`;

const TILE_FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vDocPos;

uniform sampler2D uTileTex;
uniform sampler2D uLiveTex;
uniform float uOpacity;
uniform float uHasLiveMask;
uniform float uLiveMode; // 0=none, 1=eraser(destination-out), 2=alphaLock(source-atop)
uniform float uLiveOpacity;

out vec4 outColor;

void main() {
  vec4 tex = texture(uTileTex, vUv);
  if (uHasLiveMask > 0.5) {
    vec4 live = texture(uLiveTex, vUv) * uLiveOpacity;
    if (uLiveMode < 1.5) {
      // Live Eraser (destination-out) directly on GPU
      tex *= (1.0 - clamp(live.a, 0.0, 1.0));
    } else {
      // Live Alpha Lock (source-atop) directly on GPU (premultiplied)
      tex = vec4(live.rgb * tex.a + tex.rgb * (1.0 - clamp(live.a, 0.0, 1.0)), tex.a);
    }
  }
  if (tex.a * uOpacity <= 0.001) {
    discard;
  }
  // Uploaded tile textures use UNPACK_PREMULTIPLY_ALPHA_WEBGL so linear filtering stays halo-free
  // and live/committed strokes composite identically with zero color pop on lift.
  outColor = tex * uOpacity;
}
`;

const BLEND_FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vFboUv;

uniform sampler2D uBackdropTex;
uniform sampler2D uSourceTex;
uniform int uBlendMode;
uniform float uSourceOpacity;

${PAPER_GLSL_HELPERS}

vec3 blendHardLight(vec3 Cb, vec3 Cs) {
  return mix(
    2.0 * Cb * Cs,
    vec3(1.0) - 2.0 * (vec3(1.0) - Cb) * (vec3(1.0) - Cs),
    step(vec3(0.5), Cs)
  );
}

vec3 blendColorDodge(vec3 Cb, vec3 Cs) {
  vec3 res;
  res.r = Cb.r <= 0.0001 ? 0.0 : (Cs.r >= 0.9999 ? 1.0 : min(1.0, Cb.r / (1.0 - Cs.r)));
  res.g = Cb.g <= 0.0001 ? 0.0 : (Cs.g >= 0.9999 ? 1.0 : min(1.0, Cb.g / (1.0 - Cs.g)));
  res.b = Cb.b <= 0.0001 ? 0.0 : (Cs.b >= 0.9999 ? 1.0 : min(1.0, Cb.b / (1.0 - Cs.b)));
  return res;
}

vec3 blendColorBurnSafe(vec3 Cb, vec3 Cs) {
  vec3 res;
  res.r = Cb.r >= 0.9999 ? 1.0 : (Cs.r <= 0.0001 ? 0.0 : 1.0 - min(1.0, (1.0 - Cb.r) / Cs.r));
  res.g = Cb.g >= 0.9999 ? 1.0 : (Cs.g <= 0.0001 ? 0.0 : 1.0 - min(1.0, (1.0 - Cb.g) / Cs.g));
  res.b = Cb.b >= 0.9999 ? 1.0 : (Cs.b <= 0.0001 ? 0.0 : 1.0 - min(1.0, (1.0 - Cb.b) / Cs.b));
  return res;
}

out vec4 outColor;

void main() {
  vec4 b = texture(uBackdropTex, vFboUv);
  if (uBlendMode < 0) {
    outColor = b;
    return;
  }
  vec4 s = texture(uSourceTex, vFboUv) * uSourceOpacity;
  if (s.a <= 0.0005) {
    outColor = b;
    return;
  }
  vec3 Cb = b.a > 0.0005 ? clamp(b.rgb / b.a, 0.0, 1.0) : vec3(0.0);
  vec3 Cs = clamp(s.rgb / s.a, 0.0, 1.0);
  vec3 blended = Cs;
  if (uBlendMode == 1) blended = Cb * Cs;                                 // multiply
  else if (uBlendMode == 2) blended = Cb + Cs - Cb * Cs;                  // screen
  else if (uBlendMode == 3) blended = blendHardLight(Cs, Cb);             // overlay
  else if (uBlendMode == 4) blended = min(Cb, Cs);                        // darken
  else if (uBlendMode == 5) blended = max(Cb, Cs);                        // lighten
  else if (uBlendMode == 6) blended = blendColorDodge(Cb, Cs);            // color-dodge
  else if (uBlendMode == 7) blended = blendColorBurnSafe(Cb, Cs);         // color-burn
  else if (uBlendMode == 8) blended = blendHardLight(Cb, Cs);             // hard-light
  else if (uBlendMode == 9) blended = blendSoftLight(Cb, Cs);             // soft-light
  else if (uBlendMode == 10) blended = abs(Cb - Cs);                      // difference
  else if (uBlendMode == 11) blended = Cb + Cs - 2.0 * Cb * Cs;           // exclusion

  vec3 outRgb = (1.0 - s.a) * b.rgb + (1.0 - b.a) * s.rgb + b.a * s.a * clamp(blended, 0.0, 1.0);
  float outA = s.a + b.a * (1.0 - s.a);
  outColor = vec4(outRgb, outA);
}
`;

const SCREEN_QUAD_VERTEX_SHADER_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
out vec2 vFboUv;

void main() {
  vFboUv = aPos;
  gl_Position = vec4(aPos * 2.0 - 1.0, 0.0, 1.0);
}
`;

const PAPER_TOP_FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vFboUv;

uniform sampler2D uFboTex;
uniform sampler2D uPaperBaseTex;
uniform sampler2D uPaperReliefTex;

uniform vec2 uViewportCss;
uniform vec2 uDocSize;
uniform vec2 uPan;
uniform float uScale;
uniform float uRotation;
uniform float uMirror;

uniform float uIsDarkBg;
uniform float uMultAlpha;
uniform float uBurnAlpha;
uniform float uReliefAlpha;

${PAPER_GLSL_HELPERS}

out vec4 outColor;

void main() {
  vec4 base = texture(uFboTex, vFboUv);

  // Convert bottom-left FBO UV into top-left CSS coordinates, then invert view transform -> docPos
  vec2 screenCss = vec2(vFboUv.x, 1.0 - vFboUv.y) * uViewportCss;
  vec2 p = screenCss - uPan;
  float c = cos(uRotation);
  float s = sin(uRotation);
  vec2 unrot = vec2(p.x * c + p.y * s, -p.x * s + p.y * c);
  if (uMirror > 0.5) {
    unrot.x = uDocSize.x * uScale - unrot.x;
  }
  vec2 docPos = unrot / max(0.0001, uScale);

  if (
    docPos.x < 0.0 ||
    docPos.x > uDocSize.x ||
    docPos.y < 0.0 ||
    docPos.y > uDocSize.y
  ) {
    outColor = base;
    return;
  }

  const float repeatDoc = ${PAPER_DOCUMENT_REPEAT_PX.toFixed(1)};
  vec2 paperUv = docPos / repeatDoc;

  vec3 texBase = texture(uPaperBaseTex, paperUv).rgb;
  vec3 rgb = clamp(base.rgb, 0.0, 1.0);

  // Pass 1: Multiply (light paper) or Soft-Light (dark paper) into paper valleys
  if (uMultAlpha > 0.001) {
    vec3 pass1 = uIsDarkBg > 0.5 ? blendSoftLight(rgb, texBase) : (rgb * texBase);
    rgb = mix(rgb, pass1, uMultAlpha);
  }

  // Pass 2: Subtle Color-Burn pigment settling into deep cotton valleys
  if (uBurnAlpha > 0.001) {
    vec3 burned = blendColorBurn(rgb, texBase);
    rgb = mix(rgb, burned, uBurnAlpha);
  }

  // Pass 3: Soft-Light relief tooth peak highlights (only sample texture when enabled)
  if (uReliefAlpha > 0.001) {
    vec3 texRelief = texture(uPaperReliefTex, paperUv).rgb;
    vec3 rel = blendSoftLight(rgb, texRelief);
    rgb = mix(rgb, rel, uReliefAlpha);
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), base.a);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function linkProgram(
  gl: WebGL2RenderingContext,
  vsSrc: string,
  fsSrc: string
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const prog = gl.createProgram();
  if (!prog) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

function tileKey(tx: number, ty: number): string {
  return `${tx},${ty}`;
}

/**
 * Checks whether a tile pixel buffer has at least one non-transparent pixel
 * (fast 32-bit alpha mask scan). Blank tiles never allocate VRAM.
 */
function tileHasVisiblePixels(imgData: ImageData): boolean {
  const u32 = new Uint32Array(
    imgData.data.buffer,
    imgData.data.byteOffset,
    imgData.data.byteLength >> 2
  );
  const len = u32.length;
  for (let i = 0; i < len; i++) {
    if ((u32[i] & 0xff000000) !== 0) return true;
  }
  return false;
}

const WEBGL_BLEND_MODE_MAP: Record<string, number> = {
  'source-over': 0,
  multiply: 1,
  screen: 2,
  overlay: 3,
  darken: 4,
  lighten: 5,
  'color-dodge': 6,
  'color-burn': 7,
  'hard-light': 8,
  'soft-light': 9,
  difference: 10,
  exclusion: 11,
};

/**
 * Returns true if the current layer stack can be rendered cleanly by the WebGL2 tiled fast-path
 * (all visible layers use GPU-supported blend modes without clipping masks).
 */
export function canUseWebGLFastCompositor(layers: LayerMeta[]): boolean {
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (!l.visible) continue;
    if (l.clipped) return false;
    if (!(l.blendMode in WEBGL_BLEND_MODE_MAP)) return false;
  }
  return true;
}

export interface WebGLTiledRendererCallbacks {
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

export class WebGLTiledRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private backdropProg: WebGLProgram | null = null;
  private tileProg: WebGLProgram | null = null;
  private blendProg: WebGLProgram | null = null;
  private paperPostProg: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;

  private layers = new Map<string, GpuLayerEntry>();
  private activeLayerIdSet = new Set<string>();
  private texPool256: WebGLTexture[] = [];
  private paperTextures = new Map<PaperTextureMode, GpuPaperPair>();
  private paperFbo: WebGLFramebuffer | null = null;
  private paperFboTex: WebGLTexture | null = null;
  private paperFboW = 0;
  private paperFboH = 0;
  private blendAltFbo: WebGLFramebuffer | null = null;
  private blendAltTex: WebGLTexture | null = null;
  private layerTmpFbo: WebGLFramebuffer | null = null;
  private layerTmpTex: WebGLTexture | null = null;
  private blendFboW = 0;
  private blendFboH = 0;

  private docWidth = 0;
  private docHeight = 0;
  private contextLost = false;
  private scratchTileCanvas: HTMLCanvasElement;
  private scratchTileCtx: CanvasRenderingContext2D | null;
  private liveScratchCanvas: HTMLCanvasElement;
  private liveScratchCtx: CanvasRenderingContext2D | null;
  private liveEdgeRightCanvas: HTMLCanvasElement | null = null;
  private liveEdgeRightCtx: CanvasRenderingContext2D | null = null;
  private liveEdgeBottomCanvas: HTMLCanvasElement | null = null;
  private liveEdgeBottomCtx: CanvasRenderingContext2D | null = null;
  private liveEdgeCornerCanvas: HTMLCanvasElement | null = null;
  private liveEdgeCornerCtx: CanvasRenderingContext2D | null = null;
  private callbacks?: WebGLTiledRendererCallbacks;

  private backdropLocs: Record<string, WebGLUniformLocation | null> = {};
  private tileLocs: Record<string, WebGLUniformLocation | null> = {};
  private blendLocs: Record<string, WebGLUniformLocation | null> = {};
  private paperPostLocs: Record<string, WebGLUniformLocation | null> = {};

  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;
  private unsubscribePaperLoaded: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks?: WebGLTiledRendererCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    // Keep committed tile readback canvas FIXED at 256×256 so edge tiles never trigger backing reallocations
    this.scratchTileCanvas = document.createElement('canvas');
    this.scratchTileCanvas.width = GPU_TILE_SIZE;
    this.scratchTileCanvas.height = GPU_TILE_SIZE;
    this.scratchTileCtx = this.scratchTileCanvas.getContext('2d', { willReadFrequently: true });

    // GPU-backed 2D scratch tile (NO willReadFrequently) so active brush strokes upload
    // dirty 256×256 tiles straight to WebGL2 without synchronous getImageData GPU->CPU stalls.
    this.liveScratchCanvas = document.createElement('canvas');
    this.liveScratchCanvas.width = GPU_TILE_SIZE;
    this.liveScratchCanvas.height = GPU_TILE_SIZE;
    this.liveScratchCtx = this.liveScratchCanvas.getContext('2d', { alpha: true });

    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.layers.clear();
      this.texPool256.length = 0;
      this.paperTextures.clear();
      this.paperFbo = null;
      this.paperFboTex = null;
      this.paperFboW = 0;
      this.paperFboH = 0;
      this.blendAltFbo = null;
      this.blendAltTex = null;
      this.layerTmpFbo = null;
      this.layerTmpTex = null;
      this.blendFboW = 0;
      this.blendFboH = 0;
      this.backdropProg = null;
      this.tileProg = null;
      this.blendProg = null;
      this.paperPostProg = null;
      this.vao = null;
      this.vbo = null;
      this.callbacks?.onContextLost?.();
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.initGL();
      this.markAllDirty();
      this.callbacks?.onContextRestored?.();
    };

    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);
    this.unsubscribePaperLoaded = subscribePaperHeightmapLoaded((mode) => {
      const existing = this.paperTextures.get(mode);
      if (existing) {
        if (this.gl && !this.contextLost && !this.gl.isContextLost()) {
          this.gl.deleteTexture(existing.baseTex);
          this.gl.deleteTexture(existing.reliefTex);
        }
        this.paperTextures.delete(mode);
      }
    });
    this.initGL();
  }

  private initGL(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      this.gl = null;
      return;
    }

    const backdropProg = linkProgram(gl, VERTEX_SHADER_SRC, BACKDROP_FRAGMENT_SHADER_SRC);
    const tileProg = linkProgram(gl, VERTEX_SHADER_SRC, TILE_FRAGMENT_SHADER_SRC);
    const blendProg = linkProgram(gl, SCREEN_QUAD_VERTEX_SHADER_SRC, BLEND_FRAGMENT_SHADER_SRC);
    const paperPostProg = linkProgram(
      gl,
      SCREEN_QUAD_VERTEX_SHADER_SRC,
      PAPER_TOP_FRAGMENT_SHADER_SRC
    );
    if (!backdropProg || !tileProg || !blendProg || !paperPostProg) {
      if (backdropProg) gl.deleteProgram(backdropProg);
      if (tileProg) gl.deleteProgram(tileProg);
      if (blendProg) gl.deleteProgram(blendProg);
      if (paperPostProg) gl.deleteProgram(paperPostProg);
      this.gl = null;
      return;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      gl.deleteProgram(backdropProg);
      gl.deleteProgram(tileProg);
      gl.deleteProgram(blendProg);
      gl.deleteProgram(paperPostProg);
      this.gl = null;
      return;
    }

    // Unit quad: (posX, posY, uvX, uvY)
    const quadData = new Float32Array([
      0, 0, 0, 0,
      1, 0, 1, 0,
      0, 1, 0, 1,
      0, 1, 0, 1,
      1, 0, 1, 0,
      1, 1, 1, 1,
    ]);

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadData, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    this.gl = gl;
    this.backdropProg = backdropProg;
    this.tileProg = tileProg;
    this.blendProg = blendProg;
    this.paperPostProg = paperPostProg;
    this.vao = vao;
    this.vbo = vbo;

    this.backdropLocs = {
      uViewportCss: gl.getUniformLocation(backdropProg, 'uViewportCss'),
      uDocSize: gl.getUniformLocation(backdropProg, 'uDocSize'),
      uPan: gl.getUniformLocation(backdropProg, 'uPan'),
      uScale: gl.getUniformLocation(backdropProg, 'uScale'),
      uRotation: gl.getUniformLocation(backdropProg, 'uRotation'),
      uMirror: gl.getUniformLocation(backdropProg, 'uMirror'),
      uRect: gl.getUniformLocation(backdropProg, 'uRect'),
      uBgColor: gl.getUniformLocation(backdropProg, 'uBgColor'),
      uIsTransparent: gl.getUniformLocation(backdropProg, 'uIsTransparent'),
      uHasPaperBase: gl.getUniformLocation(backdropProg, 'uHasPaperBase'),
      uPaperBaseAlpha: gl.getUniformLocation(backdropProg, 'uPaperBaseAlpha'),
      uIsDarkBg: gl.getUniformLocation(backdropProg, 'uIsDarkBg'),
      uPaperBaseTex: gl.getUniformLocation(backdropProg, 'uPaperBaseTex'),
    };

    this.tileLocs = {
      uViewportCss: gl.getUniformLocation(tileProg, 'uViewportCss'),
      uDocSize: gl.getUniformLocation(tileProg, 'uDocSize'),
      uPan: gl.getUniformLocation(tileProg, 'uPan'),
      uScale: gl.getUniformLocation(tileProg, 'uScale'),
      uRotation: gl.getUniformLocation(tileProg, 'uRotation'),
      uMirror: gl.getUniformLocation(tileProg, 'uMirror'),
      uRect: gl.getUniformLocation(tileProg, 'uRect'),
      uTileTex: gl.getUniformLocation(tileProg, 'uTileTex'),
      uLiveTex: gl.getUniformLocation(tileProg, 'uLiveTex'),
      uOpacity: gl.getUniformLocation(tileProg, 'uOpacity'),
      uHasLiveMask: gl.getUniformLocation(tileProg, 'uHasLiveMask'),
      uLiveMode: gl.getUniformLocation(tileProg, 'uLiveMode'),
      uLiveOpacity: gl.getUniformLocation(tileProg, 'uLiveOpacity'),
    };

    this.blendLocs = {
      uBackdropTex: gl.getUniformLocation(blendProg, 'uBackdropTex'),
      uSourceTex: gl.getUniformLocation(blendProg, 'uSourceTex'),
      uBlendMode: gl.getUniformLocation(blendProg, 'uBlendMode'),
      uSourceOpacity: gl.getUniformLocation(blendProg, 'uSourceOpacity'),
    };

    this.paperPostLocs = {
      uFboTex: gl.getUniformLocation(paperPostProg, 'uFboTex'),
      uPaperBaseTex: gl.getUniformLocation(paperPostProg, 'uPaperBaseTex'),
      uPaperReliefTex: gl.getUniformLocation(paperPostProg, 'uPaperReliefTex'),
      uViewportCss: gl.getUniformLocation(paperPostProg, 'uViewportCss'),
      uDocSize: gl.getUniformLocation(paperPostProg, 'uDocSize'),
      uPan: gl.getUniformLocation(paperPostProg, 'uPan'),
      uScale: gl.getUniformLocation(paperPostProg, 'uScale'),
      uRotation: gl.getUniformLocation(paperPostProg, 'uRotation'),
      uMirror: gl.getUniformLocation(paperPostProg, 'uMirror'),
      uIsDarkBg: gl.getUniformLocation(paperPostProg, 'uIsDarkBg'),
      uMultAlpha: gl.getUniformLocation(paperPostProg, 'uMultAlpha'),
      uBurnAlpha: gl.getUniformLocation(paperPostProg, 'uBurnAlpha'),
      uReliefAlpha: gl.getUniformLocation(paperPostProg, 'uReliefAlpha'),
    };
  }

  public isAvailable(): boolean {
    if (!this.gl || this.contextLost) return false;
    if (this.gl.isContextLost()) {
      this.contextLost = true;
      return false;
    }
    return true;
  }

  private getOrCreateLayerEntry(layerId: string): GpuLayerEntry {
    let entry = this.layers.get(layerId);
    if (!entry) {
      entry = { tiles: new Map(), dirtyTiles: new Set(), fullDirty: true };
      this.layers.set(layerId, entry);
    }
    return entry;
  }

  private releaseTileTexture(gl: WebGL2RenderingContext, tile: GpuTile): void {
    if (
      tile.w === GPU_TILE_SIZE &&
      tile.h === GPU_TILE_SIZE &&
      this.texPool256.length < MAX_POOLED_256_TEXTURES
    ) {
      this.texPool256.push(tile.texture);
    } else {
      gl.deleteTexture(tile.texture);
    }
  }

  private acquire256Texture(gl: WebGL2RenderingContext): { tex: WebGLTexture; fromPool: boolean } | null {
    const pooled = this.texPool256.pop();
    if (pooled) {
      return { tex: pooled, fromPool: true };
    }
    const created = gl.createTexture();
    if (!created) return null;
    return { tex: created, fromPool: false };
  }

  /**
   * Marks only the 256×256 GPU tiles overlapping `rect` for incremental re-upload.
   */
  public markLayerDirtyRect(layerId: string, rect: DirtyRect): void {
    const entry = this.getOrCreateLayerEntry(layerId);
    if (entry.fullDirty) return;
    const x0 = Math.max(0, Math.floor(rect.x));
    const y0 = Math.max(0, Math.floor(rect.y));
    const x1 = Math.min(this.docWidth || rect.x + rect.w, Math.ceil(rect.x + rect.w));
    const y1 = Math.min(this.docHeight || rect.y + rect.h, Math.ceil(rect.y + rect.h));
    if (x1 <= x0 || y1 <= y0) return;

    const startTx = Math.floor(x0 / GPU_TILE_SIZE);
    const endTx = Math.floor((x1 - 1) / GPU_TILE_SIZE);
    const startTy = Math.floor(y0 / GPU_TILE_SIZE);
    const endTy = Math.floor((y1 - 1) / GPU_TILE_SIZE);

    for (let ty = startTy; ty <= endTy; ty++) {
      for (let tx = startTx; tx <= endTx; tx++) {
        entry.dirtyTiles.add(tileKey(tx, ty));
      }
    }
  }

  public markLayerDirtyRects(layerId: string, rects: DirtyRect[]): void {
    if (rects.length === 0) return;
    const entry = this.getOrCreateLayerEntry(layerId);
    if (entry.fullDirty) return;
    for (let i = 0; i < rects.length; i++) {
      const rect = rects[i];
      const x0 = Math.max(0, Math.floor(rect.x));
      const y0 = Math.max(0, Math.floor(rect.y));
      const x1 = Math.min(this.docWidth || rect.x + rect.w, Math.ceil(rect.x + rect.w));
      const y1 = Math.min(this.docHeight || rect.y + rect.h, Math.ceil(rect.y + rect.h));
      if (x1 <= x0 || y1 <= y0) continue;

      const startTx = Math.floor(x0 / GPU_TILE_SIZE);
      const endTx = Math.floor((x1 - 1) / GPU_TILE_SIZE);
      const startTy = Math.floor(y0 / GPU_TILE_SIZE);
      const endTy = Math.floor((y1 - 1) / GPU_TILE_SIZE);

      for (let ty = startTy; ty <= endTy; ty++) {
        for (let tx = startTx; tx <= endTx; tx++) {
          entry.dirtyTiles.add(tileKey(tx, ty));
        }
      }
    }
  }

  public markLayerAllDirty(layerId: string): void {
    const entry = this.getOrCreateLayerEntry(layerId);
    entry.fullDirty = true;
    entry.dirtyTiles.clear();
  }

  public markAllDirty(): void {
    for (const entry of this.layers.values()) {
      entry.fullDirty = true;
      entry.dirtyTiles.clear();
    }
  }

  /**
   * Directly uploads already-captured tile ImageData (from tiledHistory commits or undo/redo)
   * straight into WebGL2 VRAM with zero Canvas2D drawImage and zero getImageData readback stalls.
   */
  public applyLayerTilePatch(
    layerId: string,
    tiles: ReadonlyArray<{ tx: number; ty: number; x: number; y: number; w: number; h: number; before: ImageData; after: ImageData }>,
    direction: 'before' | 'after'
  ): void {
    const gl = this.gl;
    if (!gl || this.contextLost || gl.isContextLost()) return;
    const entry = this.getOrCreateLayerEntry(layerId);
    if (entry.fullDirty) return;

    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const imgData = direction === 'before' ? tile.before : tile.after;
      const key = tileKey(tile.tx, tile.ty);
      const existing = entry.tiles.get(key);

      // Direct sub-rect upload when patch is partial and the tile texture already exists in VRAM
      // (avoids re-queuing the tile for synchronous Canvas2D getImageData readback).
      const expectedX = tile.tx * GPU_TILE_SIZE;
      const expectedY = tile.ty * GPU_TILE_SIZE;
      const expectedW = Math.min(GPU_TILE_SIZE, this.docWidth > 0 ? this.docWidth - expectedX : tile.w);
      const expectedH = Math.min(GPU_TILE_SIZE, this.docHeight > 0 ? this.docHeight - expectedY : tile.h);
      const isPartial =
        tile.x !== expectedX || tile.y !== expectedY || tile.w !== expectedW || tile.h !== expectedH;
      if (isPartial) {
        if (existing && existing.w === expectedW && existing.h === expectedH) {
          entry.dirtyTiles.delete(key);
          gl.bindTexture(gl.TEXTURE_2D, existing.texture);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
          gl.texSubImage2D(
            gl.TEXTURE_2D,
            0,
            tile.x - expectedX,
            tile.y - expectedY,
            tile.w,
            tile.h,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            imgData.data
          );
        } else {
          entry.dirtyTiles.add(key);
        }
        continue;
      }

      entry.dirtyTiles.delete(key);

      if (!tileHasVisiblePixels(imgData)) {
        if (existing) {
          this.releaseTileTexture(gl, existing);
          entry.tiles.delete(key);
        }
        continue;
      }

      let tex: WebGLTexture;
      let reuseStorage = Boolean(existing && existing.w === tile.w && existing.h === tile.h);
      let isNewTex = false;
      if (existing) {
        tex = existing.texture;
        existing.w = tile.w;
        existing.h = tile.h;
      } else if (tile.w === GPU_TILE_SIZE && tile.h === GPU_TILE_SIZE) {
        const acq = this.acquire256Texture(gl);
        if (!acq) continue;
        tex = acq.tex;
        reuseStorage = acq.fromPool;
        isNewTex = !acq.fromPool;
        entry.tiles.set(key, {
          tx: tile.tx,
          ty: tile.ty,
          x: tile.x,
          y: tile.y,
          w: tile.w,
          h: tile.h,
          texture: tex,
          magFilter: gl.LINEAR,
        });
      } else {
        const created = gl.createTexture();
        if (!created) continue;
        tex = created;
        isNewTex = true;
        entry.tiles.set(key, {
          tx: tile.tx,
          ty: tile.ty,
          x: tile.x,
          y: tile.y,
          w: tile.w,
          h: tile.h,
          texture: tex,
          magFilter: gl.LINEAR,
        });
      }

      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
      if (isNewTex) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }
      if (reuseStorage) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, tile.w, tile.h, gl.RGBA, gl.UNSIGNED_BYTE, imgData.data);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tile.w, tile.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, imgData.data);
      }
    }
  }

  public clearLiveStrokeTiles(): void {
    const gl = this.gl;
    const live = this.layers.get(LIVE_LAYER_ID);
    if (!live) return;
    if (gl) {
      for (const tile of live.tiles.values()) {
        this.releaseTileTexture(gl, tile);
      }
    }
    live.tiles.clear();
    live.dirtyTiles.clear();
    live.fullDirty = false;
  }

  public removeLayer(layerId: string): void {
    const gl = this.gl;
    const entry = this.layers.get(layerId);
    if (!entry) return;
    if (gl) {
      for (const tile of entry.tiles.values()) {
        this.releaseTileTexture(gl, tile);
      }
    }
    this.layers.delete(layerId);
  }

  private clearAllTextures(): void {
    const gl = this.gl;
    if (gl) {
      for (const entry of this.layers.values()) {
        for (const tile of entry.tiles.values()) {
          gl.deleteTexture(tile.texture);
        }
      }
      for (const tex of this.texPool256) {
        gl.deleteTexture(tex);
      }
    }
    this.texPool256.length = 0;
    this.layers.clear();
  }

  private getOrUploadPaperPair(
    gl: WebGL2RenderingContext,
    mode: PaperTextureMode
  ): GpuPaperPair | null {
    if (mode === 'smooth') return null;
    const existing = this.paperTextures.get(mode);
    if (existing) return existing;

    const tiles = getPaperTextureTiles(mode);
    if (!tiles) return null;

    const uploadRepeatTex = (srcCanvas: HTMLCanvasElement): WebGLTexture | null => {
      const tex = gl.createTexture();
      if (!tex) return null;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcCanvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      return tex;
    };

    const baseTex = uploadRepeatTex(tiles.baseTile);
    const reliefTex = uploadRepeatTex(tiles.reliefTile);
    if (!baseTex || !reliefTex) {
      if (baseTex) gl.deleteTexture(baseTex);
      if (reliefTex) gl.deleteTexture(reliefTex);
      return null;
    }

    const pair = { baseTex, reliefTex };
    this.paperTextures.set(mode, pair);
    return pair;
  }

  private ensurePaperFbo(gl: WebGL2RenderingContext, pxW: number, pxH: number): boolean {
    if (this.paperFbo && this.paperFboTex && this.paperFboW === pxW && this.paperFboH === pxH) {
      return true;
    }
    if (this.paperFboTex) {
      gl.deleteTexture(this.paperFboTex);
      this.paperFboTex = null;
    }
    if (this.paperFbo) {
      gl.deleteFramebuffer(this.paperFbo);
      this.paperFbo = null;
    }

    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    if (!tex || !fbo) {
      if (tex) gl.deleteTexture(tex);
      if (fbo) gl.deleteFramebuffer(fbo);
      this.paperFboW = 0;
      this.paperFboH = 0;
      return false;
    }

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, pxW, pxH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteFramebuffer(fbo);
      gl.deleteTexture(tex);
      this.paperFboW = 0;
      this.paperFboH = 0;
      return false;
    }

    this.paperFbo = fbo;
    this.paperFboTex = tex;
    this.paperFboW = pxW;
    this.paperFboH = pxH;
    return true;
  }

  private ensureBlendFbos(gl: WebGL2RenderingContext, pxW: number, pxH: number): boolean {
    if (
      this.blendAltFbo &&
      this.blendAltTex &&
      this.layerTmpFbo &&
      this.layerTmpTex &&
      this.blendFboW === pxW &&
      this.blendFboH === pxH
    ) {
      return true;
    }
    if (this.blendAltTex) gl.deleteTexture(this.blendAltTex);
    if (this.blendAltFbo) gl.deleteFramebuffer(this.blendAltFbo);
    if (this.layerTmpTex) gl.deleteTexture(this.layerTmpTex);
    if (this.layerTmpFbo) gl.deleteFramebuffer(this.layerTmpFbo);
    this.blendAltFbo = null;
    this.blendAltTex = null;
    this.layerTmpFbo = null;
    this.layerTmpTex = null;

    const makePair = (): { fbo: WebGLFramebuffer; tex: WebGLTexture } | null => {
      const tex = gl.createTexture();
      const fbo = gl.createFramebuffer();
      if (!tex || !fbo) {
        if (tex) gl.deleteTexture(tex);
        if (fbo) gl.deleteFramebuffer(fbo);
        return null;
      }
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, pxW, pxH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        gl.deleteFramebuffer(fbo);
        gl.deleteTexture(tex);
        return null;
      }
      return { fbo, tex };
    };

    const alt = makePair();
    const tmp = makePair();
    if (!alt || !tmp) {
      if (alt) { gl.deleteFramebuffer(alt.fbo); gl.deleteTexture(alt.tex); }
      if (tmp) { gl.deleteFramebuffer(tmp.fbo); gl.deleteTexture(tmp.tex); }
      this.blendFboW = 0;
      this.blendFboH = 0;
      return false;
    }
    this.blendAltFbo = alt.fbo;
    this.blendAltTex = alt.tex;
    this.layerTmpFbo = tmp.fbo;
    this.layerTmpTex = tmp.tex;
    this.blendFboW = pxW;
    this.blendFboH = pxH;
    return true;
  }

  private getLiveTileBuffer(w: number, h: number): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D | null;
  } {
    if (w === GPU_TILE_SIZE && h === GPU_TILE_SIZE) {
      return { canvas: this.liveScratchCanvas, ctx: this.liveScratchCtx };
    }
    if (h === GPU_TILE_SIZE) {
      if (!this.liveEdgeRightCanvas) {
        this.liveEdgeRightCanvas = document.createElement('canvas');
        this.liveEdgeRightCanvas.width = w;
        this.liveEdgeRightCanvas.height = h;
        this.liveEdgeRightCtx = this.liveEdgeRightCanvas.getContext('2d', { alpha: true });
      } else if (this.liveEdgeRightCanvas.width !== w || this.liveEdgeRightCanvas.height !== h) {
        this.liveEdgeRightCanvas.width = w;
        this.liveEdgeRightCanvas.height = h;
      }
      return { canvas: this.liveEdgeRightCanvas, ctx: this.liveEdgeRightCtx };
    }
    if (w === GPU_TILE_SIZE) {
      if (!this.liveEdgeBottomCanvas) {
        this.liveEdgeBottomCanvas = document.createElement('canvas');
        this.liveEdgeBottomCanvas.width = w;
        this.liveEdgeBottomCanvas.height = h;
        this.liveEdgeBottomCtx = this.liveEdgeBottomCanvas.getContext('2d', { alpha: true });
      } else if (this.liveEdgeBottomCanvas.width !== w || this.liveEdgeBottomCanvas.height !== h) {
        this.liveEdgeBottomCanvas.width = w;
        this.liveEdgeBottomCanvas.height = h;
      }
      return { canvas: this.liveEdgeBottomCanvas, ctx: this.liveEdgeBottomCtx };
    }
    if (!this.liveEdgeCornerCanvas) {
      this.liveEdgeCornerCanvas = document.createElement('canvas');
      this.liveEdgeCornerCanvas.width = w;
      this.liveEdgeCornerCanvas.height = h;
      this.liveEdgeCornerCtx = this.liveEdgeCornerCanvas.getContext('2d', { alpha: true });
    } else if (this.liveEdgeCornerCanvas.width !== w || this.liveEdgeCornerCanvas.height !== h) {
      this.liveEdgeCornerCanvas.width = w;
      this.liveEdgeCornerCanvas.height = h;
    }
    return { canvas: this.liveEdgeCornerCanvas, ctx: this.liveEdgeCornerCtx };
  }

  private uploadTile(
    gl: WebGL2RenderingContext,
    entry: GpuLayerEntry,
    sourceCanvas: HTMLCanvasElement,
    tx: number,
    ty: number,
    isLiveLayer: boolean
  ): void {
    const x = tx * GPU_TILE_SIZE;
    const y = ty * GPU_TILE_SIZE;
    const w = Math.min(GPU_TILE_SIZE, sourceCanvas.width - x);
    const h = Math.min(GPU_TILE_SIZE, sourceCanvas.height - y);
    if (w <= 0 || h <= 0) return;

    const key = tileKey(tx, ty);
    const existing = entry.tiles.get(key);

    if (isLiveLayer) {
      const { canvas: tileCanvas, ctx: tileCtx } = this.getLiveTileBuffer(w, h);
      if (!tileCtx) return;

      tileCtx.clearRect(0, 0, w, h);
      tileCtx.drawImage(sourceCanvas, x, y, w, h, 0, 0, w, h);

      let tex: WebGLTexture;
      let reuseStorage = Boolean(existing && existing.w === w && existing.h === h);
      let isNewTex = false;
      if (existing) {
        tex = existing.texture;
        existing.w = w;
        existing.h = h;
      } else if (w === GPU_TILE_SIZE && h === GPU_TILE_SIZE) {
        const acq = this.acquire256Texture(gl);
        if (!acq) return;
        tex = acq.tex;
        reuseStorage = acq.fromPool;
        isNewTex = !acq.fromPool;
        entry.tiles.set(key, {
          tx,
          ty,
          x,
          y,
          w,
          h,
          texture: tex,
          magFilter: gl.LINEAR,
        });
      } else {
        const created = gl.createTexture();
        if (!created) return;
        tex = created;
        isNewTex = true;
        entry.tiles.set(key, { tx, ty, x, y, w, h, texture: tex, magFilter: gl.LINEAR });
      }

      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
      if (isNewTex) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      }
      if (reuseStorage) {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, tileCanvas);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tileCanvas);
      }
      return;
    }

    if (!this.scratchTileCtx) return;
    const sctx = this.scratchTileCtx;
    sctx.clearRect(0, 0, w, h);
    sctx.drawImage(sourceCanvas, x, y, w, h, 0, 0, w, h);
    const imgData = sctx.getImageData(0, 0, w, h);

    if (!tileHasVisiblePixels(imgData)) {
      // Free or pool VRAM immediately if tile became empty
      if (existing) {
        this.releaseTileTexture(gl, existing);
        entry.tiles.delete(key);
      }
      return;
    }

    let tex: WebGLTexture;
    let reuseStorage = Boolean(existing && existing.w === w && existing.h === h);
    let isNewTex = false;
    if (existing) {
      tex = existing.texture;
      existing.w = w;
      existing.h = h;
    } else if (w === GPU_TILE_SIZE && h === GPU_TILE_SIZE) {
      const acq = this.acquire256Texture(gl);
      if (!acq) return;
      tex = acq.tex;
      reuseStorage = acq.fromPool;
      isNewTex = !acq.fromPool;
      entry.tiles.set(key, {
        tx,
        ty,
        x,
        y,
        w,
        h,
        texture: tex,
        magFilter: gl.LINEAR,
      });
    } else {
      const created = gl.createTexture();
      if (!created) return;
      tex = created;
      isNewTex = true;
      entry.tiles.set(key, { tx, ty, x, y, w, h, texture: tex, magFilter: gl.LINEAR });
    }

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    if (isNewTex) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    if (reuseStorage) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, imgData.data);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, imgData.data);
    }
  }

  private syncLayer(
    gl: WebGL2RenderingContext,
    layerId: string,
    sourceCanvas: HTMLCanvasElement
  ): GpuLayerEntry {
    const entry = this.getOrCreateLayerEntry(layerId);
    const isLiveLayer = layerId === LIVE_LAYER_ID;

    if (entry.fullDirty) {
      const cols = Math.ceil(sourceCanvas.width / GPU_TILE_SIZE);
      const rows = Math.ceil(sourceCanvas.height / GPU_TILE_SIZE);
      for (let ty = 0; ty < rows; ty++) {
        for (let tx = 0; tx < cols; tx++) {
          this.uploadTile(gl, entry, sourceCanvas, tx, ty, isLiveLayer);
        }
      }
      entry.fullDirty = false;
      entry.dirtyTiles.clear();
    } else if (entry.dirtyTiles.size > 0) {
      for (const key of entry.dirtyTiles) {
        const comma = key.indexOf(',');
        const tx = Number(key.slice(0, comma));
        const ty = Number(key.slice(comma + 1));
        this.uploadTile(gl, entry, sourceCanvas, tx, ty, isLiveLayer);
      }
      entry.dirtyTiles.clear();
    }

    return entry;
  }

  /**
   * Renders the full tiled document (plus GPU watercolor paper tooth if active) onto the WebGL2 canvas.
   * Returns true if rendered on GPU, false if caller should fall back to Canvas2D.
   */
  public render(opts: WebGLRenderFrameOptions): boolean {
    const gl = this.gl;
    if (
      !gl ||
      this.contextLost ||
      gl.isContextLost() ||
      !this.backdropProg ||
      !this.tileProg ||
      !this.vao
    ) {
      if (gl && gl.isContextLost()) {
        this.contextLost = true;
      }
      return false;
    }

    const {
      layers,
      layerCanvases,
      activeLayerId,
      liveStrokeCanvas,
      liveStrokeOpacity,
      liveStrokeDirtyRect,
      liveStrokeTileMask,
      liveStrokeTileCols,
      liveStrokeTileRows,
      liveStrokeIsEraser,
      liveStrokeAlphaLock = false,
      canvasWidth,
      canvasHeight,
      viewport,
      dpr,
      cssWidth,
      cssHeight,
      background,
      paperTexture = 'smooth',
      paperTextureStrength = 0.75,
      paperReliefEnabled = true,
      paperReliefIntensity,
      mirrorView,
      borderColor,
    } = opts;

    // Document size changed: purge stale tile maps
    if (this.docWidth !== canvasWidth || this.docHeight !== canvasHeight) {
      this.clearAllTextures();
      this.docWidth = canvasWidth;
      this.docHeight = canvasHeight;
    }

    // Prune deleted layer texture caches with zero per-frame array allocations
    this.activeLayerIdSet.clear();
    for (let i = 0; i < layers.length; i++) {
      this.activeLayerIdSet.add(layers[i].id);
    }
    for (const cachedId of this.layers.keys()) {
      if (cachedId !== LIVE_LAYER_ID && !this.activeLayerIdSet.has(cachedId)) {
        this.removeLayer(cachedId);
      }
    }

    // Resize WebGL backing store to native DPR
    const pxW = Math.max(1, Math.round(cssWidth * dpr));
    const pxH = Math.max(1, Math.round(cssHeight * dpr));
    if (this.canvas.width !== pxW || this.canvas.height !== pxH) {
      this.canvas.width = pxW;
      this.canvas.height = pxH;
    }

    const isTransparent = background === 'transparent';
    const wantPaperPass =
      !isTransparent &&
      paperTexture !== 'smooth' &&
      paperTextureStrength > 0.005 &&
      this.paperPostProg !== null;
    const paperPair = wantPaperPass ? this.getOrUploadPaperPair(gl, paperTexture) : null;

    let hasNonNormalBlend = false;
    for (let i = 0; i < layers.length; i++) {
      if (layers[i].visible && layers[i].blendMode !== 'source-over') {
        hasNonNormalBlend = true;
        break;
      }
    }

    const usePaperFbo = Boolean(
      wantPaperPass && paperPair && this.ensurePaperFbo(gl, pxW, pxH)
    );
    const useBlendFbos = Boolean(
      hasNonNormalBlend &&
        this.blendProg &&
        this.ensurePaperFbo(gl, pxW, pxH) &&
        this.ensureBlendFbos(gl, pxW, pxH)
    );
    const useOffscreenAccum = usePaperFbo || useBlendFbos;

    let curFbo: WebGLFramebuffer | null = useOffscreenAccum ? this.paperFbo : null;
    let curTex: WebGLTexture | null = useOffscreenAccum ? this.paperFboTex : null;
    let altFbo: WebGLFramebuffer | null = useBlendFbos ? this.blendAltFbo : null;
    let altTex: WebGLTexture | null = useBlendFbos ? this.blendAltTex : null;

    gl.bindFramebuffer(gl.FRAMEBUFFER, curFbo);
    gl.viewport(0, 0, pxW, pxH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const rot = viewport.rotation || 0;
    const mirrorVal = mirrorView ? 1.0 : 0.0;
    const safeScale = Math.max(0.0001, viewport.scale);
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);

    // Compute document-space visible AABB across the 4 viewport corners for fast tile frustum culling
    let visMinX = Infinity;
    let visMinY = Infinity;
    let visMaxX = -Infinity;
    let visMaxY = -Infinity;
    for (let c = 0; c < 4; c++) {
      const sx = (c & 1) !== 0 ? cssWidth : 0;
      const sy = (c & 2) !== 0 ? cssHeight : 0;
      const px = sx - viewport.x;
      const py = sy - viewport.y;
      let ux = px * cosR + py * sinR;
      const uy = -px * sinR + py * cosR;
      if (mirrorView) {
        ux = canvasWidth * viewport.scale - ux;
      }
      const dx = ux / safeScale;
      const dy = uy / safeScale;
      if (dx < visMinX) visMinX = dx;
      if (dx > visMaxX) visMaxX = dx;
      if (dy < visMinY) visMinY = dy;
      if (dy > visMaxY) visMaxY = dy;
    }
    visMinX -= 4;
    visMinY -= 4;
    visMaxX += 4;
    visMaxY += 4;

    // 1. Render subtle elevation shadow + crisp document paper backdrop (with optional GPU base grain)
    gl.useProgram(this.backdropProg);
    gl.uniform2f(this.backdropLocs.uViewportCss, cssWidth, cssHeight);
    gl.uniform2f(this.backdropLocs.uDocSize, canvasWidth, canvasHeight);
    gl.uniform2f(this.backdropLocs.uPan, viewport.x, viewport.y);
    gl.uniform1f(this.backdropLocs.uScale, viewport.scale);
    gl.uniform1f(this.backdropLocs.uRotation, rot);
    gl.uniform1f(this.backdropLocs.uMirror, mirrorVal);

    // Elevation shadow pass (constant CSS-pixel offset at any zoom level)
    const shadowPadX = 3 / safeScale;
    const shadowOffsetY = 4 / safeScale;
    gl.uniform1f(this.backdropLocs.uIsTransparent, 0.0);
    gl.uniform1f(this.backdropLocs.uHasPaperBase, 0.0);
    gl.uniform4f(this.backdropLocs.uBgColor, 0.0, 0.0, 0.0, 0.1);
    gl.uniform4f(
      this.backdropLocs.uRect,
      -shadowPadX,
      shadowOffsetY,
      canvasWidth + shadowPadX * 2,
      canvasHeight + shadowOffsetY
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Crisp 1px hairline document border rendered on GPU (eliminates full-screen 2D overlay clears)
    const borderPad = 1 / safeScale;
    const bc = borderColor ?? [0.08, 0.08, 0.09, 0.14];
    gl.uniform4f(this.backdropLocs.uBgColor, bc[0], bc[1], bc[2], bc[3]);
    gl.uniform4f(
      this.backdropLocs.uRect,
      -borderPad,
      -borderPad,
      canvasWidth + borderPad * 2,
      canvasHeight + borderPad * 2
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Document paper pass
    let bgR = 1;
    let bgG = 1;
    let bgB = 1;
    if (!isTransparent) {
      const rgb = hexToRgb(background);
      bgR = rgb.r / 255;
      bgG = rgb.g / 255;
      bgB = rgb.b / 255;
    }
    const isDarkBg = !isTransparent && isDarkPaperHex(background);
    if (usePaperFbo && paperPair) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, paperPair.baseTex);
      gl.uniform1i(this.backdropLocs.uPaperBaseTex, 0);
      gl.uniform1f(this.backdropLocs.uHasPaperBase, 1.0);
      const baseOverlayStrength = Math.min(0.92, paperTextureStrength * 0.72);
      gl.uniform1f(
        this.backdropLocs.uPaperBaseAlpha,
        isDarkBg ? Math.min(0.5, baseOverlayStrength * 0.58) : Math.min(1, baseOverlayStrength)
      );
      gl.uniform1f(this.backdropLocs.uIsDarkBg, isDarkBg ? 1.0 : 0.0);
    } else {
      gl.uniform1f(this.backdropLocs.uHasPaperBase, 0.0);
    }
    gl.uniform1f(this.backdropLocs.uIsTransparent, isTransparent ? 1.0 : 0.0);
    gl.uniform4f(this.backdropLocs.uBgColor, bgR, bgG, bgB, 1.0);
    gl.uniform4f(this.backdropLocs.uRect, 0, 0, canvasWidth, canvasHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 2. Render visible sparse 256×256 GPU tiles for every visible layer bottom-to-top
    const setupTileProgram = () => {
      gl.useProgram(this.tileProg);
      gl.uniform2f(this.tileLocs.uViewportCss, cssWidth, cssHeight);
      gl.uniform2f(this.tileLocs.uDocSize, canvasWidth, canvasHeight);
      gl.uniform2f(this.tileLocs.uPan, viewport.x, viewport.y);
      gl.uniform1f(this.tileLocs.uScale, viewport.scale);
      gl.uniform1f(this.tileLocs.uRotation, rot);
      gl.uniform1f(this.tileLocs.uMirror, mirrorVal);
      gl.uniform1i(this.tileLocs.uTileTex, 0);
      gl.uniform1i(this.tileLocs.uLiveTex, 1);
      gl.uniform1f(this.tileLocs.uHasLiveMask, 0.0);
      gl.uniform1f(this.tileLocs.uLiveMode, 0.0);
      gl.uniform1f(this.tileLocs.uLiveOpacity, 1.0);
    };
    setupTileProgram();

    const magFilter = gl.LINEAR;

    gl.activeTexture(gl.TEXTURE0);

    const drawEntryTiles = (
      entry: GpuLayerEntry,
      opacity: number,
      liveMaskEntry?: GpuLayerEntry | null,
      liveMaskMode?: 1 | 2,
      liveMaskOpacity?: number
    ) => {
      if (entry.tiles.size === 0 || opacity <= 0.001) return;
      gl.uniform1f(this.tileLocs.uOpacity, opacity);
      const useMask = Boolean(liveMaskEntry && liveMaskMode && liveMaskEntry.tiles.size > 0);
      if (useMask && liveMaskMode) {
        gl.uniform1f(this.tileLocs.uLiveMode, liveMaskMode);
        gl.uniform1f(this.tileLocs.uLiveOpacity, liveMaskOpacity ?? 1.0);
      } else {
        gl.uniform1f(this.tileLocs.uHasLiveMask, 0.0);
      }
      for (const tile of entry.tiles.values()) {
        if (
          tile.x + tile.w < visMinX ||
          tile.x > visMaxX ||
          tile.y + tile.h < visMinY ||
          tile.y > visMaxY
        ) {
          continue;
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, tile.texture);
        if (tile.magFilter !== magFilter) {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
          tile.magFilter = magFilter;
        }
        if (useMask && liveMaskEntry) {
          const liveTile = liveMaskEntry.tiles.get(tileKey(tile.tx, tile.ty));
          if (liveTile) {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, liveTile.texture);
            gl.uniform1f(this.tileLocs.uHasLiveMask, 1.0);
          } else {
            gl.uniform1f(this.tileLocs.uHasLiveMask, 0.0);
          }
          gl.activeTexture(gl.TEXTURE0);
        }
        gl.uniform4f(this.tileLocs.uRect, tile.x, tile.y, tile.w, tile.h);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
      if (useMask) {
        gl.uniform1f(this.tileLocs.uHasLiveMask, 0.0);
      }
    };

    const syncLiveStroke = (): GpuLayerEntry | null => {
      if (!liveStrokeCanvas) return null;
      const liveEntry = this.getOrCreateLayerEntry(LIVE_LAYER_ID);
      liveEntry.fullDirty = false;
      if (liveStrokeDirtyRect) {
        if (
          liveStrokeTileMask &&
          liveStrokeTileCols &&
          liveStrokeTileRows &&
          liveStrokeTileMask.length >= liveStrokeTileCols * liveStrokeTileRows
        ) {
          const x0 = Math.max(0, Math.floor(liveStrokeDirtyRect.x));
          const y0 = Math.max(0, Math.floor(liveStrokeDirtyRect.y));
          const x1 = Math.min(this.docWidth || liveStrokeDirtyRect.x + liveStrokeDirtyRect.w, Math.ceil(liveStrokeDirtyRect.x + liveStrokeDirtyRect.w));
          const y1 = Math.min(this.docHeight || liveStrokeDirtyRect.y + liveStrokeDirtyRect.h, Math.ceil(liveStrokeDirtyRect.y + liveStrokeDirtyRect.h));
          if (x1 > x0 && y1 > y0) {
            const startTx = Math.max(0, Math.floor(x0 / GPU_TILE_SIZE));
            const endTx = Math.min(liveStrokeTileCols - 1, Math.floor((x1 - 1) / GPU_TILE_SIZE));
            const startTy = Math.max(0, Math.floor(y0 / GPU_TILE_SIZE));
            const endTy = Math.min(liveStrokeTileRows - 1, Math.floor((y1 - 1) / GPU_TILE_SIZE));
            let addedAny = false;
            for (let ty = startTy; ty <= endTy; ty++) {
              const rowOff = ty * liveStrokeTileCols;
              for (let tx = startTx; tx <= endTx; tx++) {
                if (liveStrokeTileMask[rowOff + tx]) {
                  liveEntry.dirtyTiles.add(tileKey(tx, ty));
                  addedAny = true;
                }
              }
            }
            if (!addedAny) {
              this.markLayerDirtyRect(LIVE_LAYER_ID, liveStrokeDirtyRect);
            }
          }
        } else {
          this.markLayerDirtyRect(LIVE_LAYER_ID, liveStrokeDirtyRect);
        }
      }
      return this.syncLayer(gl, LIVE_LAYER_ID, liveStrokeCanvas);
    };

    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer.visible || layer.opacity <= 0.001) continue;
      const src = layerCanvases.get(layer.id);
      if (!src) continue;

      const entry = this.syncLayer(gl, layer.id, src);
      const isActiveWithLive = Boolean(layer.id === activeLayerId && liveStrokeCanvas);
      const syncedLive = isActiveWithLive ? syncLiveStroke() : null;
      const blendModeId = WEBGL_BLEND_MODE_MAP[layer.blendMode] ?? 0;

      const drawIntoCurrentTarget = (opacityScale: number) => {
        if (syncedLive && liveStrokeIsEraser) {
          drawEntryTiles(entry, opacityScale, syncedLive, 1, liveStrokeOpacity);
        } else if (syncedLive && liveStrokeAlphaLock) {
          drawEntryTiles(entry, opacityScale, syncedLive, 2, liveStrokeOpacity);
        } else {
          drawEntryTiles(entry, opacityScale);
          if (syncedLive) {
            drawEntryTiles(syncedLive, liveStrokeOpacity * opacityScale);
          }
        }
      };

      const hasVisibleInEntry = (e: GpuLayerEntry | null | undefined): boolean => {
        if (!e || e.tiles.size === 0) return false;
        for (const tile of e.tiles.values()) {
          if (
            tile.x + tile.w >= visMinX &&
            tile.x <= visMaxX &&
            tile.y + tile.h >= visMinY &&
            tile.y <= visMaxY
          ) {
            return true;
          }
        }
        return false;
      };

      if (blendModeId !== 0 && !hasVisibleInEntry(entry) && !hasVisibleInEntry(syncedLive)) {
        // Layer has zero visible tiles inside the viewport — skip full-screen blend FBO pass
        continue;
      }

      if (blendModeId === 0 || !useBlendFbos || !this.blendProg || !this.layerTmpFbo || !this.layerTmpTex || !altFbo || !altTex || !curTex) {
        drawIntoCurrentTarget(layer.opacity);
      } else {
        // Render layer (with optional live stroke/eraser/alpha-lock) into layerTmpFbo at opacity=1
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.layerTmpFbo);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        drawIntoCurrentTarget(1.0);

        // Composite layerTmpTex over curTex using exact W3C blend mode into altFbo
        gl.bindFramebuffer(gl.FRAMEBUFFER, altFbo);
        gl.disable(gl.BLEND);
        gl.useProgram(this.blendProg);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, curTex);
        gl.uniform1i(this.blendLocs.uBackdropTex, 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.layerTmpTex);
        gl.uniform1i(this.blendLocs.uSourceTex, 1);
        gl.uniform1i(this.blendLocs.uBlendMode, blendModeId);
        gl.uniform1f(this.blendLocs.uSourceOpacity, layer.opacity);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        // Swap ping-pong accumulation buffers
        const prevFbo = curFbo;
        const prevTex = curTex;
        curFbo = altFbo;
        curTex = altTex;
        altFbo = prevFbo;
        altTex = prevTex;

        // Restore tile shader for remaining normal layers
        gl.activeTexture(gl.TEXTURE0);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        setupTileProgram();
      }
    }

    // 3. Apply Procreate/DrifterStudio dual-pass paper grain (Multiply + Color Burn + Soft Light) on GPU
    if (usePaperFbo && paperPair && this.paperPostProg && curTex) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pxW, pxH);
      gl.disable(gl.BLEND);
      gl.useProgram(this.paperPostProg);

      const clampedStrength = Math.max(0, Math.min(1.4, paperTextureStrength));
      const isWatercolorRag =
        paperTexture === 'cold-press' ||
        paperTexture === 'rough-watercolor' ||
        paperTexture === 'hot-press';
      const multAlpha = isDarkBg
        ? Math.min(0.4, clampedStrength * 0.28)
        : Math.min(0.72, clampedStrength * (paperTexture === 'rough-watercolor' ? 0.56 : 0.46));
      const burnAlpha =
        !isDarkBg && isWatercolorRag && clampedStrength > 0.12
          ? Math.min(
              0.32,
              clampedStrength *
                (paperTexture === 'rough-watercolor'
                  ? 0.26
                  : paperTexture === 'cold-press'
                  ? 0.2
                  : 0.12)
            )
          : 0.0;
      const reliefAlpha = !paperReliefEnabled
        ? 0.0
        : paperReliefIntensity !== undefined
        ? Math.min(0.75, Math.max(0, paperReliefIntensity))
        : Math.min(
            0.58,
            clampedStrength * (paperTexture === 'rough-watercolor' ? 0.46 : 0.36)
          );

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, curTex);
      gl.uniform1i(this.paperPostLocs.uFboTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, paperPair.baseTex);
      gl.uniform1i(this.paperPostLocs.uPaperBaseTex, 1);

      if (reliefAlpha > 0.001) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, paperPair.reliefTex);
        gl.uniform1i(this.paperPostLocs.uPaperReliefTex, 2);
      }

      gl.uniform2f(this.paperPostLocs.uViewportCss, cssWidth, cssHeight);
      gl.uniform2f(this.paperPostLocs.uDocSize, canvasWidth, canvasHeight);
      gl.uniform2f(this.paperPostLocs.uPan, viewport.x, viewport.y);
      gl.uniform1f(this.paperPostLocs.uScale, viewport.scale);
      gl.uniform1f(this.paperPostLocs.uRotation, rot);
      gl.uniform1f(this.paperPostLocs.uMirror, mirrorVal);
      gl.uniform1f(this.paperPostLocs.uIsDarkBg, isDarkBg ? 1.0 : 0.0);
      gl.uniform1f(this.paperPostLocs.uMultAlpha, multAlpha);
      gl.uniform1f(this.paperPostLocs.uBurnAlpha, burnAlpha);
      gl.uniform1f(this.paperPostLocs.uReliefAlpha, reliefAlpha);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.BLEND);
    } else if (useBlendFbos && this.blendProg && curTex) {
      // Blit final blended framebuffer directly to screen (zero paper shader overhead)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, pxW, pxH);
      gl.disable(gl.BLEND);
      gl.useProgram(this.blendProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, curTex);
      gl.uniform1i(this.blendLocs.uBackdropTex, 0);
      gl.uniform1i(this.blendLocs.uBlendMode, -1);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.enable(gl.BLEND);
    }

    gl.bindVertexArray(null);
    return true;
  }

  public dispose(): void {
    this.clearAllTextures();
    const gl = this.gl;
    if (gl) {
      for (const pair of this.paperTextures.values()) {
        gl.deleteTexture(pair.baseTex);
        gl.deleteTexture(pair.reliefTex);
      }
      this.paperTextures.clear();
      if (this.paperFboTex) gl.deleteTexture(this.paperFboTex);
      if (this.paperFbo) gl.deleteFramebuffer(this.paperFbo);
      if (this.blendAltTex) gl.deleteTexture(this.blendAltTex);
      if (this.blendAltFbo) gl.deleteFramebuffer(this.blendAltFbo);
      if (this.layerTmpTex) gl.deleteTexture(this.layerTmpTex);
      if (this.layerTmpFbo) gl.deleteFramebuffer(this.layerTmpFbo);
      if (this.backdropProg) gl.deleteProgram(this.backdropProg);
      if (this.tileProg) gl.deleteProgram(this.tileProg);
      if (this.blendProg) gl.deleteProgram(this.blendProg);
      if (this.paperPostProg) gl.deleteProgram(this.paperPostProg);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.vbo) gl.deleteBuffer(this.vbo);
    }
    this.paperFbo = null;
    this.paperFboTex = null;
    this.blendAltFbo = null;
    this.blendAltTex = null;
    this.layerTmpFbo = null;
    this.layerTmpTex = null;
    this.blendFboW = 0;
    this.blendFboH = 0;
    if (this.unsubscribePaperLoaded) {
      this.unsubscribePaperLoaded();
      this.unsubscribePaperLoaded = null;
    }
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.gl = null;
  }
}
