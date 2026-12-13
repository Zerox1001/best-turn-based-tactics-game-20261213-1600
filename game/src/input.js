// Mouse and keyboard, translated into the game's own verbs: click a tile,
// hover a tile, move the cursor, confirm, cancel, cycle units, end the turn.
import { BOARD, VIEW } from './config.js';

/** Convert a logical point to a board tile, or null when it falls outside the board. */
export function logicalToTile(lx, ly) {
  const x = Math.floor((lx - BOARD.x) / BOARD.tile);
  const y = Math.floor((ly - BOARD.y) / BOARD.tile);
  if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) return null;
  return { x, y };
}

/** Is a logical point inside a layout rectangle? */
export function inRect(lx, ly, r) {
  return lx >= r.x && lx <= r.x + r.w && ly >= r.y && ly <= r.y + r.h;
}

/** Wire the canvas to a game object exposing the verbs below. */
export function attachInput(canvas, game) {
  const toLogical = (e) => {
    const rect = canvas.getBoundingClientRect();
    const view = game.viewTransform();
    return {
      lx: (e.clientX - rect.left - view.ox) / view.scale,
      ly: (e.clientY - rect.top - view.oy) / view.scale,
    };
  };

  canvas.addEventListener('pointermove', (e) => {
    const { lx, ly } = toLogical(e);
    game.setPointer?.(lx, ly);
    game.setHover(logicalToTile(lx, ly));
  });

  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus();
    const { lx, ly } = toLogical(e);
    game.clickLogical(lx, ly);
  });

  canvas.addEventListener('keydown', (e) => {
    const dirs = {
      ArrowLeft: [-1, 0], KeyA: [-1, 0],
      ArrowRight: [1, 0], KeyD: [1, 0],
      ArrowUp: [0, -1], KeyW: [0, -1],
      ArrowDown: [0, 1], KeyS: [0, 1],
    };
    if (dirs[e.code]) {
      e.preventDefault();
      game.moveCursor(dirs[e.code][0], dirs[e.code][1]);
    } else if (e.code === 'Enter' || e.code === 'Space') {
      e.preventDefault();
      game.confirmKey();
    } else if (e.code === 'Escape') {
      game.cancel();
    } else if (e.code === 'KeyE') {
      game.endTurn();
    } else if (e.code === 'KeyX') {
      game.toggleDanger?.();
    } else if (e.code === 'Tab') {
      e.preventDefault();
      game.cycleUnit();
    } else if (e.code === 'KeyR') {
      game.restart();
    }
  });
}

export { VIEW };
