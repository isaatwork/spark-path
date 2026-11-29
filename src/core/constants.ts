export const CELL = 130;
export const MARGIN = 78;

export const COLORS = {
  board: 0x06120f,
  boardEdge: 0x0c241d,
  grid: 0x123a2f,
  silk: 0x2b6b5a,
  trace: 0x2ef2c8,
  traceDim: 0x1d6b5c,
  pad: 0xe0a24a,
  padHole: 0x1a0f05,
  electron: 0xffe36b,
  amber: 0xffb020,
  magenta: 0xff3ea5,
  scope: 0x7dff6a,
  text: '#cfeee5',
  textDim: '#6fa596',
  warn: 0xff5040,
  slot: 0x2ef2c8,
};

/** Leitner intervals per box (ms). Box 1 is due immediately for new cards. */
export const BOX_INTERVALS = [0, 10 * 60e3, 24 * 3600e3, 3 * 24 * 3600e3, 7 * 24 * 3600e3, 21 * 24 * 3600e3];
export const MAX_BOX = 5;
export const SAVE_KEY = 'spark-path-save-v1';
