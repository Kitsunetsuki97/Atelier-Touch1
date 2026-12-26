import { RGB, clamp, hexToRgb, rgbToHex } from './color';

/**
 * Physically-Based 7-Band Kubelka-Munk Spectral Pigment Mixing Engine
 *
 * Unlike additive RGB interpolation (where Blue + Yellow produces muddy gray),
 * Kubelka-Munk theory models light absorption (K) and scattering (S) across
 * visible spectral wavelengths (400nm–700nm):
 *
 *   1. Lift sRGB -> linear reflectance -> 7-band spectral reflectance R(λ)
 *   2. Convert R(λ) -> Kubelka-Munk ratio: K/S(λ) = (1 - R(λ))^2 / (2 * R(λ))
 *   3. Mix pigment concentrations linearly in K/S space:
 *        (K/S)_mix = (1 - t) * (K/S)_A + t * (K/S)_B
 *   4. Invert Kubelka-Munk back to spectral reflectance:
 *        R_mix(λ) = 1 + KS - sqrt(KS^2 + 2 * KS)
 *   5. Integrate spectral reflectance back to linear RGB -> sRGB with exact endpoint preservation.
 *
 * Result: Ultramarine Blue + Cadmium Yellow mixes naturally into vivid emerald/sap green,
 * Crimson + Yellow into glowing orange, and Cyan + Magenta into rich violet.
 */

// 7 visible spectral bands (approx 420nm, 465nm, 500nm, 540nm, 580nm, 620nm, 665nm)
// Basis reflectance curves normalized so B_R + B_G + B_B <= 0.992 on every band
// (prevents highlight clipping and ensures exact pseudoinverse round-trip across [0, 1]^3):
//   - Blue reflects strongly in bands 0..2 and modestly in band 3 (green tail)
//   - Yellow reflects strongly in bands 3..6 (green..red) and absorbs bands 0..2
//   - Mixing K/S of Blue + Yellow leaves band 3 (540nm Green) dominant!
const BASIS_R = [0.012, 0.017286, 0.038902, 0.060243, 0.353085, 0.843475, 0.935481];
const BASIS_G = [0.016, 0.06242, 0.408471, 0.755045, 0.605288, 0.128355, 0.038978];
const BASIS_B = [0.95, 0.912294, 0.544627, 0.176713, 0.033627, 0.02017, 0.01754];

// Exact Moore-Penrose pseudo-inverse (B^T B)^-1 B^T of [BASIS_R, BASIS_G, BASIS_B]
// Guarantees INT * BASIS === I_3 to 1e-6 so no false negative residuals distort dark mixes.
const INT_R = [0.02468, 0.015677, -0.06477, -0.145529, 0.0767, 0.510178, 0.591477];
const INT_G = [-0.196435, -0.139692, 0.306935, 0.754246, 0.552657, -0.077192, -0.195228];
const INT_B = [0.501895, 0.471672, 0.199931, -0.072064, -0.108496, 0.000884, 0.021326];

const KM_MIN_REFLECTANCE = 0.014;
const KM_MAX_REFLECTANCE = 0.996;

// Precomputed 256-entry sRGB -> linear LUT for zero-allocation hot-loop performance
const SRGB_TO_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) {
  const s = i / 255;
  SRGB_TO_LIN[i] = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

const LIN_TO_SRGB_SIZE = 4096;
const LIN_TO_SRGB = new Uint8Array(LIN_TO_SRGB_SIZE + 1);
for (let i = 0; i <= LIN_TO_SRGB_SIZE; i++) {
  const cl = i / LIN_TO_SRGB_SIZE;
  const s = cl <= 0.0031308 ? cl * 12.92 : 1.055 * Math.pow(cl, 1 / 2.4) - 0.055;
  LIN_TO_SRGB[i] = clamp(Math.round(s * 255), 0, 255);
}

function linearToSrgbByte(c: number): number {
  const cl = c <= 0 ? 0 : c >= 1 ? 1 : c;
  return LIN_TO_SRGB[(cl * LIN_TO_SRGB_SIZE + 0.5) | 0];
}

function linearRgbToSpectrum(lr: number, lg: number, lb: number, out: Float32Array): void {
  // Smooth pigment-realistic spectral lifting using additive primary reflectance basis
  // plus a realistic dark pigment reflectance floor so K/S never blows up on pure black.
  for (let i = 0; i < 7; i++) {
    const r = lr * BASIS_R[i] + lg * BASIS_G[i] + lb * BASIS_B[i];
    out[i] = r < KM_MIN_REFLECTANCE ? KM_MIN_REFLECTANCE : r > KM_MAX_REFLECTANCE ? KM_MAX_REFLECTANCE : r;
  }
}

function spectrumToLinearRgbUnclamped(spec: Float32Array): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i < 7; i++) {
    const v = spec[i];
    r += v * INT_R[i];
    g += v * INT_G[i];
    b += v * INT_B[i];
  }
  return [r, g, b];
}

// Reusable scratch buffers to keep hot-path mixing completely allocation-free (0 GC pressure)
const scratchSpecA = new Float32Array(7);
const scratchSpecB = new Float32Array(7);
const scratchSpecMix = new Float32Array(7);

/**
 * Mixes two sRGB colors using physically-based 7-band Kubelka-Munk absorption/scattering theory.
 * Guarantees exact color fidelity at t=0 and t=1 while producing realistic subtractive pigment
 * transitions across t in (0, 1).
 */
export function mixKubelkaMunkRgb(a: RGB, b: RGB, t: number): RGB {
  const k = clamp(t, 0, 1);
  if (k <= 0.0005) return { r: a.r, g: a.g, b: a.b };
  if (k >= 0.9995) return { r: b.r, g: b.g, b: b.b };

  const ar = SRGB_TO_LIN[clamp(Math.round(a.r), 0, 255)];
  const ag = SRGB_TO_LIN[clamp(Math.round(a.g), 0, 255)];
  const ab = SRGB_TO_LIN[clamp(Math.round(a.b), 0, 255)];

  const br = SRGB_TO_LIN[clamp(Math.round(b.r), 0, 255)];
  const bg = SRGB_TO_LIN[clamp(Math.round(b.g), 0, 255)];
  const bb = SRGB_TO_LIN[clamp(Math.round(b.b), 0, 255)];

  // Lift both endpoints to 7-band spectral reflectance
  linearRgbToSpectrum(ar, ag, ab, scratchSpecA);
  linearRgbToSpectrum(br, bg, bb, scratchSpecB);

  // Measure round-trip residual at endpoints so pure black/saturated endpoints stay exact
  const [rtAr, rtAg, rtAb] = spectrumToLinearRgbUnclamped(scratchSpecA);
  const [rtBr, rtBg, rtBb] = spectrumToLinearRgbUnclamped(scratchSpecB);
  const resR = (ar - rtAr) * (1 - k) + (br - rtBr) * k;
  const resG = (ag - rtAg) * (1 - k) + (bg - rtBg) * k;
  const resB = (ab - rtAb) * (1 - k) + (bb - rtBb) * k;

  // Mix in Kubelka-Munk K/S concentration space across all 7 wavelength bands
  const invK = 1 - k;
  for (let i = 0; i < 7; i++) {
    const ra = scratchSpecA[i];
    const rb = scratchSpecB[i];
    const ksA = ((1 - ra) * (1 - ra)) / (2 * ra);
    const ksB = ((1 - rb) * (1 - rb)) / (2 * rb);
    const ksMix = ksA * invK + ksB * k;
    scratchSpecMix[i] = 1 + ksMix - Math.sqrt(ksMix * ksMix + 2 * ksMix);
  }

  const [mr, mg, mb] = spectrumToLinearRgbUnclamped(scratchSpecMix);

  const outR = clamp(mr + resR, 0, 1);
  const outG = clamp(mg + resG, 0, 1);
  const outB = clamp(mb + resB, 0, 1);

  return {
    r: linearToSrgbByte(outR),
    g: linearToSrgbByte(outG),
    b: linearToSrgbByte(outB),
  };
}

/**
 * Hex convenience wrapper for physically-based Kubelka-Munk pigment mixing.
 */
export function mixKubelkaMunkHex(hexA: string, hexB: string, t: number): string {
  const k = clamp(t, 0, 1);
  if (k <= 0.0005) return hexA;
  if (k >= 0.9995) return hexB;
  return rgbToHex(mixKubelkaMunkRgb(hexA ? hexToRgb(hexA) : { r: 0, g: 0, b: 0 }, hexB ? hexToRgb(hexB) : { r: 0, g: 0, b: 0 }, k));
}

/**
 * Samples an ordered multi-color palette using spectral Kubelka-Munk transitions.
 */
export function sampleKubelkaMunkPalette(colors: string[], t: number): string {
  if (!colors || colors.length === 0) return '#E85D3F';
  if (colors.length === 1) return colors[0];
  const wrapped = ((t % 1) + 1) % 1;
  const scaled = wrapped * colors.length;
  const idx = Math.floor(scaled) % colors.length;
  const nextIdx = (idx + 1) % colors.length;
  const frac = scaled - Math.floor(scaled);
  return mixKubelkaMunkHex(colors[idx], colors[nextIdx], frac);
}

/**
 * GLSL ES 3.00 (#version 300 es) GPU implementation of the exact same 7-band Kubelka-Munk
 * spectral pigment mixer for WebGL2 fragment shaders (wet glazing & pigment compositing).
 */
export const KUBELKA_MUNK_GLSL = /* glsl */ `
vec3 kmSrgbToLinear(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(hi, lo, lessThanEqual(c, vec3(0.04045)));
}

vec3 kmLinearToSrgb(vec3 c) {
  vec3 cl = clamp(c, 0.0, 1.0);
  vec3 lo = cl * 12.92;
  vec3 hi = 1.055 * pow(cl, vec3(1.0 / 2.4)) - 0.055;
  return mix(hi, lo, lessThanEqual(cl, vec3(0.0031308)));
}

float kmReflectanceToKS(float r) {
  float rc = clamp(r, 0.014, 0.996);
  float d = 1.0 - rc;
  return (d * d) / (2.0 * rc);
}

float kmKSToReflectance(float ks) {
  return 1.0 / (1.0 + ks + sqrt(ks * ks + 2.0 * ks));
}

vec3 kmMixPigment(vec3 srgbA, vec3 srgbB, float t) {
  float k = clamp(t, 0.0, 1.0);
  if (k <= 0.0005) return srgbA;
  if (k >= 0.9995) return srgbB;

  vec3 la = kmSrgbToLinear(clamp(srgbA, 0.0, 1.0));
  vec3 lb = kmSrgbToLinear(clamp(srgbB, 0.0, 1.0));

  const float bR[7] = float[7](0.012, 0.017286, 0.038902, 0.060243, 0.353085, 0.843475, 0.935481);
  const float bG[7] = float[7](0.016, 0.06242, 0.408471, 0.755045, 0.605288, 0.128355, 0.038978);
  const float bB[7] = float[7](0.95, 0.912294, 0.544627, 0.176713, 0.033627, 0.02017, 0.01754);

  const float iR[7] = float[7](0.02468, 0.015677, -0.06477, -0.145529, 0.0767, 0.510178, 0.591477);
  const float iG[7] = float[7](-0.196435, -0.139692, 0.306935, 0.754246, 0.552657, -0.077192, -0.195228);
  const float iB[7] = float[7](0.501895, 0.471672, 0.199931, -0.072064, -0.108496, 0.000884, 0.021326);

  vec3 rtA = vec3(0.0);
  vec3 rtB = vec3(0.0);
  vec3 mixLin = vec3(0.0);

  for (int i = 0; i < 7; i++) {
    float ra = clamp(la.r * bR[i] + la.g * bG[i] + la.b * bB[i], 0.014, 0.996);
    float rb = clamp(lb.r * bR[i] + lb.g * bG[i] + lb.b * bB[i], 0.014, 0.996);
    vec3 w = vec3(iR[i], iG[i], iB[i]);
    rtA += ra * w;
    rtB += rb * w;

    float ksMix = mix(kmReflectanceToKS(ra), kmReflectanceToKS(rb), k);
    float rMix = kmKSToReflectance(ksMix);
    mixLin += rMix * w;
  }

  vec3 res = mix(la - rtA, lb - rtB, k);
  return kmLinearToSrgb(clamp(mixLin + res, 0.0, 1.0));
}
`;
