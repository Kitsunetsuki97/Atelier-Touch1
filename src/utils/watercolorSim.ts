import { DirtyRect, PaperTextureMode } from '../types/studio';
import { clamp, hexToRgb } from './color';

/* ─── Fast Deterministic Paper Height & Fiber Field ─── */

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmPaper(x: number, y: number, seed: number): number {
  const n1 = valueNoise2D(x, y, seed);
  const n2 = valueNoise2D(x * 2.07 + 13.7, y * 2.07 + 7.3, seed + 31);
  const n3 = valueNoise2D(x * 4.21 + 29.1, y * 4.21 + 19.4, seed + 67);
  return n1 * 0.52 + n2 * 0.31 + n3 * 0.17;
}

/* 8-connected Moore neighborhood distance weights */
const NBR_W = [1.0, 1.0, 1.0, 1.0, 0.68, 0.68, 0.68, 0.68];

const WATER_THRESHOLD = 0.045;
const MOBILE_EPS = 0.0008;
const SETTLE_SNAP_EPS = 0.0022;

export class WatercolorFluidSim {
  public width = 0;
  public height = 0;
  public docWidth = 0;
  public docHeight = 0;
  public scale = 0.2;
  public layerId: string | null = null;
  public paperTexture: PaperTextureMode = 'cold-press';

  // Authoritative water & pigment simulation buffers (premultiplied pigment densities 0..1)
  public water: Float32Array = new Float32Array(0);
  private nextWater: Float32Array = new Float32Array(0);
  private heightField: Float32Array = new Float32Array(0);
  private basinField: Float32Array = new Float32Array(0);
  private microJitter: Float32Array = new Float32Array(0);
  private edgeProximity: Float32Array = new Float32Array(0);
  private edgePin: Float32Array = new Float32Array(0);
  private poolAccum: Float32Array = new Float32Array(0);
  private paperRoughness = 0.78;

  // Reusable per-step neighbor scratch (zero GC allocations inside step())
  private readonly cArr = new Float32Array(8);
  private readonly nbrOffsets = new Int32Array(8);

  // Mobile (suspended in water film) pigment
  private mR: Float32Array = new Float32Array(0);
  private mG: Float32Array = new Float32Array(0);
  private mB: Float32Array = new Float32Array(0);
  private mA: Float32Array = new Float32Array(0);

  // Ping-pong next-step scratch buffers for mobile pigment
  private nR: Float32Array = new Float32Array(0);
  private nG: Float32Array = new Float32Array(0);
  private nB: Float32Array = new Float32Array(0);
  private nA: Float32Array = new Float32Array(0);

  // Settled (absorbed into cold-press paper valleys) pigment — stays in sim until baked to layer
  private sR: Float32Array = new Float32Array(0);
  private sG: Float32Array = new Float32Array(0);
  private sB: Float32Array = new Float32Array(0);
  private sA: Float32Array = new Float32Array(0);

  // Output offscreen canvases for zero-GC compositing
  public waterCanvas: HTMLCanvasElement;
  private waterCtx: CanvasRenderingContext2D | null;
  private waterImgData: ImageData | null = null;

  public pigmentCanvas: HTMLCanvasElement;
  private pigmentCtx: CanvasRenderingContext2D | null;
  private pigmentImgData: ImageData | null = null;

  // Scratch canvas for downscaling stroke/reactivation masks cleanly
  private transferCanvas: HTMLCanvasElement;
  private transferCtx: CanvasRenderingContext2D | null;

  // Active simulation bounds (cells with mobile pigment)
  private actMinX = 0;
  private actMinY = 0;
  private actMaxX = -1;
  private actMaxY = -1;

  // Total visual pigment bounds (mobile + settled, for minimal baking dirty rect)
  private visMinX = 0;
  private visMinY = 0;
  private visMaxX = -1;
  private visMaxY = -1;

  private hasWaterFlag = false;
  private hasPigmentFlag = false;
  private isFlowingFlag = false;
  private paused = false;
  private stepCount = 0;
  private lastActivityMs = 0;
  private granulationDensity = 0.45;
  private wetEdgeBleedRadius = 0.42;

  constructor() {
    this.waterCanvas = document.createElement('canvas');
    this.waterCtx = this.waterCanvas.getContext('2d', { willReadFrequently: true });
    this.pigmentCanvas = document.createElement('canvas');
    this.pigmentCtx = this.pigmentCanvas.getContext('2d', { willReadFrequently: true });
    this.transferCanvas = document.createElement('canvas');
    this.transferCtx = this.transferCanvas.getContext('2d', { willReadFrequently: true });
  }

  public ensureGrid(
    docWidth: number,
    docHeight: number,
    layerId: string,
    paperTexture: PaperTextureMode
  ): boolean {
    const targetScale = Math.min(0.24, 420 / Math.max(1, docWidth, docHeight));
    const gw = Math.max(8, Math.round(docWidth * targetScale));
    const gh = Math.max(8, Math.round(docHeight * targetScale));
    const dimsChanged =
      this.width !== gw ||
      this.height !== gh ||
      this.docWidth !== docWidth ||
      this.docHeight !== docHeight;

    if (dimsChanged) {
      this.width = gw;
      this.height = gh;
      this.docWidth = docWidth;
      this.docHeight = docHeight;
      this.scale = gw / Math.max(1, docWidth);

      const n = gw * gh;
      this.water = new Float32Array(n);
      this.nextWater = new Float32Array(n);
      this.heightField = new Float32Array(n);
      this.basinField = new Float32Array(n);
      this.microJitter = new Float32Array(n);
      this.edgeProximity = new Float32Array(n);
      this.edgePin = new Float32Array(n);
      this.poolAccum = new Float32Array(n);
      this.mR = new Float32Array(n);
      this.mG = new Float32Array(n);
      this.mB = new Float32Array(n);
      this.mA = new Float32Array(n);
      this.nR = new Float32Array(n);
      this.nG = new Float32Array(n);
      this.nB = new Float32Array(n);
      this.nA = new Float32Array(n);
      this.sR = new Float32Array(n);
      this.sG = new Float32Array(n);
      this.sB = new Float32Array(n);
      this.sA = new Float32Array(n);

      this.waterCanvas.width = gw;
      this.waterCanvas.height = gh;
      this.waterImgData = this.waterCtx ? this.waterCtx.createImageData(gw, gh) : null;

      this.pigmentCanvas.width = gw;
      this.pigmentCanvas.height = gh;
      this.pigmentImgData = this.pigmentCtx ? this.pigmentCtx.createImageData(gw, gh) : null;

      this.transferCanvas.width = gw;
      this.transferCanvas.height = gh;

      this.paperTexture = paperTexture;
      this.rebuildPaperHeightField(paperTexture);
      this.resetBounds();
      this.hasWaterFlag = false;
      this.hasPigmentFlag = false;
      this.isFlowingFlag = false;
      this.layerId = layerId;
      return true;
    }

    if (this.paperTexture !== paperTexture) {
      this.paperTexture = paperTexture;
      this.rebuildPaperHeightField(paperTexture);
    }

    if (this.layerId !== null && this.layerId !== layerId) {
      this.clearAll();
    }
    this.layerId = layerId;
    return false;
  }

  public setPaperTexture(paperTexture: PaperTextureMode): void {
    if (this.paperTexture === paperTexture) return;
    this.paperTexture = paperTexture;
    if (this.width > 0 && this.height > 0) {
      this.rebuildPaperHeightField(paperTexture);
    }
  }

  private rebuildPaperHeightField(mode: PaperTextureMode): void {
    const w = this.width;
    const h = this.height;
    const hf = this.heightField;
    const mj = this.microJitter;

    let freq = 0.28;
    let roughness = 0.78;
    if (mode === 'rough-watercolor') {
      freq = 0.22;
      roughness = 1.0;
    } else if (mode === 'cold-press') {
      freq = 0.29;
      roughness = 0.88;
    } else if (mode === 'hot-press') {
      freq = 0.4;
      roughness = 0.48;
    } else if (mode === 'sketch') {
      freq = 0.36;
      roughness = 0.58;
    } else if (mode === 'canvas-weave') {
      freq = 0.34;
      roughness = 0.74;
    } else if (mode === 'laid-charcoal') {
      freq = 0.32;
      roughness = 0.7;
    } else {
      // Even on default smooth paper, retain gentle cold-press cotton tooth so watercolor blooms & granulation stay tactile
      freq = 0.34;
      roughness = 0.44;
    }
    this.paperRoughness = roughness;

    const bf = this.basinField;

    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        let v = fbmPaper(x * freq, y * freq, 9137);
        if (mode === 'canvas-weave') {
          const weave = 0.5 + 0.5 * Math.cos(x * 1.15) * Math.cos(y * 1.15);
          v = v * 0.55 + weave * 0.45;
        } else if (mode === 'laid-charcoal') {
          const ribs = 0.5 + 0.5 * Math.sin(y * 1.35);
          v = v * 0.65 + ribs * 0.35;
        } else {
          // Subtle anisotropic cotton fiber grain for organic capillary tendrils & micro-basins
          const fiberA = valueNoise2D(x * freq * 1.65 + 4.1, y * freq * 0.72 + 11.3, 5171);
          const fiberB = valueNoise2D(x * freq * 0.78 + 19.7, y * freq * 1.58 + 2.9, 6329);
          v = v * 0.76 + (fiberA * 0.52 + fiberB * 0.48) * 0.24;
        }
        // Subtle contrast curve around mid-tone so valleys and peaks guide capillary flow visibly
        const shaped = clamp((v - 0.5) * (1 + roughness * 0.82) + 0.5, 0, 1);
        hf[row + x] = shaped;
        mj[row + x] = hash2D(x, y, 4219);
      }
    }

    // Precompute local micro-basin concavity field (8-neighbor Laplacian depression + valley depth)
    // Used in step() and renderPigmentPatch() for O(1) hydraulic pigment pooling & flocculation
    const basinScale = 0.58 + roughness * 0.42;
    for (let y = 0; y < h; y++) {
      const ym = y > 0 ? y - 1 : 0;
      const yp = y < h - 1 ? y + 1 : h - 1;
      const row = y * w;
      const rowM = ym * w;
      const rowP = yp * w;
      for (let x = 0; x < w; x++) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const hi = hf[row + x];
        const avgNbrH =
          (hf[row + xm] +
            hf[row + xp] +
            hf[rowM + x] +
            hf[rowP + x] +
            (hf[rowM + xm] + hf[rowM + xp] + hf[rowP + xm] + hf[rowP + xp]) * 0.7) /
          6.8;
        const concavity = clamp((avgNbrH - hi) * 4.2, 0, 1);
        const valley = 1 - hi;
        bf[row + x] = clamp((concavity * 0.62 + valley * valley * 0.38) * basinScale, 0, 1);
      }
    }
  }

  private resetBounds(): void {
    this.actMinX = this.width;
    this.actMinY = this.height;
    this.actMaxX = -1;
    this.actMaxY = -1;
    this.visMinX = this.width;
    this.visMinY = this.height;
    this.visMaxX = -1;
    this.visMaxY = -1;
  }

  public hasWater(): boolean {
    return this.hasWaterFlag;
  }

  public hasVisualPigment(): boolean {
    return this.hasPigmentFlag;
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public hasPendingFlow(): boolean {
    return this.isFlowingFlag && this.actMaxX >= this.actMinX && this.actMaxY >= this.actMinY;
  }

  public isActive(): boolean {
    return !this.paused && this.isFlowingFlag && this.actMaxX >= this.actMinX && this.actMaxY >= this.actMinY;
  }

  public getLastActivityMs(): number {
    return this.lastActivityMs;
  }

  public sampleMoisture(docX: number, docY: number): number {
    if (!this.hasWaterFlag || this.width <= 0 || this.height <= 0) return 0;
    const gx = Math.floor(docX * this.scale);
    const gy = Math.floor(docY * this.scale);
    if (gx < 0 || gy < 0 || gx >= this.width || gy >= this.height) return 0;
    return this.water[gy * this.width + gx];
  }

  public getVisualDirtyRectDoc(): DirtyRect | null {
    if (!this.hasPigmentFlag || this.visMaxX < this.visMinX || this.visMaxY < this.visMinY) {
      return null;
    }
    const invS = 1 / Math.max(0.0001, this.scale);
    const pad = Math.ceil(invS * 2.5) + 4;
    const x0 = clamp(Math.floor(this.visMinX * invS) - pad, 0, this.docWidth);
    const y0 = clamp(Math.floor(this.visMinY * invS) - pad, 0, this.docHeight);
    const x1 = clamp(Math.ceil((this.visMaxX + 1) * invS) + pad, 0, this.docWidth);
    const y1 = clamp(Math.ceil((this.visMaxY + 1) * invS) + pad, 0, this.docHeight);
    if (x1 <= x0 || y1 <= y0) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  public clearPigmentOnly(): void {
    if (!this.hasPigmentFlag && !this.isFlowingFlag) return;
    if (this.visMaxX >= this.visMinX && this.visMaxY >= this.visMinY) {
      const w = this.width;
      const x0 = clamp(this.visMinX - 2, 0, w - 1);
      const y0 = clamp(this.visMinY - 2, 0, this.height - 1);
      const x1 = clamp(this.visMaxX + 2, 0, w - 1);
      const y1 = clamp(this.visMaxY + 2, 0, this.height - 1);
      for (let y = y0; y <= y1; y++) {
        const start = y * w + x0;
        const end = y * w + x1 + 1;
        this.mR.fill(0, start, end);
        this.mG.fill(0, start, end);
        this.mB.fill(0, start, end);
        this.mA.fill(0, start, end);
        this.sR.fill(0, start, end);
        this.sG.fill(0, start, end);
        this.sB.fill(0, start, end);
        this.sA.fill(0, start, end);
        this.edgePin.fill(0, start, end);
        this.poolAccum.fill(0, start, end);
        if (this.pigmentImgData) {
          this.pigmentImgData.data.fill(0, start * 4, end * 4);
        }
      }
      this.pigmentCtx?.clearRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    } else {
      this.mR.fill(0);
      this.mG.fill(0);
      this.mB.fill(0);
      this.mA.fill(0);
      this.sR.fill(0);
      this.sG.fill(0);
      this.sB.fill(0);
      this.sA.fill(0);
      this.edgePin.fill(0);
      this.poolAccum.fill(0);
      this.pigmentImgData?.data.fill(0);
      this.pigmentCtx?.clearRect(0, 0, this.width, this.height);
    }
    this.resetBounds();
    this.hasPigmentFlag = false;
    this.isFlowingFlag = false;
  }

  public clearAll(): void {
    this.water.fill(0);
    this.nextWater.fill(0);
    this.edgeProximity.fill(0);
    this.edgePin.fill(0);
    this.poolAccum.fill(0);
    this.mR.fill(0);
    this.mG.fill(0);
    this.mB.fill(0);
    this.mA.fill(0);
    this.nR.fill(0);
    this.nG.fill(0);
    this.nB.fill(0);
    this.nA.fill(0);
    this.sR.fill(0);
    this.sG.fill(0);
    this.sB.fill(0);
    this.sA.fill(0);
    this.waterImgData?.data.fill(0);
    this.pigmentImgData?.data.fill(0);
    this.waterCtx?.clearRect(0, 0, this.width, this.height);
    this.pigmentCtx?.clearRect(0, 0, this.width, this.height);
    this.resetBounds();
    this.hasWaterFlag = false;
    this.hasPigmentFlag = false;
    this.isFlowingFlag = false;
    this.layerId = null;
  }

  private renderWaterPatch(x0: number, y0: number, x1: number, y1: number): void {
    if (!this.waterCtx || !this.waterImgData) return;
    const w = this.width;
    const rx0 = clamp(x0, 0, w - 1);
    const ry0 = clamp(y0, 0, this.height - 1);
    const rx1 = clamp(x1, rx0, w - 1);
    const ry1 = clamp(y1, ry0, this.height - 1);
    const data = this.waterImgData.data;
    const water = this.water;
    const hf = this.heightField;

    for (let y = ry0; y <= ry1; y++) {
      const row = y * w;
      for (let x = rx0; x <= rx1; x++) {
        const idx = row + x;
        const val = water[idx];
        const off = idx * 4;
        if (val <= 0.015) {
          data[off + 3] = 0;
        } else {
          // Subtle glistening sky-water sheen modulated slightly by paper hills
          const sheen = 0.88 + 0.12 * hf[idx];
          data[off] = 96;
          data[off + 1] = 184;
          data[off + 2] = 245;
          data[off + 3] = clamp(Math.round(val * sheen * 255), 0, 255);
        }
      }
    }
    this.waterCtx.putImageData(
      this.waterImgData,
      0,
      0,
      rx0,
      ry0,
      rx1 - rx0 + 1,
      ry1 - ry0 + 1
    );
  }

  public depositWaterDab(
    docX: number,
    docY: number,
    docRadius: number,
    alpha: number,
    selectionClip?: ((ctx: CanvasRenderingContext2D) => void) | null
  ): void {
    if (this.width <= 0 || this.height <= 0) return;
    if (selectionClip) {
      // Honor active selection via transferCanvas rasterization
      const r = Math.max(2, docRadius * this.scale);
      const gx = docX * this.scale;
      const gy = docY * this.scale;
      const x0 = clamp(Math.floor(gx - r - 1), 0, this.width - 1);
      const y0 = clamp(Math.floor(gy - r - 1), 0, this.height - 1);
      const x1 = clamp(Math.ceil(gx + r + 1), 0, this.width - 1);
      const y1 = clamp(Math.ceil(gy + r + 1), 0, this.height - 1);
      const rw = x1 - x0 + 1;
      const rh = y1 - y0 + 1;
      const tctx = this.transferCtx;
      if (!tctx || rw <= 0 || rh <= 0) return;
      tctx.clearRect(x0, y0, rw, rh);
      tctx.save();
      tctx.scale(this.scale, this.scale);
      selectionClip(tctx);
      tctx.setTransform(1, 0, 0, 1, 0, 0);
      const a = clamp(alpha, 0.12, 0.96);
      const grad = tctx.createRadialGradient(gx, gy, r * 0.14, gx, gy, r);
      grad.addColorStop(0, `rgba(255,255,255,${a.toFixed(3)})`);
      grad.addColorStop(0.72, `rgba(255,255,255,${(a * 0.78).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      tctx.fillStyle = grad;
      tctx.beginPath();
      tctx.arc(gx, gy, r, 0, Math.PI * 2);
      tctx.fill();
      tctx.restore();
      const patch = tctx.getImageData(x0, y0, rw, rh).data;
      const water = this.water;
      const w = this.width;
      for (let py = 0; py < rh; py++) {
        const row = (y0 + py) * w + x0;
        const pRow = py * rw * 4;
        for (let px = 0; px < rw; px++) {
          const da = patch[pRow + px * 4 + 3] / 255;
          if (da > 0.005) {
            const cur = water[row + px];
            water[row + px] = clamp(cur + da * (1 - cur * 0.42), 0, 1);
          }
        }
      }
      this.hasWaterFlag = true;
      this.renderWaterPatch(x0, y0, x1, y1);
      return;
    }

    const r = Math.max(1.5, docRadius * this.scale);
    const gx = docX * this.scale;
    const gy = docY * this.scale;
    const x0 = clamp(Math.floor(gx - r - 1), 0, this.width - 1);
    const y0 = clamp(Math.floor(gy - r - 1), 0, this.height - 1);
    const x1 = clamp(Math.ceil(gx + r + 1), 0, this.width - 1);
    const y1 = clamp(Math.ceil(gy + r + 1), 0, this.height - 1);
    const invR = 1 / Math.max(0.5, r);
    const strength = clamp(alpha, 0.12, 0.96);
    const water = this.water;
    const hf = this.heightField;
    const w = this.width;

    let remobilized = false;
    for (let y = y0; y <= y1; y++) {
      const dy = y - gy;
      const row = y * w;
      for (let x = x0; x <= x1; x++) {
        const dx = x - gx;
        const dNorm = Math.hypot(dx, dy) * invR;
        if (dNorm >= 1) continue;
        // Organic edge modulated slightly by paper valleys so Clear Water edges feel hand-brushed
        const idx = row + x;
        const edgeMod = 1 - dNorm * dNorm * (0.86 + 0.24 * hf[idx]);
        if (edgeMod <= 0) continue;
        const add = strength * edgeMod;
        const cur = water[idx];
        water[idx] = clamp(cur + add * (1 - cur * 0.35), 0, 1);

        // Fresh water landing on recently settled sim pigment re-suspends a fraction for organic backrun blooms
        if (this.hasPigmentFlag && this.sA[idx] > 0.004) {
          const liftFrac = clamp(add * 0.34, 0, 0.45);
          const sr = this.sR[idx] * liftFrac;
          const sg = this.sG[idx] * liftFrac;
          const sb = this.sB[idx] * liftFrac;
          const sa = this.sA[idx] * liftFrac;
          this.sR[idx] -= sr;
          this.sG[idx] -= sg;
          this.sB[idx] -= sb;
          this.sA[idx] -= sa;
          this.mR[idx] += sr;
          this.mG[idx] += sg;
          this.mB[idx] += sb;
          this.mA[idx] += sa;
          this.edgePin[idx] *= 1 - liftFrac * 0.65;
          this.poolAccum[idx] *= 1 - liftFrac * 0.45;
          remobilized = true;
        }
      }
    }
    this.hasWaterFlag = true;
    this.renderWaterPatch(x0, y0, x1, y1);
    if (remobilized) {
      this.expandActiveBounds(x0, y0, x1, y1);
      this.isFlowingFlag = true;
      this.lastActivityMs = performance.now();
    }
  }

  public depositWaterFromCanvas(
    srcCanvas: HTMLCanvasElement,
    dirty: DirtyRect,
    alpha: number,
    selectionClip?: ((ctx: CanvasRenderingContext2D) => void) | null
  ): void {
    const tctx = this.transferCtx;
    if (!tctx || this.width <= 0 || this.height <= 0) return;
    const s = this.scale;
    const x0 = clamp(Math.floor(dirty.x * s) - 1, 0, this.width - 1);
    const y0 = clamp(Math.floor(dirty.y * s) - 1, 0, this.height - 1);
    const x1 = clamp(Math.ceil((dirty.x + dirty.w) * s) + 1, 0, this.width - 1);
    const y1 = clamp(Math.ceil((dirty.y + dirty.h) * s) + 1, 0, this.height - 1);
    const rw = x1 - x0 + 1;
    const rh = y1 - y0 + 1;
    if (rw <= 0 || rh <= 0) return;

    tctx.clearRect(x0, y0, rw, rh);
    tctx.save();
    if (selectionClip) {
      tctx.scale(s, s);
      selectionClip(tctx);
      tctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.globalCompositeOperation = 'source-over';
    tctx.globalAlpha = clamp(alpha, 0.15, 1);
    tctx.drawImage(
      srcCanvas,
      dirty.x,
      dirty.y,
      dirty.w,
      dirty.h,
      dirty.x * s,
      dirty.y * s,
      dirty.w * s,
      dirty.h * s
    );
    tctx.restore();

    const patch = tctx.getImageData(x0, y0, rw, rh).data;
    const water = this.water;
    const w = this.width;
    let addedAny = false;
    for (let py = 0; py < rh; py++) {
      const row = (y0 + py) * w + x0;
      const pRow = py * rw * 4;
      for (let px = 0; px < rw; px++) {
        const a = patch[pRow + px * 4 + 3] / 255;
        if (a > 0.015) {
          const idx = row + px;
          const cur = water[idx];
          water[idx] = clamp(cur + a * (1 - cur * 0.28), 0, 1);
          addedAny = true;
        }
      }
    }
    if (addedAny) {
      this.hasWaterFlag = true;
      this.renderWaterPatch(x0, y0, x1, y1);
    }
  }

  /**
   * Inject pigment LIVE during a brushstroke wherever the brush lands on damp paper (water > WATER_THRESHOLD).
   * Returns true if any pigment entered the fluid simulation.
   */
  public setWatercolorPhysics(granulationDensity: number, wetEdgeBleedRadius: number): void {
    this.granulationDensity = clamp(granulationDensity, 0, 1);
    this.wetEdgeBleedRadius = clamp(wetEdgeBleedRadius, 0, 1);
  }

  public injectPigmentDab(
    docX: number,
    docY: number,
    docRadius: number,
    hex: string,
    alpha: number,
    wetness: number,
    granulationDensity?: number,
    wetEdgeBleedRadius?: number
  ): boolean {
    if (!this.hasWaterFlag || this.width <= 0 || this.height <= 0) return false;
    const effGran = clamp(granulationDensity ?? this.granulationDensity, 0, 1);
    const effBleed = clamp(wetEdgeBleedRadius ?? this.wetEdgeBleedRadius, 0, 1);
    this.granulationDensity = effGran;
    this.wetEdgeBleedRadius = effBleed;

    const r = Math.max(1.4, docRadius * this.scale);
    const haloReach = 1 + effBleed * 0.36;
    const outerR = r * haloReach;
    const gx = docX * this.scale;
    const gy = docY * this.scale;
    const x0 = clamp(Math.floor(gx - outerR - 1), 1, this.width - 2);
    const y0 = clamp(Math.floor(gy - outerR - 1), 1, this.height - 2);
    const x1 = clamp(Math.ceil(gx + outerR + 1), 1, this.width - 2);
    const y1 = clamp(Math.ceil(gy + outerR + 1), 1, this.height - 2);
    if (x1 < x0 || y1 < y0) return false;

    const rgb = hexToRgb(hex);
    const rLin = rgb.r / 255;
    const gLin = rgb.g / 255;
    const bLin = rgb.b / 255;
    const invR = 1 / Math.max(0.5, r);
    // Boost mobile pigment richness slightly because capillary spreading dilutes pigment outward
    const depositStrength = clamp(alpha * (0.48 + wetness * 0.56), 0.03, 0.82);

    const water = this.water;
    const hf = this.heightField;
    const bf = this.basinField;
    const poolAccum = this.poolAccum;
    const mR = this.mR;
    const mG = this.mG;
    const mB = this.mB;
    const mA = this.mA;
    const w = this.width;

    let injected = false;
    for (let y = y0; y <= y1; y++) {
      const dy = y - gy;
      const row = y * w;
      for (let x = x0; x <= x1; x++) {
        const idx = row + x;
        const wi = water[idx];
        if (wi <= WATER_THRESHOLD) continue;
        const dx = x - gx;
        const dNorm = Math.hypot(dx, dy) * invR;
        if (dNorm >= haloReach) continue;
        // Soft dome profile inside brush core + feathered wet-edge halo outside core
        const wetMask = clamp((wi - WATER_THRESHOLD) * 3.2, 0, 1);
        let soft = 0;
        if (dNorm < 1) {
          const falloff = 1 - dNorm * dNorm;
          soft = falloff * falloff;
        } else if (effBleed > 0.06) {
          const tHalo = clamp((haloReach - dNorm) / Math.max(0.05, haloReach - 1), 0, 1);
          soft = tHalo * tHalo * effBleed * 0.32;
        }
        const valleyBoost =
          (0.92 - effGran * 0.24) +
          (0.10 + effGran * 0.34) * (1 - hf[idx]) +
          bf[idx] * (0.08 + effGran * 0.34);
        const da = depositStrength * soft * wetMask * valleyBoost;
        if (da <= 0.001) continue;

        // Premultiplied watercolor pigment injection (blends smoothly with any existing wet pigment!)
        const curA = mA[idx];
        const nextA = clamp(curA + da * (1 - curA * 0.55), 0, 1);
        const addWeight = nextA - curA;
        if (bf[idx] > 0.14) {
          poolAccum[idx] = Math.min(1.45, poolAccum[idx] + da * bf[idx] * (0.16 + effGran * 0.92));
        }
        if (curA + da > 1e-4) {
          // Allow fresh color to shift existing wet puddle hue cleanly
          const mixKeep = Math.max(0, 1 - da * 0.45);
          const nr = mR[idx] * mixKeep + rLin * da;
          const ng = mG[idx] * mixKeep + gLin * da;
          const nb = mB[idx] * mixKeep + bLin * da;
          const rawSumA = curA * mixKeep + da;
          const norm = rawSumA > 1e-5 ? nextA / rawSumA : 1;
          mR[idx] = nr * norm;
          mG[idx] = ng * norm;
          mB[idx] = nb * norm;
          mA[idx] = nextA;
        } else if (addWeight > 0) {
          mR[idx] += rLin * addWeight;
          mG[idx] += gLin * addWeight;
          mB[idx] += bLin * addWeight;
          mA[idx] = nextA;
        }
        injected = true;
      }
    }

    if (injected) {
      this.expandActiveBounds(x0, y0, x1, y1);
      this.hasPigmentFlag = true;
      this.isFlowingFlag = true;
      this.lastActivityMs = performance.now();
      this.renderPigmentPatch(x0, y0, x1, y1);
    }
    return injected;
  }

  /**
   * Inject pigment from a completed stroke canvas (strictly masked to wet cells) — guarantees
   * any multi-color, textured, or shape stroke also blooms faithfully into damp paper!
   */
  public injectPigmentFromCanvas(
    srcCanvas: HTMLCanvasElement,
    dirty: DirtyRect,
    opacity: number,
    wetness: number,
    selectionClip?: ((ctx: CanvasRenderingContext2D) => void) | null
  ): boolean {
    const tctx = this.transferCtx;
    if (!tctx || !this.hasWaterFlag || this.width <= 0 || this.height <= 0) return false;
    const s = this.scale;
    const x0 = clamp(Math.floor(dirty.x * s) - 1, 1, this.width - 2);
    const y0 = clamp(Math.floor(dirty.y * s) - 1, 1, this.height - 2);
    const x1 = clamp(Math.ceil((dirty.x + dirty.w) * s) + 1, 1, this.width - 2);
    const y1 = clamp(Math.ceil((dirty.y + dirty.h) * s) + 1, 1, this.height - 2);
    const rw = x1 - x0 + 1;
    const rh = y1 - y0 + 1;
    if (rw <= 0 || rh <= 0) return false;

    tctx.clearRect(x0, y0, rw, rh);
    tctx.save();
    if (selectionClip) {
      tctx.scale(s, s);
      selectionClip(tctx);
      tctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.globalCompositeOperation = 'source-over';
    tctx.globalAlpha = clamp(opacity, 0.05, 1);
    tctx.drawImage(
      srcCanvas,
      dirty.x,
      dirty.y,
      dirty.w,
      dirty.h,
      dirty.x * s,
      dirty.y * s,
      dirty.w * s,
      dirty.h * s
    );
    tctx.restore();

    const patch = tctx.getImageData(x0, y0, rw, rh).data;
    const water = this.water;
    const mR = this.mR;
    const mG = this.mG;
    const mB = this.mB;
    const mA = this.mA;
    const w = this.width;
    const boost = clamp(0.62 + wetness * 0.42, 0.5, 1.05);

    let injected = false;
    for (let py = 0; py < rh; py++) {
      const row = (y0 + py) * w + x0;
      const pRow = py * rw * 4;
      for (let px = 0; px < rw; px++) {
        const idx = row + px;
        const wi = water[idx];
        if (wi <= WATER_THRESHOLD) continue;
        const off = pRow + px * 4;
        const rawA = patch[off + 3] / 255;
        if (rawA <= 0.01) continue;

        const wetMask = clamp((wi - WATER_THRESHOLD) * 3.0, 0, 1);
        const da = clamp(rawA * boost * wetMask, 0, 0.95);
        const rLin = patch[off] / 255;
        const gLin = patch[off + 1] / 255;
        const bLin = patch[off + 2] / 255;

        const curA = mA[idx];
        const nextA = clamp(curA + da * (1 - curA * 0.45), 0, 1);
        const mixKeep = Math.max(0, 1 - da * 0.42);
        const nr = mR[idx] * mixKeep + rLin * da;
        const ng = mG[idx] * mixKeep + gLin * da;
        const nb = mB[idx] * mixKeep + bLin * da;
        const rawSumA = curA * mixKeep + da;
        const norm = rawSumA > 1e-5 ? nextA / rawSumA : 1;
        mR[idx] = nr * norm;
        mG[idx] = ng * norm;
        mB[idx] = nb * norm;
        mA[idx] = nextA;
        injected = true;
      }
    }

    if (injected) {
      this.expandActiveBounds(x0, y0, x1, y1);
      this.hasPigmentFlag = true;
      this.isFlowingFlag = true;
      this.lastActivityMs = performance.now();
      this.renderPigmentPatch(x0, y0, x1, y1);
    }
    return injected;
  }

  /**
   * When Clear Water brushes over still-wet painted washes, re-suspend a fraction of that
   * still-wet pigment into the fluid sim so it blooms and feathers live into the fresh water!
   */
  public reactivateWetPigment(
    wetPaintCanvas: HTMLCanvasElement,
    liveWaterCanvas: HTMLCanvasElement,
    dirty: DirtyRect,
    strength = 0.52,
    selectionClip?: ((ctx: CanvasRenderingContext2D) => void) | null
  ): boolean {
    const tctx = this.transferCtx;
    if (!tctx || this.width <= 0 || this.height <= 0) return false;
    const s = this.scale;
    const x0 = clamp(Math.floor(dirty.x * s) - 1, 1, this.width - 2);
    const y0 = clamp(Math.floor(dirty.y * s) - 1, 1, this.height - 2);
    const x1 = clamp(Math.ceil((dirty.x + dirty.w) * s) + 1, 1, this.width - 2);
    const y1 = clamp(Math.ceil((dirty.y + dirty.h) * s) + 1, 1, this.height - 2);
    const rw = x1 - x0 + 1;
    const rh = y1 - y0 + 1;
    if (rw <= 0 || rh <= 0) return false;

    // Mask still-wet pigment strictly by the Clear Water brushstroke
    tctx.clearRect(x0, y0, rw, rh);
    tctx.save();
    if (selectionClip) {
      tctx.scale(s, s);
      selectionClip(tctx);
      tctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.globalCompositeOperation = 'source-over';
    tctx.globalAlpha = 1;
    tctx.drawImage(wetPaintCanvas, 0, 0, wetPaintCanvas.width, wetPaintCanvas.height, 0, 0, this.width, this.height);
    tctx.globalCompositeOperation = 'destination-in';
    tctx.drawImage(
      liveWaterCanvas,
      dirty.x,
      dirty.y,
      dirty.w,
      dirty.h,
      dirty.x * s,
      dirty.y * s,
      dirty.w * s,
      dirty.h * s
    );
    tctx.restore();

    const patch = tctx.getImageData(x0, y0, rw, rh).data;
    const mR = this.mR;
    const mG = this.mG;
    const mB = this.mB;
    const mA = this.mA;
    const w = this.width;

    let injected = false;
    for (let py = 0; py < rh; py++) {
      const row = (y0 + py) * w + x0;
      const pRow = py * rw * 4;
      for (let px = 0; px < rw; px++) {
        const off = pRow + px * 4;
        const a = (patch[off + 3] / 255) * strength;
        if (a <= 0.012) continue;
        const idx = row + px;
        const rLin = patch[off] / 255;
        const gLin = patch[off + 1] / 255;
        const bLin = patch[off + 2] / 255;
        const curA = mA[idx];
        const nextA = clamp(curA + a * (1 - curA * 0.5), 0, 0.92);
        const mixKeep = Math.max(0, 1 - a * 0.4);
        const nr = mR[idx] * mixKeep + rLin * a;
        const ng = mG[idx] * mixKeep + gLin * a;
        const nb = mB[idx] * mixKeep + bLin * a;
        const rawSumA = curA * mixKeep + a;
        const norm = rawSumA > 1e-5 ? nextA / rawSumA : 1;
        mR[idx] = nr * norm;
        mG[idx] = ng * norm;
        mB[idx] = nb * norm;
        mA[idx] = nextA;
        // Soften any previously pinned capillary rim / pooled deposit where fresh Clear Water re-wets it
        this.edgePin[idx] *= Math.max(0.2, 1 - a * 0.85);
        this.poolAccum[idx] *= Math.max(0.35, 1 - a * 0.6);
        injected = true;
      }
    }

    if (injected) {
      this.expandActiveBounds(x0, y0, x1, y1);
      this.hasPigmentFlag = true;
      this.isFlowingFlag = true;
      this.lastActivityMs = performance.now();
      this.renderPigmentPatch(x0, y0, x1, y1);
    }
    return injected;
  }

  public eraseFromCanvas(srcCanvas: HTMLCanvasElement, dirty: DirtyRect, opacity: number): void {
    const tctx = this.transferCtx;
    if (!tctx || (!this.hasWaterFlag && !this.hasPigmentFlag)) return;
    const s = this.scale;
    const x0 = clamp(Math.floor(dirty.x * s) - 1, 0, this.width - 1);
    const y0 = clamp(Math.floor(dirty.y * s) - 1, 0, this.height - 1);
    const x1 = clamp(Math.ceil((dirty.x + dirty.w) * s) + 1, 0, this.width - 1);
    const y1 = clamp(Math.ceil((dirty.y + dirty.h) * s) + 1, 0, this.height - 1);
    const rw = x1 - x0 + 1;
    const rh = y1 - y0 + 1;
    if (rw <= 0 || rh <= 0) return;

    tctx.clearRect(x0, y0, rw, rh);
    tctx.save();
    tctx.globalCompositeOperation = 'source-over';
    tctx.globalAlpha = clamp(opacity, 0.05, 1);
    tctx.drawImage(
      srcCanvas,
      dirty.x,
      dirty.y,
      dirty.w,
      dirty.h,
      dirty.x * s,
      dirty.y * s,
      dirty.w * s,
      dirty.h * s
    );
    tctx.restore();

    const patch = tctx.getImageData(x0, y0, rw, rh).data;
    const w = this.width;
    for (let py = 0; py < rh; py++) {
      const row = (y0 + py) * w + x0;
      const pRow = py * rw * 4;
      for (let px = 0; px < rw; px++) {
        const er = patch[pRow + px * 4 + 3] / 255;
        if (er <= 0.01) continue;
        const keep = 1 - er;
        const idx = row + px;
        this.water[idx] *= keep;
        this.mR[idx] *= keep;
        this.mG[idx] *= keep;
        this.mB[idx] *= keep;
        this.mA[idx] *= keep;
        this.sR[idx] *= keep;
        this.sG[idx] *= keep;
        this.sB[idx] *= keep;
        this.sA[idx] *= keep;
        this.edgePin[idx] *= keep;
        this.poolAccum[idx] *= keep;
      }
    }
    if (this.hasWaterFlag) this.renderWaterPatch(x0, y0, x1, y1);
    if (this.hasPigmentFlag) this.renderPigmentPatch(x0, y0, x1, y1);
  }

  /**
   * Organic watercolor pigment lifting (thirsty damp brush / white-as-water lifting):
   * Lifts pigment back toward paper white (peaks lift slightly easier than deep paper valleys)
   * while adding gentle moisture along the edge so remaining pigment can soften & feather.
   */
  public liftPigmentFromCanvas(
    srcCanvas: HTMLCanvasElement,
    dirty: DirtyRect,
    liftStrength: number,
    selectionClip?: ((ctx: CanvasRenderingContext2D) => void) | null
  ): boolean {
    const tctx = this.transferCtx;
    if (!tctx || this.width <= 0 || this.height <= 0) return false;
    const s = this.scale;
    const x0 = clamp(Math.floor(dirty.x * s) - 1, 1, this.width - 2);
    const y0 = clamp(Math.floor(dirty.y * s) - 1, 1, this.height - 2);
    const x1 = clamp(Math.ceil((dirty.x + dirty.w) * s) + 1, 1, this.width - 2);
    const y1 = clamp(Math.ceil((dirty.y + dirty.h) * s) + 1, 1, this.height - 2);
    const rw = x1 - x0 + 1;
    const rh = y1 - y0 + 1;
    if (rw <= 0 || rh <= 0) return false;

    tctx.clearRect(x0, y0, rw, rh);
    tctx.save();
    if (selectionClip) {
      tctx.scale(s, s);
      selectionClip(tctx);
      tctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    tctx.imageSmoothingEnabled = true;
    tctx.imageSmoothingQuality = 'high';
    tctx.globalCompositeOperation = 'source-over';
    tctx.globalAlpha = clamp(liftStrength, 0.08, 0.92);
    tctx.drawImage(
      srcCanvas,
      dirty.x,
      dirty.y,
      dirty.w,
      dirty.h,
      dirty.x * s,
      dirty.y * s,
      dirty.w * s,
      dirty.h * s
    );
    tctx.restore();

    const patch = tctx.getImageData(x0, y0, rw, rh).data;
    const w = this.width;
    const hf = this.heightField;
    let touched = false;

    for (let py = 0; py < rh; py++) {
      const row = (y0 + py) * w + x0;
      const pRow = py * rw * 4;
      for (let px = 0; px < rw; px++) {
        const a = patch[pRow + px * 4 + 3] / 255;
        if (a <= 0.01) continue;
        const idx = row + px;
        // Paper peaks release pigment slightly faster than deep valleys for organic paper-tooth lift
        const peakRelease = 0.84 + 0.32 * hf[idx];
        const lift = clamp(a * peakRelease, 0, 0.9);
        const keep = 1 - lift;
        if (this.mA[idx] > 0 || this.sA[idx] > 0) {
          this.mR[idx] *= keep;
          this.mG[idx] *= keep;
          this.mB[idx] *= keep;
          this.mA[idx] *= keep;
          this.sR[idx] *= keep;
          this.sG[idx] *= keep;
          this.sB[idx] *= keep;
          this.sA[idx] *= keep;
          this.edgePin[idx] *= keep * 0.85;
          this.poolAccum[idx] *= keep;
          touched = true;
        }
        // Leave slight dampness so neighboring wet pigment softens gently into the lifted edge
        const curW = this.water[idx];
        const nextW = clamp(curW + a * 0.28 * (1 - curW * 0.5), 0, 0.85);
        if (nextW > curW) {
          this.water[idx] = nextW;
          this.hasWaterFlag = true;
        }
      }
    }

    if (this.hasWaterFlag) this.renderWaterPatch(x0, y0, x1, y1);
    if (touched && this.hasPigmentFlag) {
      this.renderPigmentPatch(x0, y0, x1, y1);
    }
    return touched;
  }

  private expandActiveBounds(x0: number, y0: number, x1: number, y1: number): void {
    const cx0 = clamp(x0, 1, this.width - 2);
    const cy0 = clamp(y0, 1, this.height - 2);
    const cx1 = clamp(x1, 1, this.width - 2);
    const cy1 = clamp(y1, 1, this.height - 2);
    if (cx0 < this.actMinX) this.actMinX = cx0;
    if (cy0 < this.actMinY) this.actMinY = cy0;
    if (cx1 > this.actMaxX) this.actMaxX = cx1;
    if (cy1 > this.actMaxY) this.actMaxY = cy1;
    if (cx0 < this.visMinX) this.visMinX = cx0;
    if (cy0 < this.visMinY) this.visMinY = cy0;
    if (cx1 > this.visMaxX) this.visMaxX = cx1;
    if (cy1 > this.visMaxY) this.visMaxY = cy1;
  }

  /**
   * Advance the coupled hydraulic pooling & dry-edge capillary cellular automata by `substeps` ticks.
   * Strictly mass-conserving and strictly confined to damp paper (water > WATER_THRESHOLD).
   * Returns true if visual pigment pixels changed this frame.
   */
  public step(substeps = 2): boolean {
    if (this.paused || !this.isFlowingFlag || this.actMaxX < this.actMinX || this.actMaxY < this.actMinY) {
      return false;
    }

    const w = this.width;
    const h = this.height;
    const water = this.water;
    const nextWater = this.nextWater;
    const hf = this.heightField;
    const bf = this.basinField;
    const mj = this.microJitter;
    const ep = this.edgeProximity;
    const edgePin = this.edgePin;
    const poolAccum = this.poolAccum;
    const roughness = this.paperRoughness;

    let dirtyMinX = w;
    let dirtyMinY = h;
    let dirtyMaxX = -1;
    let dirtyMaxY = -1;

    let waterMinX = w;
    let waterMinY = h;
    let waterMaxX = -1;
    let waterMaxY = -1;

    // Populate pre-allocated neighbor offsets (zero GC allocations)
    const cArr = this.cArr;
    const nbrOffsets = this.nbrOffsets;
    nbrOffsets[0] = 1;
    nbrOffsets[1] = -1;
    nbrOffsets[2] = w;
    nbrOffsets[3] = -w;
    nbrOffsets[4] = w + 1;
    nbrOffsets[5] = w - 1;
    nbrOffsets[6] = -w + 1;
    nbrOffsets[7] = -w - 1;

    const startTime = performance.now();

    for (let sub = 0; sub < substeps; sub++) {
      if (sub > 0 && performance.now() - startTime > 4.5) break;

      const x0 = clamp(this.actMinX, 1, w - 2);
      const y0 = clamp(this.actMinY, 1, h - 2);
      const x1 = clamp(this.actMaxX, 1, w - 2);
      const y1 = clamp(this.actMaxY, 1, h - 2);

      // Clear ping-pong pigment scratch only inside 1-cell expanded active window
      const px0 = Math.max(0, x0 - 1);
      const py0 = Math.max(0, y0 - 1);
      const px1 = Math.min(w - 1, x1 + 1);
      const py1 = Math.min(h - 1, y1 + 1);

      // 3-cell extended window for multi-ring dry-edge proximity & hydraulic water film leveling
      const ex0 = Math.max(1, x0 - 3);
      const ey0 = Math.max(1, y0 - 3);
      const ex1 = Math.min(w - 2, x1 + 3);
      const ey1 = Math.min(h - 2, y1 + 3);

      const mR = this.mR;
      const mG = this.mG;
      const mB = this.mB;
      const mA = this.mA;
      const nR = this.nR;
      const nG = this.nG;
      const nB = this.nB;
      const nA = this.nA;
      const sR = this.sR;
      const sG = this.sG;
      const sB = this.sB;
      const sA = this.sA;

      for (let y = py0; y <= py1; y++) {
        const start = y * w + px0;
        const end = y * w + px1 + 1;
        nR.fill(0, start, end);
        nG.fill(0, start, end);
        nB.fill(0, start, end);
        nA.fill(0, start, end);
      }

      // 0a. Compute dry-edge contact-line & wet-to-damp meniscus proximity + subtle hydraulic water leveling
      const epClearX0 = Math.max(0, ex0 - 1);
      const epClearY0 = Math.max(0, ey0 - 1);
      const epClearX1 = Math.min(w - 1, ex1 + 1);
      const epClearY1 = Math.min(h - 1, ey1 + 1);
      for (let y = epClearY0; y <= epClearY1; y++) {
        ep.fill(0, y * w + epClearX0, y * w + epClearX1 + 1);
      }

      const waterHeadScale = 0.28 * roughness;
      for (let y = ey0; y <= ey1; y++) {
        const row = y * w;
        for (let x = ex0; x <= ex1; x++) {
          const i = row + x;
          const wi = water[i];
          if (wi <= WATER_THRESHOLD) {
            nextWater[i] = wi;
            continue;
          }

          const wL = water[i - 1];
          const wR = water[i + 1];
          const wU = water[i - w];
          const wD = water[i + w];
          const wUL = water[i - w - 1];
          const wUR = water[i - w + 1];
          const wDL = water[i + w - 1];
          const wDR = water[i + w + 1];

          // Count dry 8-neighbors weighted by distance — sharp corners/tips have highest evaporation flux
          let dryScore = 0;
          if (wL <= WATER_THRESHOLD) dryScore += 1.0;
          if (wR <= WATER_THRESHOLD) dryScore += 1.0;
          if (wU <= WATER_THRESHOLD) dryScore += 1.0;
          if (wD <= WATER_THRESHOLD) dryScore += 1.0;
          if (wUL <= WATER_THRESHOLD) dryScore += 0.65;
          if (wUR <= WATER_THRESHOLD) dryScore += 0.65;
          if (wDL <= WATER_THRESHOLD) dryScore += 0.65;
          if (wDR <= WATER_THRESHOLD) dryScore += 0.65;

          const minCardW = Math.min(wL, wR, wU, wD);

          if (dryScore > 0) {
            // Direct dry-paper shoreline cell (0.56..1.0): strongest capillary suction anchor
            const dryFrac = dryScore * 0.151515; // 1 / 6.6
            ep[i] = clamp(0.56 + dryFrac * 0.44, 0.56, 1.0);
          } else if (wi - minCardW > 0.12) {
            // Wet-into-damp meniscus front (drives feathered backrun/cauliflower rings)
            ep[i] = clamp((wi - minCardW) * 0.78, 0.14, 0.48);
          }

          // Subtle hydraulic water-film leveling strictly within wet cells (never breaches dry paper)
          // Pools slightly deeper in paper basins and thins slightly along pigment-active dry edges
          const headI = hf[i] * waterHeadScale + wi * 0.85;
          let wFlux = 0;
          if (wL > WATER_THRESHOLD) wFlux += hf[i - 1] * waterHeadScale + wL * 0.85 - headI;
          if (wR > WATER_THRESHOLD) wFlux += hf[i + 1] * waterHeadScale + wR * 0.85 - headI;
          if (wU > WATER_THRESHOLD) wFlux += hf[i - w] * waterHeadScale + wU * 0.85 - headI;
          if (wD > WATER_THRESHOLD) wFlux += hf[i + w] * waterHeadScale + wD * 0.85 - headI;

          let nextW = wi + wFlux * 0.036;
          // Gentle evaporative rim thinning at active painted shorelines sustains outward capillary flow
          // Floored strictly above WATER_THRESHOLD so damp washes remain re-paintable until user taps Dry
          if (dryScore > 0 && mA[i] > MOBILE_EPS) {
            const evap = 0.0024 * (0.5 + dryScore * 0.151515);
            nextW = Math.max(WATER_THRESHOLD + 0.055, nextW - evap);
          }
          nextW = clamp(nextW, WATER_THRESHOLD + 0.012, 1.0);
          nextWater[i] = nextW;
        }
      }

      // Commit leveled water back in-place & track visual dirty water bounds only if shifted noticeably
      for (let y = ey0; y <= ey1; y++) {
        const row = y * w;
        for (let x = ex0; x <= ex1; x++) {
          const i = row + x;
          const prevW = water[i];
          if (prevW <= WATER_THRESHOLD) continue;
          const nw = nextWater[i];
          if (Math.abs(nw - prevW) > 0.0004) {
            water[i] = nw;
            if (x < waterMinX) waterMinX = x;
            if (y < waterMinY) waterMinY = y;
            if (x > waterMaxX) waterMaxX = x;
            if (y > waterMaxY) waterMaxY = y;
          }
        }
      }

      // 0b. Fast-sweeping multi-ring inward propagation of dry-edge proximity (forward + backward chamfer)
      // Gives interior wet pigment a smooth 3–5 cell capillary suction gradient toward the nearest drying shoreline
      for (let y = ey0; y <= ey1; y++) {
        const row = y * w;
        for (let x = ex0; x <= ex1; x++) {
          const i = row + x;
          if (water[i] <= WATER_THRESHOLD) continue;
          let cur = ep[i];
          const c1 = ep[i - 1] * 0.68;
          const c2 = ep[i - w] * 0.68;
          const c3 = ep[i - w - 1] * 0.54;
          const c4 = ep[i - w + 1] * 0.54;
          if (c1 > cur) cur = c1;
          if (c2 > cur) cur = c2;
          if (c3 > cur) cur = c3;
          if (c4 > cur) cur = c4;
          ep[i] = cur;
        }
      }
      for (let y = ey1; y >= ey0; y--) {
        const row = y * w;
        for (let x = ex1; x >= ex0; x--) {
          const i = row + x;
          if (water[i] <= WATER_THRESHOLD) continue;
          let cur = ep[i];
          const c1 = ep[i + 1] * 0.68;
          const c2 = ep[i + w] * 0.68;
          const c3 = ep[i + w + 1] * 0.54;
          const c4 = ep[i + w - 1] * 0.54;
          if (c1 > cur) cur = c1;
          if (c2 > cur) cur = c2;
          if (c3 > cur) cur = c3;
          if (c4 > cur) cur = c4;
          ep[i] = cur;
        }
      }

      this.stepCount++;
      const stepPhase = (this.stepCount & 7) * 0.125;
      const headElevScale = 0.58 + roughness * 0.48;

      // 1. Coupled hydraulic-basin pooling + dry-edge capillary advection + backrun surge pass
      for (let y = y0; y <= y1; y++) {
        const row = y * w;
        for (let x = x0; x <= x1; x++) {
          const i = row + x;
          const ma = mA[i];
          if (ma <= MOBILE_EPS) continue;

          const wi = water[i];
          const mr = mR[i];
          const mg = mG[i];
          const mb = mB[i];

          if (wi <= WATER_THRESHOLD) {
            // Cell dried out — settle immediately in place and pin edge deposit
            sR[i] += mr;
            sG[i] += mg;
            sB[i] += mb;
            sA[i] += ma;
            edgePin[i] = Math.min(1.5, edgePin[i] + ma * 0.9);
            continue;
          }

          const hi = hf[i];
          const basinI = bf[i];
          const epI = ep[i];
          const headI = hi * headElevScale + wi * 0.46;

          // Contact-line pinning: pigment already anchored on the evaporating dry shoreline resists washing back inland
          const edgeRetention = epI >= 0.56 ? clamp(1 - (epI - 0.52) * 1.18, 0.26, 0.92) : 1.0;

          let sumC = 0;

          for (let k = 0; k < 8; k++) {
            const j = i + nbrOffsets[k];
            const wj = water[j];
            // Hard dry-paper barrier: pigment NEVER leaves the damp water film!
            if (wj <= WATER_THRESHOLD) {
              cArr[k] = 0;
              continue;
            }
            const wetConduct = wj > 0.72 ? 1.0 : clamp((wj - WATER_THRESHOLD) * 1.52, 0.06, 1.0);

            // A. Hydraulic head & micro-basin pooling pull: pigment glides downhill into concave paper troughs
            const hj = hf[j];
            const basinJ = bf[j];
            const headJ = hj * headElevScale + wj * 0.46;
            const dHead = headI - headJ;
            let basinPull =
              0.3 +
              basinJ * (0.76 + roughness * 0.68) +
              (1 - hj) * 0.26 +
              (dHead > 0 ? dHead * (0.98 + roughness * 0.68) : dHead * 0.26);
            // Basin retention: pigment pooled inside a deep paper trough stays pooled rather than climbing out
            if (basinI > basinJ + 0.12) {
              basinPull *= clamp(1 - (basinI - basinJ) * 0.52, 0.42, 1.0);
            }

            // B. Multi-ring dry-edge capillary suction (coffee-ring evaporative outflow)
            const epJ = ep[j];
            const dEp = epJ - epI;
            let capillaryPull = 1.0;
            if (dEp > 0.012) {
              // Strong outward advection toward nearer/thinner evaporating shoreline
              const thinRimBoost = 1.0 + (1 - Math.min(wj, 0.68)) * 1.35;
              capillaryPull = 1.0 + dEp * (1.85 * thinRimBoost);
              if (epJ >= 0.56 && epI < 0.56) {
                // Stepping directly onto the pinned contact line
                capillaryPull *= 1.36;
              }
            } else if (dEp < -0.045) {
              // Resist backward diffusion away from dry shoreline back into puddle center
              capillaryPull = clamp(1 + dEp * 1.22, 0.32, 1.0);
            }

            // C. Wet-into-damp hydraulic backrun ("cauliflower") surge when fresh water pushes into drier wash
            const dW = wi - wj;
            const backrunBoost = dW > 0.09 ? 1.0 + clamp((dW - 0.09) * 2.55, 0, 1.48) : 1.0;

            // D. Subtle organic cellulose fiber jitter so rims & pools feather naturally without octagonal artifacts
            const jitter = 0.74 + 0.52 * ((mj[j] + stepPhase) % 1);

            // E. Fickian concentration spread with capillary/basin counter-gradient pooling support
            // (Real coffee-rings and paper basins concentrate pigment higher than the surrounding wash!)
            const diffA = ma - mA[j];
            const uphillFloor = dEp > 0.035 || basinJ > basinI + 0.14 ? 0.36 : 0.16;
            const gradFactor = diffA > 0 ? 0.25 + 0.94 * diffA : uphillFloor;

            const c =
              NBR_W[k] *
              wetConduct *
              Math.max(0.06, basinPull) *
              capillaryPull *
              backrunBoost *
              jitter *
              gradFactor;
            cArr[k] = c;
            sumC += c;
          }

          if (sumC > 1e-5) {
            // Mass-conserving outgoing flow capped to keep explicit CA unconditionally stable
            const maxOut = clamp((0.17 + wi * 0.31) * edgeRetention, 0.08, 0.47);
            const totalOut = Math.min(maxOut, sumC * 0.088);
            const scaleOut = totalOut / sumC;
            const keep = 1 - totalOut;

            nR[i] += mr * keep;
            nG[i] += mg * keep;
            nB[i] += mb * keep;
            nA[i] += ma * keep;

            for (let k = 0; k < 8; k++) {
              const ck = cArr[k];
              if (ck <= 0) continue;
              const f = ck * scaleOut;
              const j = i + nbrOffsets[k];
              nR[j] += mr * f;
              nG[j] += mg * f;
              nB[j] += mb * f;
              nA[j] += ma * f;
            }
          } else {
            nR[i] += mr;
            nG[i] += mg;
            nB[i] += mb;
            nA[i] += ma;
          }
        }
      }

      // 2. Write back + basin-pooling flocculation settling + dry-edge rim pinning + active box tightening
      let nextMinX = w;
      let nextMinY = h;
      let nextMaxX = -1;
      let nextMaxY = -1;

      const bx0 = Math.max(1, px0);
      const by0 = Math.max(1, py0);
      const bx1 = Math.min(w - 2, px1);
      const by1 = Math.min(h - 2, py1);

      for (let y = by0; y <= by1; y++) {
        const row = y * w;
        for (let x = bx0; x <= bx1; x++) {
          const i = row + x;
          const na = nA[i];
          if (na <= 1e-6) {
            mR[i] = 0;
            mG[i] = 0;
            mB[i] = 0;
            mA[i] = 0;
            continue;
          }
          const nr = nR[i];
          const ng = nG[i];
          const nb = nB[i];
          const wi = water[i];
          const epI = ep[i];
          const basinI = bf[i];
          const valleyDepth = 1 - hf[i];

          // Contact-line pinning: scales continuously with dry-edge exposure (convex tips pin fastest)
          let edgeDryBoost = 0;
          if (epI >= 0.56) {
            const cornerFactor = (epI - 0.56) * 2.2727; // 0..1
            edgeDryBoost = 0.044 + cornerFactor * 0.072;
          } else if (wi < 0.24) {
            edgeDryBoost = 0.024;
          }

          // Basin pooling & concentration-driven flocculation: pigment settles deeply inside concave troughs
          const basinSettle =
            basinI * (0.024 + roughness * 0.028) + Math.min(na, 0.85) * basinI * 0.02;
          const valleySettle = valleyDepth * 0.015 * roughness;

          const settleRate =
            na < SETTLE_SNAP_EPS
              ? 1.0
              : clamp(0.01 + valleySettle + basinSettle + edgeDryBoost, 0.01, 0.22);

          const srAdd = nr * settleRate;
          const sgAdd = ng * settleRate;
          const sbAdd = nb * settleRate;
          const saAdd = na * settleRate;

          sR[i] += srAdd;
          sG[i] += sgAdd;
          sB[i] += sbAdd;
          sA[i] += saAdd;

          // Record physically advected coffee-ring / backrun rim pinning & basin pooling deposits
          if (epI >= 0.54) {
            const pinStrength = 0.72 + (epI - 0.54) * 1.55;
            edgePin[i] = Math.min(1.5, edgePin[i] + saAdd * pinStrength * 1.75);
          } else if (epI >= 0.2 && wi < 0.38) {
            // Secondary backrun tide-line ridge
            edgePin[i] = Math.min(1.5, edgePin[i] + saAdd * epI * 0.95);
          }
          if (basinI > 0.24) {
            poolAccum[i] = Math.min(1.5, poolAccum[i] + saAdd * (basinI - 0.2) * 1.45);
          }

          const rem = 1 - settleRate;
          const remA = na * rem;
          if (remA > MOBILE_EPS) {
            mR[i] = nr * rem;
            mG[i] = ng * rem;
            mB[i] = nb * rem;
            mA[i] = remA;
            if (x < nextMinX) nextMinX = x;
            if (y < nextMinY) nextMinY = y;
            if (x > nextMaxX) nextMaxX = x;
            if (y > nextMaxY) nextMaxY = y;
          } else {
            // Snap residual tail directly into settled paper pigment
            sR[i] += nr * rem;
            sG[i] += ng * rem;
            sB[i] += nb * rem;
            sA[i] += remA;
            if (epI >= 0.54) {
              edgePin[i] = Math.min(1.5, edgePin[i] + remA * 1.25);
            }
            if (basinI > 0.24) {
              poolAccum[i] = Math.min(1.5, poolAccum[i] + remA * (basinI - 0.2));
            }
            mR[i] = 0;
            mG[i] = 0;
            mB[i] = 0;
            mA[i] = 0;
          }

          if (x < dirtyMinX) dirtyMinX = x;
          if (y < dirtyMinY) dirtyMinY = y;
          if (x > dirtyMaxX) dirtyMaxX = x;
          if (y > dirtyMaxY) dirtyMaxY = y;
        }
      }

      this.actMinX = nextMinX;
      this.actMinY = nextMinY;
      this.actMaxX = nextMaxX;
      this.actMaxY = nextMaxY;

      if (nextMaxX < nextMinX || nextMaxY < nextMinY) {
        this.isFlowingFlag = false;
        break;
      }
    }

    if (waterMaxX >= waterMinX && waterMaxY >= waterMinY) {
      this.renderWaterPatch(waterMinX, waterMinY, waterMaxX, waterMaxY);
    }

    if (dirtyMaxX >= dirtyMinX && dirtyMaxY >= dirtyMinY) {
      if (dirtyMinX < this.visMinX) this.visMinX = dirtyMinX;
      if (dirtyMinY < this.visMinY) this.visMinY = dirtyMinY;
      if (dirtyMaxX > this.visMaxX) this.visMaxX = dirtyMaxX;
      if (dirtyMaxY > this.visMaxY) this.visMaxY = dirtyMaxY;
      this.hasPigmentFlag = true;
      this.renderPigmentPatch(dirtyMinX, dirtyMinY, dirtyMaxX, dirtyMaxY);
      return true;
    }

    return false;
  }

  private renderPigmentPatch(x0: number, y0: number, x1: number, y1: number): void {
    if (!this.pigmentCtx || !this.pigmentImgData) return;
    const w = this.width;
    const rx0 = clamp(x0, 0, w - 1);
    const ry0 = clamp(y0, 0, this.height - 1);
    const rx1 = clamp(x1, rx0, w - 1);
    const ry1 = clamp(y1, ry0, this.height - 1);
    const data = this.pigmentImgData.data;

    const mR = this.mR;
    const mG = this.mG;
    const mB = this.mB;
    const mA = this.mA;
    const sR = this.sR;
    const sG = this.sG;
    const sB = this.sB;
    const sA = this.sA;
    const hf = this.heightField;
    const bf = this.basinField;
    const mj = this.microJitter;
    const edgePin = this.edgePin;
    const poolAccum = this.poolAccum;
    const water = this.water;
    const h = this.height;
    const granStrength = this.paperRoughness * 0.24;

    for (let y = ry0; y <= ry1; y++) {
      const row = y * w;
      const canCheckRim = y > 0 && y < h - 1;
      for (let x = rx0; x <= rx1; x++) {
        const idx = row + x;
        const rawA = sA[idx] + mA[idx];
        const off = idx * 4;
        if (rawA <= 0.002) {
          data[off + 3] = 0;
          continue;
        }
        const totalR = sR[idx] + mR[idx];
        const totalG = sG[idx] + mG[idx];
        const totalB = sB[idx] + mB[idx];

        // Unpremultiply safely (exact color preservation even as density stacks above 1.0)
        const invA = 1 / rawA;
        let r = clamp(totalR * invA, 0, 1);
        let g = clamp(totalG * invA, 0, 1);
        let b = clamp(totalB * invA, 0, 1);

        // Live meniscus check combined with physically advected & pinned coffee-ring rim deposit
        let liveFringe = 0;
        if (canCheckRim && x > 0 && x < w - 1) {
          const wi = water[idx];
          const minNbrW = Math.min(water[idx - 1], water[idx + 1], water[idx - w], water[idx + w]);
          if (wi > WATER_THRESHOLD && minNbrW <= WATER_THRESHOLD + 0.1) {
            liveFringe = clamp((wi - minNbrW) * 0.45, 0, 0.28);
          }
        }
        const organicRimMod = 0.78 + 0.44 * mj[idx];
        const rimFactor = clamp((edgePin[idx] * 0.46 + liveFringe * 0.34) * organicRimMod, 0, 0.5);

        // Paper-basin pooling & granulation depth: settled pigment concentrates into velvety micro-pools
        const settledFrac = sA[idx] * invA;
        const granGain = 0.32 + this.granulationDensity * 1.32;
        const poolFactor = clamp(
          (poolAccum[idx] * 0.42 + bf[idx] * settledFrac * (0.14 + this.paperRoughness * 0.18)) * granGain,
          0,
          0.60
        );

        // Paper-tooth granulation: deep valleys pool richly while high cotton fibers stay luminously translucent
        const thinWashHighlight = clamp(1 - rawA * 0.82, 0.24, 1);
        const granMod =
          1 -
          (0.32 + settledFrac * 0.68) * clamp(granStrength * granGain, 0.02, 0.46) * thinWashHighlight * (hf[idx] - 0.36) +
          poolFactor * 0.18;

        // Beer-Lambert spectral deepening (fast pow-free transmittance curve: c * (1 - p * (1 - c)))
        // Deepens value AND chromatic saturation inside coffee-ring rims & pigment pools without muddying gray
        const spectralShift = clamp(rimFactor * 0.46 + poolFactor * 0.32, 0, 0.42);
        if (spectralShift > 0.008) {
          const rimDark = 1 - rimFactor * 0.15;
          r = clamp(r * (1 - spectralShift * (1 - r)) * rimDark, 0, 1);
          g = clamp(g * (1 - spectralShift * (1 - g)) * rimDark, 0, 1);
          b = clamp(b * (1 - spectralShift * (1 - b)) * rimDark, 0, 1);
        }

        // Smooth optical Beer-Lambert alpha saturation so layered wet washes glow translucently
        const density = rawA * (1 + rimFactor * 0.82 + poolFactor * 0.44);
        const opticalA = clamp((1 - Math.exp(-density * 1.48)) * granMod, 0, 1);

        data[off] = (r * 255 + 0.5) | 0;
        data[off + 1] = (g * 255 + 0.5) | 0;
        data[off + 2] = (b * 255 + 0.5) | 0;
        data[off + 3] = (opticalA * 255 + 0.5) | 0;
      }
    }

    this.pigmentCtx.putImageData(
      this.pigmentImgData,
      0,
      0,
      rx0,
      ry0,
      rx1 - rx0 + 1,
      ry1 - ry0 + 1
    );
  }
}
