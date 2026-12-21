export interface Cc0ResourceEntry {
  id: string;
  name: string;
  category: 'paper' | 'brushes';
  license: string;
  summary: string;
  usageTip: string;
  url: string;
}

export const CC0_TEXTURE_AND_BRUSH_SOURCES: Cc0ResourceEntry[] = [
  {
    id: 'ambientcg',
    name: 'ambientCG',
    category: 'paper',
    license: 'CC0 1.0 Public Domain',
    summary: 'Seamless scanned paper, cardboard, and woven canvas heightmaps and normal maps.',
    usageTip: 'Download any Displacement/Height PNG or WebP and load it in Canvas Paper.',
    url: 'https://ambientcg.com',
  },
  {
    id: 'polyhaven',
    name: 'Poly Haven',
    category: 'paper',
    license: 'CC0 1.0 Public Domain',
    summary: 'High-resolution scanned fabric, rag paper, and plaster surface textures with no sign-up.',
    usageTip: 'Save a grayscale height map locally and apply it as your active canvas surface.',
    url: 'https://polyhaven.com',
  },
  {
    id: 'davidrevoy',
    name: 'David Revoy Brush Bundles',
    category: 'brushes',
    license: 'CC0 1.0 Public Domain',
    summary: 'Open-source artist brush packs for sketching, inking, glazing, textures, and oil painting.',
    usageTip: 'Free for commercial work; extract tip masks or import compatible packs locally.',
    url: 'https://www.davidrevoy.com',
  },
];
