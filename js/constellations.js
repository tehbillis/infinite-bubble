'use strict';
// Simplified star patterns for the twelve zodiac constellations, in a 0-1 box.
// Drawn faintly into the sky during play and behind each chapter on the map.

const CONSTELLATIONS = {
  aries: { stars: [[0.1, 0.62], [0.42, 0.46], [0.68, 0.4], [0.86, 0.5]], lines: [[0, 1], [1, 2], [2, 3]] },
  taurus: { stars: [[0.08, 0.18], [0.34, 0.44], [0.5, 0.55], [0.6, 0.48], [0.92, 0.14], [0.44, 0.72], [0.2, 0.88]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6]] },
  gemini: { stars: [[0.22, 0.1], [0.27, 0.42], [0.32, 0.8], [0.58, 0.12], [0.62, 0.46], [0.68, 0.84], [0.12, 0.6], [0.8, 0.62]], lines: [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 6], [4, 7]] },
  cancer: { stars: [[0.5, 0.5], [0.52, 0.14], [0.24, 0.86], [0.78, 0.8], [0.5, 0.32]], lines: [[4, 1], [0, 4], [0, 2], [0, 3]] },
  leo: { stars: [[0.2, 0.22], [0.3, 0.1], [0.44, 0.17], [0.42, 0.36], [0.3, 0.46], [0.56, 0.56], [0.88, 0.62], [0.76, 0.34]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 3]] },
  virgo: { stars: [[0.08, 0.3], [0.28, 0.36], [0.44, 0.24], [0.6, 0.4], [0.82, 0.3], [0.55, 0.64], [0.4, 0.88], [0.76, 0.78]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [3, 5], [5, 6], [5, 7]] },
  libra: { stars: [[0.5, 0.12], [0.24, 0.4], [0.76, 0.4], [0.18, 0.76], [0.82, 0.72]], lines: [[0, 1], [0, 2], [1, 2], [1, 3], [2, 4]] },
  scorpio: { stars: [[0.08, 0.26], [0.18, 0.16], [0.22, 0.34], [0.36, 0.44], [0.48, 0.58], [0.58, 0.74], [0.74, 0.82], [0.88, 0.72], [0.84, 0.56]], lines: [[1, 2], [0, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8]] },
  sagittarius: { stars: [[0.18, 0.62], [0.34, 0.44], [0.5, 0.5], [0.46, 0.72], [0.28, 0.78], [0.64, 0.32], [0.82, 0.44], [0.7, 0.66]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [2, 5], [5, 6], [6, 7], [7, 2]] },
  capricorn: { stars: [[0.12, 0.24], [0.3, 0.5], [0.5, 0.76], [0.72, 0.66], [0.9, 0.28], [0.54, 0.36]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]] },
  aquarius: { stars: [[0.08, 0.3], [0.28, 0.24], [0.44, 0.4], [0.56, 0.28], [0.72, 0.44], [0.9, 0.38], [0.5, 0.68], [0.34, 0.86]], lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [2, 6], [6, 7]] },
  pisces: { stars: [[0.08, 0.2], [0.18, 0.08], [0.27, 0.2], [0.3, 0.44], [0.44, 0.68], [0.6, 0.8], [0.76, 0.66], [0.9, 0.7], [0.86, 0.86], [0.72, 0.86]], lines: [[0, 1], [1, 2], [2, 0], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 6]] },
};

// Inline SVG of a constellation (used on the Star Map).
function constellationSvg(signId, cls = '') {
  const c = CONSTELLATIONS[signId];
  if (!c) return null;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '-5 -5 110 110');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  for (const [a, b] of c.lines) {
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', c.stars[a][0] * 100);
    line.setAttribute('y1', c.stars[a][1] * 100);
    line.setAttribute('x2', c.stars[b][0] * 100);
    line.setAttribute('y2', c.stars[b][1] * 100);
    svg.append(line);
  }
  c.stars.forEach(([x, y], i) => {
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', x * 100);
    dot.setAttribute('cy', y * 100);
    dot.setAttribute('r', i % 3 === 0 ? 2.6 : 1.8);
    dot.style.animationDelay = `${-i * 0.7}s`;
    svg.append(dot);
  });
  return svg;
}
