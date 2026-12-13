// Fighting: forecasting a clash before it happens, then rolling its hits,
// criticals, counters and burns for real.
import { terrainBonus, weaponReaches, manhattan } from './terrain.js';
import { damageUnit, healUnit, logLine, addFloater } from './units.js';

const clamp100 = (v) => Math.max(0, Math.min(100, v));

/** One side of a forecast: damage per hit, hit chance and crit chance against the other unit. */
function strikeRow(attacker, defender) {
  const aTer = terrainBonus(attacker);
  const dTer = terrainBonus(defender);
  return {
    name: attacker.name,
    weapon: attacker.weapon.name,
    dmg: Math.max(0, attacker.atk + attacker.weapon.mt + aTer.atk - (defender.def + dTer.def)),
    hit: clamp100(attacker.weapon.hit + attacker.skl * 2 - (defender.skl * 2 + dTer.avoid)),
    crit: clamp100(attacker.weapon.crit + Math.max(0, attacker.skl - 3)),
    hp: attacker.hp,
    maxHp: attacker.maxHp,
    avoidNote: dTer.avoid > 0 ? `+${dTer.avoid} avoid (${dTer.name})` : '',
  };
}

/**
 * Forecast attacker vs defender on their current tiles: both striking rows,
 * the defender's only when its weapon reaches back. This is what the player
 * confirms in the forecast panel.
 */
export function forecast(state, attacker, defender) {
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  const a = strikeRow(attacker, defender);
  const canCounter = !defender.dead && defender.weapon.mt > 0 && weaponReaches(defender, dist);
  const d = canCounter ? strikeRow(defender, attacker) : null;
  return { attacker: a, defenderRow: d, dist, target: defender, attackerUnit: attacker };
}

/** Rough expected damage of a forecast row, for the enemy general to think with. */
export function expectedDamage(row) {
  return row.dmg * (row.hit / 100) * (1 + 2 * (row.crit / 100));
}

/** One blow: hit roll, crit roll, damage, and the words that explain a miss. */
function strike(state, rng, attacker, defender) {
  const row = strikeRow(attacker, defender);
  state.lastStrike = { id: attacker.id, targetId: defender.id, age: 0 };
  if (!rng.chance(row.hit)) {
    addFloater(state, defender.px, defender.py, 'MISS', '#bcd2e8');
    const dTer = terrainBonus(defender);
    logLine(state, `${attacker.name}'s ${attacker.weapon.name} misses ${defender.name}${dTer.avoid > 0 ? ` — ${dTer.name.toLowerCase()} cover` : ''} (${row.hit}% to hit).`);
    return false;
  }
  const crit = rng.chance(row.crit);
  const amount = crit ? row.dmg * 3 : row.dmg;
  if (crit) addFloater(state, defender.px, defender.py, `CRIT ${amount}`, '#ffb13d');
  const fell = damageUnit(state, defender, amount, crit ? undefined : `-${amount}`);
  logLine(state, `${attacker.name} hits ${defender.name} with ${attacker.weapon.name} for ${amount}${crit ? ' — critical!' : ''}.`);
  if (!fell && amount > 0 && attacker.weapon.burn) {
    defender.burn = Math.max(defender.burn, 2);
    addFloater(state, defender.px, defender.py, 'set alight!', '#ff9a3d');
    logLine(state, `${defender.name} catches fire (2 damage a turn).`);
  }
  return !defender.dead;
}

/** A full exchange: the attacker strikes, then the defender answers if it still can. */
export function resolveCombat(state, rng, attacker, defender) {
  const alive = strike(state, rng, attacker, defender);
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  if (alive && defender.weapon.mt > 0 && weaponReaches(defender, dist)) {
    strike(state, rng, defender, attacker);
  }
}

/** A healer's staff at work: no roll, just mending, capped at the target's maximum. */
export function resolveHeal(state, healer, target) {
  state.lastStrike = { id: healer.id, targetId: target.id, age: 0, heal: true };
  const healed = healUnit(state, target, healer.weapon.heal);
  logLine(state, `${healer.name} mends ${target.name} (+${healed}).`);
  return healed;
}
