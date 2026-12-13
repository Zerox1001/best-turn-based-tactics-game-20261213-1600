// Emberfall Tactics — boot, the battle's state machine, and the frame loop.
//
//     title ──► player phase ──► enemy phase ──► player phase ──► … ──► over
//                    │   select a unit, walk it along its highlighted tiles,
//                    │   then strike or mend the foe in range (forecast first)
//
// ?seed=N fixes the combat dice. ?shot=cover|map|enemy|victory (with &seed=N)
// stages that scene for a screenshot instead of running the loop.

import { BOARD, PALETTE as P, VIEW } from './config.js';
import { makeRng } from './rng.js';
import { reachableTiles, pathTo, unitAt, manhattan, weaponReaches, keyOf } from './terrain.js';
import { forecast, resolveCombat, resolveHeal } from './combat.js';
import { planEnemyTurn } from './ai.js';
import { makeArmies, unitById, living, logLine, tickBurns, villageMending, readyUnits } from './units.js';
import { drawScene } from './render.js';
import { attachInput, logicalToTile, inRect } from './input.js';
import { LAYOUT } from './config.js';
import { stageShot } from './shots.js';

const WALK_SPEED = 5.5; // tiles per second while a unit is walking its path

export function createGame(canvas, seed = 7) {
  const ctx = canvas.getContext('2d');
  const statusEl = document.getElementById('status');
  let rng = makeRng(seed);
  let view = { scale: 1, ox: 0, oy: 0 };
  let lastAria = '';

  const state = {
    units: [], turn: 1, phase: 'title', result: null,
    selectedId: null, mode: 'none', reach: null, targetSet: null,
    forecast: null, pathPreview: null, pathPreviewFrom: null,
    cursor: { x: 6, y: 2 }, hoverUnitId: null, cursorUnitId: null,
    floaters: [], log: [], banner: null, lastStrike: null,
    walk: null, enemyQueue: [], enemyPause: 0, enemyPreview: null, frozen: false,
    showDanger: false, dangerSet: null, cursorLogical: null,
  };

  function reset(newSeed) {
    if (newSeed != null) rng = makeRng(newSeed);
    state.units = makeArmies();
    state.turn = 1;
    state.phase = 'title';
    state.result = null;
    clearSelection();
    state.cursor = { x: 6, y: 2 };
    state.hoverUnitId = null;
    state.cursorUnitId = null;
    state.floaters = [];
    state.log = [];
    state.banner = null;
    state.lastStrike = null;
    state.walk = null;
    state.enemyQueue = [];
    state.enemyPause = 0;
    state.enemyPreview = null;
    state.frozen = false;
    state.showDanger = false;
    state.dangerSet = null;
    state.cursorLogical = null;
    logLine(state, 'Dawn at Emberfall Ford. The Covenant is crossing.');
    logLine(state, 'Hold the river line. Defeat every enemy soldier.');
  }

  function clearSelection() {
    state.selectedId = null;
    state.mode = 'none';
    state.reach = null;
    state.targetSet = null;
    state.forecast = null;
    state.pathPreview = null;
    state.pathPreviewFrom = null;
  }

  function banner(text, color) {
    state.banner = { text, color, age: 0 };
  }

  function checkEnd() {
    if (state.phase === 'over') return true;
    if (living(state, 'enemy').length === 0) {
      state.phase = 'over'; state.result = 'win'; clearSelection();
      logLine(state, 'Victory! Emberfall Ford is held.');
      return true;
    }
    if (living(state, 'player').length === 0) {
      state.phase = 'over'; state.result = 'lose'; clearSelection();
      logLine(state, 'The warband has fallen. The ford is lost.');
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------- player turns

  function selectUnit(unit) {
    state.selectedId = unit.id;
    state.mode = 'moving';
    state.forecast = null;
    state.reach = reachableTiles(state, unit);
    state.targetSet = null;
    state.cursor = { x: unit.x, y: unit.y };
    updatePreview();
  }

  /** Tiles the unit can strike (or mend) from where it stands right now. */
  function targetsFrom(unit) {
    const kind = unit.weapon.heal > 0 ? 'heal' : 'attack';
    const set = new Set();
    for (const other of state.units) {
      if (other.dead || other === unit) continue;
      if (kind === 'attack' && other.side === unit.side) continue;
      if (kind === 'heal' && other.side !== unit.side) continue;
      if (weaponReaches(unit, manhattan(unit.x, unit.y, other.x, other.y))) set.add(keyOf(other.x, other.y));
    }
    return set;
  }

  function finishUnit(unit) {
    unit.acted = true;
    clearSelection();
  }

  function enterTargeting(unit) {
    state.dangerSet = null;
    state.reach = null;
    state.pathPreview = null;
    state.targetSet = targetsFrom(unit);
    state.mode = 'targeting';
    if (state.targetSet.size === 0) {
      logLine(state, unit.weapon.heal > 0
        ? `${unit.name} finds no ally to mend.`
        : `${unit.name} moves into position.`);
      finishUnit(unit);
    }
  }

  function moveSelectedTo(x, y) {
    const unit = unitById(state, state.selectedId);
    const path = pathTo(state.reach, x, y);
    state.mode = 'none';
    startWalk(unit, path, () => {
      unit.x = x; unit.y = y; unit.px = x; unit.py = y;
      enterTargeting(unit);
    });
  }

  function executeForecast() {
    const f = state.forecast;
    if (!f) return;
    const attacker = f.attackerUnit;
    state.dangerSet = null;
    resolveCombat(state, rng, attacker, f.target);
    finishUnit(attacker);
    checkEnd();
  }

  function clickTile(x, y) {
    if (state.walk) return;
    const occupant = unitAt(state, x, y);
    if (state.mode === 'targeting') {
      const unit = unitById(state, state.selectedId);
      if (state.forecast && occupant === state.forecast.target) { executeForecast(); return; }
      if (occupant && state.targetSet?.has(keyOf(x, y))) {
        if (unit.weapon.heal > 0) {
          resolveHeal(state, unit, occupant);
          finishUnit(unit);
          checkEnd();
        } else {
          state.forecast = forecast(state, unit, occupant);
          state.cursor = { x, y };
        }
      } else if (occupant === unit) {
        if (state.forecast) state.forecast = null;
        else { logLine(state, `${unit.name} waits.`); finishUnit(unit); }
      }
      return;
    }
    if (state.mode === 'moving') {
      const selected = unitById(state, state.selectedId);
      if (occupant && occupant.side === 'player' && !occupant.acted && occupant !== selected) {
        selectUnit(occupant);
        return;
      }
      if (state.reach?.has(keyOf(x, y)) && (!occupant || occupant === selected)) {
        moveSelectedTo(x, y);
        return;
      }
      clearSelection();
      return;
    }
    // no selection: inspect a unit, or ready one to act
    if (occupant) {
      state.cursor = { x, y };
      if (occupant.side === 'player' && !occupant.acted) selectUnit(occupant);
      else { state.selectedId = occupant.id; state.cursorUnitId = occupant.id; state.hoverUnitId = occupant.id; }
    }
  }

  // ------------------------------------------------------------- enemy turns

  function startWalk(unit, path, done) {
    if (!path.length) { done(); return; }
    state.walk = { unit, path, index: 0, t: 0, fromX: unit.px, fromY: unit.py, done };
  }

  function beginEnemyPhase() {
    clearSelection();
    state.phase = 'enemy';
    banner('ENEMY PHASE', P.enemy);
    tickBurns(state, 'enemy');
    villageMending(state, 'enemy');
    if (checkEnd()) return;
    state.enemyQueue = living(state, 'enemy').map((u) => u.id);
    state.enemyPause = 0.55;
    logLine(state, 'The Ashen Covenant advances.');
  }

  function nextEnemy() {
    while (state.enemyQueue.length) {
      const unit = unitById(state, state.enemyQueue.shift());
      if (!unit || unit.dead) continue;
      state.cursor = { x: unit.x, y: unit.y };
      const plan = planEnemyTurn(state, unit);
      const afterWalk = () => {
        const dest = plan.path[plan.path.length - 1];
        if (dest) { unit.x = dest.x; unit.y = dest.y; }
        unit.px = unit.x; unit.py = unit.y;
        if (plan.target && !plan.target.dead
          && weaponReaches(unit, manhattan(unit.x, unit.y, plan.target.x, plan.target.y))) {
          resolveCombat(state, rng, unit, plan.target);
        }
        unit.acted = true;
        state.enemyPause = 0.5;
        checkEnd();
      };
      if (plan.path.length) startWalk(unit, plan.path, afterWalk);
      else afterWalk();
      return;
    }
    startPlayerPhase();
  }

  function startPlayerPhase() {
    state.turn += 1;
    state.phase = 'player';
    state.dangerSet = null;
    tickBurns(state, 'player');
    villageMending(state, 'player');
    readyUnits(state, 'player');
    if (checkEnd()) return;
    banner(`PLAYER PHASE — TURN ${state.turn}`, P.player);
    logLine(state, `Turn ${state.turn}. Your move.`);
  }

  // ------------------------------------------------------------- input verbs

  const game = {
    state,
    viewTransform: () => view,

    setPointer(lx, ly) {
      state.cursorLogical = { x: lx, y: ly };
    },

    toggleDanger() {
      if (state.phase !== 'player') return;
      state.showDanger = !state.showDanger;
      state.dangerSet = null;
      logLine(state, state.showDanger
        ? 'Danger shown: red tiles are where the Covenant can strike.'
        : 'Danger hidden.');
    },

    setHover(tile) {
      if (tile) state.cursor = tile;
      const occ = tile ? unitAt(state, tile.x, tile.y) : null;
      state.hoverUnitId = occ?.id ?? null;
      state.cursorUnitId = occ?.id ?? null;
      updatePreview();
    },

    clickLogical(lx, ly) {
      if (state.phase === 'title') { game.startBattle(); return; }
      if (state.phase === 'over') { game.restart(); return; }
      if (state.phase === 'player' && inRect(lx, ly, LAYOUT.endTurnButton)) { game.endTurn(); return; }
      const tile = logicalToTile(lx, ly);
      if (tile) clickTile(tile.x, tile.y);
    },

    moveCursor(dx, dy) {
      state.cursor = {
        x: Math.max(0, Math.min(BOARD.cols - 1, state.cursor.x + dx)),
        y: Math.max(0, Math.min(BOARD.rows - 1, state.cursor.y + dy)),
      };
      game.setHover(state.cursor);
    },

    confirmKey() {
      if (state.phase === 'title') { game.startBattle(); return; }
      if (state.phase === 'over') { game.restart(); return; }
      if (state.phase !== 'player' || state.walk) return;
      if (state.forecast) { executeForecast(); return; }
      clickTile(state.cursor.x, state.cursor.y);
    },

    cancel() {
      if (state.phase !== 'player' || state.walk) return;
      if (state.mode === 'targeting') {
        const unit = unitById(state, state.selectedId);
        if (state.forecast) state.forecast = null;
        else if (unit) { logLine(state, `${unit.name} waits.`); finishUnit(unit); }
      } else if (state.mode === 'moving') {
        clearSelection();
      }
    },

    cycleUnit() {
      if (state.phase !== 'player' || state.walk) return;
      const ready = living(state, 'player').filter((u) => !u.acted);
      if (!ready.length) return;
      const current = ready.findIndex((u) => u.id === state.selectedId);
      selectUnit(ready[(current + 1) % ready.length]);
    },

    endTurn() {
      if (state.phase !== 'player' || state.walk) return;
      beginEnemyPhase();
    },

    startBattle() {
      state.phase = 'player';
      banner('PLAYER PHASE — TURN 1', P.player);
      logLine(state, 'Cross the bridges and break their line. Your move.');
    },

    restart() {
      reset();
      state.phase = 'player';
      banner('PLAYER PHASE — TURN 1', P.player);
      logLine(state, 'A fresh dawn at the ford. Your move.');
    },

    // Hooks the screenshot scenes stage with (and tests could drive).
    reset,
    placeInstant(unit, x, y) { unit.x = x; unit.y = y; unit.px = x; unit.py = y; },
    debugSelect(unit) {
      state.selectedId = unit.id;
      state.mode = 'moving';
      state.reach = reachableTiles(state, unit);
      state.targetSet = null;
    },
    debugArrive(unit) {
      state.selectedId = unit.id;
      state.mode = 'targeting';
      state.targetSet = targetsFrom(unit);
      updatePreview();
    },
    debugForecast(attacker, defender) {
      state.forecast = forecast(state, attacker, defender);
    },
    setEnemyPreview(unit) {
      const reach = reachableTiles(state, unit);
      const threat = new Set();
      for (const foe of living(state, 'player')) {
        // tiles from which the foe can be struck: reuse the targeting test per stop tile
        for (const k of reach.keys()) {
          const [tx, ty] = k.split(',').map(Number);
          const d = Math.abs(tx - foe.x) + Math.abs(ty - foe.y);
          if (weaponReaches(unit, d)) { threat.add(keyOf(foe.x, foe.y)); break; }
        }
      }
      state.enemyPreview = { reach, threat };
    },

    // ------------------------------------------------------------- frame loop
    update(dt) {
      for (const f of state.floaters) f.age += dt;
      state.floaters = state.floaters.filter((f) => f.age < f.life);
      if (state.lastStrike) state.lastStrike.age += dt;
      if (state.banner) state.banner.age += dt;

      if (state.walk) {
        const w = state.walk;
        const dest = w.path[w.index];
        const dx = dest.x - w.fromX, dy = dest.y - w.fromY;
        const segLen = Math.max(0.001, Math.hypot(dx, dy));
        w.t += (dt * WALK_SPEED) / segLen;
        const k = Math.min(1, w.t);
        w.unit.px = w.fromX + dx * k;
        w.unit.py = w.fromY + dy * k;
        if (k >= 1) {
          w.unit.x = dest.x; w.unit.y = dest.y;
          w.index += 1;
          if (w.index >= w.path.length) {
            const done = w.done;
            state.walk = null;
            done();
          } else {
            w.t = 0;
            w.fromX = dest.x; w.fromY = dest.y;
          }
        }
        return;
      }

      if (state.phase === 'enemy' && !state.frozen) {
        state.enemyPause -= dt;
        if (state.enemyPause <= 0) nextEnemy();
      }
    },

    draw(t) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = P.backdrop;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(view.scale, 0, 0, view.scale, view.ox, view.oy);
      drawScene(ctx, state, t);
      const aria = state.log[0] ?? '';
      if (aria !== lastAria) { lastAria = aria; if (statusEl) statusEl.textContent = aria; }
    },

    resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
      view = {
        scale,
        ox: (canvas.width - VIEW.width * scale) / 2,
        oy: (canvas.height - VIEW.height * scale) / 2,
      };
    },

    run() {
      game.resize();
      window.addEventListener('resize', () => game.resize());
      let last = performance.now();
      const frame = (now) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (!state.frozen) game.update(dt);
        game.draw(now / 1000);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
  };

  function updatePreview() {
    if (state.mode !== 'moving' || !state.reach) { state.pathPreview = null; return; }
    const { x, y } = state.cursor;
    if (state.reach.has(keyOf(x, y))) {
      const unit = unitById(state, state.selectedId);
      state.pathPreview = pathTo(state.reach, x, y);
      state.pathPreviewFrom = { x: unit.x, y: unit.y };
    } else {
      state.pathPreview = null;
    }
  }

  reset(seed);
  attachInput(canvas, game);
  canvas.focus();
  return game;
}

// Boot: ?shot= stages a screenshot scene; otherwise the battle runs.
const params = new URLSearchParams(location.search);
const canvas = document.getElementById('game');
const game = createGame(canvas, Number(params.get('seed') ?? 7));
window.__emberfall = game; // handy for drivers, tests and screenshot staging
const shot = params.get('shot');
if (shot) {
  stageShot(shot, game);
  game.state.frozen = true;
  game.resize();
  game.draw(0.8);
  game.draw(0.8);
  window.__shotReady = true;
} else {
  game.run();
}
