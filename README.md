# Atelier Touch

A high-performance, mobile-first and desktop-ready drawing and painting studio built for expressive sketching, painterly illustration, and native Android (including Samsung S Pen) workflows. Powered by a WebGL2 tiled GPU compositor, sparse tile Undo/Redo history, Kubelka-Munk spectral pigment mixing, a live **Brush Shader Studio** with binary Adobe Photoshop **`.abr`** import/export, hybrid **Raster + Vector Ink** layers, non-destructive **Adjustment Layers**, layered **`.psd`** import/export, and adaptive **Phone / Tablet / Desktop PWA** layouts.

---

## Highlights

- **WebGL2 Tiled Canvas & Low-Latency 120Hz Ink:** Smooth pinch-to-zoom, pan, and rotation on HD canvases with coalesced/predicted stylus sampling, dirty-rect updates, sparse 256×256 tile Undo/Redo history, and GPU-accelerated compositing.
- **Brush Shader Studio & 61+ Procedural Brushes (`.ABR` Compatible):** Customize tip geometry (procedural or custom PNG bitmaps), spacing, roundness, rotation, paper grain, scatter, jitter, and pressure dynamics on a live pressure-sensitive test pad—plus zero-dependency binary **`.abr`** (Photoshop v1/v2/v6+) and JSON brush pack import/export across multiple Brush Libraries and Sets.
- **Kubelka-Munk Spectral Pigment Mixing & Wet Paint Physics:** True physical pigment blending (blue + yellow mixes cleanly to green rather than muddy gray), bristle fanning, pressure-sensitive Smudge/Blur/Water Blend with a customizable **Smoothing Curve** editor, and live wet-on-wet paint curing.
- **Hybrid Raster, Vector Ink & Non-Destructive Layers:** Multi-layer compositing with collapsible **Layer Groups**, **Clipping Masks**, **Alpha Lock**, real-time **Adjustment Layers** (Hue/Saturation/Lightness, Curves, Brightness/Contrast, Color Balance, Vignette), resolution-independent **Vector Ink** layers, non-destructive layer transforms, and real procedural paper textures.
- **Adaptive Phone, Tablet & Desktop PWA Layouts:** Automatic form-factor detection and manual mode switching (**Auto / Phone / Tablet / Desktop**) with one-handed phone thumb-zone controls, a customizable floating layout editor, an optional docked **Desktop Quick-Access Studio Rail**, and smooth Motion spring animations across popovers and sliders.
- **Export, Interchange & Offline-First Android:** Local IndexedDB autosave gallery, **PNG / JPEG / Layered `.PSD` / `.atelier` project / WebM Time-Lapse** export, PWA offline caching, and native Android packaging via Capacitor 9 (S Pen pressure/tilt/azimuth/hover/barrel button support, Filesystem save, native share sheet, and linear haptics).

---

## Getting Started

### Web Development

```bash
npm install
npm run dev
```

### Type-Check & Production Build

```bash
npm run lint
npm run build
npm run preview
```

### Native Android (Capacitor)

```bash
npm run android:sync
npm run android:open
```

See [ANDROID_BUILD.md](./ANDROID_BUILD.md) for full Android Studio and Gradle APK instructions.

---

## Architecture Overview

- **`src/utils/webglTiledRenderer.ts` & `src/utils/tiledHistory.ts`**: WebGL2 tiled compositor and memory-budgeted sparse 256×256 tile Undo/Redo engine.
- **`src/utils/brushEngine.ts` & `src/utils/kubelkaMunk.ts`**: 120Hz brush stamping pipeline, shader tip renderer, wet-paint buffer, StreamLine/rope stabilization, and Kubelka-Munk spectral pigment physics.
- **`src/utils/abrCodec.ts` & `src/utils/psdCodec.ts`**: Zero-dependency binary Adobe Photoshop `.abr` (v1/v2/v6+ `8BIMsamp`) brush codec and layered `.psd` reader/writer.
- **`src/utils/vectorInkEngine.ts` & `src/utils/gpuAdjustmentShader.ts`**: Resolution-independent vector ink engine and real-time non-destructive adjustment shaders.
- **`src/utils/adaptiveLayout.ts` & `src/components/DesktopStudioRail.tsx`**: Viewport form-factor detection and Phone / Tablet / Desktop workspace presets.
- **`src/components/BrushStudioModal.tsx` & `src/components/BrushLibraryPopover.tsx`**: Interactive Brush Shader Studio with live test pad and multi-library brush manager.

---

## Update History

### v0.1 — Day 1 (December 6, 2026)

Initial release of **Atelier Touch** with the core mobile-first drawing engine and studio workspace:

- **Core Canvas & Layers:** 2400×3200 HD layered canvas with pinch-to-zoom, pan/rotate viewport gestures, blend modes, layer reordering, visibility/lock toggles, and undo/redo history.
- **Brush Engine & Toolbox:** Sketches-inspired vertical brush toolbox with live horizontal stroke previews, single-dab footprint badges, and core **Draw**, **Paint**, and **FX** brushes plus Smudge/Soften blend, Eraser, and Flood Fill tools.
- **Color & Palette Studio:** Full HSV color wheel, hex input, custom saved swatches, and multi-color brush support (gradient, ribbon, and cycle presets).
- **Drawing Assists:** Vertical/horizontal/quadrant/radial symmetry, 1/2/3-point & isometric perspective guides with snap assist, shape recognition, proportion ruler, reference compare window, selection mask, and free/perspective transform overlays.
- **Stylus & Touch Controls:** S Pen pressure curve editor, single-touch companion, finger-offset drawing mode, floating rail sliders, and radial QuickMenu.
- **Storage & Offline Support:** IndexedDB gallery with local autosave, PNG export modal, and Progressive Web App (PWA) offline support.

---

### v0.2 — Day 2 (December 7, 2026)

Precision input refinements and eyedropper redesign:

- **Teardrop Eyedropper Loupe:** Redesigned the color picker loupe with a precision `⊕` crosshair reticle directly on the sampled pixel and a solid teardrop color droplet that floats clear of your finger and automatically flips near screen edges.
- **Eliminated Fast-Stroke Over-Extension:** Fixed stroke prediction and smoothing trailing behavior so rapid strokes no longer overshoot past your pointer.
- **Zero Finger-Lift Tail Lag:** Removed the short delay and extra line segment that previously appended when lifting your finger or stylus at the end of a fast stroke.

---

### v0.3 — Day 3 (December 8, 2026)

Native Android packaging, expanded brush & stamp library, Quick Tones picker, and studio-wide UX polish:

- **Native Android App (Capacitor):** Packaged Atelier Touch as a native Android app (`com.ateliertouch.studio`) with Capacitor 9, adding dark status bar theming, Android system back-button handling, native linear haptics, Android Filesystem/Share PNG export, full S Pen pointer/tilt/pressure support, and `ANDROID_BUILD.md`.
- **Live Tool Dynamics Preview:** Connected the stroke preview viewer directly to all brush dynamics sliders so changes to size, opacity, taper, thinness, smoothing, scatter, and color variation update the preview stroke in real time.
- **Categorized Texture Library:** Added a full suite of procedural textures and organized the Brush Toolbox into clear sections: **Nature** (grass, leaves, foliage, bark, clouds, sand, snow), **Animal** (hair, fur, scales, feathers, spots), **Material** (wood, stone, fabric, brick, metal, leather), and **FX** (light, bubbles, sparkles, stars, smoke).
- **Workflow Cleanup & Quality-of-Life Additions:**
  - Removed the redundant Drop to Fill gesture from the eyedropper workflow and eliminated duplicate studio controls.
  - Added a **Fill Tolerance** slider for flood fill precision.
  - Added **Brush Search** and **Pinned Favorites** inside the Brush Toolbox.
  - Added a **Recent Colors** strip with one-tap previous-color swap.
  - Added **inline layer renaming** directly inside the Layers panel.
- **Generous Stamp Sizing Overhaul:** Scaled up all undersized stamp brushes for the HD canvas, raised the maximum brush size slider to **500 px**, updated stamp defaults, and added automatic settings migration so existing saved preferences pick up the improved sizes.
- **Quick Tones Color Picker:** Added a segmented **Quick Tones | Color Wheel** switcher inside the color picker featuring a 50-swatch hue-and-tone matrix, live 7-step tone ramp of the active hue, a 10-step neutral grayscale bar, and a 10-tone skin & earth palette.
- **Shapes & Patterns Stamps:** Added two new Brush Toolbox categories with 8 procedural stamp sets (24 variants):
  - **Shapes:** Solid Shapes (Circle, Square & Diamond, Triangle & Hex), Outline Shapes (Circle Ring, Square Frame, Triangle Frame), Hearts & Gems (Classic Heart, Pennant Flag, Faceted Gem), and Symbols & Arrows (Stroke Arrow, Crescent Moon, Lightning Bolt).
  - **Patterns:** Halftone & Dots (Polka Dots, Comic Screen, Confetti Mix), Stripes & Waves (Parallel Stripes, Chevron Zigzag, Scallop Waves), Grid & Checker (Checkerboard, Graph Grid, Argyle Lattice), and Hatch & Deco (Crosshatch, Art Deco Fan, Spiral Scroll).
- **Sketches-Style Quick Brush Toolbox & Per-Tool Advanced Options:**
  - Updated the Brush Toolbox with **Quick Brush | All Brushes** tabs showing pure expandable brush rows and live tip previews (matching the main view's size & opacity sliders without duplication).
  - Placed an **Advanced Options** button directly beside every tool row, opening a focused Advanced drawer (smoothing, StreamLine, taper, thinness, spray spread, scatter, color variation, multi-color paint, blend mode, and fill edge tolerance) with live stroke preview and no redundant size or opacity sliders.
- **Drag-and-Release Eyedropper Auto-Off:** Tapping the Dropper lets you drag the loupe or touch-drag anywhere on the canvas to sample live, selects the color wherever you let go, and automatically turns the picker off so you can resume drawing immediately.
- **Sketches-Style Right-Side Layers Drawer:** Redesigned the Layers panel as a clean full-height right-side drawer featuring a `?` quick-guide header, full-width `+ New layer` row, large paper-backed square layer thumbnails with minimalist **Visibility**, **Opacity & Blend**, **Alpha Lock**, and **Layer Options** gear icons, expandable inline controls, and a textured **Paper** row at the bottom for canvas background settings.
- **Studio Simplifications & Pro Drawing Upgrades:**
  - **Streamlined Workspace Controls:** Merged the redundant Brush/Brushes dock buttons into a single Active Brush button, trimmed the Right Assist Rail to **Ref**, **Guides**, and **Mirror** (moving Finger Offset Pointer into Actions → Prefs), switched the sidebar **Modify** default to QuickMenu, and added **Auto-Hide Toolbars While Drawing** (enabled by default).
  - **Real Paper Textures:** Added procedural **Smooth**, **Cold-Press**, **Sketch Tooth**, and **Canvas Weave** paper textures selectable in the Layers Paper row and rendered across the live canvas, thumbnails, and exported PNGs.
  - **Drag-to-Reorder Layers & Clipping Masks:** Added press-and-hold vertical drag reordering plus undoable **Clipping Masks** with visual indentation and real-time clipped compositing.
  - **Quick Mirror View:** Added a non-destructive horizontal canvas flip button on the Right Assist Rail (with top `Mirrored View · Reset` indicator and mirrored stroke/guide alignment) to check proportions instantly.
  - **Custom Canvas Sizes & Presets:** Upgraded the Gallery new-canvas picker with proportional aspect-ratio cards (Portrait 3:4, Square 1:1, Landscape 16:9, Phone 9:16, Print 4:3, Ultra HD Poster) and a custom pixel Width × Height creator.
  - **Saved Size Notches:** Added up to 4 persisted snap notches directly on the brush size rail slider—tap the size number to pin or unpin your favorite line weights.
- **Sketches-Style Layer Settings & Floating Corner Workspace:**
  - **Layer Settings Card:** Redesigned layer settings into a clean floating card with **Opaque**, **Darken**, **Lighten**, **Opacity** slider, **Delete**, **Transform**, **Duplicate**, **Flip Left/Right**, and **Flip Up/Down** (plus collapsible extra layer options).
  - **Opposite-Corner Floating Buttons:** Placed **Layers** as a floating circular button in the top-right corner and **Colors** as a floating circular swatch button in the bottom-left corner.
  - **Unified Brush Toolbox:** Moved **Blend**, **Eraser**, and **Fill Bucket** directly into the Brush Toolbox alongside every brush (with live previews and per-tool Advanced options).
  - **5-Slot Bottom Tool Memory Dock:** Added 5 persistent artist-tool slots at the bottom bar (defaulting to Brush, Pen, Pencil, Eraser, and Blend)—tap any slot to equip it, tap the active slot to jump directly to that tool to adjust its tip/settings, or pick a new brush/tool to replace that slot; selecting or modifying a tool already in the bar (such as changing its nib or shape) updates its existing slot in place without overwriting other tools.
  - **Instant Drag-and-Release Dropper Dismiss:** Hardened eyedropper drag capture and release handling so tapping and dragging the picker always selects the color and disappears cleanly the moment you let go.
  - **Focus Toggle Under Layers & Customizable Floating Buttons:** Added a dedicated hide/show toggle right underneath the **Layers** button that hides all other floating buttons and bars while keeping **Layers** and **Colors** accessible (tapping again restores them), plus a persistent **Floating Controls Layout** editor (via the top Layout button, Actions → Prefs, or long-pressing Layers/Colors) to freely drag, snap-dock to any corner/edge, and resize each floating control from 75% to 135%.
  - **Minimalist Circular Top Menu, Direct Mobile Share/Add & Effects in Layer Settings:** Replaced the top bar with clean floating circular **Undo**, **`...`**, and **Gallery** buttons—tapping **`...`** drops down floating circular buttons for **Share** (immediately opens your phone's native share sheet with the rendered PNG), **Add** (quick chooser for inserting a **Photo Layer** from your device or opening a **Reference** picture), **Canvas** (unified single **Flip Canvas** button with canvas dimensions, with the canvas title setting removed), and **Prefs** (where **Floating Buttons Layout** lives). Moved **Select** into the Brush Toolbox alongside Blend, Eraser, and Fill Bucket, kept **Transform** exclusively inside the **Layers** tab, combined **Flip Left/Right** & **Flip Up/Down** into one **Flip** button, and placed **Canvas & Layer Effects**, **Drawing Guide**, and **Guides, Ruler & Perspective** directly inside **Layer Settings** and the **Layers** paper tray.
  - **Sustained Performance & Memory Optimization:** Eliminated progressive lag during long drawing sessions by enforcing a 160 MB byte-budgeted Undo/Redo RAM ceiling with explicit offscreen canvas disposal, switching to incremental dirty-layer background autosaving with an in-flight lock and drawing-pause deferral, restoring GPU hardware acceleration on the live display canvas with static multi-layer stack caching and cached paper texture patterns, isolating the live brush/stylus cursor overlay so pointer movement no longer triggers full-app React re-renders, and capping long-stroke point buffers.
  - **Expanded Geometric Patterns & Architectural Materials:** Added 7 new procedural brush sets (21 variants) across **Patterns** and **Material**—**Chains** (Cable Chain, Curb Link, Bead Chain), **Fencing & Wire** (Chain-Link Fence, Barbed Wire, Iron Picket Rail), **Rope & Stitch** (Twisted Rope, Braided Cord, Stitched Seam), **Mesh & Lace** (Fishnet Mesh, Hex Wire, Eyelet Lace), **Tile & Parquet** (Herringbone, 3D Tumbling-Block Parquet, Glass Mosaic), **Metal Plate** (Diamond Plate, Perforated Steel, Corrugated Sheet), and **Quilt & Weave** (Diamond Quilt, Basket Weave, Houndstooth)—and upgraded geometric surface patterns (Brick, Fabric, Grid & Checker, Halftone, Chevron & Scallop Waves, Crosshatch & Art Deco) to seamless geometric tile painting with size-appropriate harmonic scaling, arc-length locked path links, and **Pattern Flow & Placement** controls (**Follow Stroke** stroke-anchored auto-alignment, **Flow Curve** organic ribbon curve wrapping, and **Fixed Grid** canvas lock, plus custom **Pattern Scale** and **Pattern Angle** sliders).
  - **Pressure-Sensitive Blend/Smudge, Bristle Fanning & Wet/Dry Paint Dynamics:** Added full stylus (S Pen pressure curve) and velocity-fallback pressure sensitivity to the **Blend & Smudge** tool (with a configurable **Pressure Sensitivity** slider so light touches produce delicate, airy blending while firm presses deepen smear carry and active spread), added a **Bristle Fan & Spread** dynamic that visibly fans and splays bristles/fibers outward as you press harder across painterly and dry-media brushes, and introduced **Paint Wetness** (**Dry / Damp / Wet**) dynamics with a live per-layer wet paint buffer—wet strokes mix smoothly wet-on-wet and smear richly while dry paint creates crisp paper-tooth scumbles and stays locked underneath, paired with a quick **Dry** button in the bottom-right corner to instantly cure all wet paint on the canvas.
  - **UX Streamlining, Overlap Fixes & Accessibility Polish:** Retired the overlapping right-edge assist rail (preventing Right-Hand Sidebar collisions and eliminating duplicate Ref/Guides buttons), paired **Undo & Redo** with press-and-hold rapid stepping in the top-left pill while trimming duplicate Undo/Redo from the brush sidebar, cleared the bottom-right **Dry** button above the mobile 5-slot dock on narrow phones, fixed misleading **Add** (`+`) and **Canvas** (frame) icons in the top menu, moved **Mirror View** into the quick strip and **Canvas** tab, consolidated Studio Settings from 6 cramped tabs into 4 roomy tabs (**Canvas | Prefs | S Pen | Access**) with Clipboard & Export cleanly grouped under **Canvas** and multi-finger gestures collapsed into an expandable drawer, replaced the unlabeled square sidebar button with a clear action icon (removing accidental one-tap Clear Layer), surfaced the brush size pin notch and layer rename affordances, upgraded touch targets to ≥44 px, and added universal `:focus-visible` focus rings, keyboard navigation on vertical Size/Opacity sliders, ARIA tab/dialog semantics, and Escape-to-close across popovers.
  - **Direct Smudge/Blur Switching & 4 Eraser Types in Tools:** Made **Blend** and **Eraser** directly selectable inside the Brush Toolbox (auto-opening straight to Tools when opened from the active dock slot) so you can switch **Smudge** ↔ **Blur** directly in one tap (with live `Smudge`/`Blur` dock slot labels) or pick between 4 distinct eraser styles—**Hard Clean** (crisp solid cutout), **Soft Airbrush** (feathered radial fade), **Kneaded Rubber** (gentle pressure-sensitive putty lift without harsh white holes), and **Textured Grain** (dry rough paper-tooth stipple erasure)—complete with real brush-engine canvas previews inside both Tools and Advanced Options.
  - **Streamlined 2-Pane Brush Toolbox & 1-Tap Selection:** Redesigned the Brush Toolbox into a fast Procreate-style 2-pane split (compact **Left Category Rail** for Quick, Tools, Pinned, Draw, Paint, Nature, Animal, Material, Shapes, Patterns, and FX + focused **Right List** showing only 4–9 items at a time) so you can reach any brush with almost zero scrolling. Tapping any brush row now equips it immediately in 1 tap (with a dedicated right chevron to pick tip variants and auto-expanded tips for the currently active brush), **Tools** displays all Smudge/Blur, 4 Eraser, Fill, and Select cards in a single zero-scroll view, and an offscreen LRU stroke preview cache eliminates canvas render stutter when switching categories.
  - **Overhauled Tree Bark & Watercolor + 14 New Essential Artist Brushes (61 Brushes / 183 Variants):** Rebuilt **Tree Bark** with jagged interlocking polygonal oak plates, deep shadowed V-fissures, horizontal papery birch lenticels & curling peels, and crevice-tucked velvet moss clusters; rebuilt **Watercolor** with organic multi-lobed wet puddles, cold-press granulation mottling, crisp capillary backrun rims, and glistening teardrop splatters; and added 14 balanced artist brushes across every category—**Calligraphy Ink**, **Alcohol Marker**, **Soft Pastel**, **Gouache Matte**, **Palette Knife**, **Water & Ripples** (shimmering caustic webs, ocean seafoam, and glossy 3D water droplets), **Flowers & Petals**, **Rain & Mist**, **Skin & Pores**, **Ribbons & Swirls**, **Comic Callouts**, **Fire & Embers**, **Bokeh & Lens**, and **Paint Splatter**.

---

### v0.4 — Next-Gen Engine, Studio & Ecosystem (December 9–11, 2026)

Major architectural expansion across four development phases plus UI motion and tactile refinements:

- **Phase 1 — Core Performance & Tiled Engine:**
  - Built a **WebGL2 Tiled GPU Compositor** (`webglTiledRenderer`) with seamless 2D canvas fallback for fluid pan, zoom, and rotation on high-resolution documents.
  - Replaced full-canvas undo snapshots with a **Sparse 256×256 Tile History** engine (`tiledHistory`) to cut memory usage dramatically during long sessions.
  - Added coalesced & predicted pointer sampling for responsive low-latency 120Hz ink input.
- **Phase 2 — Pro Painting, Layers & Interchange:**
  - Implemented **Kubelka-Munk Spectral Pigment Mixing** (`kubelkaMunk`) for natural painterly color mixing alongside **Smudge Pressure Sensitivity** toggles and an interactive **Smoothing Curve** editor.
  - Added **Non-Destructive Adjustment Layers** (Hue/Saturation/Lightness, Curves, Brightness/Contrast, Color Balance, Vignette), collapsible **Layer Groups**, and non-destructive layer transform workflows.
  - Built a zero-dependency **Adobe Photoshop `.PSD` Importer & Exporter** (`psdCodec`), `.atelier` project archive packaging, and **WebM Time-Lapse** recording in the Export modal.
- **Phase 3 — Hybrid Vector Ink, S Pen & Tactile UI Polish:**
  - Added resolution-independent **Vector Ink Layers** (`vectorInkEngine`) alongside raster layers in the same document.
  - Calibrated **Samsung S Pen** hardware pressure curves, tilt shading, azimuth rotation, hover preview, and barrel button shortcuts.
  - Added smooth spring-animated brush size slider transitions and slide/fade **Motion** animations across all popovers and studio panels (`PanelMotion`).
- **Phase 4 — Brush Shader Studio, `.ABR` Ecosystem & Adaptive Layouts:**
  - Launched the interactive **Brush Shader Studio** (`BrushStudioModal`) featuring a live pressure-sensitive test pad, 4 shader parameter tabs (**Stroke**, **Shape**, **Pigment**, **Dynamics**), 6 procedural tip geometries plus custom PNG tip image loading, and 1-tap preset saving.
  - Implemented zero-dependency binary **Photoshop `.ABR` import & export** (`abrCodec`, supporting ABR v1/v2 and v6+ `8BIMsamp` PackBits RLE) wired directly into both the Brush Library and Brush Shader Studio.
  - Added **Adaptive Workspace Layouts** (`adaptiveLayout`) with automatic viewport detection and manual **Auto / Phone / Tablet / Desktop** mode switching inside the Layout Editor, plus a docked **Desktop Quick-Access Studio Rail** (`DesktopStudioRail`) for widescreen desktop PWAs.

