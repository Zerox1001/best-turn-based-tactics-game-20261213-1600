// The battlefield: terrain lookup, movement ranges by pathfinding, and the
// tiles a unit threatens once it stops somewhere in that range.
import { BOARD, TERRAIN, terrainAt } from './config.js';

export const keyOf = (x, y) => `${x},${y}`;
export const parseKey = (k) => k.split(',').map(Number);
export const inBoard = (x, y) => x >= 0 && y >= 0 && x < BOARD.cols && y < BOARD.rows;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

/** The living unit standing on a tile, or null. */
export function unitAt(state, x, y) {
  return state.units.find((u) => !u.dead && u.x === x && u.y === y) ?? null;
}

/**
 * Every tile `unit` can reach this turn: a map from tile key to { cost, prev },
 * the cheapest path found. Allies can be passed through but not stopped on;
 * enemies block a tile outright; a unit's own tile is always included.
 */
export function reachableTiles(state, unit) {
  const reached = new Map([[keyOf(unit.x, unit.y), { cost: 0, prev: null }]]);
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length > 0) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    const rec = reached.get(keyOf(cur.x, cur.y));
    if (!rec || rec.cost < cur.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBoard(nx, ny)) continue;
      const kind = terrainAt(nx, ny);
      const step = TERRAIN[kind].cost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const cost = cur.cost + step;
      if (cost > unit.mov) continue;
      const k = keyOf(nx, ny);
      if (reached.has(k) && reached.get(k).cost <= cost) continue;
      reached.set(k, { cost, prev: keyOf(cur.x, cur.y) });
      frontier.push({ x: nx, y: ny, cost });
    }
  }
  return reached;
}

/** The tile-by-tile path to (x, y) through a reachableTiles map, excluding the start tile. */
export function pathTo(reach, x, y) {
  const path = [];
  let k = keyOf(x, y);
  while (k) {
    const rec = reach.get(k);
    if (!rec) return [];
    if (rec.prev === null) break;
    const [px, py] = parseKey(k);
    path.unshift({ x: px, y: py });
    k = rec.prev;
  }
  return path;
}

/** Tiles `unit` could stop on (no ally standing there), from a reachableTiles map. */
export function stopTiles(state, unit, reach) {
  const stops = [];
  for (const k of reach.keys()) {
    const [x, y] = parseKey(k);
    const occupant = unitAt(state, x, y);
    if (occupant && occupant !== unit) continue;
    stops.push({ x, y });
  }
  return stops;
}

/**
 * Every tile `unit` threatens: within its weapon's range band of some tile it
 * could stop on. `kind` is 'attack' (enemy tiles) or 'heal' (ally tiles, for a healer).
 */
export function threatTiles(state, unit, reach, kind = 'attack') {
  const w = unit.weapon;
  const tiles = new Set();
  for (const s of stopTiles(state, unit, reach)) {
    for (let y = 0; y < BOARD.rows; y++) {
      for (let x = 0; x < BOARD.cols; x++) {
        const d = manhattan(s.x, s.y, x, y);
        if (d < w.min || d > w.max) continue;
        const occupant = unitAt(state, x, y);
        if (kind === 'attack' && occupant && occupant.side !== unit.side) tiles.add(keyOf(x, y));
        if (kind === 'heal' && occupant && occupant.side === unit.side && occupant !== unit) tiles.add(keyOf(x, y));
      }
    }
  }
  return tiles;
}

/** Terrain bonuses of the tile a unit stands on. */
export function terrainBonus(unit) {
  return TERRAIN[terrainAt(unit.x, unit.y)];
}

/** True when the unit's weapon can strike a target this many tiles away. */
export function weaponReaches(unit, distance) {
  return distance >= unit.weapon.min && distance <= unit.weapon.max;
}
