import { getAtelierNativeBridge } from './nativeAndroid';

export interface NativeEngineInfo {
  available: boolean;
  runtime?: string;
  engine: string;
  cppStandard: string;
  abi?: string;
  tileSize?: number;
  error?: string;
}

export interface NativeEngineStats {
  canvasWidth: number;
  canvasHeight: number;
  layerCount: number;
  allocatedTiles: number;
  memoryBytes: number;
  totalDabsStamped: number;
}

export interface NativeStrokeStartOptions {
  layerId: number;
  argb: number;
  size: number;
  opacity: number;
  hardness: number;
  spacing: number;
  isEraser?: boolean;
  x: number;
  y: number;
  pressure: number;
  tilt?: number;
  timestampMs?: number;
}

export interface NativeCppEngineClient {
  initCanvas(options: { width: number; height: number }): void;
  createLayer(): number;
  destroyLayer(layerId: number): boolean;
  clearLayer(layerId: number): boolean;
  beginStroke(options: NativeStrokeStartOptions): boolean;
  moveStroke(options: {
    x: number;
    y: number;
    pressure: number;
    tilt?: number;
    timestampMs?: number;
  }): number;
  endStroke(): void;
  getStats(): NativeEngineStats;
}

/**
 * Probes the Android C++20/NDK `libatelier_native.so` engine directly via JNI bridge.
 * Always resolves safely with `available: false` in web/desktop previews.
 */
export async function getNativeCppEngineInfo(): Promise<NativeEngineInfo> {
  const bridge = getAtelierNativeBridge();
  if (!bridge) {
    return {
      available: false,
      runtime: 'web',
      engine: 'atelier_native',
      cppStandard: 'C++20',
    };
  }
  try {
    return JSON.parse(bridge.getEngineInfo()) as NativeEngineInfo;
  } catch (err) {
    return {
      available: false,
      runtime: 'cpp-ndk',
      engine: 'atelier_native',
      cppStandard: 'C++20',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function getNativeCppEngine(): NativeCppEngineClient | null {
  const bridge = getAtelierNativeBridge();
  if (!bridge || !bridge.isAvailable()) return null;

  return {
    initCanvas: ({ width, height }) => bridge.initCanvas(width, height),
    createLayer: () => bridge.createLayer(),
    destroyLayer: (layerId) => bridge.destroyLayer(layerId),
    clearLayer: (layerId) => bridge.clearLayer(layerId),
    beginStroke: (opts) =>
      bridge.beginStroke(
        opts.layerId,
        opts.argb,
        opts.size,
        opts.opacity,
        opts.hardness,
        opts.spacing,
        Boolean(opts.isEraser),
        opts.x,
        opts.y,
        opts.pressure,
        opts.tilt ?? 0,
        opts.timestampMs ?? performance.now()
      ),
    moveStroke: (opts) =>
      bridge.moveStroke(
        opts.x,
        opts.y,
        opts.pressure,
        opts.tilt ?? 0,
        opts.timestampMs ?? performance.now()
      ),
    endStroke: () => bridge.endStroke(),
    getStats: () => JSON.parse(bridge.getStatsJson()) as NativeEngineStats,
  };
}
