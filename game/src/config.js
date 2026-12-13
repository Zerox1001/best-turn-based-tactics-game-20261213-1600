// Emberfall Tactics — every tuning number, colour and layout constant in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule in the game depends on the screen size.

export const VIEW = { width: 1280, height: 720 };

/** Board geometry: a 14 x 10 grid of 54px tiles between the side panels. */
export const BOARD = { cols: 14, rows: 10, tile: 54, x: 248, y: 104 };

export const LAYOUT = {
  leftPanel: { x: 14, y: 104, w: 218, h: 540 },
  rightPanel: { x: 1020, y: 104, w: 246, h: 540 },
  topBar: { x: 14, y: 12, w: 1252, h: 80 },
  bottomBar: { y: 656, h: 52 },
  endTurnButton: { x: 1046, y: 664, w: 220, h: 38 },
};

/** Terrain kinds: move cost to enter, and the defence / avoidance / attack bonuses it grants. */
export const TERRAIN = {
  plain:    { name: 'Plains',   cost: 1, def: 0, avoid: 0,  atk: 0 },
  forest:   { name: 'Forest',   cost: 2, def: 2, avoid: 20, atk: 0 },
  highland: { name: 'Highland', cost: 2, def: 1, avoid: 10, atk: 1 },
  water:    { name: 'River',    cost: Infinity, def: 0, avoid: 0, atk: 0 },
  bridge:   { name: 'Bridge',   cost: 1, def: 0, avoid: 0,  atk: 0 },
  village:  { name: 'Village',  cost: 1, def: 1, avoid: 10, atk: 0, heal: 3 },
};

/** The map, west bank (the player's) to east bank (the Ashen Covenant's), split by the river. */
export const MAP_ROWS = [
  '...T..~~.^....',
  'T...^.~~.T....',
  '......==......',
  '.^.T..~~....^.',
  '..V...~~.T....',
  '....T.~~......',
  '^.....~~.V..T.',
  '...T..==......',
  '.T...^~~..^...',
  '.....~~....T..',
];

const TILE_CHARS = { '.': 'plain', T: 'forest', '^': 'highland', '~': 'water', '=': 'bridge', V: 'village' };

/** Terrain kind at a board tile, or null outside the map. */
export function terrainAt(x, y) {
  if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) return null;
  return TILE_CHARS[MAP_ROWS[y][x]] ?? 'plain';
}

/** Unit classes: movement, weapon, and the colours their figures are drawn in. */
export const CLASSES = {
  warden:    { label: 'Warden',     mov: 5, weapon: { name: 'Spear',         mt: 7, hit: 85, crit: 0, min: 1, max: 1 }, cloak: '#3f7fbf', trim: '#bfe0ff' },
  longbow:   { label: 'Longbow',    mov: 4, weapon: { name: 'Longbow',       mt: 8, hit: 90, crit: 5, min: 2, max: 3 }, cloak: '#5d8a4a', trim: '#dcebb8' },
  pyromancer:{ label: 'Pyromancer', mov: 4, weapon: { name: 'Ember Tome',    mt: 9, hit: 85, crit: 5, min: 2, max: 2, burn: true }, cloak: '#c2571f', trim: '#ffd9a8' },
  rider:     { label: 'Rider',      mov: 7, weapon: { name: 'Lance',         mt: 8, hit: 80, crit: 5, min: 1, max: 1 }, cloak: '#7a5fa8', trim: '#e3d7ff' },
  healer:    { label: 'Healer',     mov: 4, weapon: { name: 'Mending Staff', mt: 0, hit: 100, crit: 0, min: 1, max: 2, heal: 9 }, cloak: '#e8e3d3', trim: '#d8a723' },
  raider:    { label: 'Raider',     mov: 5, weapon: { name: 'Cleaver',       mt: 8, hit: 80, crit: 5, min: 1, max: 1 }, cloak: '#8c3b34', trim: '#ffb3a3' },
  crossbow:  { label: 'Crossbow',   mov: 4, weapon: { name: 'Crossbow',      mt: 9, hit: 85, crit: 5, min: 2, max: 2 }, cloak: '#6b5a43', trim: '#e6d3ab' },
  brute:     { label: 'Brute',      mov: 3, weapon: { name: 'Maul',          mt: 12, hit: 70, crit: 0, min: 1, max: 1 }, cloak: '#5d4a3a', trim: '#ffc98a' },
  hexer:     { label: 'Hexer',      mov: 4, weapon: { name: 'Ash Tome',      mt: 10, hit: 80, crit: 5, min: 2, max: 2, burn: true }, cloak: '#4a3a63', trim: '#c9a8ff' },
};

/** The two armies and where each unit musters. x, y are board tiles. */
export const ROSTER = [
  { name: 'Mira',    cls: 'warden',     side: 'player', x: 2,  y: 4, hp: 28, atk: 9,  def: 7, skl: 6 },
  { name: 'Tobin',   cls: 'longbow',    side: 'player', x: 1,  y: 7, hp: 20, atk: 8,  def: 3, skl: 9 },
  { name: 'Sella',   cls: 'pyromancer', side: 'player', x: 3,  y: 5, hp: 21, atk: 10, def: 4, skl: 7 },
  { name: 'Cassian', cls: 'rider',      side: 'player', x: 0,  y: 2, hp: 26, atk: 8,  def: 5, skl: 5 },
  { name: 'Odette',  cls: 'healer',     side: 'player', x: 3,  y: 8, hp: 22, atk: 0,  def: 4, skl: 8 },
  { name: 'Grub',    cls: 'raider',     side: 'enemy',  x: 9,  y: 3, hp: 24, atk: 8,  def: 4, skl: 5 },
  { name: 'Snik',    cls: 'raider',     side: 'enemy',  x: 11, y: 6, hp: 24, atk: 8,  def: 4, skl: 5 },
  { name: 'Vex',     cls: 'crossbow',   side: 'enemy',  x: 10, y: 1, hp: 20, atk: 9,  def: 3, skl: 6 },
  { name: 'Yolta',   cls: 'crossbow',   side: 'enemy',  x: 12, y: 8, hp: 20, atk: 9,  def: 3, skl: 6 },
  { name: 'Morvain', cls: 'brute',      side: 'enemy',  x: 12, y: 4, hp: 34, atk: 12, def: 10, skl: 2 },
  { name: 'Hexa',    cls: 'hexer',      side: 'enemy',  x: 11, y: 2, hp: 22, atk: 10, def: 3, skl: 6 },
];

export const PALETTE = {
  backdrop: '#0d141b',
  panel: '#18242f',
  panelEdge: '#33506b',
  parchment: '#e9dfc4',
  ink: '#101820',
  gold: '#d8a723',
  player: '#57b7ff',
  enemy: '#ff6b5e',
  heal: '#7ee08a',
  danger: '#ff5a4e',
  text: '#eef1f5',
  muted: '#93a5b8',
  grassA: '#4d7a3a',
  grassB: '#567f40',
  forest: '#2e5530',
  highland: '#a58a5c',
  water: '#2f6d8f',
  bridge: '#8a6a45',
  village: '#b09a6d',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const TITLE_FONT = 'Georgia, "Times New Roman", serif';
