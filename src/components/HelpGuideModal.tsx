import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Accessibility,
  BookOpen,
  Brush,
  Clapperboard,
  Compass,
  Hand,
  Layers,
  LayoutGrid,
  Palette,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatedPopoverBackdrop, getPanelMotionProps } from './PanelMotion';

interface HelpGuideModalProps {
  open: boolean;
  onClose: () => void;
}

type HelpCategoryId =
  | 'workspace'
  | 'brushes'
  | 'color'
  | 'layers'
  | 'create'
  | 'guides'
  | 'video'
  | 'gestures';

interface HelpEntry {
  id: string;
  category: HelpCategoryId;
  title: string;
  where: string;
  summary: string;
  tip?: string;
}

const CATEGORIES: {
  id: HelpCategoryId;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'workspace', label: 'Workspace', icon: LayoutGrid },
  { id: 'brushes', label: 'Brushes', icon: Brush },
  { id: 'color', label: 'Colors', icon: Palette },
  { id: 'layers', label: 'Layers', icon: Layers },
  { id: 'create', label: 'Create & FX', icon: Sparkles },
  { id: 'guides', label: 'Canvas & Guides', icon: Compass },
  { id: 'video', label: 'Video & Anim', icon: Clapperboard },
  { id: 'gestures', label: 'Touch & S Pen', icon: Hand },
];

const HELP_ENTRIES: HelpEntry[] = [
  // ── 1. WORKSPACE & TOP BAR ──────────────────────────────────────────────
  {
    id: 'undo-redo',
    category: 'workspace',
    title: 'Undo & Redo (Tap or Hold)',
    where: 'Top-Left Pill · Ctrl+Z / Ctrl+Shift+Z',
    summary:
      'Step backward or forward through your stroke and edit history. Press and hold either button to rapidly step through multiple actions.',
  },
  {
    id: 'rotation-reset',
    category: 'workspace',
    title: 'Rotation Reset Badge',
    where: 'Top-Left (appears when rotated)',
    summary:
      'Displays your current canvas rotation angle whenever you twist the canvas with two fingers. Tap it to snap back cleanly to 0°.',
  },
  {
    id: 'create-bubble',
    category: 'workspace',
    title: 'Create Bubble',
    where: 'Top-Center · Shapes Icon',
    summary:
      'Pops out creative tools: Shapes, Text, Photo, Trace, Filters, Liquify, and Prompts. Tap any popped bubble to launch that tool.',
  },
  {
    id: 'video-bubble',
    category: 'workspace',
    title: 'Video Bubble',
    where: 'Top-Center · Clapperboard Icon',
    summary:
      'Pops out all motion and video tools: Follow-Along Videos, Time-Lapse Replay, and Animation Assist.',
  },
  {
    id: 'canvas-bubble',
    category: 'workspace',
    title: 'Canvas Bubble',
    where: 'Top-Center · Frame Icon',
    summary:
      'Pops out pure canvas and document controls: Paper, Canvas Size & Flip, Guides, Fit Screen, Mirror View, and Pages.',
  },
  {
    id: 'social-bubble',
    category: 'workspace',
    title: 'Social Bubble',
    where: 'Top-Center · People Icon',
    summary:
      'Pops out all sharing and connected features: Together live drawing sessions, instant Share export, and Cloud Sync.',
  },
  {
    id: 'settings-gear',
    category: 'workspace',
    title: 'Studio Settings & Artist Modes',
    where: 'Top-Right · Settings Gear',
    summary:
      'Switch between Beginner, Casual, Pro, and Advanced artist modes, customize workspace Layout, configure touch Gestures, S Pen, Accessibility, and open this Help Guide.',
  },
  {
    id: 'gallery',
    category: 'workspace',
    title: 'Artwork Gallery',
    where: 'Top-Right · Grid Button',
    summary:
      'Browse all saved artworks, create new canvases with custom dimensions or presets, duplicate pieces, rename them, or delete old sketches.',
  },
  {
    id: 'hide-top-bar',
    category: 'workspace',
    title: 'Hide & Pull-Down Top Bar',
    where: 'Settings → Layout → Hide Top Bar (or swipe up on top bubbles)',
    summary:
      'Tucks the top bar away into a slim center pull-tab for distraction-free drawing. Tap or swipe down on the tab to bring it back.',
  },
  {
    id: 'hide-other-controls',
    category: 'workspace',
    title: 'Focus Mode (Keep Only Layers & Colors)',
    where: 'Eye Button directly beneath Floating Layers Bubble',
    summary:
      'Hides the top bar, brush dock, and side sliders while keeping only your Layers and Colors buttons visible for clean sketching.',
  },
  {
    id: 'floating-layout-editor',
    category: 'workspace',
    title: 'Arrange Floating Buttons',
    where: 'Press & hold Layers or Colors · Settings → Layout',
    summary:
      'Drag the Layers button, Colors button, or Tool Bar anywhere on screen, snap them to edges/corners, or adjust their button scale.',
  },
  {
    id: 'desktop-rail',
    category: 'workspace',
    title: 'Desktop Quick-Access Rail',
    where: 'Side Edge on wide screens',
    summary:
      'Gives laptop and desktop artists instant one-click access to Brush Studio, Brush Library, Layers, Colors, Shapes, Text, Transform, Symmetry, Undo/Redo, and Fit.',
  },
  {
    id: 'pwa-install',
    category: 'workspace',
    title: 'Full-Screen App Mode (Android & PWA)',
    where: 'Automatic on Launch · Top-Right Install Button (Web)',
    summary:
      'On Android/Capacitor, Atelier Touch opens in immersive full-screen with the status bar and home gesture bar hidden (swipe from the edge to peek them). On the web, install it to your home screen for offline autosave.',
  },
  {
    id: 'app-updates',
    category: 'workspace',
    title: 'Automatic GitHub App Updates',
    where: 'On Launch · Settings → Layout → App Updates',
    summary:
      'Every push to the main branch builds a newer versioned APK on GitHub Releases and notifies you directly inside the app with an Update Now button so you can install the latest build right over your current app.',
  },

  // ── 2. BRUSHES & DRAWING TOOLS ──────────────────────────────────────────
  {
    id: 'tool-memory-dock',
    category: 'brushes',
    title: '5-Slot Tool Memory Dock',
    where: 'Bottom Center Floating Bar',
    summary:
      'Remembers your 5 favorite brushes or tools with each slot keeping its own size and feel. Tap an inactive slot to switch; tap the active slot again to tune or swap it.',
  },
  {
    id: 'brush-nib-bubble',
    category: 'brushes',
    title: 'Brush Size & Opacity Nib Bubble',
    where: 'Left or Right Screen Edge',
    summary:
      'Shows your live brush nib size and color. Drag straight up or down on the bubble to resize on the fly, or tap it to open the Brush Feel sheet with presets and Opacity.',
    tip: 'Switch to Side Rail inside Brush Feel if you prefer classic vertical sliders.',
  },
  {
    id: 'vertical-side-rail',
    category: 'brushes',
    title: 'Classic Vertical Side Rail & Fine Drag',
    where: 'Brush Nib Bubble → Side Rail',
    summary:
      'Docks vertical Size and Opacity sliders plus your customizable Quick Action button on the edge. Drag sideways away from a slider while holding for ultra-fine precision.',
    tip: 'Tap the pin badge above the Size slider to save up to 4 magnetic snap notches.',
  },
  {
    id: 'brush-library',
    category: 'brushes',
    title: 'Brush Library & Categories',
    where: 'Tap Active Tool Slot → Library',
    summary:
      'Explore Sketching, Pastels, Inking, Markers, Painting, Watercolor, Airbrush, and Blend tools. Tap any category to browse its brushes, or tap a brush to load it into your active dock slot.',
  },
  {
    id: 'brush-studio',
    category: 'brushes',
    title: 'Brush Shader Studio & .ABR Import',
    where: 'Tap Active Tool Slot → Studio',
    summary:
      'Customize stroke spacing, scatter, tip shape, paper grain, taper, and wet pigment mixing with a live test pad. Save custom presets or import Photoshop .ABR brush packs.',
  },
  {
    id: 'tool-dynamics',
    category: 'brushes',
    title: 'Tool Dynamics Quick Tuner',
    where: 'Tap Active Tool Slot',
    summary:
      'Quickly adjust hardness, flow, spacing, streamline, and blend/eraser styles for your current slot without leaving the canvas.',
  },
  {
    id: 'blend-tool',
    category: 'brushes',
    title: 'Blend Tool (Smudge, Blur, Water Blend, Stipple, Grain)',
    where: 'Tool Dock → Blend Slot',
    summary:
      'Push pigment smoothly with Smudge, soften edges with Blur, dilute washes with Water Blend, speckle with Stipple, or rub across paper tooth with Grain.',
  },
  {
    id: 'eraser-styles',
    category: 'brushes',
    title: 'Eraser Styles',
    where: 'Tool Dock → Eraser Slot (tap again for styles)',
    summary:
      'Switch between crisp Hard, gentle Soft, textured Kneaded, or feathered Airbrush erasers.',
  },
  {
    id: 'fill-bucket',
    category: 'brushes',
    title: 'Fill Bucket (Flood Fill)',
    where: 'Tool Dock → Fill Slot',
    summary:
      'Tap any enclosed area to fill it instantly with your active color. Adjust tolerance in Tool Dynamics to prevent white halo edges around lineart.',
  },
  {
    id: 'eyedropper',
    category: 'brushes',
    title: 'Eyedropper Color Sampler',
    where: 'Tool Dock → Pick (tap or press & drag)',
    summary:
      'Press and drag straight off the Pick button onto the canvas to sample with a magnified color loupe, or tap Pick to enter one-tap sample mode.',
    tip: 'You can also touch and hold anywhere on the canvas to sample colors.',
  },
  {
    id: 'stabilizer',
    category: 'brushes',
    title: 'StreamLine & Rope Stabilizer',
    where: 'Tool Dynamics → Stabilizer',
    summary:
      'Smooths shaky lines with magnetic StreamLine smoothing or Rope pull stabilization. Switch between Constant and Fast-Strokes modes or apply presets to all brushes.',
  },

  // ── 3. COLORS & PORCELAIN PAINT MIXER ───────────────────────────────────
  {
    id: 'color-button-swap',
    category: 'color',
    title: 'Color Button & Previous-Color Swap',
    where: 'Floating Colors Bubble · Keyboard X',
    summary:
      'Shows both your active color and previous color. Inside the Color Picker header, tap the left swatch or swap icon (or press X) to toggle instantly between them.',
  },
  {
    id: 'tones-tab',
    category: 'color',
    title: 'Tones Quick Matrix',
    where: 'Colors → Tones Tab',
    summary:
      'Zero-scroll curated palette featuring 7 shades of your active hue, a 10×5 spectrum grid (Tint to Deep), 10 Neutrals, and 10 Skin & Earth tones.',
  },
  {
    id: 'color-wheel',
    category: 'color',
    title: 'Warm/Cool Temperature Wheel & Harmonies',
    where: 'Colors → Wheel Tab',
    summary:
      'Temperature-oriented HSV wheel with Warm hues at top and Cool hues at bottom, a Kelvin temperature meter, a Cooler/Warmer nudge slider, and live Comp/Analog/Triad/Split harmonies.',
  },
  {
    id: 'paint-mixing-dish',
    category: 'color',
    title: 'Porcelain Paint Mixing Dish',
    where: 'Colors → Mix Tab',
    summary:
      'Realistic Kubelka-Munk pigment mixing (Blue + Yellow makes natural green). Tap any color in the protected 5×2 paint tray (including Mine for your current brush color), then dab and swirl on the porcelain.',
    tip: 'Use Paint to add pigment, Swirl to blend puddles cleanly, Pick to sample any spot, plus 1-tap Save and Clear.',
  },
  {
    id: 'saved-swatches',
    category: 'color',
    title: 'Saved Swatches, Recent & Hex',
    where: 'Colors → Saved Tab',
    summary:
      'Type exact Hex codes, tap your last 8 Recent picks, and organize Saved Swatches with pagination and 1-tap Edit to remove unused colors.',
  },
  {
    id: 'color-cards',
    category: 'color',
    title: 'Accessible Named Color Cards',
    where: 'Colors → Saved Tab → Cards',
    summary:
      'Switches swatches into named cards showing human-readable color names and hex codes for color-blind and low-vision artists. Pair with Voice Readout to hear names aloud.',
  },
  {
    id: 'pin-color-picker',
    category: 'color',
    title: 'Pin Color Picker Open',
    where: 'Colors Header → Pin Icon',
    summary:
      'By default, picking a tone closes the picker so you can paint immediately. Tap the Pin icon to keep it open while testing multiple colors or mixing.',
  },
  {
    id: 'rainbow-color',
    category: 'color',
    title: 'Rainbow & Multicolor Brush',
    where: 'Colors Panel → Rainbow Tab',
    summary:
      'Paint vibrant multi-hue strokes straight from the Colors menu. Toggle Rainbow on, pick presets like Rainbow, Sunset, Ocean, Aurora, or Pastel, switch between Soft, Bands, or Step styles and Along or Across direction, and add, replace, or remove up to 8 color stops.',
  },

  // ── 4. LAYERS, GROUPS & MASKS ───────────────────────────────────────────
  {
    id: 'layers-panel',
    category: 'layers',
    title: 'Layers Stack & Reordering',
    where: 'Floating Layers Bubble',
    summary:
      'Add, duplicate, rename, clear, or delete layers, and drag layers to reorder them. The dynamic raster limit scales automatically with canvas resolution.',
  },
  {
    id: 'visibility-solo',
    category: 'layers',
    title: 'Visibility & Solo Layer',
    where: 'Layers Panel → Eye Icon / Solo',
    summary:
      'Toggle any layer on or off, or Solo a single layer to temporarily hide all others while inspecting lineart or shading.',
  },
  {
    id: 'opacity-blend-modes',
    category: 'layers',
    title: 'Layer Opacity & Blend Modes',
    where: 'Layers Panel → Layer Row / Effects → Layer',
    summary:
      'Adjust layer transparency from 0% to 100% and switch blend modes such as Multiply, Screen, Overlay, Darken, Lighten, Color Dodge, and Difference.',
  },
  {
    id: 'alpha-lock',
    category: 'layers',
    title: 'Alpha Lock',
    where: 'Layers Panel → Layer Actions',
    summary:
      'Locks transparent pixels on a layer so new brushstrokes only paint inside existing shapes—ideal for recoloring lineart or shading silhouettes cleanly.',
  },
  {
    id: 'clipping-mask',
    category: 'layers',
    title: 'Clipping Mask',
    where: 'Layers Panel → Layer Actions',
    summary:
      'Clips a layer to the painted silhouette of the layer directly beneath it so you can add non-destructive shadows, textures, and highlights on separate layers.',
  },
  {
    id: 'layer-groups-masks',
    category: 'layers',
    title: 'Layer Groups & Group Masking',
    where: 'Layers Panel → Group Controls',
    summary:
      'Organize related layers into collapsible folders and attach a Group Mask—paint black/white to hide or reveal the entire group non-destructively.',
  },
  {
    id: 'adjustment-layers',
    category: 'layers',
    title: 'Live Adjustment Layers',
    where: 'Layers Panel → + Adjustment',
    summary:
      'Add non-destructive Brightness, Contrast, Saturation, and Hue layers that re-grade everything below them without permanently altering pixels or using raster layer slots.',
  },
  {
    id: 'merge-layers',
    category: 'layers',
    title: 'Merge Down, Selected & Visible',
    where: 'Layers Panel → Layer Actions',
    summary:
      'Combine a layer into the one below it, merge multiple selected layers together, or flatten all visible layers into one.',
  },
  {
    id: 'background-paper',
    category: 'guides',
    title: 'Paper Color, Texture & Watercolor Mode',
    where: 'Canvas Bubble → Paper',
    summary:
      'Change your canvas paper tint, switch to a transparent sticker background, add tactile cold-press watercolor/sketch paper tooth, or enable 1-tap Watercolor Paper.',
  },
  {
    id: 'transform-warp',
    category: 'layers',
    title: 'Non-Destructive Transform & 3×3 Warp',
    where: 'Layers Panel → Transform · Keyboard V',
    summary:
      'Move, scale, rotate, flip, or bend any layer or selection using a 3×3 Perspective/Mesh Warp grid before committing clean pixels.',
  },
  {
    id: 'selection-tool',
    category: 'layers',
    title: 'Selection Tool (Lasso, Cut, Copy, Move & Stretch)',
    where: 'Layers Panel · Keyboard M',
    summary:
      'Isolate parts of your artwork with Freehand Lasso, Box, or Oval selections. Cut, Copy, Paste, Duplicate, Invert, Fill, or Erase inside the mask—or tap Move / Resize and Stretch to lift the selected pixels straight into interactive Transform controls.',
    tip: 'After tapping Paint Inside, the top Selection Active banner also offers a quick Move / Resize button.',
  },

  // ── 5. CREATE, SHAPES & EFFECTS ─────────────────────────────────────────
  {
    id: 'precision-shapes',
    category: 'create',
    title: 'Shapes, Curves & Gradients',
    where: 'Create Bubble → Shapes · Keyboard U / P / G',
    summary:
      'Draw crisp Straight Lines, smooth Bézier Curves, Rectangles, Ellipses, Polygons, and Linear or Radial Gradients with adjustable stroke/fill controls.',
  },
  {
    id: 'text-tool',
    category: 'create',
    title: 'Text Tool',
    where: 'Create Bubble → Text',
    summary:
      'Add styled lettering with custom font families, sizes, weights, alignment, and colors, position it visually on canvas, and stamp it onto a layer.',
  },
  {
    id: 'photo-import',
    category: 'create',
    title: 'Import Photo Layer',
    where: 'Create Bubble → Photo',
    summary:
      'Insert any photo from your device onto a new layer for collaging, photo-bashing, paintover studies, or background textures.',
  },
  {
    id: 'trace-reference',
    category: 'create',
    title: 'Trace Overlay & Reference Window',
    where: 'Create Bubble → Trace',
    summary:
      'Load a reference image either directly over your canvas with adjustable opacity for tracing, or inside a floating side-by-side Compare Window that you can sample colors from.',
  },
  {
    id: 'liquify-warp',
    category: 'create',
    title: 'Liquify Warp Studio',
    where: 'Create Bubble → Liquify · Effects → Quick',
    summary:
      'Sculpt artwork like wet clay with Push, Twirl, Pinch, Expand, and Smooth/Reconstruct brushes before applying or canceling cleanly.',
  },
  {
    id: 'sketch-spark',
    category: 'create',
    title: 'Sketch Spark Prompts & Warm-Up',
    where: 'Create Bubble → Prompts',
    summary:
      'Beat blank-canvas block with categorized drawing prompts, artist tips, a warm-up timer, and a 1-tap 5-color mood palette loaded straight into your swatches.',
  },
  {
    id: 'effects-quick',
    category: 'create',
    title: 'Quick Effects & Live Blur',
    where: 'Create Bubble → Filters · Layers Panel → Effects → Quick',
    summary:
      'Apply 1-tap Invert, Darken, Lighten, B&W, Sepia, or live-preview Gaussian Blur to either the Active Layer or All visible layers.',
  },
  {
    id: 'effects-color',
    category: 'create',
    title: 'Color Grading Sliders',
    where: 'Create Bubble → Filters · Layers Panel → Effects → Color',
    summary:
      'Fine-tune Brightness, Contrast, Saturation, and Hue Shift with real-time canvas preview before applying.',
  },
  {
    id: 'effects-style',
    category: 'create',
    title: 'Gradient Maps, Relief HQ & Oil Paint',
    where: 'Create Bubble → Filters · Layers Panel → Effects → Style',
    summary:
      'Recolor values with 6 artistic Gradient Maps (Sunset, Neon, Noir, Thermal, Frost, Sepia), add 3D embossed Relief HQ lighting, or turn sketches into painterly Oil Paint impasto.',
  },
  {
    id: 'effects-layer-ghost',
    category: 'create',
    title: 'Ghost 35% Tracing Shortcut',
    where: 'Create Bubble → Filters · Layers Panel → Effects → Layer',
    summary:
      'Instantly drops the active layer to 35% opacity so you can ink cleanly on a layer above it, then tap again to restore 100%.',
  },

  // ── 6. CANVAS, GUIDES & RULER ───────────────────────────────────────────
  {
    id: 'canvas-actions',
    category: 'guides',
    title: 'Canvas Flip, Clipboard & 2× HD Upscale',
    where: 'Canvas Bubble → Canvas',
    summary:
      'Flip the entire artwork horizontally or vertically, Cut/Copy/Copy All/Paste, save a quick PNG, open Export & Size, or double resolution with Upscale 2× HD.',
  },
  {
    id: 'mirror-view',
    category: 'guides',
    title: 'Mirror View (Non-Destructive Flip)',
    where: 'Canvas Bubble → Mirror',
    summary:
      'Flips your screen preview horizontally without modifying pixels so you can spot proportion and anatomy errors instantly.',
  },
  {
    id: 'fit-screen',
    category: 'guides',
    title: 'Fit Canvas to Screen',
    where: 'Canvas Bubble → Fit · Keyboard 0',
    summary:
      'Centers and scales your artwork neatly inside the viewport and displays your live zoom percentage.',
  },
  {
    id: 'perspective-guides',
    category: 'guides',
    title: 'Perspective Guides & Line Snapping',
    where: 'Canvas Bubble → Guides → Guides Tab',
    summary:
      'Enable 1-Point, 2-Point, 3-Point, or Isometric grids, drag vanishing points directly on screen with Move VPs, and turn on Snap Lines to lock strokes cleanly to perspective.',
  },
  {
    id: 'symmetry-mirror',
    category: 'guides',
    title: 'Symmetry Drawing (Vertical, Quad, 8× Radial)',
    where: 'Canvas Bubble → Guides → Symmetry Tab',
    summary:
      'Mirrors every brushstroke live across Vertical, Horizontal, 4× Quadrant, or 8× Radial Mandala axes.',
  },
  {
    id: 'grid-autoshape',
    category: 'guides',
    title: 'Canvas Grid & Auto-Shape (QuickShape)',
    where: 'Canvas Bubble → Guides → Guides Tab',
    summary:
      'Toggle a helpful alignment grid and turn on Auto-Shape—draw a line, circle, ellipse, or arc and hold still for a beat at the end to snap it into a clean geometric shape.',
  },
  {
    id: 'proportion-ruler',
    category: 'guides',
    title: 'Proportion Ruler, Heads Scale & Golden Ratio',
    where: 'Canvas Bubble → Guides → Ruler Tab',
    summary:
      'Display Edge Rulers or a movable Scale Bar measured in figure Heads, %, px, in, or cm, with custom divisions, Golden Ratio φ ticks, and Snap-to-Ruler stroke guidance.',
  },
  {
    id: 'page-assist',
    category: 'guides',
    title: 'Page Assist Sketchbook',
    where: 'Canvas Bubble → Pages',
    summary:
      'Turns each layer into a flip-through sketchbook or comic page with a bottom page strip, optional Onion Skin, and pinned Background/Foreground pages.',
  },
  {
    id: 'quickmenu',
    category: 'guides',
    title: 'Radial QuickMenu',
    where: 'Settings → Layout → Open QuickMenu · Sidebar Quick Button',
    summary:
      'Opens a 6-way radial menu right under your thumb for Flip Canvas, Copy, Paste, New Layer, Clear Layer, and Fit Screen.',
  },
  {
    id: 'share-export',
    category: 'guides',
    title: 'Share & Export Formats',
    where: 'Social Bubble → Share · Canvas Bubble → Canvas → Export & Size',
    summary:
      'Instantly share your finished artwork or export in PNG (transparent or flat), JPEG, WebP, or resize/crop your canvas dimensions.',
  },
  {
    id: 'cloud-sync',
    category: 'guides',
    title: 'Cloud Sync & Backup',
    where: 'Social Bubble → Cloud',
    summary:
      'Sign in to back up artwork metadata, color palettes, and preferences to the cloud and sync across your devices.',
  },

  // ── 7. VIDEO, REPLAY & ANIMATION ────────────────────────────────────────
  {
    id: 'follow-along-videos',
    category: 'video',
    title: 'Follow-Along Tutorial Videos',
    where: 'Video Bubble → Videos',
    summary:
      'Opens a dockable, resizable tutorial video player right beside or above your canvas so you can watch lessons and draw without leaving the studio.',
  },
  {
    id: 'video-remote',
    category: 'video',
    title: 'Hands-Free Video Remote & Timestamps',
    where: 'Appears below Top Bubbles when Videos is open · K / J / T',
    summary:
      'Control tutorial playback without touching the video window: Play/Pause (K), Rewind 5 seconds (J), and Stamp a clickable timestamp bookmark (T) to revisit tricky steps.',
  },
  {
    id: 'timelapse-replay',
    category: 'video',
    title: 'Time-Lapse Replay Theater',
    where: 'Video Bubble → Replay',
    summary:
      'Automatically captures your drawing process stroke by stroke. Watch your speedpaint back at multiple speeds or export a shareable replay video.',
  },
  {
    id: 'animation-assist',
    category: 'video',
    title: 'Animation Assist, Timing & Effects',
    where: 'Video Bubble → Animate',
    summary:
      'Animate frame by frame with Onion Skinning (red/green tint, opacity, 1–3 frames), Pin Layer 1 BG, Loop / Ping-Pong / Once playback, Step Prev/Next buttons, a frame scrubber, Per-Frame Hold Timing (1×–4× on 1s–4s), Move Left/Right reordering, Reverse Order, Clear Frame, Duplicate, and video export.',
    tip: 'Open the Sparkles (Effects) button to preview and export Fade In, Fade Out, Fade In & Out, Crossfade, Flash, Shake, Zoom Pulse, Slide Left, and Slide Right with adjustable Strength and Smoothness.',
  },

  // ── 8. GESTURES, S PEN & ACCESSIBILITY ──────────────────────────────────
  {
    id: 'multi-finger-gestures',
    category: 'gestures',
    title: 'Multi-Finger Canvas Gestures',
    where: 'Settings → Gestures',
    summary:
      'Pinch to zoom and rotate, quick-pinch to fit screen, 2-finger tap to Undo, 3-finger tap to Redo, 3-finger swipe down for Copy/Paste, 3-finger scrub to Clear Layer, and 4-finger tap for Fullscreen.',
    tip: 'Every gesture can be toggled individually inside Studio Settings → Gestures.',
  },
  {
    id: 'touch-hold',
    category: 'gestures',
    title: 'Touch & Hold Action',
    where: 'Settings → Gestures',
    summary:
      'Choose whether pressing and holding with one finger summons the Eyedropper (with customizable delay), snaps Shapes, or stays off.',
  },
  {
    id: 'finger-offset',
    category: 'gestures',
    title: 'Finger Offset Pointer',
    where: 'Settings → Layout → Finger Offset',
    summary:
      'Projects the brush tip cleanly above your fingertip when drawing without a stylus so your finger never blocks fine linework.',
  },
  {
    id: 'spen-palm-pressure',
    category: 'gestures',
    title: 'S Pen Palm Rejection & Pressure Curve',
    where: 'Settings → S Pen → Pressure',
    summary:
      'Choose Pen + Finger, strict Palm Reject (S Pen only), or Finger Pan (1-finger pans while S Pen draws). Tune 4,096-level pressure sensitivity, custom pressure curve, and pressure-to-opacity.',
  },
  {
    id: 'spen-tilt-hover',
    category: 'gestures',
    title: 'S Pen Tilt Shading & Air View Hover',
    where: 'Settings → S Pen → Tilt & Hover',
    summary:
      'Shade naturally by tilting the stylus nib, follow azimuth pen direction, and preview exact brush outline and tint while hovering above the screen.',
  },
  {
    id: 'spen-buttons-haptics',
    category: 'gestures',
    title: 'S Pen Side Button, Double-Press & Haptics',
    where: 'Settings → S Pen → Buttons',
    summary:
      'Map single hold or double-press on the stylus barrel button to Hold Erase, Eraser, Dropper, QuickMenu, Undo, or Colors, with optional tactile haptic pulses.',
  },
  {
    id: 'single-touch-companion',
    category: 'gestures',
    title: 'Single-Touch Companion & Tremor Filtering',
    where: 'Settings → Access → Motor Assist',
    summary:
      'Adds an on-screen 1-finger control bar for panning, zooming, rotating, and undo without multi-touch, plus Global Stabilization and Tremor Filtering for steady lines.',
  },
  {
    id: 'visual-voice-access',
    category: 'gestures',
    title: 'Text Scale, High Contrast & Voice Readout',
    where: 'Settings → Access → Visual & Voice',
    summary:
      'Increase UI text size (Default / Large / XL), enable High Contrast, Bold Cursor, Reduce Motion, UI Sounds, Color Name alerts, and spoken Voice Readout.',
  },
  {
    id: 'keyboard-shortcuts',
    category: 'gestures',
    title: 'Keyboard Shortcuts Summary',
    where: 'Hardware Keyboard',
    summary:
      'Ctrl+Z / Ctrl+Shift+Z (Undo/Redo) · Ctrl+0 (Fit Screen) · Space+Drag (Pan) · [ / ] (Brush Size) · L (Layers) · C (Colors) · X (Swap Colors) · M (Selection) · V (Transform) · Q (QuickMenu) · U/P/G (Shapes/Curve/Gradient) · K/J/T (Video Play/Rewind/Stamp) · ? (Help Guide) · Esc (Close).',
  },
];

export const HelpGuideModal: React.FC<HelpGuideModalProps> = ({ open, onClose }) => {
  const [activeCat, setActiveCat] = useState<HelpCategoryId>('workspace');
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const trimmed = query.trim().toLowerCase();

  const filteredEntries = useMemo(() => {
    if (trimmed) {
      return HELP_ENTRIES.filter(
        (entry) =>
          entry.title.toLowerCase().includes(trimmed) ||
          entry.summary.toLowerCase().includes(trimmed) ||
          entry.where.toLowerCase().includes(trimmed) ||
          (entry.tip && entry.tip.toLowerCase().includes(trimmed))
      );
    }
    return HELP_ENTRIES.filter((entry) => entry.category === activeCat);
  }, [activeCat, trimmed]);

  const activeCategoryMeta = CATEGORIES.find((c) => c.id === activeCat);

  return (
    <AnimatedPopoverBackdrop
      open={open}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 pl-[max(8px,env(safe-area-inset-left,0px))] pr-[max(8px,env(safe-area-inset-right,0px))] pt-[max(8px,env(safe-area-inset-top,0px))] pb-[max(8px,env(safe-area-inset-bottom,0px))] sm:p-4 bg-black/40"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        {...getPanelMotionProps('center')}
        role="dialog"
        aria-modal="true"
        aria-label="Studio Help Guide"
        className="w-full max-w-[min(440px,calc(100vw-16px-env(safe-area-inset-left,0px)-env(safe-area-inset-right,0px)))] sm:max-w-[520px] h-[min(var(--studio-panel-max-h,78dvh),640px)] [@media(max-height:500px)]:h-[calc(100dvh-18px-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] rounded-3xl bg-white/98 border border-black/12 shadow-2xl flex flex-col overflow-hidden"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2 pb-0.5 flex justify-center shrink-0">
          <div className="w-9 h-1 rounded-full bg-black/20" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-black/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-[#E85D3F] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-[#141418] truncate">
                Studio Help Guide
              </h2>
              <p className="text-[11px] text-[#52525E] truncate">
                {HELP_ENTRIES.length} functions · Every tool, gesture &amp; setting
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close help guide"
            className="min-h-[40px] min-w-[40px] -mr-1 flex items-center justify-center rounded-xl text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search Input + 4×2 Zero-Scroll Category Grid */}
        <div className="px-3.5 pt-2.5 pb-2 border-b border-black/10 space-y-2 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#646472] absolute left-3 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search any tool (e.g. liquify, mix, s pen, mask, undo)..."
              aria-label="Search studio functions"
              className="w-full h-10 pl-8 pr-8 rounded-xl bg-[#F6F7F9] border border-black/12 text-xs text-[#141418] placeholder:text-[#787886] focus:outline-none focus:border-[#E85D3F]/65 transition"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute right-1.5 w-7 h-7 rounded-lg flex items-center justify-center text-[#646472] hover:text-[#141418] hover:bg-black/[0.06] transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!trimmed && (
            <div
              role="tablist"
              aria-label="Help guide categories"
              className="grid grid-cols-4 gap-1"
            >
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = activeCat === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveCat(cat.id)}
                    className={`min-h-[38px] px-1 py-1 rounded-xl border flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition whitespace-nowrap ${
                      active
                        ? 'bg-[#E85D3F] border-[#E85D3F] text-white shadow-sm'
                        : 'bg-[#F6F7F9] border-black/10 text-[#52525E] hover:text-[#141418] hover:bg-black/[0.06]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate max-w-full">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Section Subtitle Bar */}
        <div className="px-4 py-1.5 bg-[#F3F4F6] border-b border-black/10 flex items-center justify-between text-[11px] text-[#52525E] shrink-0">
          <span className="font-medium text-[#141418]">
            {trimmed
              ? `Matches for “${query.trim()}”`
              : activeCategoryMeta?.label ?? 'Functions'}
          </span>
          <span className="font-mono tabular-nums">
            {filteredEntries.length} {filteredEntries.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {/* Scrollable Function Reference List */}
        <div
          className="flex-1 overflow-y-auto divide-y divide-black/[0.08] px-4"
          style={{ touchAction: 'pan-y' }}
        >
          {filteredEntries.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Accessibility className="w-6 h-6 text-[#787886] mx-auto opacity-70" />
              <p className="text-xs font-medium text-[#3C3C46]">
                No function matched “{query.trim()}”
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="px-3 py-1.5 rounded-lg bg-black/[0.06] hover:bg-black/[0.12] text-[11px] font-semibold text-[#141418] transition"
              >
                Show all categories
              </button>
            </div>
          ) : (
            filteredEntries.map((entry) => (
              <div key={entry.id} className="py-3 space-y-1">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <h3 className="text-[13px] font-semibold text-[#141418] leading-snug">
                    {entry.title}
                  </h3>
                  <span className="text-[10.5px] text-[#C84023] font-medium">
                    {entry.where}
                  </span>
                </div>
                <p className="text-[12px] leading-relaxed text-[#52525E]">{entry.summary}</p>
                {entry.tip && (
                  <p className="text-[11px] leading-snug text-[#646472]">
                    Tip · {entry.tip}
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      </motion.div>
    </AnimatedPopoverBackdrop>
  );
};
