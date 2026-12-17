export type SketchPromptCategory =
  | 'all'
  | 'characters'
  | 'worlds'
  | 'creatures'
  | 'still-life'
  | 'gesture';

export interface SketchPromptCard {
  id: string;
  category: Exclude<SketchPromptCategory, 'all'>;
  title: string;
  prompt: string;
  tip: string;
  paletteName: string;
  palette: [string, string, string, string, string];
  suggestedMinutes: number;
}

export const SKETCH_PROMPT_CATEGORIES: { id: SketchPromptCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'characters', label: 'Characters' },
  { id: 'worlds', label: 'Cozy Worlds' },
  { id: 'creatures', label: 'Creatures' },
  { id: 'still-life', label: 'Still Life' },
  { id: 'gesture', label: 'Gesture' },
];

export const SKETCH_PROMPTS: SketchPromptCard[] = [
  {
    id: 'midnight-ramen',
    category: 'worlds',
    title: 'Midnight Ramen Stall',
    prompt:
      'A rain-soaked corner ramen cart glowing with warm paper lanterns, steam curling into the cool indigo night and puddles mirroring neon reflections.',
    tip: 'Block in the dark rainy sky first, then carve out the warm lantern glow on a Screen or Add layer.',
    paletteName: 'Lantern Rain',
    palette: ['#181D36', '#2E4068', '#E85D3F', '#F7B955', '#F6EBDC'],
    suggestedMinutes: 10,
  },
  {
    id: 'teacup-fox',
    category: 'creatures',
    title: 'Sleepy Teacup Fox',
    prompt:
      'A tiny red fox curled up fast asleep inside an oversized hand-painted ceramic teacup, tail tucked over its nose while steam curls past its ears.',
    tip: 'Use big soft shapes for the curled tail and cup rim before adding delicate fur tufts.',
    paletteName: 'Autumn Ceramic',
    palette: ['#2B262B', '#D9643A', '#F2A950', '#5E8A8C', '#F7EFE4'],
    suggestedMinutes: 5,
  },
  {
    id: 'pocket-greenhouse',
    category: 'worlds',
    title: 'Pocket Watch Conservatory',
    prompt:
      'An antique brass pocket watch hinged open to reveal a miniature lush glass greenhouse overflowing with ferns, tiny mushrooms, and dappled sunlight.',
    tip: 'Sketch the ellipse of the open watch casing cleanly using Shapes or QuickShape, then let leaves spill past the border.',
    paletteName: 'Sunlit Moss',
    palette: ['#233329', '#4A7C59', '#99C27B', '#C99749', '#F4EAD5'],
    suggestedMinutes: 10,
  },
  {
    id: 'cloud-courier',
    category: 'characters',
    title: 'Skyline Courier',
    prompt:
      'A cheerful messenger wearing oversized flight goggles and a billowing scarf, balancing a stack of tied parcels while leaning into the wind.',
    tip: 'Exaggerate the line of action in the scarf and tilted shoulders to give the pose instant momentum.',
    paletteName: 'High Altitude',
    palette: ['#1F2D46', '#4E82B4', '#E5634D', '#F3C669', '#F5F2EB'],
    suggestedMinutes: 5,
  },
  {
    id: 'sunlit-citrus',
    category: 'still-life',
    title: 'Morning Citrus Table',
    prompt:
      'Half-peeled blood oranges and a clear glass of water sitting on a linen tablecloth with crisp morning window shadows stretching across the surface.',
    tip: 'Try mixing the warm orange shadow tones on the Paint Mixing Dish with a touch of cool blue instead of black.',
    paletteName: 'Sicilian Morning',
    palette: ['#2A2429', '#C83E37', '#F28B30', '#7FA9B8', '#FAF3E6'],
    suggestedMinutes: 5,
  },
  {
    id: 'lantern-koi',
    category: 'creatures',
    title: 'Starlight Koi Pond',
    prompt:
      'Two patterned koi gliding slowly beneath floating lily pads and cherry blossom petals, ripples catching silver moonlight.',
    tip: 'Keep the water dark and velvety so a few crisp white ripple arcs read like real reflections.',
    paletteName: 'Moonlit Pond',
    palette: ['#132030', '#234C5E', '#E65C3B', '#F2B8C6', '#F4F1E8'],
    suggestedMinutes: 10,
  },
  {
    id: 'bookshop-cat',
    category: 'worlds',
    title: 'Rainy Window Bookshop',
    prompt:
      'A cluttered secondhand bookshop window seat piled with leather-bound stacks, a steaming mug, and a tabby cat watching raindrops race down the glass.',
    tip: 'Vary the heights and tilt angles of the book stacks so the silhouette feels lively and lived-in.',
    paletteName: 'Warm Study',
    palette: ['#261D1C', '#6F4132', '#C78A47', '#6C8A99', '#EFE3CE'],
    suggestedMinutes: 10,
  },
  {
    id: 'botanical-witch',
    category: 'characters',
    title: 'Herb Garden Alchemist',
    prompt:
      'A wide-brimmed sunhat draped in dried lavender and tiny glowing vials, framing a character carefully sketching a sprouting seedling.',
    tip: 'Let the wide hat brim cast a cool soft shadow across the eyes while keeping rim light warm along the shoulders.',
    paletteName: 'Pressed Lavender',
    palette: ['#2B2233', '#7E659C', '#5C8A68', '#E2A858', '#F6EFE6'],
    suggestedMinutes: 10,
  },
  {
    id: 'expressive-hands',
    category: 'gesture',
    title: 'Storytelling Hands',
    prompt:
      'Draw three quick hand poses on one canvas: holding a warm mug, pinching a paintbrush delicately, and reaching toward floating sparks.',
    tip: 'Start each hand as a simple mitten wedge before dividing the fingers—focus on rhythm over anatomy.',
    paletteName: 'Sanguine Chalk',
    palette: ['#2B2120', '#9E4735', '#D47E5B', '#E3BA95', '#F5ECE0'],
    suggestedMinutes: 5,
  },
  {
    id: 'retro-camera',
    category: 'still-life',
    title: 'Traveler’s Film Camera',
    prompt:
      'A worn vintage rangefinder camera with brassed edges, a woven strap coiled beside a stack of stamped postcards and a compass.',
    tip: 'Use 2-Point Perspective guide lightly if you want crisp, effortless camera angles.',
    paletteName: 'Vintage Brass',
    palette: ['#1F2024', '#525864', '#B98743', '#C95642', '#EFE8D8'],
    suggestedMinutes: 10,
  },
  {
    id: 'sweater-red-panda',
    category: 'creatures',
    title: 'Knit Sweater Red Panda',
    prompt:
      'A cheerful red panda wearing a chunky oversized mustard cardigan, clutching a fresh acorn in crisp autumn leaves.',
    tip: 'Contrast the fuzzy soft edge of the fur with clean chunky stitch strokes on the knit sweater.',
    paletteName: 'Crisp Orchard',
    palette: ['#2D211D', '#B8462A', '#E3A43B', '#5E7C52', '#F7EFE2'],
    suggestedMinutes: 5,
  },
  {
    id: 'dynamic-leap',
    category: 'gesture',
    title: 'Mid-Air Silhouette',
    prompt:
      'Capture a dancer or skateboarder frozen at the very peak of a leap—focus purely on a bold, unmistakable silhouette and flowing clothing.',
    tip: 'Use a large flat brush at 100% opacity to nail the whole silhouette in under 60 seconds, then refine.',
    paletteName: 'Editorial Ink',
    palette: ['#16181F', '#3A4559', '#E85D3F', '#E9C46A', '#F4F1EA'],
    suggestedMinutes: 2,
  },
  {
    id: 'lighthouse-cove',
    category: 'worlds',
    title: 'Golden Hour Lighthouse',
    prompt:
      'A striped cliffside lighthouse catching the last warm rays of sunset while teal waves foam against jagged basalt rocks below.',
    tip: 'Push the sunset clouds warm coral-gold so the cool deep-teal ocean pops beside them.',
    paletteName: 'Coastal Dusk',
    palette: ['#182E3A', '#3B7A8C', '#E86A4A', '#F6B86C', '#F9F1E4'],
    suggestedMinutes: 10,
  },
  {
    id: 'mushroom-frog',
    category: 'creatures',
    title: 'Umbrella Tree Frog',
    prompt:
      'A glossy emerald tree frog perched calmly on a mossy twig, sheltering from summer rain underneath a spotted red toadstool cap.',
    tip: 'Add two tiny bright specular highlights on the frog’s eyes and damp skin to bring the whole sketch alive.',
    paletteName: 'Forest Dew',
    palette: ['#1C2B22', '#4F9A57', '#D94336', '#E9C96B', '#F2EFE6'],
    suggestedMinutes: 5,
  },
  {
    id: 'cafe-pastry',
    category: 'still-life',
    title: 'Bakery Corner Treat',
    prompt:
      'A flaky golden croissant dusted with powdered sugar beside a swirled latte art cup and a tiny brass spoon on a marble café table.',
    tip: 'Layer warm ochre, burnt sienna, and pale cream strokes with the Gouache or Watercolor brush for flaky pastry texture.',
    paletteName: 'Parisian Bakery',
    palette: ['#36241B', '#965A34', '#D99B52', '#C5B8AD', '#FBF6EE'],
    suggestedMinutes: 5,
  },
  {
    id: 'three-expressions',
    category: 'characters',
    title: 'Three-Face Expression Sheet',
    prompt:
      'Sketch the same original character in three bold moods side by side: delighted surprise, mischievous grin, and sleepy midnight yawn.',
    tip: 'Tilt the eyebrows and shoulders along with the mouth—expressions start in the whole head tilt.',
    paletteName: 'Studio Gouache',
    palette: ['#23202B', '#545B82', '#E8634B', '#F0B665', '#F6EFE8'],
    suggestedMinutes: 5,
  },
  {
    id: 'cloud-whale',
    category: 'creatures',
    title: 'Sunset Cloud Whale',
    prompt:
      'A gentle giant whale swimming gracefully through towering peach-and-violet cumulus clouds above a tiny distant sailboat.',
    tip: 'Keep the whale’s belly tinted warm peach from the horizon bounce light and its back cool twilight violet.',
    paletteName: 'Skyward Dream',
    palette: ['#232142', '#5A558A', '#D87570', '#F7B787', '#FDF3E7'],
    suggestedMinutes: 10,
  },
  {
    id: 'shape-warmups',
    category: 'gesture',
    title: '5-Shape Character Remix',
    prompt:
      'Drop three big loose colored blobs onto the canvas first (triangle, bean, teardrop), then ink playful characters directly inside those silhouettes.',
    tip: 'Don’t erase the blobs—let unexpected proportions guide you into designs you wouldn’t normally draw.',
    paletteName: 'Playful Risograph',
    palette: ['#1D2233', '#2E7D8C', '#E85D3F', '#F2C14E', '#F7F3EA'],
    suggestedMinutes: 2,
  },
  {
    id: 'terracotta-shelf',
    category: 'still-life',
    title: 'Sunroom Plant Shelf',
    prompt:
      'A sunlit wooden shelf crowded with patterned terracotta pots, trailing string-of-pearls vines, a watering can, and warm diagonal window light.',
    tip: 'Group leaves into light, midtone, and deep-shadow clusters instead of outlining every single leaf.',
    paletteName: 'Sunroom Clay',
    palette: ['#263327', '#547D55', '#C76542', '#DF9D6B', '#F5ECDF'],
    suggestedMinutes: 10,
  },
  {
    id: 'winter-musician',
    category: 'characters',
    title: 'Street Corner Cellist',
    prompt:
      'A bundled-up musician in a long wool coat and beret playing a glowing warm-wood cello beneath a snow-dusted streetlamp.',
    tip: 'Contrast the cold blue-gray snow shadows against the rich amber varnish of the cello.',
    paletteName: 'Snow & Amber',
    palette: ['#1B2436', '#56708F', '#B65E32', '#E8B15E', '#F2F4F8'],
    suggestedMinutes: 10,
  },
];

export function pickRandomPrompt(
  category: SketchPromptCategory,
  excludeId?: string
): SketchPromptCard {
  const pool =
    category === 'all'
      ? SKETCH_PROMPTS
      : SKETCH_PROMPTS.filter((item) => item.category === category);
  const filtered = pool.length > 1 && excludeId ? pool.filter((item) => item.id !== excludeId) : pool;
  const idx = Math.floor(Math.random() * filtered.length);
  return filtered[idx] ?? SKETCH_PROMPTS[0];
}
