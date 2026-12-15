# Project Specification: Next-Gen Mobile & Web Drawing App (Procreate Competitor)

## 1. Role & Goal for AI Studio
Act as a Principal Graphics Engineer and Mobile UX Architect. Your goal is to help design, architect, and build a flagship-grade digital illustration and painting application that surpasses Procreate, Adobe Fresco, and Clip Studio Paint on **Android, Web (PWA), and cross-platform mobile devices**.

Prioritize **sub-10ms input latency, true pigment physics, non-destructive workflows, and thumb-friendly mobile ergonomics** over feature bloat.

---

## 2. Core Competitive Advantages (Must-Have Differentiators)
1. **Non-Destructive Everything:**
   - Transform sessions (move, scale, rotate, warp) store transform matrices until commit—no pixel resampling blur.
   - Live GPU-shader adjustment layers (Curves, Hue/Saturation, Gradient Maps, Levels).
2. **True Pigment Color Mixing:**
   - Implement **Kubelka-Munk spectral pigment mixing** in the brush shader so colors mix naturally (e.g., blue + yellow = vibrant green, not muddy RGB grey).
3. **Hybrid Raster + Vector Layers:**
   - Support pressure-variable, editable vector ink layers alongside painterly raster layers on the same canvas.
4. **Bulletproof Open File Management:**
   - Offline-first, zero-account architecture.
   - Save open, human-readable project packages directly to user-selected device folders or cloud drives (preventing sandbox data loss).
5. **First-Class Phone & Tablet Ergonomics:**
   - Thumb-zone controls, customizable radial wheels, Quick Tones, and gesture-driven tool switching designed natively for one-handed phone use as well as tablets.

---

## 3. Technical Architecture & Performance Constraints
- **Target Stack:** WebGL2 / WebGPU rendering engine inside a **Capacitor (Android) + React / TypeScript** shell (or native C++/Vulkan core if targeting pure native later).
- **Render Loop Isolation:** Keep viewport state, stroke buffers, and brush parameters completely outside React state. Drive rendering via a dedicated `requestAnimationFrame` loop using mutable refs so UI updates never stall live strokes.
- **Tiled Canvas Architecture:**
  - Divide every layer into `256x256` or `512x512` GPU tiles.
  - Use **dirty-tile rendering** and **tile-based undo/redo** to minimize RAM usage, eliminate arbitrary layer limits, and keep frame times under `8.3ms` (120 Hz target).
- **High-Frequency Input Pipeline:**
  - Capture raw input via `PointerEvent.getCoalescedEvents()` (and `getPredictedEvents()` where available).
  - Smooth strokes using cubic Catmull-Rom spline interpolation with interpolated pressure, tilt, and velocity per brush stamp.

---

## 4. Phased Implementation Roadmap

### Phase 1: The Unbeatable Core
- WebGL2/WebGPU tiled canvas renderer with pan, zoom, and rotate viewport.
- Zero-lag brush engine with coalesced pointer events and Catmull-Rom smoothing.
- Kubelka-Munk pigment blending shader (start with 1 flagship Pencil + 1 Wet Oil brush).
- Dirty-tile undo/redo stack.

### Phase 2: Non-Destructive Edge
- Matrix-based non-destructive transform tool.
- Live shader-based adjustment layers.
- Clipping masks and true group masking.

### Phase 3: Hybrid Power & Safe Storage
- Pressure-sensitive vector ink layers.
- PSD import/export interoperability.
- Auto-saving open project packages to local/cloud folders with gallery search.

### Phase 4: Brush Studio & Ecosystem
- Exposed shader parameters in a clean Brush Studio UI.
- Custom brush pack / `.abr` import and export.
- Adaptive layouts for Android phones, tablets, and desktop/web PWAs.

---

## 5. Instructions for Next Steps
When I ask you to build or iterate on a module:
1. Start with **Phase 1** unless I specify otherwise.
2. Write clean, modular, production-ready TypeScript/GLSL code.
3. Always prioritize GPU performance and memory efficiency on mobile hardware.