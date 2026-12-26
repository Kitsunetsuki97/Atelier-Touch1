# Brush & Texture Licensing

Atelier Touch's bundled brush library, runtime procedural tips, and bundled texture PNGs are **original project assets** with zero third-party copyrighted brush libraries bundled.

## Bundled Procedural Assets
- **Procedural Brush Tips (`src/utils/proceduralTextures.ts`)**: Deterministic fallback brush tips synthesized at runtime (up to 512×512) using seeded pseudo-random number generators, analytical falloffs, and procedural noise functions (value noise, fBM, and Worley cellular noise).
- **Seamless Paper Grains (`src/utils/proceduralTextures.ts`)**: Runtime periodic/toroidal paper heightfields used as fallback when an external or bundled heightmap is unavailable.
- **Original Brush Presets (`src/utils/originalBrushLibrary.ts`)**: Starter presets across categories use generic, descriptive art-medium names (for example, *Technical Fineliner*, *Graphite 2B*, *Flat Hog Bristle*, and *Cold-Press Wash*). No third-party trademarked preset names or app-specific libraries are bundled or copied.

## Bundled Raster Textures (`public/textures/`)
Eleven original seamless/alpha PNG assets are bundled directly in `public/textures/` for immediate tactile rendering (with runtime procedural fallbacks if missing):

### Paper Heightmaps (`public/textures/papers/`, 5 files)
- `cold-press-watercolor.png` — Cold-Press Watercolor rag heightmap (project-generated, CC0-safe).
- `fine-sketchbook.png` — Fine Sketchbook drafting tooth heightmap (project-generated, CC0-safe).
- `laid-charcoal-paper.png` — Laid Charcoal Paper parallel ribs heightmap (project-generated, CC0-safe).
- `linen-canvas-weave.png` — Stretched Linen Canvas warp/weft heightmap (project-generated, CC0-safe).
- `rough-cotton-rag.png` — Rough Cotton Rag deep-valley heightmap (project-generated, CC0-safe).

### Brush Tip Stamps (`public/textures/tips/`, 6 files)
- `charcoal-chunk.png` — Charcoal Chunk alpha stamp (project-generated, CC0-safe).
- `dry-gouache-drag.png` — Dry Gouache Drag alpha stamp (project-generated, CC0-safe).
- `flat-bristle.png` — Flat Bristle alpha stamp (project-generated, CC0-safe).
- `foliage-leaf-cluster.png` — Botanical Foliage Leaf Cluster alpha stamp (project-generated, CC0-safe).
- `ink-splatter-spray.png` — Ink Splatter Spray alpha stamp (project-generated, CC0-safe).
- `watercolor-bloom.png` — Watercolor Bloom alpha stamp (project-generated, CC0-safe).

## Native CC0 Natural Media Library (`src/utils/nativeCc0BrushPack.ts`)
- **26 Built-In Presets (CC0-1.0 / Public Domain)**: Registered automatically as the **CC0 Natural Media** library across 5 groups (*Ink & Pens*, *Pencils & Sketch*, *Charcoal & Pastel*, *Paint & Impasto*, and *Wash, Marker & FX*).
- **Dynamics Inspiration**: Parameter relationships are modeled on classic public-domain MyPaint raw `.myb` brush settings (`CC0-1.0` / Public Domain) and common artist natural-media roles, rendered entirely through Atelier Touch's own procedural brush tips and seamless paper heightmaps.
- **No Third-Party Media Bundled**: Third-party preview images (`_prev.png` demo strokes), raster brush packs, and GPL-licensed `.bundle` archives (such as external Krita brush bundles) are **not** bundled inside the app or APK.

## Optional Live MyPaint CC0 Browser (`src/components/OnlineBrushBrowserModal.tsx`)
- **Raw `.myb` JSON Only**: When connected to the internet, the **MyPaint CC0** tab queries the public `mypaint/mypaint-brushes` repository tree (`api.github.com`) and fetches only raw `.myb` JSON setting files (`raw.githubusercontent.com`) directly from the client. It strictly excludes `_prev.png` and other demo image assets, rendering live stroke previews locally via Atelier Touch's own brush engine.
- **Local Caching**: The filtered `.myb` file listing is cached locally in `localStorage` for 24 hours; imported presets store procedural tip/grain references in local device storage with zero server requirement.

## User-Supplied Brushes & Photos
- **Local Import (`src/utils/brushFileCodec.ts`, `src/utils/abrCodec.ts`)**: Users may optionally load their own `.myb`, `.kpp`, `.bundle`, `.abr`, or other supported brush files from local storage. Parsing runs entirely client-side inside the browser/WebView; files are never uploaded to a server or bundled into the app.
- **Photo-Captured Tips & Grains (`src/components/TipGrainCreatorModal.tsx`)**: Images photographed or uploaded by the user to create custom tips or paper grains are processed locally and converted into grayscale alpha masks.
- **Device-Only Storage (`src/utils/userBrushStore.ts`)**: All user-imported brushes and custom photo textures are stored separately from built-in presets in the browser's local IndexedDB database (`atelierTouchUserBrushes`).

> Imported brushes stay on your device; please ensure you have rights to any third-party brush packs you use.
