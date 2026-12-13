// Drawing only: the battle state in, pixels out. The 1280x720 logical view is
// scaled to the window by the caller. Terrain tiles, unit figures drawn per
// class, movement and threat overlays, the side panels, the combat forecast
// and the title / victory screens all live here.
import { BOARD, CLASSES, FONT, LAYOUT, PALETTE as P, TERRAIN, TITLE_FONT, VIEW, terrainAt } from './config.js';
import { tileHash } from './rng.js';
import { keyOf, manhattan, terrainBonus } from './terrain.js';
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
  ctx.fillStyle = P.panel;
  ctx.fill();
  ctx.strokeStyle = P.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function hpBar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * frac), h - 2);
}

// ---------------------------------------------------------------- terrain

function drawTile(ctx, x, y, kind, t) {
  const px = tilePx(x), py = tilePy(y), s = BOARD.tile;
  const h = tileHash(x, y);
  ctx.fillStyle = kind === 'water' ? P.water
    : kind === 'forest' ? P.forest
    : kind === 'highland' ? P.highland
    : kind === 'bridge' ? P.bridge
    : kind === 'village' ? P.village
    : (x + y) % 2 ? P.grassA : P.grassB;
  ctx.fillRect(px, py, s, s);
  ctx.strokeStyle = 'rgba(0,0,0,0.13)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);

  if (kind === 'plain' || kind === 'village') {
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let i = 0; i < 3; i++) {
      const gx = px + 8 + tileHash(x, y, i + 1) * (s - 18);
      const gy = py + 10 + tileHash(x, y, i + 5) * (s - 20);
      ctx.fillRect(gx, gy, 4, 2);
    }
  }
  if (kind === 'forest') {
    for (const [ox, oy, sc] of [[12, 22, 1], [26, 30, 0.75], [36, 18, 0.85]]) {
      const bx = px + ox, by = py + oy;
      ctx.fillStyle = '#6d4a2b';
      ctx.fillRect(bx - 2 * sc, by, 4 * sc, 6 * sc);
      ctx.fillStyle = '#1e4426';
      for (let layer = 0; layer < 3; layer++) {
        const wHalf = (9 - layer * 2.4) * sc;
        const topY = by - layer * 7 * sc;
        ctx.beginPath();
        ctx.moveTo(bx - wHalf, topY);
        ctx.lineTo(bx + wHalf, topY);
        ctx.lineTo(bx, topY - 9 * sc);
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  if (kind === 'highland') {
    ctx.fillStyle = '#c2a878';
    ctx.beginPath();
    ctx.moveTo(px + 8, py + 44);
    ctx.lineTo(px + 24, py + 16);
    ctx.lineTo(px + 36, py + 34);
    ctx.lineTo(px + 46, py + 44);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#e8dcc0';
    ctx.beginPath();
    ctx.moveTo(px + 24, py + 16);
    ctx.lineTo(px + 29, py + 24);
    ctx.lineTo(px + 19, py + 24);
    ctx.closePath();
    ctx.fill();
  }
  if (kind === 'water') {
    ctx.strokeStyle = 'rgba(190,230,255,0.55)';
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
  }
  if (kind === 'bridge') {
    ctx.fillStyle = '#75552f';
    for (let i = 0; i < 5; i++) ctx.fillRect(px, py + 4 + i * 10, s, 3);
    ctx.fillStyle = '#5d4226';
    ctx.fillRect(px + 2, py, 5, s);
    ctx.fillRect(px + s - 7, py, 5, s);
  }
  if (kind === 'village') {
    ctx.fillStyle = '#e5d9bd';
    ctx.fillRect(px + 14, py + 26, 26, 20);
    ctx.fillStyle = '#9a4a32';
    ctx.beginPath();
    ctx.moveTo(px + 10, py + 27);
    ctx.lineTo(px + 27, py + 10);
    ctx.lineTo(px + 44, py + 27);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5d4226';
    ctx.fillRect(px + 23, py + 34, 8, 12);
    ctx.fillStyle = '#ffe9a8';
    ctx.fillRect(px + 17, py + 31, 5, 5);
    ctx.fillRect(px + 33, py + 31, 5, 5);
    void h;
  }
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
  } else if (cls === 'pyromancer' || cls === 'hexer' || cls === 'healer') {
    ctx.strokeStyle = '#5d4226';
    ctx.beginPath(); ctx.moveTo(cx + 11 * dir, cy + 14); ctx.lineTo(cx + 13 * dir, cy - 16); ctx.stroke();
    const glow = cls === 'healer' ? '#ffe9a8' : cls === 'hexer' ? '#c9a8ff' : '#ffb13d';
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx + 13 * dir, cy - 19, cls === 'healer' ? 5 : 6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.arc(cx + 11 * dir, cy - 21, 2, 0, Math.PI * 2); ctx.fill();
  } else if (cls === 'rider') {
    ctx.beginPath(); ctx.moveTo(cx + 6 * dir, cy + 8); ctx.lineTo(cx + 26 * dir, cy - 14); ctx.stroke();
    ctx.fillStyle = '#cfd8e6';
    ctx.beginPath(); ctx.moveTo(cx + 26 * dir, cy - 14); ctx.lineTo(cx + 20 * dir, cy - 10); ctx.lineTo(cx + 25 * dir, cy - 7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = P.gold;
    ctx.beginPath(); ctx.moveTo(cx + 10 * dir, cy - 8); ctx.lineTo(cx + 2 * dir, cy - 4); ctx.lineTo(cx + 10 * dir, cy); ctx.closePath(); ctx.fill();
  } else if (cls === 'crossbow') {
    ctx.strokeStyle = '#5d4226'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx + 4 * dir, cy + 2); ctx.lineTo(cx + 16 * dir, cy - 4); ctx.stroke();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx + 16 * dir, cy - 14); ctx.lineTo(cx + 16 * dir, cy + 6); ctx.stroke();
  } else if (cls === 'brute') {
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(cx + 10 * dir, cy + 10); ctx.lineTo(cx + 20 * dir, cy - 14); ctx.stroke();
    ctx.fillStyle = '#8b93a3';
    ctx.beginPath(); ctx.arc(cx + 22 * dir, cy - 17, 8, 0, Math.PI * 2); ctx.fill();
  } else { // raider cleaver
    ctx.beginPath(); ctx.moveTo(cx + 8 * dir, cy + 6); ctx.lineTo(cx + 17 * dir, cy - 8); ctx.stroke();
    ctx.fillStyle = '#cfd8e6';
    ctx.beginPath(); ctx.moveTo(cx + 17 * dir, cy - 8); ctx.lineTo(cx + 27 * dir, cy - 13); ctx.lineTo(cx + 23 * dir, cy - 2); ctx.closePath(); ctx.fill();
  }
  void s;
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
      const k = Math.sin((ls.age / 0.28) * Math.PI) * 7;
      cx += dx * k;
    }
  }
  const dim = unit.acted && state.phase === 'player' && unit.side === 'player';
  const scale = unit.cls === 'brute' ? 1.22 : 1;
  ctx.save();
  if (dim) ctx.globalAlpha = 0.55;
  // ground ring in the army's colour
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 20 * scale, 17 * scale, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = unit.side === 'player' ? P.player : P.enemy;
  ctx.lineWidth = state.selectedId === unit.id ? 4 : 2.5;
  ctx.beginPath(); ctx.ellipse(cx, cy + 20 * scale, 16 * scale, 6, 0, 0, Math.PI * 2); ctx.stroke();
  const bob = Math.sin(t * 2 + unit.id * 1.7) * 1.2;
  const baseY = cy + 18 * scale + bob;
  if (unit.cls === 'rider') {
    // horse: body, neck and head, rider above
    ctx.fillStyle = '#7a5a3c';
    ctx.beginPath(); ctx.ellipse(cx, baseY - 8, 19, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx + 17, baseY - 16, 7, 5, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a3c'; ctx.lineWidth = 3.5;
    for (const lx of [-12, -6, 8, 14]) { ctx.beginPath(); ctx.moveTo(cx + lx, baseY - 3); ctx.lineTo(cx + lx, baseY + 4); ctx.stroke(); }
    ctx.fillStyle = unit.cloak;
    ctx.beginPath();
    ctx.moveTo(cx - 6, baseY - 10); ctx.lineTo(cx + 5, baseY - 10); ctx.lineTo(cx + 3, baseY - 30); ctx.lineTo(cx - 4, baseY - 30);
    ctx.closePath(); ctx.fill();
  } else {
    // cloak: a tapered robe from shoulders to boots
    ctx.fillStyle = unit.cloak;
    ctx.beginPath();
    ctx.moveTo(cx - 11 * scale, baseY);
    ctx.lineTo(cx - 7 * scale, baseY - 26 * scale);
    ctx.lineTo(cx + 7 * scale, baseY - 26 * scale);
    ctx.lineTo(cx + 11 * scale, baseY);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = unit.trim;
    ctx.fillRect(cx - 7 * scale, baseY - 26 * scale, 14 * scale, 3.5 * scale);
    ctx.fillRect(cx - 1.5 * scale, baseY - 22 * scale, 3 * scale, 18 * scale);
  }
  // head and hood
  ctx.fillStyle = '#eabd94';
  ctx.beginPath(); ctx.arc(cx, baseY - (unit.cls === 'rider' ? 34 : 30) * scale, 6.5 * scale, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = unit.cloak;
  ctx.beginPath(); ctx.arc(cx, baseY - (unit.cls === 'rider' ? 35 : 31) * scale, 6.5 * scale, Math.PI, Math.PI * 2); ctx.fill();
  if (unit.cls === 'brute') {
    ctx.fillStyle = '#eabd94';
    ctx.beginPath(); ctx.arc(cx, baseY - 24, 4.5, 0, Math.PI * 2); ctx.fill();
  }
  drawWeapon(ctx, unit.cls, cx, baseY - 12 * scale, scale, unit.side);
  if (unit.burn > 0) {
    ctx.fillStyle = '#ff9a3d';
    for (let i = 0; i < 3; i++) {
      const fx = cx - 8 + i * 8 + Math.sin(t * 9 + i * 2.4) * 2;
      const fy = baseY - 34 * scale - Math.abs(Math.sin(t * 7 + i)) * 5;
      ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (unit.hp < unit.maxHp) {
    hpBar(ctx, cx - 17, cy - 38 * scale, 34, 5, unit.hp / unit.maxHp, unit.side === 'player' ? '#7ee08a' : '#ff8a7a');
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

function drawBoard(ctx, state, t) {
  const s = BOARD.tile;
  for (let y = 0; y < BOARD.rows; y++) {
    for (let x = 0; x < BOARD.cols; x++) drawTile(ctx, x, y, terrainAt(x, y), t);
  }
  // movement range of the selected unit
  if (state.reach) {
    for (const k of state.reach.keys()) {
      const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(87,183,255,0.30)';
      ctx.fillRect(tilePx(x) + 2, tilePy(y) + 2, s - 4, s - 4);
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
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    const from = state.pathPreviewFrom;
    ctx.moveTo(tilePx(from.x) + s / 2, tilePy(from.y) + s / 2);
    for (const p of state.pathPreview) ctx.lineTo(tilePx(p.x) + s / 2, tilePy(p.y) + s / 2);
    ctx.stroke();
    ctx.setLineDash([]);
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

function drawUnitCard(ctx, state, x, y, w) {
  const focusId = state.forecast?.target?.id ?? state.selectedId ?? state.hoverUnitId ?? state.cursorUnitId;
  const u = focusId != null ? unitById(state, focusId) : null;
  txt(ctx, 'UNIT', x, y, 12, P.gold, '800');
  if (!u || u.dead) {
    txt(ctx, 'No unit here.', x, y + 26, 15, P.text, '600');
    txt(ctx, 'Click a soldier to see', x, y + 52, 13, P.muted, '500');
    txt(ctx, 'their weapon and ground.', x, y + 72, 13, P.muted, '500');
    drawTerrainInfo(ctx, state, x, y + 104);
    return y + 104;
  }
  const color = u.side === 'player' ? P.player : P.enemy;
  txt(ctx, u.name, x, y + 28, 23, color, '800');
  txt(ctx, `${u.classLabel} · ${u.side === 'player' ? 'Your warband' : 'Ashen Covenant'}`, x, y + 50, 13, P.muted, '600');
  hpBar(ctx, x, y + 60, w - 16, 10, u.hp / u.maxHp, u.side === 'player' ? '#7ee08a' : '#ff8a7a');
  txt(ctx, `HP ${u.hp}/${u.maxHp}`, x + w - 16, y + 60, 12, P.text, '800', 'right');
  let yy = y + 94;
  statLine(ctx, 'Weapon', `${u.weapon.name} ${u.weapon.mt > 0 ? `Mt ${u.weapon.mt}` : '(mending)'}`, x, yy);
  yy += 22; statLine(ctx, 'Attack / Def', `${u.atk} / ${u.def}`, x, yy);
  yy += 22; statLine(ctx, 'Skill', u.skl, x, yy);
  yy += 22; statLine(ctx, 'Move', u.mov, x, yy);
  yy += 22; statLine(ctx, 'Range', u.weapon.min === u.weapon.max ? u.weapon.min : `${u.weapon.min}–${u.weapon.max}`, x, yy);
  if (u.burn > 0) { yy += 22; statLine(ctx, 'Burning', `${u.burn} turn${u.burn > 1 ? 's' : ''} (−2/turn)`, x, yy, '#ff9a3d'); }
  if (u.acted && u.side === 'player' && state.phase === 'player') { yy += 22; txt(ctx, 'Has acted this turn', x, yy, 13, P.muted, '600'); }
  drawTerrainInfo(ctx, state, x, yy + 26, u.x, u.y);
  return yy + 26;
}

function drawTerrainInfo(ctx, state, x, y, tx = state.cursor.x, ty = state.cursor.y) {
  const kind = terrainAt(tx, ty);
  if (!kind) return;
  const ter = TERRAIN[kind];
  txt(ctx, 'GROUND', x, y, 12, P.gold, '800');
  txt(ctx, ter.name, x, y + 24, 18, P.text, '700');
  let yy = y + 48;
  const rows = [];
  rows.push(['Move cost', Number.isFinite(ter.cost) ? ter.cost : '— impassable']);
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
      txt(ctx, u.name, x, yy, 12.5, P.text, '700');
      hpBar(ctx, x + 78, yy - 9, 62, 7, u.hp / u.maxHp, side === 'player' ? '#7ee08a' : '#ff8a7a');
      txt(ctx, `${u.hp}`, x + 144, yy, 12, P.muted, '700');
      ctx.globalAlpha = 1;
    }
    yy += 14;
  }
  return yy;
}

function drawForecast(ctx, state, x, y, w) {
  const f = state.forecast;
  txt(ctx, 'COMBAT FORECAST', x, y, 12, P.gold, '800');
  if (!f) {
    txt(ctx, 'Objective', x, y + 30, 17, P.text, '700');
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
    ];
    lines.forEach((line, i) => txt(ctx, line, x, y + 56 + i * 19, 13.5, P.muted, '500'));
    return y + 56 + lines.length * 19;
  }
  const colA = x + 8, colB = x + 116, colC = x + w - 16;
  let yy = y + 30;
  txt(ctx, f.attacker.name, colA, yy, 18, P.player, '800');
  txt(ctx, f.target.name, colB + 34, yy, 18, P.enemy, '800');
  yy += 24;
  const row = (label, va, vd) => {
    txt(ctx, label, colA, yy, 13, P.muted, '700');
    txt(ctx, String(va), colB, yy, 16, P.text, '800', 'center');
    txt(ctx, vd == null ? '—' : String(vd), colC, yy, 16, P.text, '800', 'right');
    yy += 23;
  };
  row('HP', f.attacker.hp, f.target.hp);
  row('Weapon', f.attacker.weapon, f.target.weapon.name);
  row('Damage', f.attacker.dmg, f.defenderRow ? f.defenderRow.dmg : '—');
  row('Hit %', f.attacker.hit, f.defenderRow ? f.defenderRow.hit : '—');
  row('Crit %', f.attacker.crit, f.defenderRow ? f.defenderRow.crit : '—');
  if (f.attacker.avoidNote) txt(ctx, `Target: ${f.attacker.avoidNote}`, x, yy + 2, 12, P.heal, '600');
  if (f.defenderRow?.avoidNote) txt(ctx, `Attacker: ${f.defenderRow.avoidNote}`, x, yy + 22, 12, P.heal, '600');
  yy += 30;
  if (!f.defenderRow) txt(ctx, `${f.target.name} cannot strike back.`, x, yy, 13.5, P.gold, '700');
  if (f.attacker.weapon.burn) txt(ctx, 'Hit: target burns 2/turn (2 turns).', x, yy + 20, 13, '#ff9a3d', '700');
  if (f.attackerUnit.weapon.heal) txt(ctx, `Mend ${f.attackerUnit.weapon.heal} HP.`, x, yy + 20, 13, P.heal, '700');
  return yy + 30;
}

function drawTopBar(ctx, state) {
  const r = LAYOUT.topBar;
  panel(ctx, r);
  txt(ctx, 'EMBERFALL TACTICS', r.x + 22, r.y + 34, 24, P.parchment, '800', 'left', TITLE_FONT);
  txt(ctx, 'Hold Emberfall Ford', r.x + 22, r.y + 56, 13, P.muted, '600');
  const phaseText = state.phase === 'enemy' ? 'ENEMY PHASE' : state.phase === 'player' ? 'PLAYER PHASE' : state.phase === 'title' ? 'BEFORE THE BATTLE' : 'BATTLE OVER';
  const phaseColor = state.phase === 'enemy' ? P.enemy : state.phase === 'player' ? P.player : P.gold;
  txt(ctx, `Turn ${state.turn} · ${phaseText}`, VIEW.width / 2, r.y + 38, 26, phaseColor, '800', 'center');
  const mine = living(state, 'player').filter((u) => !u.acted).length;
  const sub = state.phase === 'player' ? `${mine} unit${mine === 1 ? '' : 's'} still to act — press E or the button to end turn`
    : state.phase === 'enemy' ? 'The Covenant is moving…' : 'Defeat the Ashen Covenant force';
  txt(ctx, sub, VIEW.width / 2, r.y + 60, 13.5, P.muted, '600', 'center');
  txt(ctx, `Warband ${living(state, 'player').length} · Covenant ${living(state, 'enemy').length}`, r.x + r.w - 22, r.y + 34, 15, P.text, '700', 'right');
  txt(ctx, '2 clicks: move, then strike', r.x + r.w - 22, r.y + 56, 12.5, P.muted, '600', 'right');
}

// ---------------------------------------------------------------- scene

/** Draw the whole logical 1280x720 view for the current state. */
export function drawScene(ctx, state, t) {
  ctx.fillStyle = P.backdrop;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawTopBar(ctx, state);
  drawBoard(ctx, state, t);

  const lp = LAYOUT.leftPanel;
  panel(ctx, lp);
  let ly = drawUnitCard(ctx, state, lp.x + 16, lp.y + 24, lp.w - 32);
  ly = Math.max(ly + 20, lp.y + 268);
  drawRoster(ctx, state, lp.x + 16, ly);

  const rp = LAYOUT.rightPanel;
  panel(ctx, rp);
  const fy = drawForecast(ctx, state, rp.x + 16, rp.y + 24, rp.w - 32);
  txt(ctx, 'BATTLE LOG', rp.x + 16, Math.max(fy + 16, rp.y + 330), 12, P.gold, '800');
  state.log.slice(0, 5).forEach((line, i) => {
    const words = line.split(' ');
    let chunk = '', row = 0;
    for (const w of words.concat('')) {
      if (`${chunk} ${w}`.trim().length > 34 && chunk) {
        txt(ctx, chunk, rp.x + 16, Math.max(fy + 16, rp.y + 330) + 22 + row * 16, 12.5, i === 0 ? P.text : P.muted, i === 0 ? '700' : '500');
        row += 1;
        chunk = w;
      } else chunk = `${chunk} ${w}`.trim();
    }
  });

  // bottom hint bar + End Turn button
  const bb = LAYOUT.bottomBar;
  ctx.fillStyle = P.panel;
  ctx.fillRect(0, bb.y, VIEW.width, bb.h);
  ctx.strokeStyle = P.panelEdge;
  ctx.beginPath(); ctx.moveTo(0, bb.y); ctx.lineTo(VIEW.width, bb.y); ctx.stroke();
  txt(ctx, state.phase === 'player'
    ? 'Click a unit → highlighted tiles are its moves · click a red foe to forecast, Enter to strike · E end turn · Tab next unit · arrows + Enter work too'
    : 'The enemy is taking its turn…', 18, bb.y + 34, 13.5, P.muted, '600');
  const eb = LAYOUT.endTurnButton;
  const enabled = state.phase === 'player';
  ctx.beginPath();
  ctx.roundRect(eb.x, eb.y, eb.w, eb.h, 9);
  ctx.fillStyle = enabled ? '#24506e' : '#22303d';
  ctx.fill();
  ctx.strokeStyle = enabled ? P.player : P.panelEdge;
  ctx.lineWidth = 2;
  ctx.stroke();
  txt(ctx, enabled ? 'END TURN  (E)' : 'END TURN', eb.x + eb.w / 2, eb.y + 26, 16, enabled ? '#ffffff' : P.muted, '800', 'center');

  if (state.phase === 'title') drawTitle(ctx, state, t);
  if (state.phase === 'over') drawGameOver(ctx, state);
  if (state.banner && state.banner.age < 1.1) {
    const a = Math.max(0, 1 - state.banner.age / 1.1);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(10,16,22,0.72)';
    ctx.fillRect(0, VIEW.height / 2 - 52, VIEW.width, 84);
    txt(ctx, state.banner.text, VIEW.width / 2, VIEW.height / 2 + 8, 40, state.banner.color, '800', 'center', TITLE_FONT);
    ctx.globalAlpha = 1;
  }
  void CLASSES;
}

function drawTitle(ctx, state, t) {
  ctx.fillStyle = 'rgba(8,12,17,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  txt(ctx, 'EMBERFALL TACTICS', VIEW.width / 2, 250, 64, P.parchment, '800', 'center', TITLE_FONT);
  txt(ctx, 'Hold Emberfall Ford', VIEW.width / 2, 292, 22, P.gold, '700', 'center', TITLE_FONT);
  const box = { x: 390, y: 322, w: 500, h: 132 };
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 14);
  ctx.fillStyle = 'rgba(24,36,47,0.94)'; ctx.fill();
  ctx.strokeStyle = P.gold; ctx.lineWidth = 2; ctx.stroke();
  txt(ctx, 'The Ashen Covenant crosses the river at dawn.', VIEW.width / 2, box.y + 36, 16, P.text, '600', 'center');
  txt(ctx, 'Defeat every enemy soldier before your warband falls.', VIEW.width / 2, box.y + 62, 16, P.text, '600', 'center');
  txt(ctx, 'Bridges, forests and highlands will decide who holds the ford.', VIEW.width / 2, box.y + 88, 15, P.muted, '500', 'center');
  const pulse = 0.65 + Math.sin(t * 3) * 0.35;
  ctx.globalAlpha = pulse;
  txt(ctx, 'Click anywhere — or press Enter — to begin', VIEW.width / 2, box.y + 172, 19, P.gold, '800', 'center');
  ctx.globalAlpha = 1;
  void state;
}

function drawGameOver(ctx, state) {
  const win = state.result === 'win';
  ctx.fillStyle = win ? 'rgba(8,16,10,0.55)' : 'rgba(18,8,8,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const box = { x: 410, y: 220, w: 460, h: 230 };
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 16);
  ctx.fillStyle = 'rgba(24,36,47,0.96)'; ctx.fill();
  ctx.strokeStyle = win ? P.gold : P.danger; ctx.lineWidth = 3; ctx.stroke();
  txt(ctx, win ? 'VICTORY' : 'DEFEAT', VIEW.width / 2, box.y + 74, 52, win ? P.gold : P.danger, '800', 'center', TITLE_FONT);
  txt(ctx, win ? 'Emberfall Ford is held. The valley is safe.' : 'The ford has fallen to the Covenant.', VIEW.width / 2, box.y + 110, 17, P.text, '600', 'center');
  txt(ctx, `Finished in ${state.turn} turn${state.turn === 1 ? '' : 's'} · ${living(state, 'player').length} of your warband standing`, VIEW.width / 2, box.y + 140, 15, P.muted, '600', 'center');
  txt(ctx, 'Press R — or click — to play again', VIEW.width / 2, box.y + 188, 16, P.gold, '800', 'center');
}
