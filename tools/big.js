// Makes levels for the 13 x 13 board. Needs ../rules.js and solver.js (load them first).
//
// The solver here tries only crossings beside a stone, which is fast enough for 5 or 6 stones on a
// big board. Every level is made so that its own solution only ever places beside a stone, so the
// count it gives is exact for the solutions of that kind. It can miss a solution that starts a chain
// from nothing, so a count can be one or two too low. A search that runs out of its budget gives up
// on that level and tries another.

const BIG = 13;

function besidePlaces(now) {
  const list = [];
  for (let at = 0; at < now.length; at++) {
    if (!now[at] && NEIGHBORS[at].some(n => now[n])) list.push(at);
  }
  return list;
}

const scratch = new Uint8Array(BIG * BIG);
// True if `placements` more stones can't possibly touch every stone that isn't `target`. A stone
// that is the wrong color has to be touched by one of them, and a stone only touches the crossings
// beside it, so the best case is the placements that touch the most wrong stones
function cannotReach(now, placements, target) {
  const cells = [];
  let wrong = 0;
  for (let s = 0; s < now.length; s++) {
    if (!now[s] || now[s] === target) continue;
    wrong++;
    let open = false;
    for (const n of NEIGHBORS[s]) if (!now[n]) { open = true; if (!scratch[n]++) cells.push(n); }
    if (!open) { for (const c of cells) scratch[c] = 0; return true; }
  }
  if (!wrong) return false;
  const counts = cells.map(c => scratch[c]).sort((a, b) => b - a);
  for (const c of cells) scratch[c] = 0;
  let reach = 0;
  for (let i = 0; i < placements && i < counts.length; i++) reach += counts[i];
  return reach < wrong;
}

class OutOfBudget extends Error {}

// How many solutions, with the same counting as solver.js. Returns null if it took too long
function countWithin(board, queue, rule, pool, budget = 3e6, cap = 30000) {
  let nodes = 0;
  const found = [], moves = [];
  try {
    if (pool) searchPool(board.slice(), queue); else searchQueue(board.slice(), 0);
  } catch (e) {
    if (e instanceof OutOfBudget) return null;
    throw e;
  }
  return countSolutions(board, found, rule, queue, pool);

  function tick() {
    if (++nodes > budget) throw new OutOfBudget();
    if (found.length > cap) throw new OutOfBudget(); // far too loose to be a good level
  }
  function searchQueue(now, turn) {
    tick();
    const left = queue.length - turn;
    if (!left) { if (oneColor(now)) found.push(moves.slice()); return; }
    if (LOCAL.includes(rule)) {
      const target = queue.at(-1);
      // Flipping can use any stone. Matching only helps with stones of the target color
      const usable = rule === 'neighbor' ? left : [...queue.slice(turn)].filter(c => c === target).length;
      if (cannotReach(now, usable, target)) return;
    }
    for (const at of besidePlaces(now)) {
      const r = play(now, at, queue[turn], rule);
      if (dead(r.board, at, rule)) continue;
      moves.push(at);
      searchQueue(r.board, turn + 1);
      moves.pop();
    }
  }
  function searchPool(now, left) {
    tick();
    if (!left) { if (oneColor(now)) found.push(moves.slice()); return; }
    if (LOCAL.includes(rule)) {
      // The goal color is the last stone's, so it can be either of the colors still in hand
      const possible = [...new Set(left)].some(t => !cannotReach(now, rule === 'neighbor' ? left.length : [...left].filter(c => c === t).length, t));
      if (!possible) return;
    }
    for (const color of new Set(left)) {
      const rest = left.replace(color, '');
      for (const at of besidePlaces(now)) {
        const r = play(now, at, color, rule);
        if (dead(r.board, at, rule)) continue;
        moves.push(color + at);
        searchPool(r.board, rest);
        moves.pop();
      }
    }
  }
}

const around = at => NEIGHBORS[at];

const spread = (a, b) => Math.abs(a % SIZE - b % SIZE) + Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE));

// Where the stones to place go, and the stones that start on the board. The moves come in a few
// clusters over the whole board, each with stones around it, and some stones are scattered anywhere,
// so the whole board is in play
function layout(turns, stones, random, { carry = 0.4, snakes = 0, snakeLength = 7 } = {}) {
  const pick = list => list[Math.floor(random() * list.length)];
  const everywhere = [...Array(SIZE * SIZE).keys()];
  const inner = everywhere.filter(at => {
    const x = at % SIZE, y = Math.floor(at / SIZE);
    return x > 0 && y > 0 && x < SIZE - 1 && y < SIZE - 1;
  });
  const spots = [pick(inner)];
  while (spots.length < turns) {
    let at;
    if (random() < carry) at = pick(around(pick(spots))); // carries on a cluster
    else {
      const far = inner.filter(c => spots.every(s => spread(s, c) >= 5));
      at = pick(far.length ? far : inner);              // or starts one somewhere else
    }
    if (!spots.includes(at)) spots.push(at);
  }
  const starts = [];
  // A move that isn't beside an earlier move has a stone beside it from the start
  spots.forEach((s, i) => {
    if (spots.slice(0, i).some(e => around(e).includes(s))) return;
    const options = around(s).filter(c => !spots.includes(c) && !starts.includes(c));
    if (options.length) starts.push(pick(options));
  });
  // Winding lines of stones that cross the board, so groups reach from one side to the other
  for (let k = 0; k < snakes; k++) {
    let at = pick([...spots, ...starts]), dir = pick([1, -1, SIZE, -SIZE]);
    for (let step = 0; step < snakeLength && starts.length < stones; step++) {
      if (random() < 0.3) dir = pick([1, -1, SIZE, -SIZE]);
      const next = at + dir;
      if (!around(at).includes(next)) { dir = pick([1, -1, SIZE, -SIZE]); continue; }
      at = next;
      if (!spots.includes(at) && !starts.includes(at)) starts.push(at);
    }
  }
  for (let tries = 0; starts.length < stones && tries < 2000; tries++) {
    const grow = [...new Set([...spots, ...starts].flatMap(around))].filter(c => !spots.includes(c) && !starts.includes(c));
    const at = random() < 0.75 && grow.length ? pick(grow) : pick(everywhere);
    if (!spots.includes(at) && !starts.includes(at)) starts.push(at);
  }
  return { spots, starts };
}

// Neighbor Flip, worked backwards like makeLevel, but each stone goes beside an earlier one
function bigNeighbor(turns, stones, random, mixed, shape) {
  const pick = list => list[Math.floor(random() * list.length)];
  const { spots, starts } = layout(turns, stones, random, shape);
  if (starts.length < stones) return null;
  const target = pick(['b', 'w']);
  const flips = (at, from) => spots.slice(from).filter(s => around(s).includes(at)).length % 2;
  const board = Array(SIZE * SIZE).fill(0);
  for (const at of starts) board[at] = flips(at, 0) ? other(target) : target;
  const queue = spots.map((at, i) => (flips(at, i + 1) ? other(target) : target)).join('');
  if (oneColor(board)) return null;
  if (mixed && new Set(queue).size < 2) return null;
  // The first stone has to go beside a starting stone, or this solver can't find it
  if (!starts.some(s => around(s).includes(spots[0]))) return null;
  return { stones: rowsOf(board), queue, answer: spots };
}

// The other three rules, worked backwards from a finished board (every stone the goal color).
// Each move is undone in turn: the stone is lifted, and the stones it changed go back to what they
// were. Where that could be anything (the match rules), it's picked at random, so each level is
// different, and the planned moves always solve it
function bigSim(rule, turns, stones, random, mixed, shape) {
  const pick = list => list[Math.floor(random() * list.length)];
  const { spots, starts } = layout(turns, stones, random, shape);
  if (starts.length < stones) return null;

  const goal = pick(['b', 'w']);
  const board = Array(SIZE * SIZE).fill(0);
  for (const at of [...starts, ...spots]) board[at] = goal;
  const queue = Array(turns);
  const stoneAt = n => board[n] !== 0;
  // The stones the next move to undo will change, which have to be one color, the color it was placed in
  const nextGroup = j => [spots[j], ...(rule === 'match' ? connected(board, spots[j]) : NEIGHBORS[spots[j]].filter(stoneAt))];
  for (let i = turns - 1; i >= 0; i--) {
    const at = spots[i], color = board[at];
    queue[i] = color;
    if (rule === 'group') {
      const group = connected(board, at);
      if (!group.length) return null;
      for (const n of group) board[n] = other(board[n]);
      board[at] = 0;
      continue;
    }
    const list = rule === 'match' ? connected(board, at) : NEIGHBORS[at].filter(stoneAt);
    if (!list.length || list.some(n => board[n] !== color)) return null;
    board[at] = 0;
    // Before this move the stones it changed could be any colors, but the move before has to still work
    let fixed = null;
    if (i > 0) {
      const group = nextGroup(i - 1);
      const outside = group.filter(n => !list.includes(n));
      if (outside.some(n => board[n] !== board[outside[0]])) return null;
      fixed = { group, color: outside.length ? board[outside[0]] : pick(['b', 'w']) };
    }
    for (const n of list) board[n] = fixed && fixed.group.includes(n) ? fixed.color : random() < 0.55 ? other(color) : color;
    if (list.every(n => board[n] === color)) {
      const free = list.filter(n => !(fixed && fixed.group.includes(n)));
      if (!free.length) return null;
      board[pick(free)] = other(color);
    }
  }  if (oneColor(board)) return null;
  if (rule === 'group' && board.some((s, i) => s && connected(board, i).some(n => board[n] !== s))) return null;
  if (mixed && new Set(queue).size < 2) return null;
  // The planned moves have to do what they should
  let now = board;
  for (let i = 0; i < turns; i++) {
    const result = play(now, spots[i], queue[i], rule);
    if (!result.flipped.length) return null;
    now = result.board;
  }
  if (!oneColor(now)) return null;
  return { stones: rowsOf(board), queue: queue.join(''), answer: spots };
}
// Makes levels until `seconds` is up, keeping the one with the fewest solutions
async function findBig({ rule, turns, stones, pool, seconds = 20, budget = 3e6, shape = {}, seed = 1 }) {
  setSize(BIG);
  let s = seed >>> 0;
  const random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const end = performance.now() + seconds * 1000;
  let best = null, tried = 0, gaveUp = 0;
  while (performance.now() < end) {
    await new Promise(r => setTimeout(r, 0));
    const mixed = pool && turns > 1;
    const level = rule === 'neighbor' ? bigNeighbor(turns, stones, random, mixed, shape) : bigSim(rule, turns, stones, random, mixed, shape);
    if (!level) continue;
    tried++;
    const board = readBoard(level.stones);
    const count = countWithin(board, level.queue, rule, pool, budget);
    if (count === null) { gaveUp++; continue; }
    if (count && (!best || count < best.solutions)) best = { ...level, solutions: count };
    if (best && best.solutions <= 1) break;
  }
  return best && { ...best, tried, gaveUp };
}
