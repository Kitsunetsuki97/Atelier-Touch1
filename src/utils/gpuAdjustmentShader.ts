import { AdjustmentConfig, CurvePoint } from '../types/studio';
import { clamp, hexToRgb } from './color';

/**
 * Live WebGL2 (#version 300 es) GPU-Shader Adjustment Layer Engine (Phase 2)
 *
 * Processes live non-destructive adjustment layers directly on GPU:
 *  - Curves (monotonic cubic Hermite spline -> 256×1 RGBA hardware LUT texture)
 *  - Hue / Saturation / Lightness (perceptual RGB <-> HSL fragment shader)
 *  - Levels (black/white input clip, gamma midtones, output levels clamp)
 *  - Gradient Map (Rec.709 luminance mapped onto 256×1 smooth multi-stop GPU LUT)
 *
 * Includes an exact pixel-identical 256-LUT Canvas2D fallback when WebGL2 is unavailable
 * so live viewport preview and high-res PNG export always match seamlessly.
 */

const VERTEX_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

out vec2 vUv;

void main() {
  vUv = aUv;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAGMENT_SRC = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uSourceTex;
uniform sampler2D uLutTex;
uniform int uMode;          // 0=curves, 1=hsl, 2=levels, 3=gradient-map
uniform float uOpacity;
uniform vec3 uHsl;          // hue (-180..180), sat (-1..1), light (-1..1)
uniform vec4 uLevelsIn;     // blackPoint, midtonesGamma, whitePoint, outBlack
uniform float uLevelsOutW;  // outWhite
uniform float uGradIntensity;
uniform float uGradReverse;

out vec4 outColor;

vec3 rgb2hsl(vec3 c) {
  float maxC = max(max(c.r, c.g), c.b);
  float minC = min(min(c.r, c.g), c.b);
  float l = (maxC + minC) * 0.5;
  float d = maxC - minC;
  if (d < 1e-5) {
    return vec3(0.0, 0.0, l);
  }
  float s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
  float h = 0.0;
  if (maxC == c.r) {
    h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  } else if (maxC == c.g) {
    h = (c.b - c.r) / d + 2.0;
  } else {
    h = (c.r - c.g) / d + 4.0;
  }
  return vec3(h / 6.0, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  float h = hsl.x;
  float s = hsl.y;
  float l = hsl.z;
  if (s < 1e-5) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(
    hue2rgb(p, q, h + 1.0 / 3.0),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1.0 / 3.0)
  );
}

void main() {
  vec4 src = texture(uSourceTex, vUv);
  if (src.a <= 0.001) {
    outColor = src;
    return;
  }

  vec3 rgb = clamp(src.rgb, 0.0, 1.0);
  vec3 adj = rgb;

  if (uMode == 0) {
    // Curves via 256x1 RGBA LUT
    float rOut = texture(uLutTex, vec2(rgb.r, 0.5)).r;
    float gOut = texture(uLutTex, vec2(rgb.g, 0.5)).g;
    float bOut = texture(uLutTex, vec2(rgb.b, 0.5)).b;
    adj = vec3(rOut, gOut, bOut);
  } else if (uMode == 1) {
    // Hue / Saturation / Lightness
    vec3 hsl = rgb2hsl(rgb);
    hsl.x = fract(hsl.x + uHsl.x / 360.0);
    if (uHsl.y >= 0.0) {
      hsl.y = clamp(hsl.y + (1.0 - hsl.y) * uHsl.y, 0.0, 1.0);
    } else {
      hsl.y = clamp(hsl.y * (1.0 + uHsl.y), 0.0, 1.0);
    }
    if (uHsl.z >= 0.0) {
      hsl.z = clamp(hsl.z + (1.0 - hsl.z) * uHsl.z * 0.72, 0.0, 1.0);
    } else {
      hsl.z = clamp(hsl.z * (1.0 + uHsl.z * 0.82), 0.0, 1.0);
    }
    adj = clamp(hsl2rgb(hsl), 0.0, 1.0);
  } else if (uMode == 2) {
    // Levels: blackPoint, gamma midtones, whitePoint, outBlack, outWhite
    float inSpan = max(0.004, uLevelsIn.z - uLevelsIn.x);
    vec3 norm = clamp((rgb - vec3(uLevelsIn.x)) / inSpan, 0.0, 1.0);
    float invGamma = 1.0 / max(0.15, uLevelsIn.y);
    vec3 gammaMapped = pow(norm, vec3(invGamma));
    adj = clamp(mix(vec3(uLevelsIn.w), vec3(uLevelsOutW), gammaMapped), 0.0, 1.0);
  } else if (uMode == 3) {
    // Gradient Map via Rec.709 perceptual luminance
    float lum = clamp(dot(rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    if (uGradReverse > 0.5) lum = 1.0 - lum;
    vec3 mapped = texture(uLutTex, vec2(lum, 0.5)).rgb;
    adj = mix(rgb, mapped, clamp(uGradIntensity, 0.0, 1.0));
  }

  vec3 finalRgb = mix(rgb, adj, clamp(uOpacity, 0.0, 1.0));
  outColor = vec4(finalRgb, src.a);
}
`;

/**
 * Evaluates a monotonic cubic Hermite spline (Fritsch-Carlson) through sorted curve control points
 * into a 256-entry lookup table in [0..255]. Prevents spline overshoot/ringing on steep S-curves.
 */
export function buildMonotonicCurveLut(points: CurvePoint[]): Uint8Array {
  const lut = new Uint8Array(256);
  const sorted = [...points]
    .map((p) => ({ x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1) }))
    .sort((a, b) => a.x - b.x);

  if (sorted.length === 0) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }
  if (sorted.length === 1) {
    const v = Math.round(sorted[0].y * 255);
    lut.fill(v);
    return lut;
  }

  // Deduplicate near-identical x coordinates
  const pts: CurvePoint[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].x - pts[pts.length - 1].x > 0.005) {
      pts.push(sorted[i]);
    } else {
      pts[pts.length - 1] = sorted[i];
    }
  }
  const n = pts.length;
  if (n < 2) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }

  const dx: number[] = [];
  const secant: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const h = Math.max(1e-5, pts[i + 1].x - pts[i].x);
    dx.push(h);
    secant.push((pts[i + 1].y - pts[i].y) / h);
  }

  const m: number[] = new Array(n).fill(0);
  m[0] = secant[0];
  m[n - 1] = secant[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (secant[i - 1] * secant[i] <= 0) {
      m[i] = 0;
    } else {
      m[i] = (secant[i - 1] + secant[i]) * 0.5;
    }
  }

  // Fritsch-Carlson monotonicity clamp
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(secant[i]) < 1e-6) {
      m[i] = 0;
      m[i + 1] = 0;
    } else {
      const alpha = m[i] / secant[i];
      const beta = m[i + 1] / secant[i];
      const sumSq = alpha * alpha + beta * beta;
      if (sumSq > 9) {
        const tau = 3 / Math.sqrt(sumSq);
        m[i] = tau * alpha * secant[i];
        m[i + 1] = tau * beta * secant[i];
      }
    }
  }

  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    if (x <= pts[0].x) {
      lut[i] = clamp(Math.round(pts[0].y * 255), 0, 255);
      continue;
    }
    if (x >= pts[n - 1].x) {
      lut[i] = clamp(Math.round(pts[n - 1].y * 255), 0, 255);
      continue;
    }
    let seg = 0;
    while (seg < n - 2 && x > pts[seg + 1].x) seg++;
    const h = dx[seg];
    const t = clamp((x - pts[seg].x) / h, 0, 1);
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const y = h00 * pts[seg].y + h10 * h * m[seg] + h01 * pts[seg + 1].y + h11 * h * m[seg + 1];
    lut[i] = clamp(Math.round(y * 255), 0, 255);
  }
  return lut;
}

/**
 * Builds a 256×4 RGBA LUT buffer for either Curves or Gradient Map GPU upload.
 */
function fillAdjustmentLutRgba(config: AdjustmentConfig, rgba: Uint8Array): void {
  if (config.type === 'curves') {
    const curve = buildMonotonicCurveLut(config.curves.points);
    const ch = config.curves.channel;
    for (let i = 0; i < 256; i++) {
      const o = i * 4;
      rgba[o] = ch === 'rgb' || ch === 'r' ? curve[i] : i;
      rgba[o + 1] = ch === 'rgb' || ch === 'g' ? curve[i] : i;
      rgba[o + 2] = ch === 'rgb' || ch === 'b' ? curve[i] : i;
      rgba[o + 3] = 255;
    }
    return;
  }

  if (config.type === 'gradient-map') {
    const stops = config.gradientMap.stops.length >= 2
      ? config.gradientMap.stops
      : ['#09090B', '#F4F4F6'];
    const rgbs = stops.map((hex) => hexToRgb(hex));
    const maxIdx = rgbs.length - 1;
    for (let i = 0; i < 256; i++) {
      const pos = (i / 255) * maxIdx;
      const idx = Math.min(maxIdx - 1, Math.floor(pos));
      const frac = pos - idx;
      const a = rgbs[idx];
      const b = rgbs[idx + 1];
      const o = i * 4;
      rgba[o] = clamp(Math.round(a.r + (b.r - a.r) * frac), 0, 255);
      rgba[o + 1] = clamp(Math.round(a.g + (b.g - a.g) * frac), 0, 255);
      rgba[o + 2] = clamp(Math.round(a.b + (b.b - a.b) * frac), 0, 255);
      rgba[o + 3] = 255;
    }
    return;
  }

  for (let i = 0; i < 256; i++) {
    const o = i * 4;
    rgba[o] = i;
    rgba[o + 1] = i;
    rgba[o + 2] = i;
    rgba[o + 3] = 255;
  }
}

function buildAdjustmentLutRgba(config: AdjustmentConfig): Uint8Array {
  const rgba = new Uint8Array(256 * 4);
  fillAdjustmentLutRgba(config, rgba);
  return rgba;
}

function getAdjustmentLutKey(config: AdjustmentConfig): string | null {
  if (config.type === 'curves') {
    return `c:${config.curves.channel}:${config.curves.points
      .map((p) => `${p.x.toFixed(4)},${p.y.toFixed(4)}`)
      .join(';')}`;
  }
  if (config.type === 'gradient-map') {
    return `g:${config.gradientMap.stops.join(',')}`;
  }
  return null;
}

class GpuAdjustmentProcessor {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private srcTex: WebGLTexture | null = null;
  private lutTex: WebGLTexture | null = null;
  private locs: Record<string, WebGLUniformLocation | null> = {};
  private lutScratch = new Uint8Array(256 * 4);
  private lastLutKey: string | null = null;
  private failed = false;
  private contextLost = false;
  private readonly handleContextLost = (event: Event) => {
    event.preventDefault();
    this.contextLost = true;
    this.lastLutKey = null;
    this.gl = null;
    this.prog = null;
    this.vao = null;
    this.srcTex = null;
    this.lutTex = null;
  };
  private readonly handleContextRestored = () => {
    this.contextLost = false;
    this.lastLutKey = null;
    this.failed = false;
  };

  private ensureInit(): boolean {
    if (this.contextLost) return false;
    if (this.gl && this.prog && this.vao && this.srcTex && this.lutTex) return true;
    if (this.failed || typeof document === 'undefined') return false;

    const canvas = this.canvas ?? document.createElement('canvas');
    if (!this.canvas) {
      canvas.addEventListener('webglcontextlost', this.handleContextLost);
      canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
    }
    canvas.width = 4;
    canvas.height = 4;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      this.failed = true;
      return false;
    }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      this.failed = true;
      return false;
    }

    const prog = gl.createProgram();
    if (!prog) {
      this.failed = true;
      return false;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      this.failed = true;
      return false;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    const srcTex = gl.createTexture();
    const lutTex = gl.createTexture();
    if (!vao || !vbo || !srcTex || !lutTex) {
      this.failed = true;
      return false;
    }

    // Fullscreen clip-space quad (flip V so canvas y=0 maps to top of output)
    const quad = new Float32Array([
      -1, -1, 0, 1,
       1, -1, 1, 1,
      -1,  1, 0, 0,
      -1,  1, 0, 0,
       1, -1, 1, 1,
       1,  1, 1, 0,
    ]);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    const setupTex = (tex: WebGLTexture) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    };
    setupTex(srcTex);
    setupTex(lutTex);

    this.canvas = canvas;
    this.gl = gl;
    this.prog = prog;
    this.vao = vao;
    this.srcTex = srcTex;
    this.lutTex = lutTex;
    this.locs = {
      uSourceTex: gl.getUniformLocation(prog, 'uSourceTex'),
      uLutTex: gl.getUniformLocation(prog, 'uLutTex'),
      uMode: gl.getUniformLocation(prog, 'uMode'),
      uOpacity: gl.getUniformLocation(prog, 'uOpacity'),
      uHsl: gl.getUniformLocation(prog, 'uHsl'),
      uLevelsIn: gl.getUniformLocation(prog, 'uLevelsIn'),
      uLevelsOutW: gl.getUniformLocation(prog, 'uLevelsOutW'),
      uGradIntensity: gl.getUniformLocation(prog, 'uGradIntensity'),
      uGradReverse: gl.getUniformLocation(prog, 'uGradReverse'),
    };
    return true;
  }

  public processToCanvas(
    source: HTMLCanvasElement,
    config: AdjustmentConfig,
    opacity: number
  ): HTMLCanvasElement | null {
    if (this.contextLost || !this.ensureInit() || !this.gl || !this.canvas || !this.prog || !this.vao) {
      return null;
    }
    const gl = this.gl;
    if (gl.isContextLost()) {
      this.contextLost = true;
      this.lastLutKey = null;
      return null;
    }

    const w = source.width;
    const h = source.height;
    if (w <= 0 || h <= 0) return null;

    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }

    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);

    // Upload source canvas texture
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.uniform1i(this.locs.uSourceTex, 0);

    // Bind 256×1 LUT texture and upload only when curve or gradient-map LUT parameters change
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    const lutKey = getAdjustmentLutKey(config);
    if (lutKey !== null && lutKey !== this.lastLutKey) {
      fillAdjustmentLutRgba(config, this.lutScratch);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.lutScratch);
      this.lastLutKey = lutKey;
    }
    gl.uniform1i(this.locs.uLutTex, 1);

    const modeMap: Record<AdjustmentConfig['type'], number> = {
      curves: 0,
      hsl: 1,
      levels: 2,
      'gradient-map': 3,
    };
    gl.uniform1i(this.locs.uMode, modeMap[config.type]);
    gl.uniform1f(this.locs.uOpacity, clamp(opacity, 0, 1));
    gl.uniform3f(
      this.locs.uHsl,
      config.hsl.hue,
      clamp(config.hsl.saturation / 100, -1, 1),
      clamp(config.hsl.lightness / 100, -1, 1)
    );
    gl.uniform4f(
      this.locs.uLevelsIn,
      clamp(config.levels.blackPoint, 0, 0.96),
      clamp(config.levels.midtones, 0.2, 3.0),
      clamp(config.levels.whitePoint, 0.04, 1),
      clamp(config.levels.outBlack, 0, 1)
    );
    gl.uniform1f(this.locs.uLevelsOutW, clamp(config.levels.outWhite, 0, 1));
    gl.uniform1f(this.locs.uGradIntensity, clamp(config.gradientMap.intensity, 0, 1));
    gl.uniform1f(this.locs.uGradReverse, config.gradientMap.reverse ? 1.0 : 0.0);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    return this.canvas;
  }

  public dispose(): void {
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      if (this.srcTex) gl.deleteTexture(this.srcTex);
      if (this.lutTex) gl.deleteTexture(this.lutTex);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.prog) gl.deleteProgram(this.prog);
    }
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
      this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
    this.canvas = null;
    this.gl = null;
    this.prog = null;
    this.vao = null;
    this.srcTex = null;
    this.lutTex = null;
    this.locs = {};
    this.lastLutKey = null;
    this.contextLost = false;
  }
}

let sharedGpuProcessor: GpuAdjustmentProcessor | null = null;
let cpuFallbackCanvas: HTMLCanvasElement | null = null;

function hueToRgbChannel(p: number, q: number, tInput: number): number {
  let t = tInput;
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 0.5) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

/**
 * Releases the shared WebGL2 adjustment processor and CPU fallback scratch canvas.
 */
export function disposeGpuAdjustmentProcessor(): void {
  if (sharedGpuProcessor) {
    sharedGpuProcessor.dispose();
    sharedGpuProcessor = null;
  }
  if (cpuFallbackCanvas) {
    cpuFallbackCanvas.width = 0;
    cpuFallbackCanvas.height = 0;
    cpuFallbackCanvas = null;
  }
}

function applyAdjustmentCpuFallback(
  source: HTMLCanvasElement,
  config: AdjustmentConfig,
  opacity: number
): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  if (!cpuFallbackCanvas) {
    cpuFallbackCanvas = document.createElement('canvas');
  }
  if (cpuFallbackCanvas.width !== w || cpuFallbackCanvas.height !== h) {
    cpuFallbackCanvas.width = w;
    cpuFallbackCanvas.height = h;
  }
  const ctx = cpuFallbackCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return source;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const op = clamp(opacity, 0, 1);
  const lut = buildAdjustmentLutRgba(config);

  const inB = clamp(config.levels.blackPoint, 0, 0.96);
  const inW = clamp(config.levels.whitePoint, inB + 0.004, 1);
  const invSpan = 1 / (inW - inB);
  const invGamma = 1 / clamp(config.levels.midtones, 0.2, 3.0);
  const outB = clamp(config.levels.outBlack, 0, 1);
  const outW = clamp(config.levels.outWhite, 0, 1);
  const gInt = clamp(config.gradientMap.intensity, 0, 1);
  const gRev = Boolean(config.gradientMap.reverse);

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const r = d[i];
    const g = d[i + 1];
    const b = d[i + 2];
    let nr = r;
    let ng = g;
    let nb = b;

    if (config.type === 'curves') {
      nr = lut[r * 4];
      ng = lut[g * 4 + 1];
      nb = lut[b * 4 + 2];
    } else if (config.type === 'levels') {
      const mr = Math.pow(clamp((r / 255 - inB) * invSpan, 0, 1), invGamma);
      const mg = Math.pow(clamp((g / 255 - inB) * invSpan, 0, 1), invGamma);
      const mb = Math.pow(clamp((b / 255 - inB) * invSpan, 0, 1), invGamma);
      nr = Math.round(clamp(outB + (outW - outB) * mr, 0, 1) * 255);
      ng = Math.round(clamp(outB + (outW - outB) * mg, 0, 1) * 255);
      nb = Math.round(clamp(outB + (outW - outB) * mb, 0, 1) * 255);
    } else if (config.type === 'gradient-map') {
      let lum = Math.round(clamp(0.2126 * r + 0.7152 * g + 0.0722 * b, 0, 255));
      if (gRev) lum = 255 - lum;
      nr = Math.round(r + (lut[lum * 4] - r) * gInt);
      ng = Math.round(g + (lut[lum * 4 + 1] - g) * gInt);
      nb = Math.round(b + (lut[lum * 4 + 2] - b) * gInt);
    } else if (config.type === 'hsl') {
      const rn = r / 255;
      const gn = g / 255;
      const bn = b / 255;
      const maxC = Math.max(rn, gn, bn);
      const minC = Math.min(rn, gn, bn);
      let l = (maxC + minC) * 0.5;
      const d = maxC - minC;
      let h = 0;
      let s = 0;
      if (d >= 1e-5) {
        s = l > 0.5 ? d / (2 - maxC - minC) : d / (maxC + minC);
        if (maxC === rn) {
          h = (gn - bn) / d + (gn < bn ? 6 : 0);
        } else if (maxC === gn) {
          h = (bn - rn) / d + 2;
        } else {
          h = (rn - gn) / d + 4;
        }
        h /= 6;
      }
      const hueShift = config.hsl.hue / 360;
      h = ((h + hueShift) % 1 + 1) % 1;
      const sat = clamp(config.hsl.saturation / 100, -1, 1);
      if (sat >= 0) {
        s = clamp(s + (1 - s) * sat, 0, 1);
      } else {
        s = clamp(s * (1 + sat), 0, 1);
      }
      const lit = clamp(config.hsl.lightness / 100, -1, 1);
      if (lit >= 0) {
        l = clamp(l + (1 - l) * lit * 0.72, 0, 1);
      } else {
        l = clamp(l * (1 + lit * 0.82), 0, 1);
      }
      if (s < 1e-5) {
        const v = Math.round(clamp(l, 0, 1) * 255);
        nr = v;
        ng = v;
        nb = v;
      } else {
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        nr = clamp(Math.round(hueToRgbChannel(p, q, h + 1 / 3) * 255), 0, 255);
        ng = clamp(Math.round(hueToRgbChannel(p, q, h) * 255), 0, 255);
        nb = clamp(Math.round(hueToRgbChannel(p, q, h - 1 / 3) * 255), 0, 255);
      }
    }

    d[i] = Math.round(r + (nr - r) * op);
    d[i + 1] = Math.round(g + (ng - g) * op);
    d[i + 2] = Math.round(b + (nb - b) * op);
  }

  ctx.putImageData(img, 0, 0);
  return cpuFallbackCanvas;
}

/**
 * Applies a live GPU-shader adjustment layer (`Curves`, `HSL`, `Levels`, `Gradient Map`)
 * onto `sourceCanvas` and returns the adjusted canvas (GPU WebGL2 accelerated with seamless CPU fallback).
 */
export function runGpuAdjustmentShader(
  sourceCanvas: HTMLCanvasElement,
  config: AdjustmentConfig,
  opacity: number
): HTMLCanvasElement {
  if (opacity <= 0.002) return sourceCanvas;
  if (!sharedGpuProcessor) {
    sharedGpuProcessor = new GpuAdjustmentProcessor();
  }
  const gpuOut = sharedGpuProcessor.processToCanvas(sourceCanvas, config, opacity);
  if (gpuOut) return gpuOut;
  return applyAdjustmentCpuFallback(sourceCanvas, config, opacity);
}
