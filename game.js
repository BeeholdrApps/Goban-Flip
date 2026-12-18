// The game itself: one puzzle at a time, with the rules, the moves, undo, and the pointer and keyboard
// on the board. It has no menus and no buttons. screens.js builds those around it, and listens
// through onChange and onSolved. The 3D board is in view.js, the rules in rules.js, the levels in levels.js.
const Game = (() => {
  const canvas = document.getElementById('board');
  const api = { onChange: null, onSolved: null };

  let cfg = null;             // { rule, supply, index }: which puzzle
  let board = [], left = '', pick = null;
  let history = [], moves = [], undos = 0;
  let last = null;            // the latest placing: { at, flipped }
  let active = false;         // the pointer and keys only count while a puzzle is on screen
  let busyUntil = 0, moveId = 0, lastPointer = -1, cursorAt = -1;

  const pooled = () => cfg.supply === 'pool';
  const levelOf = () => LEVELS[cfg.rule][cfg.supply][cfg.index];
  // In a queue it's whatever is next. In a pool, nothing is picked until the player picks. A pool
  // with only one color left has nothing to pick
  const nextColor = () => (!left ? null : !pooled() ? left[0] : pick && left.includes(pick) ? pick : null);
  const busy = () => performance.now() < busyUntil;
  const emit = kind => { if (api.onChange) api.onChange(kind); };
  const solvedNow = () => !left && !!oneColor(board);
  const autoPick = () => (new Set(left).size === 1 ? left[0] : null);

  // Starts a puzzle. `replay` is { moves, undos } from an earlier visit: the moves are made again at once
  function load(config, replay = null) {
    cfg = { rule: config.rule, supply: config.supply, index: config.index };
    const level = levelOf();
    setSize(level.stones.length);
    View.setSize();
    board = readBoard(level.stones);
    left = level.queue;
    pick = autoPick();
    history = []; moves = []; undos = 0; last = null;
    moveId++; busyUntil = 0;
    if (replay) {
      undos = replay.undos || 0;
      for (const [at, color] of replay.moves) commit(at, color);
    }
    canvas.style.cursor = '';
    View.setBoard(board);
    View.hover(-1);
    View.showCursor(-1);
    cursorAt = -1;
    emit('load');
  }

  // Makes the move on the board, with no drawing or sound
  function commit(at, color) {
    history.push({ board, left, pick });
    const result = play(board, at, color, cfg.rule);
    board = result.board;
    left = left.replace(color, ''); // takes the first of that color, which in a queue is the next one
    // Keeps the pick while there are more of that color
    if (!left.includes(pick)) pick = autoPick();
    moves.push([at, color]);
    return result;
  }

  // Starts the stones moving, and says what the move meant once they stop: the sound and the hop
  // for a win, or the dead end of two colors and no stones left
  function show(motion, after) {
    const ms = View.apply(board, motion);
    busyUntil = performance.now() + ms;
    canvas.style.cursor = ms ? 'progress' : '';
    const id = ++moveId;
    setTimeout(() => {
      if (id !== moveId) return;
      canvas.style.cursor = '';
      if (after) after();
      hoverAt(lastPointer);
    }, ms + 30);
  }

  function place(at) {
    if (!cfg || !active) return;
    Sound.unlock();
    const color = nextColor();
    if (busy() || board[at] || !color) return;
    const result = commit(at, color);
    last = { at, flipped: result.flipped };
    const won = solvedNow();
    // With the group rules the flip travels outward from the new stone, one ring of stones at a time
    const ripple = cfg.rule === 'match' || cfg.rule === 'group' ? distances(at, board) : null;
    show({ placed: at, flipped: result.flipped, ripple }, () => {
      if (won) {
        Sound.win();
        View.celebrate(at);
        const id = moveId;
        setTimeout(() => { if (id === moveId && api.onSolved) api.onSolved(); }, 650);
      } else if (!left) Sound.lose();
    });
    emit('place');
  }

  function undo() {
    if (!cfg || !history.length || busy() || solvedNow()) return;
    const before = board;
    undos++;
    moves.pop();
    ({ board, left, pick } = history.pop());
    last = null;
    Sound.unlock();
    Sound.undo();
    show({ flipped: board.map((stone, i) => (stone && stone !== before[i] ? i : -1)).filter(i => i >= 0) });
    emit('undo');
  }

  function choose(color) {
    if (!cfg || !pooled() || !left.includes(color)) return;
    pick = color;
    emit('pick');
    hoverAt(lastPointer);
  }

  // ---- The pointer and the keyboard ----
  function hoverAt(i) {
    if (!cfg || !active) return;
    const color = nextColor();
    const ok = !busy() && i >= 0 && !board[i] && color;
    View.hover(ok ? i : -1, color);
    if (!busy()) canvas.style.cursor = ok ? 'pointer' : '';
  }
  canvas.addEventListener('pointermove', e => {
    if (!active) return;
    if (cursorAt >= 0) { cursorAt = -1; View.showCursor(-1); }
    lastPointer = View.pick(e.clientX, e.clientY);
    hoverAt(lastPointer);
  });
  canvas.addEventListener('pointerleave', () => { lastPointer = -1; View.hover(-1); });
  canvas.addEventListener('click', e => {
    if (!active) return;
    const i = View.pick(e.clientX, e.clientY);
    if (i >= 0) place(i);
  });

  const where = i => `${'ABCDEFGHJKLMNOPQRST'[i % SIZE]}${SIZE - Math.floor(i / SIZE)}`;
  function moveCursor(i) {
    cursorAt = i;
    View.showCursor(i);
    View.hover(!busy() && !board[i] && nextColor() ? i : -1, nextColor());
    document.getElementById('cursorInfo').textContent = `${where(i)}, ${board[i] ? (board[i] === 'b' ? 'black' : 'white') : 'empty'}`;
  }
  canvas.addEventListener('keydown', e => {
    if (!active) return;
    const arrows = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SIZE, ArrowDown: SIZE };
    if (e.key in arrows) {
      e.preventDefault();
      if (cursorAt < 0) return moveCursor((SIZE * SIZE - 1) / 2);
      const col = cursorAt % SIZE, d = arrows[e.key];
      // Doesn't wrap round the edge
      if ((d === -1 && col === 0) || (d === 1 && col === SIZE - 1)) return;
      const next = cursorAt + d;
      if (next >= 0 && next < SIZE * SIZE) moveCursor(next);
    } else if ((e.key === 'Enter' || e.key === ' ') && cursorAt >= 0) {
      e.preventDefault();
      place(cursorAt);
    } else if (e.key === 'Escape') {
      cursorAt = -1; View.showCursor(-1); View.hover(-1);
    }
  });

  Object.assign(api, {
    load, place, undo, choose,
    restart() { if (cfg) load(cfg); },
    // Off while a menu is showing instead of a puzzle
    setActive(on) {
      active = on;
      if (!on) { View.hover(-1); View.showCursor(-1); cursorAt = -1; canvas.style.cursor = ''; }
    },
    // What to save so the puzzle can be picked up again
    progress() { return { moves: moves.map(m => [...m]), undos }; },
  });
  // Where the puzzle stands now. {} before the first one is loaded
  Object.defineProperty(api, 'state', {
    get() {
      if (!cfg) return {};
      const total = levelOf().queue.length;
      return {
        ...cfg, board, left, pick, next: nextColor(), total, placed: total - left.length,
        undos, last, pooled: pooled(), canUndo: history.length > 0 && !solvedNow(),
        started: history.length > 0, solved: solvedNow(), stuck: !left && !oneColor(board),
      };
    },
  });
  return api;
})();
