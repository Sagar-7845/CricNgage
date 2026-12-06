// Deterministic stadium artwork data: stars, crowd lights, the stand ring and the floodlight towers.
// Seeded so the scene looks the same on every load. Two shapes: 'wide' for landscape screens and
// 'tall' for phones held upright, so the stands and all four towers stay in view on either.

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHAPES = {
  wide: {
    view: { w: 1200, h: 700, cx: 600, cy: 470 },
    rings: { ground: { rx: 520, ry: 140 }, inner: { rx: 540, ry: 156 }, outer: { rx: 720, ry: 320 } },
    sky: 280,
    pitch: { w: 20, h: 56, flare: 12 },
    towers: [
      { id: 0, x: 200, base: 330, height: 250, scale: 0.8 },
      { id: 1, x: 1000, base: 330, height: 250, scale: 0.8 },
      { id: 2, x: 70, base: 600, height: 400, scale: 1.2 },
      { id: 3, x: 1130, base: 600, height: 400, scale: 1.2 },
    ],
  },
  tall: {
    view: { w: 800, h: 1000, cx: 400, cy: 610 },
    rings: { ground: { rx: 250, ry: 190 }, inner: { rx: 266, ry: 206 }, outer: { rx: 392, ry: 340 } },
    sky: 330,
    pitch: { w: 16, h: 80, flare: 12 },
    towers: [
      { id: 0, x: 70, base: 470, height: 300, scale: 0.8 },
      { id: 1, x: 730, base: 470, height: 300, scale: 0.8 },
      { id: 2, x: 50, base: 900, height: 480, scale: 1.1 },
      { id: 3, x: 750, base: 900, height: 480, scale: 1.1 },
    ],
  },
};

const cache = {};

/** Everything the scene draws for a shape. Cached. */
export function sceneFor(shape = 'wide') {
  const key = shape === 'tall' ? 'tall' : 'wide';
  if (cache[key]) return cache[key];
  const g = SHAPES[key];
  const { view, rings } = g;
  const rs = mulberry32(7);
  const stars = Array.from({ length: 90 }, (_, i) => ({
    id: i,
    x: Math.round(rs() * view.w),
    y: Math.round(rs() * g.sky),
    r: 0.7 + rs() * 1.4,
    twinkle: i % 4,
  }));
  const r = mulberry32(21);
  const crowd = [];
  while (crowd.length < 320) {
    const theta = r() * Math.PI * 2;
    const t = r();
    const rx = rings.inner.rx + (rings.outer.rx - rings.inner.rx) * t;
    const ry = rings.inner.ry + (rings.outer.ry - rings.inner.ry) * t;
    const x = view.cx + rx * Math.cos(theta);
    const y = view.cy + ry * Math.sin(theta);
    if (x < 4 || x > view.w - 4 || y < 40 || y > view.h - 4) continue;
    const pick = r();
    crowd.push({ id: crowd.length, x: Math.round(x), y: Math.round(y), r: 1.2 + r() * 1.4, tone: pick < 0.55 ? 'cream' : pick < 0.78 ? 'a' : 'b', group: crowd.length % 4 });
  }
  cache[key] = { ...g, stars, crowd };
  return cache[key];
}
