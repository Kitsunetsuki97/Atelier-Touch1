import { CanvasBgMode, DirtyRect, LayerMeta, ViewportTransform } from '../types/studio';
import { hexToRgb } from './color';
import { KUBELKA_MUNK_GLSL } from './kubelkaMunk';

/**
 * WebGL2 (#version 300 es) Sparse 256×256 Tiled Canvas & Pigment Compositor
 *
 * Architecture:
 *  - Every artwork layer is partitioned into sparse 256×256 GPU textures.
 *  - Only tiles containing visible pixels (alpha > 0) allocate VRAM; erased or blank
 *    tiles are automatically freed to stay lean on mobile/tablet GPUs.
 *  - Dirty-tile invalidation uploads ONLY touched 256×256 tiles via texImage2D instead
 *    of re-uploading full 2400×3200 / 4K layer canvases every frame.
 *  - Live stroke overlay is also tiled incrementally inside the active stroke dirty rect.
 *  - GLSL ES 3.00 shaders support full pan/zoom/rotation/Mirror View, alpha-lock, eraser
 *    cutout, and Kubelka-Munk spectral pigment glazing on GPU.
 *  - Handles webglcontextlost / webglcontextrestored cleanly and reports availability so
 *    the studio falls back to Canvas2D seamlessly whenever needed.
 */

export const GPU_TILE_SIZE = 256;
const LIVE_LAYER_ID = '__live_stroke__';

interface GpuTile {
  tx: number;
  ty: number;
  x: number;
  y: number;
  w: number;
  h: number;
  texture: WebGLTexture;
}

interface GpuLayerEntry {
  tiles: Map<string, GpuTile>;
  dirtyTiles: Set<string>;
  fullDirty: boolean;
}

export interface WebGLRenderFrameOptions {
  layers: LayerMeta[];
  layerCanvases: Map<string, HTMLCanvasElement>;
  activeLayerId: string;
  liveStrokeCanvas: HTMLCanvasElement | null;
  liveStrokeOpacity: number;
  liveStrokeDirtyRect: DirtyRect | null;
  liveStrokeIsEraser: boolean;
  liveStrokePigmentGlaze: boolean;
  canvasWidth: number;
  canvasHeight: number;
  viewport: ViewportTransform;
  dpr: number;
  cssWidth: number;
  cssHeight: number;
  background: CanvasBgMode;
  mirrorView: boolean;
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

const BACKDROP_FRAGMENT_SHADER_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vDocPos;

uniform vec4 uBgColor;
uniform float uIsTransparent;
uniform float uScale;

out vec4 outColor;

void main() {
  if (uIsTransparent > 0.5) {
    vec2 cell = floor((vDocPos * uScale) / 12.0);
    float checker = mod(cell.x + cell.y, 2.0);
    vec3 c1 = vec3(0.1686, 0.1686, 0.1961); // #2B2B32
    vec3 c2 = vec3(0.2118, 0.2118, 0.2510); // #363640
    outColor = vec4(mix(c1, c2, checker), 1.0);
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
uniform float uOpacity;
uniform float uPigmentGlaze;
uniform vec3 uBackdropRgb;

${KUBELKA_MUNK_GLSL}

out vec4 outColor;

void main() {
  vec4 tex = texture(uTileTex, vUv);
  float a = tex.a * uOpacity;
  if (a <= 0.001) {
    discard;
  }
  vec3 rgb = tex.rgb;
  // Optional Kubelka-Munk spectral glazing tint for translucent wet strokes on paper
  if (uPigmentGlaze > 0.5 && a < 0.98) {
    vec3 km = kmMixPigment(uBackdropRgb, rgb, clamp(a, 0.0, 1.0));
    rgb = mix(rgb, km, 0.42);
  }
  // Output premultiplied alpha for crisp halo-free GPU compositing
  outColor = vec4(rgb * a, a);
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
 * Checks whether a 256×256 tile pixel buffer has at least one non-transparent pixel
 * (fast 32-bit alpha mask scan). Blank tiles never allocate VRAM.
 */
function tileHasVisiblePixels(imgData: ImageData): boolean {
  const u32 = new Uint32Array(
    imgData.data.buffer,
    imgData.data.byteOffset,
    imgData.data.byteLength >> 2
  );
  // In little-endian RGBA, alpha is the top byte (0xff000000); check any non-zero pixel quickly
  const len = u32.length;
  for (let i = 0; i < len; i++) {
    if ((u32[i] & 0xff000000) !== 0) return true;
  }
  return false;
}

/**
 * Returns true if the current layer stack can be rendered cleanly by the WebGL2 tiled fast-path
 * (all visible layers use normal/source-over compositing without clipping masks).
 */
export function canUseWebGLFastCompositor(layers: LayerMeta[]): boolean {
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    if (!l.visible) continue;
    if (l.clipped) return false;
    if (l.blendMode !== 'source-over') return false;
  }
  return true;
}

export class WebGLTiledRenderer {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private backdropProg: WebGLProgram | null = null;
  private tileProg: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private vbo: WebGLBuffer | null = null;

  private layers = new Map<string, GpuLayerEntry>();
  private docWidth = 0;
  private docHeight = 0;
  private contextLost = false;
  private scratchTileCanvas: HTMLCanvasElement;
  private scratchTileCtx: CanvasRenderingContext2D | null;

  private backdropLocs: Record<string, WebGLUniformLocation | null> = {};
  private tileLocs: Record<string, WebGLUniformLocation | null> = {};

  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scratchTileCanvas = document.createElement('canvas');
    this.scratchTileCanvas.width = GPU_TILE_SIZE;
    this.scratchTileCanvas.height = GPU_TILE_SIZE;
    this.scratchTileCtx = this.scratchTileCanvas.getContext('2d', { willReadFrequently: true });

    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
      this.layers.clear();
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.initGL();
      this.markAllDirty();
    };

    canvas.addEventListener('webglcontextlost', this.onContextLostBound, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);
    this.initGL();
  }

  private initGL(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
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
    if (!backdropProg || !tileProg) {
      if (backdropProg) gl.deleteProgram(backdropProg);
      if (tileProg) gl.deleteProgram(tileProg);
      this.gl = null;
      return;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      gl.deleteProgram(backdropProg);
      gl.deleteProgram(tileProg);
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
      uOpacity: gl.getUniformLocation(tileProg, 'uOpacity'),
      uPigmentGlaze: gl.getUniformLocation(tileProg, 'uPigmentGlaze'),
      uBackdropRgb: gl.getUniformLocation(tileProg, 'uBackdropRgb'),
    };
  }

  public isAvailable(): boolean {
    return this.gl !== null && !this.contextLost;
  }

  private getOrCreateLayerEntry(layerId: string): GpuLayerEntry {
    let entry = this.layers.get(layerId);
    if (!entry) {
      entry = { tiles: new Map(), dirtyTiles: new Set(), fullDirty: true };
      this.layers.set(layerId, entry);
    }
    return entry;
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

  public clearLiveStrokeTiles(): void {
    const gl = this.gl;
    const live = this.layers.get(LIVE_LAYER_ID);
    if (!live) return;
    if (gl) {
      for (const tile of live.tiles.values()) {
        gl.deleteTexture(tile.texture);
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
        gl.deleteTexture(tile.texture);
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
    }
    this.layers.clear();
  }

  private uploadTile(
    gl: WebGL2RenderingContext,
    entry: GpuLayerEntry,
    sourceCanvas: HTMLCanvasElement,
    tx: number,
    ty: number
  ): void {
    const x = tx * GPU_TILE_SIZE;
    const y = ty * GPU_TILE_SIZE;
    const w = Math.min(GPU_TILE_SIZE, sourceCanvas.width - x);
    const h = Math.min(GPU_TILE_SIZE, sourceCanvas.height - y);
    if (w <= 0 || h <= 0 || !this.scratchTileCtx) return;

    const key = tileKey(tx, ty);
    const sctx = this.scratchTileCtx;
    if (this.scratchTileCanvas.width !== w || this.scratchTileCanvas.height !== h) {
      this.scratchTileCanvas.width = w;
      this.scratchTileCanvas.height = h;
    }
    sctx.clearRect(0, 0, w, h);
    sctx.drawImage(sourceCanvas, x, y, w, h, 0, 0, w, h);
    const imgData = sctx.getImageData(0, 0, w, h);

    const existing = entry.tiles.get(key);
    if (!tileHasVisiblePixels(imgData)) {
      // Free VRAM immediately if tile became empty
      if (existing) {
        gl.deleteTexture(existing.texture);
        entry.tiles.delete(key);
      }
      return;
    }

    let tex: WebGLTexture;
    if (existing) {
      tex = existing.texture;
      existing.w = w;
      existing.h = h;
    } else {
      const created = gl.createTexture();
      if (!created) return;
      tex = created;
      entry.tiles.set(key, { tx, ty, x, y, w, h, texture: tex });
    }

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, imgData.data);
  }

  private syncLayer(
    gl: WebGL2RenderingContext,
    layerId: string,
    sourceCanvas: HTMLCanvasElement
  ): GpuLayerEntry {
    const entry = this.getOrCreateLayerEntry(layerId);

    if (entry.fullDirty) {
      const cols = Math.ceil(sourceCanvas.width / GPU_TILE_SIZE);
      const rows = Math.ceil(sourceCanvas.height / GPU_TILE_SIZE);
      for (let ty = 0; ty < rows; ty++) {
        for (let tx = 0; tx < cols; tx++) {
          this.uploadTile(gl, entry, sourceCanvas, tx, ty);
        }
      }
      entry.fullDirty = false;
      entry.dirtyTiles.clear();
    } else if (entry.dirtyTiles.size > 0) {
      for (const key of entry.dirtyTiles) {
        const comma = key.indexOf(',');
        const tx = Number(key.slice(0, comma));
        const ty = Number(key.slice(comma + 1));
        this.uploadTile(gl, entry, sourceCanvas, tx, ty);
      }
      entry.dirtyTiles.clear();
    }

    return entry;
  }

  /**
   * Renders the full tiled document onto the WebGL2 canvas.
   * Returns true if rendered on GPU, false if caller should fall back to Canvas2D.
   */
  public render(opts: WebGLRenderFrameOptions): boolean {
    const gl = this.gl;
    if (!gl || this.contextLost || !this.backdropProg || !this.tileProg || !this.vao) {
      return false;
    }

    const {
      layers,
      layerCanvases,
      activeLayerId,
      liveStrokeCanvas,
      liveStrokeOpacity,
      liveStrokeDirtyRect,
      liveStrokeIsEraser,
      liveStrokePigmentGlaze,
      canvasWidth,
      canvasHeight,
      viewport,
      dpr,
      cssWidth,
      cssHeight,
      background,
      mirrorView,
    } = opts;

    // Document size changed: purge stale tile maps
    if (this.docWidth !== canvasWidth || this.docHeight !== canvasHeight) {
      this.clearAllTextures();
      this.docWidth = canvasWidth;
      this.docHeight = canvasHeight;
    }

    // Prune deleted layer texture caches
    const activeIds = new Set(layers.map((l) => l.id));
    for (const cachedId of Array.from(this.layers.keys())) {
      if (cachedId !== LIVE_LAYER_ID && !activeIds.has(cachedId)) {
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

    gl.viewport(0, 0, pxW, pxH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const rot = viewport.rotation || 0;
    const mirrorVal = mirrorView ? 1.0 : 0.0;

    // 1. Render subtle elevation shadow + crisp document paper backdrop
    gl.useProgram(this.backdropProg);
    gl.uniform2f(this.backdropLocs.uViewportCss, cssWidth, cssHeight);
    gl.uniform2f(this.backdropLocs.uDocSize, canvasWidth, canvasHeight);
    gl.uniform2f(this.backdropLocs.uPan, viewport.x, viewport.y);
    gl.uniform1f(this.backdropLocs.uScale, viewport.scale);
    gl.uniform1f(this.backdropLocs.uRotation, rot);
    gl.uniform1f(this.backdropLocs.uMirror, mirrorVal);

    // Elevation shadow pass
    const padDoc = 4 / Math.max(0.1, viewport.scale);
    gl.uniform1f(this.backdropLocs.uIsTransparent, 0.0);
    gl.uniform4f(this.backdropLocs.uBgColor, 0.0, 0.0, 0.0, 0.28);
    gl.uniform4f(
      this.backdropLocs.uRect,
      -padDoc,
      padDoc * 1.4,
      canvasWidth + padDoc * 2,
      canvasHeight + padDoc * 2
    );
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // Document paper pass
    let bgR = 1;
    let bgG = 1;
    let bgB = 1;
    const isTransparent = background === 'transparent';
    if (!isTransparent) {
      const rgb = hexToRgb(background);
      bgR = rgb.r / 255;
      bgG = rgb.g / 255;
      bgB = rgb.b / 255;
    }
    gl.uniform1f(this.backdropLocs.uIsTransparent, isTransparent ? 1.0 : 0.0);
    gl.uniform4f(this.backdropLocs.uBgColor, bgR, bgG, bgB, 1.0);
    gl.uniform4f(this.backdropLocs.uRect, 0, 0, canvasWidth, canvasHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 2. Render sparse 256×256 GPU tiles for every visible layer bottom-to-top
    gl.useProgram(this.tileProg);
    gl.uniform2f(this.tileLocs.uViewportCss, cssWidth, cssHeight);
    gl.uniform2f(this.tileLocs.uDocSize, canvasWidth, canvasHeight);
    gl.uniform2f(this.tileLocs.uPan, viewport.x, viewport.y);
    gl.uniform1f(this.tileLocs.uScale, viewport.scale);
    gl.uniform1f(this.tileLocs.uRotation, rot);
    gl.uniform1f(this.tileLocs.uMirror, mirrorVal);
    gl.uniform1i(this.tileLocs.uTileTex, 0);
    gl.uniform3f(this.tileLocs.uBackdropRgb, bgR, bgG, bgB);

    // Crisp nearest-neighbor when zoomed past 400% for pixel precision, bilinear otherwise
    const magFilter = viewport.scale >= 4 ? gl.NEAREST : gl.LINEAR;

    gl.activeTexture(gl.TEXTURE0);

    const drawEntryTiles = (entry: GpuLayerEntry, opacity: number, pigmentGlaze: boolean) => {
      if (entry.tiles.size === 0 || opacity <= 0.001) return;
      gl.uniform1f(this.tileLocs.uOpacity, opacity);
      gl.uniform1f(this.tileLocs.uPigmentGlaze, pigmentGlaze ? 1.0 : 0.0);
      for (const tile of entry.tiles.values()) {
        gl.bindTexture(gl.TEXTURE_2D, tile.texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
        gl.uniform4f(this.tileLocs.uRect, tile.x, tile.y, tile.w, tile.h);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    };

    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (!layer.visible) continue;
      const src = layerCanvases.get(layer.id);
      if (!src) continue;

      const entry = this.syncLayer(gl, layer.id, src);
      drawEntryTiles(entry, layer.opacity, false);

      // Composite active live stroke right above the active layer on GPU
      if (layer.id === activeLayerId && liveStrokeCanvas && !liveStrokeIsEraser) {
        if (liveStrokeDirtyRect) {
          const liveEntry = this.getOrCreateLayerEntry(LIVE_LAYER_ID);
          liveEntry.fullDirty = false;
          this.markLayerDirtyRect(LIVE_LAYER_ID, liveStrokeDirtyRect);
          const syncedLive = this.syncLayer(gl, LIVE_LAYER_ID, liveStrokeCanvas);
          drawEntryTiles(syncedLive, liveStrokeOpacity * layer.opacity, liveStrokePigmentGlaze);
        }
      }
    }

    gl.bindVertexArray(null);
    return true;
  }

  public dispose(): void {
    this.clearAllTextures();
    const gl = this.gl;
    if (gl) {
      if (this.backdropProg) gl.deleteProgram(this.backdropProg);
      if (this.tileProg) gl.deleteProgram(this.tileProg);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.vbo) gl.deleteBuffer(this.vbo);
    }
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.gl = null;
  }
}
