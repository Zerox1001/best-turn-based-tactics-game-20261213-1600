// The soldiers: turning roster rows into units, and the harm and mending
// every other system does to them.
import { CLASSES, ROSTER, TERRAIN, terrainAt } from './config.js';

/** Build the two armies from the roster, each unit knowing its class and weapon. */
export function makeArmies() {
  return ROSTER.map((def, i) => {
    const cls = CLASSES[def.cls];
    return {
      id: i,
      name: def.name,
      cls: def.cls,
      classLabel: cls.label,
      side: def.side,
      x: def.x, y: def.y,
      px: def.x, py: def.y, // display position in tile coords (floats while walking)
      hp: def.hp, maxHp: def.hp,
      atk: def.atk, def: def.def, skl: def.skl,
      mov: cls.mov,
      weapon: cls.weapon,
      cloak: cls.cloak, trim: cls.trim,
      acted: false,
      dead: false,
      burn: 0,
    };
  });
}

export const unitById = (state, id) => state.units.find((u) => u.id === id) ?? null;
export const living = (state, side) => state.units.filter((u) => !u.dead && u.side === side);

/** A floating label over a tile — damage, a miss, a mending — that fades as it rises. */
export function addFloater(state, x, y, text, color) {
  state.floaters.push({ x, y, text, color, age: 0, life: 1.15 });
}

/** Push a line into the battle log shown under the board. */
export function logLine(state, text) {
  state.log.unshift(text);
  if (state.log.length > 5) state.log.pop();
}

/** Deal damage to a unit (never below 0 hp); a unit at 0 hp falls. Returns true if it fell. */
export function damageUnit(state, target, amount, label) {
  if (target.dead || amount <= 0) return false;
  target.hp = Math.max(0, target.hp - amount);
  addFloater(state, target.px, target.py, label ?? `-${amount}`, amount >= 15 ? '#ffb13d' : '#ffffff');
  if (target.hp === 0) {
    target.dead = true;
    addFloater(state, target.px, target.py, 'FALLEN', target.side === 'player' ? '#ff6b5e' : '#57b7ff');
    logLine(state, `${target.name} has fallen.`);
    return true;
  }
  return false;
}

/** Mend a unit by an amount, capped at its maximum; returns the amount actually restored. */
export function healUnit(state, target, amount) {
  if (target.dead) return 0;
  const before = target.hp;
  target.hp = Math.min(target.maxHp, target.hp + amount);
  const healed = target.hp - before;
  if (healed > 0) addFloater(state, target.px, target.py, `+${healed}`, '#7ee08a');
  return healed;
}

/** Ember burns settle at the start of a side's phase: 2 damage per turn of burn left. */
export function tickBurns(state, side) {
  for (const u of living(state, side)) {
    if (u.burn > 0) {
      u.burn -= 1;
      damageUnit(state, u, 2, 'burn -2');
    }
  }
}

/** A unit standing in a village is tended back to health at its phase's start. */
export function villageMending(state, side) {
  for (const u of living(state, side)) {
    if (terrainAt(u.x, u.y) === 'village') {
      const healed = healUnit(state, u, TERRAIN.village.heal);
      if (healed > 0) logLine(state, `${u.name} rests in the village (+${healed}).`);
    }
  }
}

/** Ready a side's units for a new phase. */
export function readyUnits(state, side) {
  for (const u of state.units) if (u.side === side && !u.dead) u.acted = false;
}
