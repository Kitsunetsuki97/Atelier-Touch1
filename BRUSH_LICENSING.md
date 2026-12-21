# Brush & Texture Licensing

Atelier Touch's bundled brush library, brush tips, and paper grains are **100% original and procedurally synthesized in code** with zero external copyrighted assets.

## Bundled Procedural Assets
- **Procedural Brush Tips (`src/utils/proceduralTextures.ts`)**: All 17 brush tips are deterministically synthesized at runtime on an offscreen 512×512 canvas using seeded pseudo-random number generators, analytical falloffs, and procedural noise functions (value noise, fBM, and Worley cellular noise).
- **Seamless Paper Grains (`src/utils/proceduralTextures.ts`)**: All 8 paper and canvas grain textures are synthesized using periodic/toroidal math so edges tile seamlessly with zero external scans or photographs.
- **Original Brush Presets (`src/utils/originalBrushLibrary.ts`)**: All 50 starter presets across 8 categories use generic, descriptive art-medium names (for example, *Technical Fineliner*, *Graphite 2B*, *Flat Hog Bristle*, and *Cold-Press Wash*). No third-party trademarked preset names or app-specific libraries are bundled or copied.

## User-Supplied Brushes & Photos
- **Local `.abr` Import (`src/utils/abrCodec.ts`)**: Users may optionally load their own `.abr` brush files from local storage. Parsing runs entirely client-side inside the browser; files are never uploaded to a server or bundled into the app.
- **Photo-Captured Tips & Grains (`src/components/TipGrainCreatorModal.tsx`)**: Images photographed or uploaded by the user to create custom tips or paper grains are processed locally and converted into grayscale alpha masks.
- **Device-Only Storage (`src/utils/userBrushStore.ts`)**: All user-imported brushes and custom photo textures are stored separately from built-in presets in the browser's local IndexedDB database (`atelierTouchUserBrushes`).

> Imported brushes stay on your device; please ensure you have rights to any third-party brush packs you use.
