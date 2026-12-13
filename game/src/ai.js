// The Ashen Covenant's general: where each enemy walks, and who it chooses
// to strike once it gets there. Every decision is scored, never random.
import { reachableTiles, stopTiles, pathTo, manhattan, weaponReaches } from './terrain.js';
import { forecast, expectedDamage } from './combat.js';
import { living } from './units.js';

/** Score a striking position: expected damage dealt, minus the answer expected back, plus a bonus for a kill. */
function attackScore(state, attacker, defender) {
  const f = forecast(state, attacker, defender);
  const dealt = expectedDamage(f.attacker);
  const taken = f.defenderRow ? expectedDamage(f.defenderRow) : 0;
  const killBonus = f.attacker.dmg >= defender.hp && f.attacker.hit >= 60 ? 8 : 0;
  return dealt - taken * 0.7 + killBonus;
}

/**
 * Plan one enemy's turn: walk it to the reachable tile that leads to its best
 * attack. With no attack available it advances toward the nearest defender,
 * favouring ground that protects it. Returns { unit, path, target } where
 * target is the unit to strike after moving (or null to just advance).
 */
export function planEnemyTurn(state, unit) {
  const reach = reachableTiles(state, unit);
  const foes = living(state, 'player');
  let best = null;

  const consider = (tile, target) => {
    let score;
    if (target) {
      // Temporarily stand the unit on the tile so forecasts read its terrain.
      const ox = unit.x, oy = unit.y;
      unit.x = tile.x; unit.y = tile.y;
      score = attackScore(state, unit, target);
      unit.x = ox; unit.y = oy;
    } else {
      let nearest = Infinity;
      for (const foe of foes) nearest = Math.min(nearest, manhattan(tile.x, tile.y, foe.x, foe.y));
      score = -nearest;
    }
    if (!best || score > best.score) best = { tile, target, score };
  };

  for (const tile of stopTiles(state, unit, reach)) {
    let anyInRange = false;
    for (const foe of foes) {
      const d = manhattan(tile.x, tile.y, foe.x, foe.y);
      if (weaponReaches(unit, d)) {
        anyInRange = true;
        consider(tile, foe);
      }
    }
    if (!anyInRange) consider(tile, null);
  }

  if (!best) return { unit, path: [], target: null };
  return { unit, path: pathTo(reach, best.tile.x, best.tile.y), target: best.target };
}
