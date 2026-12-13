// Screenshot scenes behind ?shot=cover|map|enemy|victory. Each stages a real
// moment of the game (a forecast about to be confirmed, the full map at
// muster, an enemy's threat range, the won battle) by driving the same
// selection and placement functions a player uses, then the boot code paints
// the frame. The same seed always gives the same picture.

/** Find a unit by its soldier's name. */
function byName(state, name) {
  return state.units.find((u) => u.name === name);
}

/**
 * Stage the named scene on `game` (cover is the first screenshot by name, so
 * it is the cover: Sella in range of the enemy hexer, forecast open).
 */
export function stageShot(name, game) {
  const state = game.state;
  game.reset(7);

  if (name === 'cover') {
    const sella = byName(state, 'Sella');
    const hexa = byName(state, 'Hexa');
    game.placeInstant(sella, 9, 2);
    game.debugArrive(sella);
    game.debugForecast(sella, hexa);
    state.phase = 'player';
    state.cursor = { x: hexa.x, y: hexa.y };
    state.hoverUnitId = hexa.id;
    state.cursorUnitId = hexa.id;
  } else if (name === 'enemy') {
    const grub = byName(state, 'Grub');
    const mira = byName(state, 'Mira');
    game.placeInstant(grub, 7, 2);
    game.placeInstant(mira, 5, 3);
    game.setEnemyPreview(grub);
    state.phase = 'enemy';
    state.cursor = { x: grub.x, y: grub.y };
    state.hoverUnitId = grub.id;
    state.cursorUnitId = grub.id;
  } else if (name === 'victory') {
    for (const u of state.units) if (u.side === 'enemy') u.dead = true;
    game.placeInstant(byName(state, 'Mira'), 9, 4);
    game.placeInstant(byName(state, 'Cassian'), 8, 2);
    game.placeInstant(byName(state, 'Sella'), 10, 3);
    game.placeInstant(byName(state, 'Tobin'), 9, 7);
    game.placeInstant(byName(state, 'Odette'), 8, 5);
    state.phase = 'over';
    state.result = 'win';
    state.turn = 4;
    state.cursor = { x: 8, y: 4 };
    state.hoverUnitId = null;
    state.cursorUnitId = null;
  } else {
    // 'map' (and anything unknown): armies advanced to the bridges, danger overlay
    // on, so every tile the Covenant could strike next turn reads at a glance.
    game.placeInstant(byName(state, 'Grub'), 8, 2);
    game.placeInstant(byName(state, 'Snik'), 9, 6);
    game.placeInstant(byName(state, 'Mira'), 5, 3);
    game.placeInstant(byName(state, 'Cassian'), 5, 7);
    state.phase = 'player';
    state.showDanger = true;
    state.cursor = { x: 7, y: 2 };
    state.hoverUnitId = null;
    state.cursorUnitId = null;
  }
}
