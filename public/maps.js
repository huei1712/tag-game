function groundSpawns(w) {
  return Array.from({ length: 6 }, (_, i) => ({ x: Math.round(w * (i + 0.5) / 6) - 15, y: 500 }));
}

const MAPS = {
  classic: {
    id: 'classic', name: 'Sân Rộng', w: 1300, h: 600, bg: '#1b2430',
    platforms: [
      { x: 0, y: 570, w: 1300, h: 30 },
      { x: 150, y: 475, w: 200, h: 20 },
      { x: 550, y: 475, w: 200, h: 20 },
      { x: 950, y: 475, w: 200, h: 20 },
      { x: 350, y: 380, w: 200, h: 20 },
      { x: 750, y: 380, w: 200, h: 20 },
    ],
    spawns: groundSpawns(1300),
  },
  steps: {
    id: 'steps', name: 'Bậc Thang', w: 1400, h: 600, bg: '#241a2e',
    platforms: [
      { x: 0, y: 570, w: 1400, h: 30 },
      { x: 120, y: 475, w: 180, h: 20 },
      { x: 300, y: 380, w: 180, h: 20 },
      { x: 1100, y: 475, w: 180, h: 20 },
      { x: 920, y: 380, w: 180, h: 20 },
      { x: 560, y: 475, w: 280, h: 20 },
    ],
    spawns: groundSpawns(1400),
  },
  bridges: {
    id: 'bridges', name: 'Cầu Đôi', w: 1500, h: 600, bg: '#0f2a2a',
    platforms: [
      { x: 0, y: 570, w: 1500, h: 30 },
      { x: 200, y: 475, w: 400, h: 20 },
      { x: 900, y: 475, w: 400, h: 20 },
      { x: 650, y: 380, w: 200, h: 20 },
      { x: 60, y: 380, w: 140, h: 20 },
      { x: 1300, y: 380, w: 140, h: 20 },
    ],
    spawns: groundSpawns(1500),
  },
};

if (typeof module !== 'undefined') module.exports = MAPS;
