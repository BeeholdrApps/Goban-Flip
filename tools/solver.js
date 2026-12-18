// Counts every way to solve a position, and makes new levels. Needs ../rules.js

// Where a stone could go. For Group Match and Group Flip a stone far from every other stone
// changes nothing, so only places beside a stone are tried. That makes the search a lot
// faster, but it can miss a solution that builds a chain of new stones from nothing
function places(now, rule) {
  const list = [];
  for (let at = 0; at < now.length; at++) {
    if (now[at]) continue;
    if (rule === 'neighbor' || NEIGHBORS[at].some(n => now[n])) list.push(at);
  }
  return list;
}

// The rules where one stone changes at most 4 others, so a stone can't fix more than 4
const LOCAL = ['neighbor', 'neighborMatch'];

// Stones that don't change anything, because they're placed where there's nothing to match or
// flip, are free to go anywhere. So in Group Match, Neighbor Match and the like a solution is described
// by the placements that do something, and moves that do nothing all count as one
function effectKey(board, moves, rule, queue) {
  let now = board.slice();
  return moves.map((move, i) => {
    const color = typeof move === 'string' ? move[0] : queue[i];
    const at = typeof move === 'string' ? +move.slice(1) : move;
    const result = play(now, at, color, rule);
    now = result.board;
    return result.flipped.length ? `${color}${at}` : `${color}.`;
  });
}

// How many different solutions there are, once the ones that only differ in where the
// stones that do nothing went are counted as one. Order only counts in a queue
function countSolutions(board, found, rule, queue, pool) {
  if (rule === 'neighbor') {
    return pool ? new Set(found.map(moves => [...moves].sort().join())).size : found.length;
  }
  const keys = found.map(moves => effectKey(board, moves, rule, queue));
  return new Set(keys.map(k => (pool ? [...k].sort() : k).join())).size;
}

// In Group Flip, stones that are connected flip together, so a group with both colors in it
// stays that way for good. A board with one can't be solved
function dead(board, at, rule) {
  if (rule !== 'group') return false;
  return connected(board, at).some(n => board[n] !== board[at]);
}

// Tries every order of placements. `limit` stops the count early
function solve(board, queue, limit = 1000, rule = 'neighbor') {
  const solutions = [];
  const moves = [];
  const target = queue.at(-1); // nothing changes the last stone, so its color is the goal
  search(board.slice(), 0);
  return solutions;

  function search(now, turn) {
    if (solutions.length >= limit) return;
    const left = queue.length - turn;
    if (!left) {
      if (oneColor(now)) solutions.push(moves.slice());
      return;
    }
    if (LOCAL.includes(rule)) {
      // One stone can fix 4 at most, so give up when that's not enough
      let wrong = 0;
      for (const stone of now) if (stone && stone !== target) wrong++;
      if (wrong > 4 * left) return;
    }
    for (const at of places(now, rule)) {
      const result = play(now, at, queue[turn], rule);
      if (dead(result.board, at, rule)) continue;
      moves.push(at);
      search(result.board, turn + 1);
      moves.pop();
    }
  }
}

// The same for a pool: `stones` is the colors you have, in any order, and each turn
// you choose both the color and the place. Counts distinct (color, place) sequences
function solvePool(board, stones, limit = 1000, rule = 'neighbor') {
  const solutions = [];
  const moves = [];
  search(board.slice(), stones);
  return solutions;

  function search(now, left) {
    if (solutions.length >= limit) return;
    if (!left) {
      if (oneColor(now)) solutions.push(moves.slice());
      return;
    }
    if (LOCAL.includes(rule)) {
      // One stone flips 4 at most, so the smaller color has to be small enough to flip them all
      const blacks = now.filter(s => s === 'b').length, whites = now.filter(s => s === 'w').length;
      if (Math.min(blacks, whites) > 4 * left.length) return;
    }
    for (const color of new Set(left)) {
      const rest = left.replace(color, '');
      for (const at of places(now, rule)) {
        const result = play(now, at, color, rule);
        if (dead(result.board, at, rule)) continue;
        moves.push(color + at);
        search(result.board, rest);
        moves.pop();
      }
    }
  }
}

const rowsOf = board => Array.from({ length: SIZE }, (_, y) =>
  board.slice(y * SIZE, (y + 1) * SIZE).map(c => c || '.').join(''));

// For Neighbor Flip, works backwards: picks where the queue will go and the final color, then
// colors the starting stones so that those moves solve it
function makeLevel(turns, stones, random = Math.random, mixed = false) {
  const pick = list => list[Math.floor(random() * list.length)];
  const all = [...Array(SIZE * SIZE).keys()];
  const near = (a, b) => NEIGHBORS[a].includes(b);

  const spots = [];
  while (spots.length < turns) {
    // Later spots stay within reach of earlier ones, so the moves affect each other
    const at = pick(all);
    const close = s => Math.abs(s % SIZE - at % SIZE) + Math.abs(Math.floor(s / SIZE) - Math.floor(at / SIZE)) <= 2;
    if (!spots.includes(at) && (!spots.length || spots.some(close))) spots.push(at);
  }

  const beside = all.filter(i => !spots.includes(i) && spots.some(s => near(i, s)));
  const starts = [];
  for (let tries = 0; starts.length < stones && tries < 500; tries++) {
    const at = pick(random() < 0.85 ? beside : all);
    // Starting stones don't touch each other
    if (!spots.includes(at) && !starts.includes(at) && !starts.some(s => near(s, at))) starts.push(at);
  }
  if (starts.length < stones) return null;

  const target = pick(['b', 'w']);
  const flips = (at, from) => spots.slice(from).filter(s => near(s, at)).length % 2;
  const board = Array(SIZE * SIZE).fill(0);
  for (const at of starts) board[at] = flips(at, 0) ? other(target) : target;
  const queue = spots.map((at, i) => (flips(at, i + 1) ? other(target) : target)).join('');
  if (oneColor(board)) return null;
  if (mixed && new Set(queue).size < 2) return null; // a pool of one color has nothing to pick

  return { stones: rowsOf(board), queue, answer: spots };
}

// For Group Match and Group Flip, a position can't be worked backwards, so this makes random ones
// and keeps those where the planned moves do solve it. Starting stones can touch, which
// makes groups
function makeSimLevel(rule, turns, stones, random = Math.random, mixed = false, minOther = 0) {
  const pick = list => list[Math.floor(random() * list.length)];
  const all = [...Array(SIZE * SIZE).keys()];
  const distance = (a, b) => Math.abs(a % SIZE - b % SIZE) + Math.abs(Math.floor(a / SIZE) - Math.floor(b / SIZE));

  // A stone reaches further with the group rules, so the parts of a level can be further apart
  const reach = LOCAL.includes(rule) ? 1 : 2;
  const spots = [];
  while (spots.length < turns) {
    const at = pick(all);
    if (!spots.includes(at) && (!spots.length || spots.some(s => distance(s, at) <= reach + 1))) spots.push(at);
  }

  const within = all.filter(i => !spots.includes(i) && spots.some(s => distance(i, s) <= reach));
  const board = Array(SIZE * SIZE).fill(0);
  for (let tries = 0, count = 0; count < stones && tries < 500; tries++) {
    const at = pick(random() < 0.85 ? within : all);
    if (spots.includes(at) || board[at]) continue;
    board[at] = random() < 0.5 ? 'b' : 'w';
    count++;
  }
  if (board.filter(Boolean).length < stones || oneColor(board)) return null;
  // Group Flip can't start with a group of both colors
  if (rule === 'group' && board.some((s, i) => s && connected(board, i).some(n => board[n] !== s))) return null;

  const queue = spots.map(() => (random() < 0.5 ? 'b' : 'w')).join('');
  if (mixed && new Set(queue).size < 2) return null;
  // Stones of the color other than the last one's have to be repainted later, so they're the traps
  if ([...queue].filter(c => c !== queue.at(-1)).length < minOther) return null;

  let now = board;
  for (let i = 0; i < turns; i++) {
    const result = play(now, spots[i], queue[i], rule);
    if (!result.flipped.length) return null; // every stone has to change something
    now = result.board;
  }
  if (!oneColor(now)) return null;
  return { stones: rowsOf(board), queue, answer: spots };
}

// The level with the fewest solutions out of `tries` made. `pool` counts solutions
// when the player picks the stones, and the level then always has both colors
function findLevel(turns, stones, tries = 200, random = Math.random, pool = false, rule = 'neighbor') {
  let best = null;
  for (let i = 0; i < tries; i++) {
    const wanted = pool && turns > 1;
    const level = rule === 'neighbor' ? makeLevel(turns, stones, random, wanted) : makeSimLevel(rule, turns, stones, random, wanted);
    if (!level) continue;
    const board = readBoard(level.stones), limit = best && !pool ? best.solutions : 1000;
    const found = pool ? solvePool(board, level.queue, limit, rule) : solve(board, level.queue, limit, rule);
    const count = countSolutions(board, found, rule, level.queue, pool);
    if (count && (!best || count < best.solutions)) best = { ...level, solutions: count };
  }
  return best;
}
