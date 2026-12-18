// The rules, with no drawing. Used by the game and by the level finder.
// A board is an array of SIZE * SIZE cells: 0 empty, 'b' black, 'w' white.
// The board is 9 x 9 for most levels. Bigger levels (13 x 13) call setSize first
let SIZE = 9, NEIGHBORS = [];
function setSize(n) {
  SIZE = n;
  NEIGHBORS = Array.from({ length: n * n }, (_, i) => {
    const x = i % n, y = Math.floor(i / n), list = [];
    if (y > 0) list.push(i - n);
    if (x > 0) list.push(i - 1);
    if (x < n - 1) list.push(i + 1);
    if (y < n - 1) list.push(i + n);
    return list;
  });
}
setSize(9);
const other = color => (color === 'b' ? 'w' : 'b');

// The stones connected to `at` by neighbors, with `at` itself treated as a stone, not including `at`
function connected(board, at) {
  const seen = new Set([at]), todo = [at];
  while (todo.length) {
    for (const n of NEIGHBORS[todo.pop()]) {
      if (board[n] && !seen.has(n)) { seen.add(n); todo.push(n); }
    }
  }
  seen.delete(at);
  return [...seen];
}

// Which stones change color when `color` is placed on `at`
const RULES = {
  // The stones directly above, below and beside it flip
  neighbor: (board, at) => NEIGHBORS[at].filter(n => board[n]),
  // The stones directly above, below and beside it turn into its color
  neighborMatch: (board, at, color) => NEIGHBORS[at].filter(n => board[n] && board[n] !== color),
  // Its whole connected group turns into its color
  match: (board, at, color) => connected(board, at).filter(n => board[n] !== color),
  // Every stone in the groups it joins flips. It keeps its own color
  group: (board, at) => connected(board, at),
};

// The order of the rules in the game, with the way each one is said in the game
const RULE_NAMES = {
  neighbor: 'Neighbor Flip',
  neighborMatch: 'Neighbor Match',
  match: 'Group Match',
  group: 'Group Flip',
};
const RULE_TEXT = {
  neighbor: 'Placing a stone flips the stones directly above, below and beside it.',
  neighborMatch: 'Placing a stone turns the stones directly above, below and beside it into its color.',
  match: 'Placing a stone turns every stone connected to it into its color.',
  group: 'Placing a stone flips every stone connected to it. The new stone keeps its color.',
};

// The board after a move, and the stones that flipped. The board given isn't changed
function play(board, at, color, rule = 'neighbor') {
  const flipped = RULES[rule](board, at, color);
  const next = board.slice();
  next[at] = color;
  for (const n of flipped) next[n] = other(next[n]);
  return { board: next, flipped };
}

// The color of every stone on the board, or null if they differ
function oneColor(board) {
  let color = null;
  for (const stone of board) {
    if (!stone) continue;
    if (color && stone !== color) return null;
    color = stone;
  }
  return color;
}

// A level is { stones: 9 (or 13) strings of . b w, queue: 'bwb' }
const readBoard = rows => [...rows.join('')].map(c => (c === '.' ? 0 : c));

// How many steps each stone is from `from`, going from stone to touching stone. A ripple of flips
// uses it to turn the stones ring by ring
function distances(from, stones) {
  const steps = new Map([[from, 0]]), todo = [from];
  for (const here of todo) {
    for (const n of NEIGHBORS[here]) {
      if (stones[n] && !steps.has(n)) { steps.set(n, steps.get(here) + 1); todo.push(n); }
    }
  }
  return steps;
}
