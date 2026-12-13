// Drawing only: the battle state in, pixels out. The 1280x720 logical view is
// scaled to the window by the caller. Hand-drawn terrain with shores and
// raised highlands, unit figures with a silhouette per class, portrait
// medallions, a versus-style combat forecast, drifting embers, and the
// title / victory screens all live here.
import { BOARD, FONT, LAYOUT, PALETTE as P, TERRAIN, TITLE_FONT, VIEW, terrainAt } from './config.js';
import { tileHash } from './rng.js';
import { keyOf, reachableTiles, threatTiles } from './terrain.js';
import { living, unitById } from './units.js';

const tilePx = (x) => BOARD.x + x * BOARD.tile;
const tilePy = (y) => BOARD.y + y * BOARD.tile;

function txt(ctx, text, x, y, size, color, weight = '600', align = 'left', font = FONT) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function panel(ctx, r) {
  ctx.beginPath();
  ctx.roundRect(r.x, r.y, r.w, r.h, 12);
  const grad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
  grad.addColorStop(0, '#1c2b38');
  grad.addColorStop(1, P.panel);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = P.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,233,168,0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8, 9);
  ctx.stroke();
}

function hpBar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 2.5); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (frac > 0) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x + 1, y + 1, Math.max(2, (w - 2) * frac), h - 2, 2); ctx.fill();
  }
}

/** Drifting embers over the whole scene: seeded sparks that rise and wrap. */
function drawEmbers(ctx, t, count = 26) {
  for (let i = 0; i < count; i++) {
    const seed = i * 137.5;
    const speed = 9 + (i % 5) * 3.5;
    const x = ((seed * 3.7 + Math.sin(t * 0.7 + i) * 14) % VIEW.width + VIEW.width) % VIEW.width;
    const y = VIEW.height - ((seed + t * speed) % (VIEW.height + 30)) + 15;
    const flicker = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.2 + i * 1.9));
    ctx.globalAlpha = flicker * 0.75;
    ctx.fillStyle = i % 3 ? '#ffb13d' : '#ff8a5c';
    ctx.beginPath(); ctx.arc(x, y, 1.4 + (i % 3) * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- terrain

const WATER_DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];

function drawTile(ctx, x, y, kind, t) {
  const px = tilePx(x), py = tilePy(y), s = BOARD.tile;
  const h = tileHash(x, y);

  // base ground, two-tone chequer with per-tile variation
  let base = (x + y) % 2 ? P.grassA : P.grassB;
  if (kind === 'forest') base = '#33582f';
  if (kind === 'highland') base = '#9c8055';
  if (kind === 'water') base = P.water;
  if (kind === 'bridge') base = '#6d5433';
  if (kind === 'village') base = '#a68d5f';
  const grad = ctx.createLinearGradient(px, py, px, py + s);
  grad.addColorStop(0, base);
  grad.addColorStop(1, 'rgba(0,0,0,0.16)');
  ctx.fillStyle = base;
  ctx.fillRect(px, py, s, s);
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, s, s);

  if (kind === 'plain' || kind === 'village' || kind === 'forest') {
    // grass blades and the odd wildflower, fixed per tile
    ctx.strokeStyle = 'rgba(220,255,190,0.28)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const gx = px + 7 + tileHash(x, y, i + 1) * (s - 14);
      const gy = py + 34 + tileHash(x, y, i + 5) * 14;
      ctx.beginPath();
      ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6);
      ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 4, gy - 7);
      ctx.stroke();
    }
    if (h > 0.82) {
      ctx.fillStyle = '#ffd9e8';
      ctx.beginPath(); ctx.arc(px + 12 + h * 20, py + 40, 2.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath(); ctx.arc(px + 34 - h * 12, py + 30, 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  if (kind === 'forest') {
    const trees = [[13, 30, 1], [29, 38, 0.8], [41, 26, 0.9]];
    for (const [ox, oy, sc] of trees) {
      const bx = px + ox, by = py + oy;
      ctx.fillStyle = '#5d4226';
      ctx.fillRect(bx - 2.2 * sc, by - 3, 4.4 * sc, 7 * sc);
      const blobs = [[0, -14, 11], [-7, -7, 8], [7, -7, 8], [0, -4, 9]];
      for (const [dx, dy, r] of blobs) {
        ctx.fillStyle = '#26502e';
        ctx.beginPath(); ctx.arc(bx + dx * sc, by + dy * sc, r * sc, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = 'rgba(150,220,140,0.5)';
      ctx.beginPath(); ctx.arc(bx - 3 * sc, by - 11 * sc, 4.5 * sc, 0, Math.PI * 2); ctx.fill();
    }
  }

  if (kind === 'highland') {
    // a raised plateau: light top face lifted a few pixels, shaded cliff below
    ctx.fillStyle = '#b89a68';
    ctx.fillRect(px + 2, py + 2, s - 4, s - 10);
    ctx.fillStyle = '#8a6f47';
    ctx.fillRect(px + 2, py + s - 10, s - 4, 8);
    ctx.strokeStyle = 'rgba(70,52,28,0.5)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const lx = px + 12 + i * 14;
      ctx.beginPath(); ctx.moveTo(lx, py + s - 7); ctx.lineTo(lx + 6, py + s - 3); ctx.stroke();
    }
    ctx.fillStyle = '#cbb184';
    ctx.beginPath();
    ctx.moveTo(px + 12, py + 34); ctx.lineTo(px + 26, py + 12); ctx.lineTo(px + 38, py + 30); ctx.lineTo(px + 46, py + 36);
    ctx.lineTo(px + 8, py + 36);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2e7c8';
    ctx.beginPath();
    ctx.moveTo(px + 26, py + 12); ctx.lineTo(px + 31, py + 20); ctx.lineTo(px + 21, py + 20);
    ctx.closePath(); ctx.fill();
    void h;
  }

  if (kind === 'water') {
    const wgrad = ctx.createLinearGradient(px, py, px, py + s);
    wgrad.addColorStop(0, 'rgba(140,210,255,0.20)');
    wgrad.addColorStop(1, 'rgba(0,20,50,0.20)');
    ctx.fillStyle = wgrad;
    ctx.fillRect(px, py, s, s);
    ctx.strokeStyle = 'rgba(190,230,255,0.6)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const wy = py + 16 + i * 20 + Math.sin(t * 1.6 + x * 1.7 + y * 2.3 + i * 2) * 3;
      ctx.beginPath();
      for (let gx = px + 6; gx <= px + s - 6; gx += 6) {
        const gy = wy + Math.sin(gx * 0.24 + t * 3 + x) * 2;
        if (gx === px + 6) ctx.moveTo(gx, gy); else ctx.lineTo(gx, gy);
      }
      ctx.stroke();
    }
    if (h > 0.6) {
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      const gx = px + 10 + h * 30, gy = py + 10 + ((h * 37) % 1) * 34;
      ctx.fillRect(gx, gy, 6, 1.8);
    }
  }

  if (kind === 'bridge') {
    ctx.fillStyle = '#8a6a45';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(px, py + 3 + i * 10, s, 3);
      ctx.fillStyle = i % 2 ? '#94744c' : '#8a6a45';
    }
    ctx.fillStyle = '#5d4226';
    for (const rx of [3, s - 8]) {
      ctx.fillRect(px + rx, py, 5, s);
      ctx.fillStyle = '#75552f';
      ctx.beginPath(); ctx.arc(px + rx + 2.5, py + 3, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(px + rx + 2.5, py + s - 3, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#5d4226';
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(px, py + s - 5, s, 5);
  }

  if (kind === 'village') {
    ctx.fillStyle = '#e8dcc0';
    ctx.fillRect(px + 13, py + 27, 28, 21);
    ctx.fillStyle = '#9a4a32';
    ctx.beginPath();
    ctx.moveTo(px + 9, py + 28); ctx.lineTo(px + 27, py + 10); ctx.lineTo(px + 45, py + 28);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#7c3826';
    ctx.fillRect(px + 9, py + 25, 36, 3);
    ctx.fillStyle = '#5d4226';
    ctx.fillRect(px + 23, py + 35, 8, 13);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(px + 16, py + 32, 5, 5);
    ctx.fillRect(px + 34, py + 32, 5, 5);
    ctx.fillStyle = '#6b5636';
    ctx.fillRect(px + 35, py + 12, 5, 9);
    ctx.fillStyle = 'rgba(240,240,240,0.55)';
    ctx.beginPath();
    ctx.arc(px + 38 + Math.sin(t * 1.4 + x) * 1.5, py + 7, 2.6, 0, Math.PI * 2);
    ctx.arc(px + 41 + Math.sin(t * 1.4 + x + 1) * 2, py + 3, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // sandy shore where land meets the river
  if (kind !== 'water') {
    ctx.fillStyle = 'rgba(232,214,160,0.85)';
    for (const [dx, dy] of WATER_DIRS) {
      if (terrainAt(x + dx, y + dy) !== 'water') continue;
      if (dx === 1) ctx.fillRect(px + s - 6, py, 6, s);
      if (dx === -1) ctx.fillRect(px, py, 6, s);
      if (dy === 1) ctx.fillRect(px, py + s - 6, s, 6);
      if (dy === -1) ctx.fillRect(px, py, s, 6);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1.6;
    for (const [dx, dy] of WATER_DIRS) {
      if (terrainAt(x + dx, y + dy) !== 'water') continue;
      const off = 3 + Math.sin(t * 2 + x * 2 + y) * 1.2;
      ctx.beginPath();
      if (dx === 1) { ctx.moveTo(px + s - off, py + 9); ctx.lineTo(px + s - off, py + s - 9); }
      if (dx === -1) { ctx.moveTo(px + off, py + 9); ctx.lineTo(px + off, py + s - 9); }
      if (dy === 1) { ctx.moveTo(px + 9, py + s - off); ctx.lineTo(px + s - 9, py + s - off); }
      if (dy === -1) { ctx.moveTo(px + 9, py + off); ctx.lineTo(px + s - 9, py + off); }
      ctx.stroke();
    }
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.10)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
}

// ---------------------------------------------------------------- units

function drawWeapon(ctx, cls, cx, cy, s, side) {
  const dir = side === 'player' ? 1 : -1;
  ctx.strokeStyle = '#2b2118';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  if (cls === 'warden') {
    ctx.beginPath(); ctx.moveTo(cx + 8 * dir, cy + 12); ctx.lineTo(cx + 20 * dir, cy - 20); ctx.stroke();
    ctx.fillStyle = '#cfd8e6';
    ctx.beginPath(); ctx.moveTo(cx + 20 * dir, cy - 20); ctx.lineTo(cx + 15 * dir, cy - 12); ctx.lineTo(cx + 24 * dir, cy - 11); ctx.closePath(); ctx.fill();
  } else if (cls === 'longbow') {
    ctx.strokeStyle = '#7a5227';
    ctx.beginPath(); ctx.arc(cx + 12 * dir, cy - 2, 13, -1.2, 1.2, dir < 0); ctx.stroke();
    ctx.strokeStyle = '#e8e3d3'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx + 12 * dir + Math.cos(-1.2) * 13 * dir, cy - 2 + Math.sin(-1.2) * 13);
    ctx.lineTo(cx + 12 * dir + Math.cos(1.2) * 13 * dir, cy - 2 + Math.sin(1.2) * 13); ctx.stroke();
    ctx.fillStyle = '#7a5227';
    ctx.beginPath(); ctx.arc(cx + 12 * dir, cy - 2, 2, 0, Math.PI * 2); ctx.fill();
  } else if (cls === 'pyromancer' || cls === 'hexer' || cls === 'healer') {
    ctx.strokeStyle = '#5d4226';
    ctx.beginPath(); ctx.moveTo(cx + 11 * dir, cy + 14); ctx.lineTo(cx + 13 * dir, cy - 16); ctx.stroke();
    if (cls === 'healer') {
      ctx.fillStyle = '#d8a723';
      ctx.fillRect(cx + 13 * dir - 1.6, cy - 24, 3.2, 10);
      ctx.fillRect(cx + 13 * dir - 4.5, cy - 21, 9, 3.2);
    } else {
      const glow = cls === 'hexer' ? '#c9a8ff' : '#ffb13d';
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(cx + 13 * dir, cy - 19, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(cx + 11 * dir, cy - 21, 2, 0, Math.PI * 2); ctx.fill();
    }
  } else if (cls === 'rider') {
    ctx.beginPath(); ctx.moveTo(cx + 6 * dir, cy + 8); ctx.lineTo(cx + 26 * dir, cy - 14); ctx.stroke();
    ctx.fillStyle = '#cfd8e6';
    ctx.beginPath(); ctx.moveTo(cx + 26 * dir, cy - 14); ctx.lineTo(cx + 20 * dir, cy - 10); ctx.lineTo(cx + 25 * dir, cy - 7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = P.gold;
    ctx.beginPath(); ctx.moveTo(cx + 10 * dir, cy - 9); ctx.lineTo(cx + 1 * dir, cy - 5); ctx.lineTo(cx + 10 * dir, cy - 1); ctx.closePath(); ctx.fill();
  } else if (cls === 'crossbow') {
    ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx + 4 * dir, cy + 2); ctx.lineTo(cx + 16 * dir, cy - 4); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx + 16 * dir, cy - 14); ctx.lineTo(cx + 16 * dir, cy + 6); ctx.stroke();
    ctx.strokeStyle = '#cfd8e6';
    ctx.beginPath(); ctx.moveTo(cx + 10 * dir, cy - 3); ctx.lineTo(cx + 22 * dir, cy - 8); ctx.stroke();
  } else if (cls === 'brute') {
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(cx + 10 * dir, cy + 10); ctx.lineTo(cx + 20 * dir, cy - 14); ctx.stroke();
    ctx.fillStyle = '#8b93a3';
    ctx.beginPath(); ctx.arc(cx + 22 * dir, cy - 17, 8, 0, Math.PI * 2); ctx.fill();
  } else { // raider cleaver
    ctx.beginPath(); ctx.moveTo(cx + 8 * dir, cy + 6); ctx.lineTo(cx + 17 * dir, cy - 8); ctx.stroke();
    ctx.fillStyle = '#cfd8e6';
    ctx.beginPath(); ctx.moveTo(cx + 17 * dir, cy - 8); ctx.lineTo(cx + 28 * dir, cy - 14); ctx.lineTo(cx + 24 * dir, cy - 2); ctx.closePath(); ctx.fill();
  }
  void s;
}

/** The soldier's figure alone (no ring or bar): cloak, headgear by class, weapon. */
function drawFigure(ctx, unit, cx, baseY, t) {
  const scale = unit.cls === 'brute' ? 1.22 : 1;
  const bob = Math.sin(t * 2 + unit.id * 1.7) * 1.1;
  const by = baseY + bob;
  const headY = by - (unit.cls === 'rider' ? 34 : 30) * scale;
  ctx.save();
  ctx.lineJoin = 'round';
  if (unit.cls === 'rider') {
    // horse: body, arched neck, head, legs, tail, mane
    ctx.strokeStyle = 'rgba(30,18,8,0.45)';
    ctx.lineWidth = 1.4;
    ctx.fillStyle = '#8a6742';
    ctx.beginPath(); ctx.ellipse(cx, by - 8, 19, 9.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx + 18, by - 17, 8, 5.2, 0.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#5d4226';
    ctx.beginPath(); ctx.moveTo(cx + 12, by - 22); ctx.lineTo(cx + 17, by - 13); ctx.lineTo(cx + 12, by - 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8a6742'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    for (const lx of [-13, -7, 9, 15]) { ctx.beginPath(); ctx.moveTo(cx + lx, by - 3); ctx.lineTo(cx + lx + (lx > 0 ? 1.5 : -1.5), by + 4); ctx.stroke(); }
    ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(cx - 18, by - 11); ctx.quadraticCurveTo(cx - 25, by - 2, cx - 21, by + 5); ctx.stroke();
    ctx.fillStyle = unit.cloak;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 6, by - 10); ctx.lineTo(cx + 5, by - 10); ctx.lineTo(cx + 3, by - 30); ctx.lineTo(cx - 4, by - 30);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = unit.trim;
    ctx.fillRect(cx - 4, by - 30, 7, 3);
  } else {
    // cloak: tapered robe, hem zigzag on the tattered classes
    ctx.fillStyle = unit.cloak;
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx - 11 * scale, by);
    if (unit.cls === 'hexer' || unit.cls === 'raider') {
      ctx.lineTo(cx - 6 * scale, by - 4); ctx.lineTo(cx - 2 * scale, by); ctx.lineTo(cx + 3 * scale, by - 4); ctx.lineTo(cx + 7 * scale, by);
    }
    ctx.lineTo(cx + 11 * scale, by);
    ctx.lineTo(cx + 7 * scale, by - 26 * scale);
    ctx.lineTo(cx - 7 * scale, by - 26 * scale);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = unit.trim;
    ctx.fillRect(cx - 7 * scale, by - 26 * scale, 14 * scale, 3.2 * scale);
    ctx.fillRect(cx - 1.4 * scale, by - 22 * scale, 2.8 * scale, 17 * scale);
    if (unit.cls === 'warden') {
      // kite shield with a pale stripe, worn front-left
      ctx.fillStyle = '#2c4a6e';
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.moveTo(cx - 13 * scale, by - 24 * scale);
      ctx.lineTo(cx - 3 * scale, by - 24 * scale);
      ctx.lineTo(cx - 4 * scale, by - 8 * scale);
      ctx.lineTo(cx - 8 * scale, by - 2 * scale);
      ctx.lineTo(cx - 12 * scale, by - 8 * scale);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#bfe0ff';
      ctx.fillRect(cx - 9.5 * scale, by - 24 * scale, 3 * scale, 16 * scale);
    }
    if (unit.cls === 'longbow') {
      // quiver peeking over the shoulder
      ctx.fillStyle = '#7a5227';
      ctx.save();
      ctx.translate(cx - 8 * scale, by - 24 * scale);
      ctx.rotate(0.6);
      ctx.fillRect(-2.4, -8, 4.8, 11);
      ctx.fillStyle = '#e8e3d3';
      ctx.fillRect(-1.8, -11, 1.6, 4);
      ctx.fillRect(0.6, -11.5, 1.6, 4.5);
      ctx.restore();
    }
    if (unit.cls === 'pyromancer') {
      // open spell book at the waist
      ctx.fillStyle = '#f2e7c8';
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.moveTo(cx, by - 13 * scale);
      ctx.lineTo(cx - 8 * scale, by - 16 * scale);
      ctx.lineTo(cx - 8 * scale, by - 9 * scale);
      ctx.lineTo(cx, by - 6 * scale);
      ctx.lineTo(cx + 8 * scale, by - 9 * scale);
      ctx.lineTo(cx + 8 * scale, by - 16 * scale);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  // head, then headgear by class
  ctx.fillStyle = '#eabd94';
  ctx.beginPath(); ctx.arc(cx, headY, 6.5 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = unit.cloak;
  if (unit.cls === 'pyromancer' || unit.cls === 'hexer') {
    ctx.beginPath();
    ctx.moveTo(cx - 8 * scale, headY - 2);
    ctx.lineTo(cx + 8 * scale, headY - 2);
    ctx.lineTo(cx + 3 * scale, headY - 17 * scale);
    ctx.lineTo(cx - 2 * scale, headY - 13 * scale);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = unit.trim; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - 8 * scale, headY - 2); ctx.lineTo(cx + 8 * scale, headY - 2); ctx.stroke();
  } else if (unit.cls === 'healer') {
    ctx.beginPath(); ctx.arc(cx, headY, 7.4 * scale, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.fillRect(cx - 7.4 * scale, headY - 1, 2.2 * scale, 9 * scale);
    ctx.fillRect(cx + 5.2 * scale, headY - 1, 2.2 * scale, 9 * scale);
  } else if (unit.cls === 'brute') {
    ctx.beginPath(); ctx.arc(cx, headY, 7.6 * scale, Math.PI, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d8cfc0'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(cx - 7 * scale, headY - 3); ctx.quadraticCurveTo(cx - 13 * scale, headY - 6, cx - 12 * scale, headY - 10); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 7 * scale, headY - 3); ctx.quadraticCurveTo(cx + 13 * scale, headY - 6, cx + 12 * scale, headY - 10); ctx.stroke();
    ctx.fillStyle = '#8b6a4a';
    ctx.beginPath(); ctx.arc(cx - 10 * scale, headY - 8 * scale, 5 * scale, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 10 * scale, headY - 8 * scale, 5 * scale, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(cx, headY, 6.8 * scale, Math.PI, Math.PI * 2); ctx.fill();
    if (unit.cls === 'longbow') {
      ctx.beginPath();
      ctx.moveTo(cx - 6 * scale, headY - 3);
      ctx.lineTo(cx, headY - 11 * scale);
      ctx.lineTo(cx + 6 * scale, headY - 3);
      ctx.closePath(); ctx.fill();
    }
  }
  drawWeapon(ctx, unit.cls, cx, by - 12 * scale, scale, unit.side);
  ctx.restore();
}

/** A round portrait medallion with the soldier's figure inside, for the panels. */
function drawMedallion(ctx, unit, cx, cy, r, t) {
  const side = unit.side === 'player' ? P.player : P.enemy;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.2, cx, cy, r * 1.2);
  grad.addColorStop(0, '#31485e');
  grad.addColorStop(1, '#16222e');
  ctx.fillStyle = grad; ctx.fill();
  ctx.clip();
  ctx.strokeStyle = side;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.clip();
  const k = (r * 2 - 14) / 52;
  ctx.translate(cx, cy + r * 0.62);
  ctx.scale(k, k);
  drawFigure(ctx, unit, 0, 0, t);
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = side; ctx.lineWidth = 3; ctx.stroke();
}

function drawUnit(ctx, state, unit, t) {
  if (unit.dead) return;
  const s = BOARD.tile;
  let cx = tilePx(unit.px) + s / 2;
  let cy = tilePy(unit.py) + s / 2;
  const ls = state.lastStrike;
  if (ls && ls.id === unit.id && ls.age < 0.28) {
    const target = unitById(state, ls.targetId);
    if (target) {
      const dx = Math.sign(target.x - unit.x) || 1;
      cx += dx * Math.sin((ls.age / 0.28) * Math.PI) * 7;
    }
  }
  const dim = unit.acted && state.phase === 'player' && unit.side === 'player';
  const scale = unit.cls === 'brute' ? 1.22 : 1;
  ctx.save();
  if (dim) ctx.globalAlpha = 0.5;
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 20 * scale, 17 * scale, 6, 0, 0, Math.PI * 2); ctx.fill();
  const selected = state.selectedId === unit.id;
  ctx.strokeStyle = unit.side === 'player' ? P.player : P.enemy;
  ctx.lineWidth = selected ? 4 : 2.5;
  ctx.beginPath(); ctx.ellipse(cx, cy + 20 * scale, 16 * scale, 6, 0, 0, Math.PI * 2); ctx.stroke();
  // little team pennant behind the figure
  const flagDir = unit.side === 'player' ? -1 : 1;
  ctx.strokeStyle = '#3a2c1c';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cx + 13 * flagDir, cy + 19 * scale); ctx.lineTo(cx + 13 * flagDir, cy - 16 * scale); ctx.stroke();
  ctx.fillStyle = unit.side === 'player' ? P.player : P.enemy;
  ctx.beginPath();
  ctx.moveTo(cx + 13 * flagDir, cy - 16 * scale);
  ctx.lineTo(cx + 24 * flagDir, cy - 12.5 * scale);
  ctx.lineTo(cx + 13 * flagDir, cy - 9 * scale);
  ctx.closePath(); ctx.fill();
  drawFigure(ctx, unit, cx, cy + 18 * scale, t);
  if (unit.burn > 0) {
    ctx.fillStyle = '#ff9a3d';
    for (let i = 0; i < 3; i++) {
      const fx = cx - 8 + i * 8 + Math.sin(t * 9 + i * 2.4) * 2;
      const fy = cy - 18 * scale - Math.abs(Math.sin(t * 7 + i)) * 5;
      ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (unit.hp <= unit.maxHp * 0.3 && unit.hp < unit.maxHp) {
    ctx.strokeStyle = `rgba(255,90,78,${0.5 + Math.sin(t * 5) * 0.3})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(cx, cy + 20 * scale, 20 * scale, 8, 0, 0, Math.PI * 2); ctx.stroke();
  }
  if (unit.hp < unit.maxHp) {
    hpBar(ctx, cx - 19, cy - 40 * scale, 38, 6, unit.hp / unit.maxHp, unit.side === 'player' ? '#7ee08a' : '#ff8a7a');
  }
  // nameplate for the hovered / forecast soldier, and a bouncing chevron over the selected
  const named = state.hoverUnitId === unit.id || state.cursorUnitId === unit.id || state.forecast?.target?.id === unit.id;
  if (named && state.phase !== 'title') {
    const label = `${unit.name} · ${unit.hp} HP`;
    ctx.font = '700 12px system-ui, sans-serif';
    const wText = ctx.measureText(label).width + 16;
    const lx = Math.max(BOARD.x + 2, Math.min(cx - wText / 2, BOARD.x + BOARD.cols * s - wText - 2));
    const ly = cy - 58 * scale;
    ctx.fillStyle = 'rgba(10,16,22,0.88)';
    ctx.beginPath(); ctx.roundRect(lx, ly, wText, 20, 6); ctx.fill();
    ctx.strokeStyle = unit.side === 'player' ? P.player : P.enemy;
    ctx.lineWidth = 1.4; ctx.stroke();
    txt(ctx, label, lx + wText / 2, ly + 15, 12, '#ffffff', '700', 'center');
  }
  if (selected && (state.mode === 'moving' || state.mode === 'targeting')) {
    const bounce = Math.abs(Math.sin(t * 4)) * 4;
    const topY = cy - 52 * scale - bounce;
    ctx.fillStyle = P.gold;
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx - 8, topY); ctx.lineTo(cx + 8, topY); ctx.lineTo(cx, topY + 9);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- overlays

function brackets(ctx, px, py, s, color, lw = 3) {
  const L = 12;
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  const corners = [[0, 0, 1, 1], [s, 0, -1, 1], [0, s, 1, -1], [s, s, -1, -1]];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.moveTo(px + cx + dx * L, py + cy);
    ctx.lineTo(px + cx, py + cy);
    ctx.lineTo(px + cx, py + cy + dy * L);
  }
  ctx.stroke();
}

function drawBoardFrame(ctx, state, t) {
  const x = BOARD.x - 10, y = BOARD.y - 10;
  const w = BOARD.cols * BOARD.tile + 20, h = BOARD.rows * BOARD.tile + 20;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fillStyle = '#232d26';
  ctx.fill();
  const glow = state.phase === 'enemy' ? P.enemy : state.phase === 'player' ? P.player : P.gold;
  ctx.strokeStyle = glow;
  ctx.globalAlpha = 0.55 + Math.sin(t * 2.4) * 0.2;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(233,223,196,0.5)';
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 7); ctx.stroke();
  ctx.fillStyle = '#c9a86a';
  for (const [rx, ry] of [[x + 6, y + 6], [x + w - 6, y + 6], [x + 6, y + h - 6], [x + w - 6, y + h - 6]]) {
    ctx.beginPath(); ctx.arc(rx, ry, 3, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBoard(ctx, state, t) {
  const s = BOARD.tile;
  for (let y = 0; y < BOARD.rows; y++) {
    for (let x = 0; x < BOARD.cols; x++) drawTile(ctx, x, y, terrainAt(x, y), t);
  }
  // danger overlay: every tile any enemy could strike from, anywhere
  if (state.showDanger && state.phase === 'player') {
    let danger = state.dangerSet;
    if (!danger) {
      danger = new Set();
      for (const e of living(state, 'enemy')) {
        for (const k of threatTiles(state, e, reachableTiles(state, e), 'attack')) danger.add(k);
      }
      state.dangerSet = danger;
    }
    for (const k of danger) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(255,60,40,0.20)';
      ctx.fillRect(tilePx(x) + 2, tilePy(y) + 2, s - 4, s - 4);
      ctx.fillStyle = 'rgba(255,90,70,0.75)';
      ctx.beginPath(); ctx.arc(tilePx(x) + s / 2, tilePy(y) + s / 2, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  // movement range of the selected unit
  if (state.reach) {
    for (const k of state.reach.keys()) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(87,183,255,0.30)';
      ctx.fillRect(tilePx(x) + 2, tilePy(y) + 2, s - 4, s - 4);
      ctx.strokeStyle = 'rgba(87,183,255,0.55)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(tilePx(x) + 4.5, tilePy(y) + 4.5, s - 9, s - 9);
    }
  }
  // enemy-phase preview (screenshot scene): one enemy's reach and threat
  if (state.enemyPreview) {
    for (const k of state.enemyPreview.reach.keys()) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(255,107,94,0.22)';
      ctx.fillRect(tilePx(x) + 2, tilePy(y) + 2, s - 4, s - 4);
    }
    for (const k of state.enemyPreview.threat) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(255,80,60,0.34)';
      ctx.fillRect(tilePx(x) + 2, tilePy(y) + 2, s - 4, s - 4);
    }
  }
  // attack / heal targets of the selected unit
  const targetSet = state.targetSet;
  if (targetSet && targetSet.size) {
    const isHeal = state.selectedId != null && unitById(state, state.selectedId)?.weapon.heal > 0;
    for (const k of targetSet) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = isHeal ? 'rgba(126,224,138,0.32)' : 'rgba(255,80,60,0.30)';
      ctx.fillRect(tilePx(x) + 2, tilePy(y) + 2, s - 4, s - 4);
      brackets(ctx, tilePx(x) + 3, tilePy(y) + 3, s - 6, isHeal ? '#7ee08a' : '#ff5a4e', 2.5);
    }
  }
  // planned path preview
  if (state.pathPreview && state.pathPreview.length) {
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    const from = state.pathPreviewFrom;
    ctx.moveTo(tilePx(from.x) + s / 2, tilePy(from.y) + s / 2);
    for (const p of state.pathPreview) ctx.lineTo(tilePx(p.x) + s / 2, tilePy(p.y) + s / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const end = state.pathPreview[state.pathPreview.length - 1];
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(tilePx(end.x) + s / 2, tilePy(end.y) + s / 2, 4.5, 0, Math.PI * 2); ctx.fill();
  }
  // cursor
  if (state.cursor && state.phase !== 'over') {
    brackets(ctx, tilePx(state.cursor.x) + 1, tilePy(state.cursor.y) + 1, s - 2, '#ffffff', 3);
  }
  // units, back rows first so riders overlap naturally
  const ordered = [...state.units].sort((a, b) => (a.py - b.py) || (a.px - b.px));
  for (const u of ordered) drawUnit(ctx, state, u, t);
  // floaters
  for (const f of state.floaters) {
    const a = Math.max(0, 1 - f.age / f.life);
    ctx.globalAlpha = a;
    txt(ctx, f.text, tilePx(f.x) + s / 2, tilePy(f.y) + 8 - f.age * 26, 17, f.color, '800', 'center');
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- panels

function statLine(ctx, label, value, x, y, color = P.text) {
  txt(ctx, label, x, y, 14, P.muted, '600');
  txt(ctx, String(value), x + 118, y, 15, color, '800');
}

/** Little segmented pip bar for a stat, out of `max`. */
function pipBar(ctx, x, y, value, max, color) {
  const segW = 9, gap = 3;
  for (let i = 0; i < max; i++) {
    ctx.fillStyle = i < Math.round((value / max) * 10) ? color : 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(x + i * (segW + gap), y - 8, segW, 9, 2);
    ctx.fill();
  }
}

function drawUnitCard(ctx, state, x, y, w, t) {
  const focusId = state.forecast?.target?.id ?? state.selectedId ?? state.hoverUnitId ?? state.cursorUnitId;
  const u = focusId != null ? unitById(state, focusId) : null;
  txt(ctx, 'UNIT', x, y, 12, P.gold, '800');
  if (!u || u.dead) {
    txt(ctx, 'No unit here.', x, y + 26, 15, P.text, '600');
    txt(ctx, 'Click a soldier to see', x, y + 52, 13, P.muted, '500');
    txt(ctx, 'their weapon and ground.', x, y + 72, 13, P.muted, '500');
    drawTerrainInfo(ctx, state, x, y + 104);
    return y + 150;
  }
  const color = u.side === 'player' ? P.player : P.enemy;
  drawMedallion(ctx, u, x + 30, y + 34, 27, t);
  txt(ctx, u.name, x + 66, y + 30, 22, color, '800');
  txt(ctx, u.classLabel, x + 66, y + 50, 13.5, P.parchment, '700');
  txt(ctx, u.side === 'player' ? 'YOUR WARBAND' : 'ASHEN COVENANT', x + 66, y + 68, 10.5, P.muted, '800');
  hpBar(ctx, x, y + 78, w - 16, 11, u.hp / u.maxHp, u.side === 'player' ? '#7ee08a' : '#ff8a7a');
  txt(ctx, `HP ${u.hp} / ${u.maxHp}`, x + w - 16, y + 78, 12, P.text, '800', 'right');
  let yy = y + 112;
  statLine(ctx, 'Weapon', `${u.weapon.name} ${u.weapon.mt > 0 ? `Mt ${u.weapon.mt}` : '(mending)'}`, x, yy);
  yy += 23; statLine(ctx, 'Attack / Def', `${u.atk} / ${u.def}`, x, yy);
  yy += 23; statLine(ctx, 'Skill', u.skl, x, yy);
  yy += 23; statLine(ctx, 'Move', u.mov, x, yy);
  yy += 23; statLine(ctx, 'Range', u.weapon.min === u.weapon.max ? u.weapon.min : `${u.weapon.min}–${u.weapon.max}`, x, yy);
  yy += 8;
  txt(ctx, 'ATTACK', x, yy + 10, 10.5, P.muted, '800');
  pipBar(ctx, x + 86, yy + 12, u.atk + (u.weapon.mt || 0), 22, '#ffb13d');
  txt(ctx, 'DEFENCE', x, yy + 32, 10.5, P.muted, '800');
  pipBar(ctx, x + 86, yy + 34, u.def, 14, '#57b7ff');
  yy += 44;
  if (u.burn > 0) { statLine(ctx, 'Burning', `${u.burn} turn${u.burn > 1 ? 's' : ''} (−2/turn)`, x, yy + 6, '#ff9a3d'); yy += 22; }
  if (u.acted && u.side === 'player' && state.phase === 'player') { txt(ctx, 'Has acted this turn', x, yy + 8, 13, P.muted, '600'); yy += 20; }
  drawTerrainInfo(ctx, state, x, yy + 22, u.x, u.y);
  return yy + 66;
}

function drawTerrainInfo(ctx, state, x, y, tx = state.cursor.x, ty = state.cursor.y) {
  const kind = terrainAt(tx, ty);
  if (!kind) return;
  const ter = TERRAIN[kind];
  txt(ctx, 'GROUND', x, y, 12, P.gold, '800');
  // terrain colour swatch
  ctx.fillStyle = kind === 'water' ? P.water : kind === 'forest' ? P.forest : kind === 'highland' ? P.highland : kind === 'bridge' ? P.bridge : kind === 'village' ? P.village : P.grassA;
  ctx.beginPath(); ctx.roundRect(x + 62, y - 11, 20, 13, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1; ctx.stroke();
  txt(ctx, ter.name, x, y + 24, 18, P.parchment, '700');
  let yy = y + 48;
  const rows = [['Move cost', Number.isFinite(ter.cost) ? ter.cost : '— impassable']];
  if (ter.def) rows.push(['Defence', `+${ter.def}`]);
  if (ter.avoid) rows.push(['Avoid', `+${ter.avoid}`]);
  if (ter.atk) rows.push(['Attack', `+${ter.atk}`]);
  if (ter.heal) rows.push(['Village rest', `heal ${ter.heal}/turn`]);
  for (const [label, value] of rows) {
    statLine(ctx, label, value, x, yy, P.heal);
    yy += 21;
  }
}

function drawRoster(ctx, state, x, y) {
  let yy = y;
  for (const side of ['player', 'enemy']) {
    txt(ctx, side === 'player' ? 'YOUR WARBAND' : 'ASHEN COVENANT', x, yy, 12, side === 'player' ? P.player : P.enemy, '800');
    yy += 10;
    for (const u of state.units.filter((u2) => u2.side === side)) {
      yy += 19;
      if (u.dead) {
        txt(ctx, `${u.name} — fallen`, x, yy, 12.5, '#5c6d7e', '600');
        continue;
      }
      const dimmed = u.acted && state.phase === 'player' && side === 'player';
      ctx.globalAlpha = dimmed ? 0.5 : 1;
      ctx.fillStyle = side === 'player' ? P.player : P.enemy;
      ctx.beginPath(); ctx.arc(x + 4, yy - 4.5, 3.4, 0, Math.PI * 2); ctx.fill();
      txt(ctx, u.name, x + 13, yy, 12.5, P.text, '700');
      hpBar(ctx, x + 80, yy - 9, 60, 7, u.hp / u.maxHp, side === 'player' ? '#7ee08a' : '#ff8a7a');
      txt(ctx, `${u.hp}`, x + 144, yy, 12, P.muted, '700');
      ctx.globalAlpha = 1;
    }
    yy += 14;
  }
  return yy;
}

function chanceBar(ctx, x, y, w, frac, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.roundRect(x, y, w, 8, 4); ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.01) {
    ctx.beginPath(); ctx.roundRect(x + 1, y + 1, Math.max(6, (w - 2) * frac), 6, 3); ctx.fill();
  }
}

function drawForecast(ctx, state, x, y, w, t) {
  const f = state.forecast;
  txt(ctx, 'COMBAT FORECAST', x, y, 12, P.gold, '800');
  if (!f) {
    txt(ctx, 'Objective', x, y + 30, 17, P.parchment, '700', 'left', TITLE_FONT);
    const lines = [
      'Defeat every Ashen',
      'Covenant soldier.',
      '',
      'Cross at the two',
      'bridges. Forests',
      'protect (+2 Def,',
      '+20 Avo). Highlands',
      'hit harder (+1 Atk).',
      '',
      'Tomes set foes alight.',
      'Odette mends allies.',
      'Villages heal 3/turn.',
      '',
      'Press X to see every',
      'tile the enemy can',
      'strike next turn.',
    ];
    lines.forEach((line, i) => txt(ctx, line, x, y + 56 + i * 19, 13.5, P.muted, '500'));
    return y + 56 + lines.length * 19;
  }
  const a = f.attacker;
  const aUnit = f.attackerUnit;
  const dUnit = f.target;
  const midX = x + w / 2 - 16;
  drawMedallion(ctx, aUnit, x + 40, y + 52, 29, t);
  drawMedallion(ctx, dUnit, x + w - 56, y + 52, 29, t);
  // VS badge
  ctx.fillStyle = P.gold;
  ctx.beginPath(); ctx.arc(midX, y + 52, 17, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  txt(ctx, 'VS', midX, y + 58, 14, '#101820', '800', 'center');
  txt(ctx, a.name, x + 40, y + 98, 14.5, P.player, '800', 'center');
  txt(ctx, dUnit.name, x + w - 56, y + 98, 14.5, P.enemy, '800', 'center');
  txt(ctx, a.weapon, x + 40, y + 114, 11.5, P.muted, '600', 'center');
  txt(ctx, dUnit.weapon.name, x + w - 56, y + 114, 11.5, P.muted, '600', 'center');

  let yy = y + 140;
  const row = (label, va, vd) => {
    txt(ctx, label, x, yy, 12.5, P.muted, '700');
    txt(ctx, String(va ?? '—'), x + 104, yy, 16, P.text, '800', 'center');
    txt(ctx, vd == null ? '—' : String(vd), x + w - 16, yy, 16, P.text, '800', 'right');
    yy += 24;
  };
  row('HP', a.hp, dUnit.hp);
  row(' DAMAGE', a.dmg, f.defenderRow ? f.defenderRow.dmg : '—');
  // hit bars under the numbers
  txt(ctx, 'HIT', x, yy + 4, 12.5, P.muted, '700');
  txt(ctx, `${a.hit}%`, x + 104, yy + 4, 15, a.hit >= 70 ? '#7ee08a' : a.hit >= 40 ? '#ffd166' : '#ff8a7a', '800', 'center');
  chanceBar(ctx, x + 128, yy - 5, 26, a.hit / 100, a.hit >= 70 ? '#7ee08a' : '#ff8a7a');
  txt(ctx, f.defenderRow ? `${f.defenderRow.hit}%` : '—', x + w - 16, yy + 4, 15, P.text, '800', 'right');
  yy += 28;
  txt(ctx, 'CRIT', x, yy + 4, 12.5, P.muted, '700');
  txt(ctx, `${a.crit}%`, x + 104, yy + 4, 15, '#ffb13d', '800', 'center');
  chanceBar(ctx, x + 128, yy - 5, 26, a.crit / 100, '#ffb13d');
  txt(ctx, f.defenderRow ? `${f.defenderRow.crit}%` : '—', x + w - 16, yy + 4, 15, '#ffb13d', '800', 'right');
  yy += 30;
  if (a.avoidNote) txt(ctx, `Target: ${a.avoidNote}`, x, yy, 12, P.heal, '600');
  if (f.defenderRow?.avoidNote) txt(ctx, `Attacker: ${f.defenderRow.avoidNote}`, x, yy + 18, 12, P.heal, '600');
  if (a.avoidNote || f.defenderRow?.avoidNote) yy += 20;
  // advantage ribbon
  const aExp = a.dmg * (a.hit / 100);
  const dExp = f.defenderRow ? f.defenderRow.dmg * (f.defenderRow.hit / 100) : 0;
  const adv = aExp - dExp;
  if (Math.abs(adv) >= 1.5) {
    const label = adv > 0 ? `ADVANTAGE — ${a.name.toUpperCase()}` : `DANGER — ${dUnit.name.toUpperCase()} FAVOURED`;
    ctx.fillStyle = adv > 0 ? 'rgba(216,167,35,0.22)' : 'rgba(255,90,78,0.20)';
    ctx.beginPath(); ctx.roundRect(x, yy, w - 32, 24, 7); ctx.fill();
    ctx.strokeStyle = adv > 0 ? P.gold : P.danger; ctx.lineWidth = 1.6; ctx.stroke();
    txt(ctx, label, x + (w - 32) / 2, yy + 17, 12.5, adv > 0 ? '#ffe9a8' : '#ffc4bc', '800', 'center');
    yy += 34;
  }
  if (!f.defenderRow) { txt(ctx, `${dUnit.name} cannot strike back.`, x, yy, 13.5, P.gold, '700'); yy += 20; }
  if (aUnit.weapon.burn) { txt(ctx, 'Hit: target burns 2/turn (2 turns).', x, yy, 13, '#ff9a3d', '700'); yy += 20; }
  if (aUnit.weapon.heal) { txt(ctx, `Mend ${aUnit.weapon.heal} HP.`, x, yy, 13, P.heal, '700'); yy += 20; }
  // confirm prompt button
  const pulse = 0.75 + Math.sin(t * 4) * 0.25;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#7a2020';
  ctx.beginPath(); ctx.roundRect(x, yy + 4, w - 32, 30, 8); ctx.fill();
  ctx.strokeStyle = '#ff8a7a'; ctx.lineWidth = 1.6; ctx.stroke();
  txt(ctx, 'STRIKE — Enter or click again', x + (w - 32) / 2, yy + 25, 13.5, '#ffffff', '800', 'center');
  ctx.globalAlpha = 1;
  return yy + 46;
}

function drawTopBar(ctx, state) {
  const r = LAYOUT.topBar;
  panel(ctx, r);
  txt(ctx, 'EMBERFALL TACTICS', r.x + 22, r.y + 34, 24, P.parchment, '800', 'left', TITLE_FONT);
  txt(ctx, 'Hold Emberfall Ford', r.x + 22, r.y + 56, 13, P.muted, '600');
  const phaseText = state.phase === 'enemy' ? 'ENEMY PHASE' : state.phase === 'player' ? 'PLAYER PHASE' : state.phase === 'title' ? 'BEFORE THE BATTLE' : 'BATTLE OVER';
  const phaseColor = state.phase === 'enemy' ? P.enemy : state.phase === 'player' ? P.player : P.gold;
  // turn medallion
  ctx.fillStyle = phaseColor;
  ctx.beginPath(); ctx.arc(VIEW.width / 2 - 210, r.y + 30, 17, 0, Math.PI * 2); ctx.fill();
  txt(ctx, String(state.turn), VIEW.width / 2 - 210, r.y + 36, 17, '#101820', '800', 'center');
  txt(ctx, `Turn ${state.turn} · ${phaseText}`, VIEW.width / 2 + 24, r.y + 38, 25, phaseColor, '800', 'center');
  const mine = living(state, 'player').filter((u) => !u.acted).length;
  const sub = state.phase === 'player' ? `${mine} unit${mine === 1 ? '' : 's'} still to act — press E or the button to end turn`
    : state.phase === 'enemy' ? 'The Covenant is moving…' : 'Defeat the Ashen Covenant force';
  txt(ctx, sub, VIEW.width / 2, r.y + 62, 13.5, P.muted, '600', 'center');
  // army counts with colour dots
  ctx.fillStyle = P.player;
  ctx.beginPath(); ctx.arc(r.x + r.w - 252, r.y + 28, 6, 0, Math.PI * 2); ctx.fill();
  txt(ctx, `Warband ${living(state, 'player').length}`, r.x + r.w - 242, r.y + 34, 15, P.text, '700');
  ctx.fillStyle = P.enemy;
  ctx.beginPath(); ctx.arc(r.x + r.w - 252, r.y + 52, 6, 0, Math.PI * 2); ctx.fill();
  txt(ctx, `Covenant ${living(state, 'enemy').length}`, r.x + r.w - 242, r.y + 58, 15, P.text, '700');
}

function keycap(ctx, x, y, label, w = 26) {
  ctx.fillStyle = '#2b3c4c';
  ctx.beginPath(); ctx.roundRect(x, y - 13, w, 19, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.2; ctx.stroke();
  txt(ctx, label, x + w / 2, y + 1.5, 11, '#ffffff', '800', 'center');
  return w + 5;
}

// ---------------------------------------------------------------- scene

/** Draw the whole logical 1280x720 view for the current state. */
export function drawScene(ctx, state, t) {
  ctx.fillStyle = P.backdrop;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawTopBar(ctx, state);
  drawBoardFrame(ctx, state, t);
  drawBoard(ctx, state, t);

  const lp = LAYOUT.leftPanel;
  panel(ctx, lp);
  let ly = drawUnitCard(ctx, state, lp.x + 16, lp.y + 24, lp.w - 32, t);
  ly = Math.max(ly + 18, lp.y + 300);
  drawRoster(ctx, state, lp.x + 16, ly);

  const rp = LAYOUT.rightPanel;
  panel(ctx, rp);
  const fy = drawForecast(ctx, state, rp.x + 16, rp.y + 24, rp.w - 32, t);
  const logY = Math.max(fy + 14, rp.y + 360);
  txt(ctx, 'BATTLE LOG', rp.x + 16, logY, 12, P.gold, '800');
  state.log.slice(0, 5).forEach((line, i) => {
    const maxW = 48;
    const words = line.split(' ');
    let chunk = '', row = 0;
    const flush = (text) => {
      if (i === 0) {
        ctx.fillStyle = 'rgba(233,223,196,0.10)';
        ctx.beginPath(); ctx.roundRect(rp.x + 12, logY + 8 + row * 16, rp.w - 24, 17, 5); ctx.fill();
      }
      txt(ctx, text, rp.x + 18, logY + 22 + row * 16, 12.5, i === 0 ? P.parchment : P.muted, i === 0 ? '700' : '500');
      row += 1;
    };
    for (const w of words.concat('')) {
      if (`${chunk} ${w}`.trim().length > maxW && chunk) { flush(chunk); chunk = w; }
      else chunk = `${chunk} ${w}`.trim();
    }
  });

  // bottom hint bar with keycap chips + End Turn button
  const bb = LAYOUT.bottomBar;
  ctx.fillStyle = P.panel;
  ctx.fillRect(0, bb.y, VIEW.width, bb.h);
  ctx.strokeStyle = P.panelEdge;
  ctx.beginPath(); ctx.moveTo(0, bb.y); ctx.lineTo(VIEW.width, bb.y); ctx.stroke();
  if (state.phase === 'player') {
    let kx = 16;
    const ky = bb.y + 26;
    kx += keycap(ctx, kx, ky, '↖');
    txt(ctx, 'unit', kx, ky + 1, 12.5, P.muted, '600'); kx += 34;
    kx += keycap(ctx, kx, ky, '↵');
    txt(ctx, 'strike', kx, ky + 1, 12.5, P.muted, '600'); kx += 42;
    kx += keycap(ctx, kx, ky, 'E');
    txt(ctx, 'end turn', kx, ky + 1, 12.5, P.muted, '600'); kx += 58;
    kx += keycap(ctx, kx, ky, 'TAB');
    txt(ctx, 'next unit', kx, ky + 1, 12.5, P.muted, '600'); kx += 62;
    kx += keycap(ctx, kx, ky, 'X');
    txt(ctx, state.showDanger ? 'danger on' : 'danger', kx, ky + 1, 12.5, state.showDanger ? '#ff8a7a' : P.muted, '700'); kx += 62;
    kx += keycap(ctx, kx, ky, 'R');
    txt(ctx, 'restart', kx, ky + 1, 12.5, P.muted, '600');
  } else {
    txt(ctx, state.phase === 'enemy' ? 'The enemy is taking its turn…' : 'Emberfall Tactics — hold the ford', 18, bb.y + 34, 13.5, P.muted, '600');
  }
  const eb = LAYOUT.endTurnButton;
  const enabled = state.phase === 'player';
  const hover = enabled && state.cursorLogical && state.cursorLogical.x >= eb.x && state.cursorLogical.x <= eb.x + eb.w
    && state.cursorLogical.y >= eb.y && state.cursorLogical.y <= eb.y + eb.h;
  ctx.beginPath();
  ctx.roundRect(eb.x, eb.y, eb.w, eb.h, 9);
  const egrad = ctx.createLinearGradient(eb.x, eb.y, eb.x, eb.y + eb.h);
  if (enabled) { egrad.addColorStop(0, hover ? '#35779e' : '#24506e'); egrad.addColorStop(1, '#173a52'); }
  else egrad.addColorStop(0, '#22303d');
  ctx.fillStyle = egrad;
  ctx.fill();
  ctx.strokeStyle = enabled ? P.player : P.panelEdge;
  ctx.lineWidth = hover && enabled ? 3 : 2;
  ctx.stroke();
  txt(ctx, enabled ? 'END TURN  (E)' : 'END TURN', eb.x + eb.w / 2, eb.y + 26, 16, enabled ? '#ffffff' : P.muted, '800', 'center');

  drawEmbers(ctx, t, state.phase === 'title' ? 40 : 22);

  if (state.phase === 'title') drawTitle(ctx, state, t);
  if (state.phase === 'over') drawGameOver(ctx, state, t);
  if (state.banner && state.banner.age < 1.1) {
    const a = Math.max(0, 1 - state.banner.age / 1.1);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(10,16,22,0.72)';
    ctx.fillRect(0, VIEW.height / 2 - 52, VIEW.width, 84);
    ctx.fillStyle = state.banner.color;
    ctx.fillRect(0, VIEW.height / 2 - 52, VIEW.width, 3);
    ctx.fillRect(0, VIEW.height / 2 + 29, VIEW.width, 3);
    txt(ctx, state.banner.text, VIEW.width / 2, VIEW.height / 2 + 8, 40, state.banner.color, '800', 'center', TITLE_FONT);
    ctx.globalAlpha = 1;
  }
}

function drawTitle(ctx, state, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, 'rgba(8,12,17,0.72)');
  grad.addColorStop(0.55, 'rgba(8,12,17,0.45)');
  grad.addColorStop(1, 'rgba(8,12,17,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  txt(ctx, 'EMBERFALL TACTICS', VIEW.width / 2, 248, 66, P.parchment, '800', 'center', TITLE_FONT);
  // gold rules either side of the subtitle
  ctx.strokeStyle = P.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(VIEW.width / 2 - 210, 272); ctx.lineTo(VIEW.width / 2 - 120, 272);
  ctx.moveTo(VIEW.width / 2 + 120, 272); ctx.lineTo(VIEW.width / 2 + 210, 272);
  ctx.stroke();
  txt(ctx, '✦  HOLD EMBERFALL FORD  ✦', VIEW.width / 2, 280, 19, P.gold, '700', 'center', TITLE_FONT);
  const box = { x: 370, y: 306, w: 540, h: 158 };
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 14);
  ctx.fillStyle = 'rgba(24,36,47,0.95)'; ctx.fill();
  ctx.strokeStyle = P.gold; ctx.lineWidth = 2; ctx.stroke();
  txt(ctx, 'The Ashen Covenant crosses the river at dawn.', VIEW.width / 2, box.y + 36, 16, P.text, '600', 'center');
  txt(ctx, 'Defeat every enemy soldier before your warband falls.', VIEW.width / 2, box.y + 62, 16, P.text, '600', 'center');
  txt(ctx, 'Bridges, forests and highlands will decide who holds the ford.', VIEW.width / 2, box.y + 88, 15, P.muted, '500', 'center');
  const chips = ['TERRAIN MATTERS', 'FORECAST FIRST', 'BURN · MEND · CROSS'];
  let cx = VIEW.width / 2;
  const widths = chips.map((c) => c.length * 8.4 + 26);
  const total = widths.reduce((a, b) => a + b, 0) + (chips.length - 1) * 10;
  cx -= total / 2;
  chips.forEach((chip, i) => {
    ctx.beginPath(); ctx.roundRect(cx, box.y + 104, widths[i], 26, 13);
    ctx.fillStyle = 'rgba(216,167,35,0.18)'; ctx.fill();
    ctx.strokeStyle = P.gold; ctx.lineWidth = 1.3; ctx.stroke();
    txt(ctx, chip, cx + widths[i] / 2, box.y + 122, 12, '#ffe9a8', '800', 'center');
    cx += widths[i] + 10;
  });
  const pulse = 0.65 + Math.sin(t * 3) * 0.35;
  ctx.globalAlpha = pulse;
  txt(ctx, 'Click anywhere — or press Enter — to begin', VIEW.width / 2, box.y + 192, 19, P.gold, '800', 'center');
  ctx.globalAlpha = 1;
  void state;
}

function drawGameOver(ctx, state, t) {
  const win = state.result === 'win';
  ctx.fillStyle = win ? 'rgba(8,16,10,0.55)' : 'rgba(18,8,8,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  if (win) drawEmbers(ctx, t, 46);
  const box = { x: 400, y: 210, w: 480, h: 250 };
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 16);
  ctx.fillStyle = 'rgba(24,36,47,0.97)'; ctx.fill();
  ctx.strokeStyle = win ? P.gold : P.danger; ctx.lineWidth = 3; ctx.stroke();
  if (win) {
    // gold ring and sparkles behind the word
    ctx.strokeStyle = P.gold;
    ctx.globalAlpha = 0.4 + Math.sin(t * 2.5) * 0.12;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(VIEW.width / 2, box.y + 62, 44, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#ffe9a8';
    for (const [sx, sy, sr] of [[-150, 30, 5], [150, 44, 4], [-110, 96, 3.4], [120, 100, 4.6]]) {
      const cx = VIEW.width / 2 + sx, cy = box.y + sy;
      ctx.beginPath();
      ctx.moveTo(cx, cy - sr * 1.8); ctx.lineTo(cx + sr * 0.5, cy - sr * 0.5); ctx.lineTo(cx + sr * 1.8, cy);
      ctx.lineTo(cx + sr * 0.5, cy + sr * 0.5); ctx.lineTo(cx, cy + sr * 1.8); ctx.lineTo(cx - sr * 0.5, cy + sr * 0.5);
      ctx.lineTo(cx - sr * 1.8, cy); ctx.lineTo(cx - sr * 0.5, cy - sr * 0.5);
      ctx.closePath(); ctx.fill();
    }
  }
  txt(ctx, win ? 'VICTORY' : 'DEFEAT', VIEW.width / 2, box.y + 74, 54, win ? P.gold : P.danger, '800', 'center', TITLE_FONT);
  txt(ctx, win ? 'Emberfall Ford is held. The valley is safe.' : 'The ford has fallen to the Covenant.', VIEW.width / 2, box.y + 112, 17, P.text, '600', 'center');
  const stats = [
    `${state.turn} turns`,
    `${living(state, 'player').length} standing`,
    `${state.units.filter((u) => u.dead && u.side === 'player').length} fallen`,
  ];
  let sx = VIEW.width / 2 - (stats.reduce((a, s2) => a + s2.length * 8.2 + 30, 0) - 10) / 2;
  for (const s2 of stats) {
    const wChip = s2.length * 8.2 + 22;
    ctx.beginPath(); ctx.roundRect(sx, box.y + 132, wChip, 30, 15);
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,233,168,0.45)'; ctx.lineWidth = 1.2; ctx.stroke();
    txt(ctx, s2, sx + wChip / 2, box.y + 152, 14, P.parchment, '700', 'center');
    sx += wChip + 10;
  }
  txt(ctx, 'Press R — or click — to play again', VIEW.width / 2, box.y + 204, 16, P.gold, '800', 'center');
}
