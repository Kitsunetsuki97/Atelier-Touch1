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

## User-Supplied Brushes & Photos
- **Local `.abr` Import (`src/utils/abrCodec.ts`)**: Users may optionally load their own `.abr` brush files from local storage. Parsing runs entirely client-side inside the browser; files are never uploaded to a server or bundled into the app.
- **Photo-Captured Tips & Grains (`src/components/TipGrainCreatorModal.tsx`)**: Images photographed or uploaded by the user to create custom tips or paper grains are processed locally and converted into grayscale alpha masks.
- **Device-Only Storage (`src/utils/userBrushStore.ts`)**: All user-imported brushes and custom photo textures are stored separately from built-in presets in the browser's local IndexedDB database (`atelierTouchUserBrushes`).

> Imported brushes stay on your device; please ensure you have rights to any third-party brush packs you use.
