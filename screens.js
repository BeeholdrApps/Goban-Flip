// The screens around the game: title, puzzles, how to play, settings and the result, and the themes.
// What's kept between visits is in store.js. The puzzle itself is in game.js, which calls back here.
(() => {
  const $ = id => document.getElementById(id);
  // view.js stops with an error when the browser has no WebGL 2
  if (typeof View === 'undefined') { $('broken').hidden = false; return; }

  const RULE_IDS = Object.keys(RULE_NAMES);
  const SUPPLIES = { queue: 'Queue', pool: 'Pool' };
  const SUPPLY_TEXT = { queue: 'Fixed order', pool: 'You choose' };
  // Each rule has a color, as each difficulty has one in Flip Rings
  const RULE_COLORS = { neighbor: '#46628f', neighborMatch: '#5b7d4c', match: '#c48a2a', group: '#8c4d6d' };
  const PER_SET = LEVELS.neighbor.queue.length;
  const TOTAL = RULE_IDS.length * 2 * PER_SET;
  const SETTINGS = [
    ['shown', 'Stones shown in a queue', { all: 'All', 2: 'Next two', 1: 'Next one' }],
    ['look', 'Board', { kaya: 'Kaya', walnut: 'Walnut' }],
    ['theme', 'Theme', { auto: 'Same as device', light: 'Light', dark: 'Dark' }],
    ['volume', 'Sound', { off: 'Off', soft: 'Soft', normal: 'Normal' }],
    ['music', 'Music', { off: 'Off', soft: 'Soft', normal: 'Normal' }],
  ];
  const VOLUMES = { off: 0, soft: 0.5, normal: 1 };
  const MUSIC = { off: 0, soft: 0.5, normal: 1 };
  const LESSONS = [
    ['place', 'Place a stone', 'Click an empty crossing, or move with the arrow keys and press Enter.'],
    ['flip', 'Watch it change', null], // the second line depends on the play mode: see FLIP_NOTE
    ['undo', 'Take a stone back', 'Press the undo arrow at the top, or Z.'],
    ['solve', 'Solve it', 'Place both stones so the whole board is one color. Your last stone’s color is the one to aim for.'],
  ];
  const FLIP_NOTE = {
    neighbor: 'The stones right beside the new one flip to the other color.',
    neighborMatch: 'The stones right beside the new one turn into its color.',
    match: 'Every stone connected to the new one turns into its color.',
    group: 'Every stone connected to the new one flips to the other color.',
  };
  // The puzzle to practice on for each play mode: a two-stone queue puzzle
  const PRACTICE = {
    neighbor: { rule: 'neighbor', supply: 'queue', index: 2 },
    neighborMatch: { rule: 'neighborMatch', supply: 'queue', index: 1 },
    match: { rule: 'match', supply: 'queue', index: 1 },
    group: { rule: 'group', supply: 'queue', index: 1 },
  };
  // The puzzles that play by themselves behind the title: [rule, supply, level]
  const DEMOS = [['group', 'queue', 3], ['match', 'queue', 3], ['neighbor', 'queue', 4], ['neighborMatch', 'queue', 3]];

  let scene = 'title';       // 'title', 'puzzles', 'howto' or 'game'
  let learned = new Set(), resultTimer = 0, practice = false;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---- What's solved ----
  const idOf = (rule, supply, index) => `${rule}:${supply}:${index}`;
  const solvedIn = (rule, supply) => LEVELS[rule][supply].filter((_, i) => saved.solved[idOf(rule, supply, i)]).length;
  const totalSolved = () => RULE_IDS.reduce((n, r) => n + solvedIn(r, 'queue') + solvedIn(r, 'pool'), 0);
  const nextUnsolved = (rule, supply) => LEVELS[rule][supply].findIndex((_, i) => !saved.solved[idOf(rule, supply, i)]);
  const parse = id => { const [rule, supply, index] = id.split(':'); return { rule, supply, index: +index }; };
  const inProgress = () => !!(saved.last && saved.going[saved.last]?.moves.length);

  // ---- Themes and sound ----
  const prefersDark = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => saved.theme === 'dark' || (saved.theme !== 'light' && prefersDark.matches);
  function applyLook() {
    const dark = isDark(), on = saved.volume !== 'off';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    $('theme').setAttribute('aria-checked', dark);
    $('theme').title = dark ? 'Dark mode is on' : 'Dark mode is off';
    document.body.classList.toggle('muted', !on);
    $('sound').setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
    $('sound').title = on ? 'Sound is on' : 'Sound is off';
    Sound.volume = VOLUMES[saved.volume] ?? 1;
    Sound.music = MUSIC[saved.music] ?? 0.5;
    View.setLook(saved.look);
  }

  // ---- Going from screen to screen ----
  function show(next) {
    clearTimeout(resultTimer);
    $('done').hidden = true;
    document.body.classList.remove('finished');
    scene = next;
    document.body.dataset.now = next;
    for (const el of document.querySelectorAll('[data-scene]')) el.hidden = !el.dataset.scene.split(' ').includes(next);
    Game.setActive(next === 'game' || next === 'howto');
    Sound.hushed = next === 'title';
    if (next === 'title') startDemo(); else stopDemo();
    if (next === 'game' || next === 'howto') $('board').focus({ preventScroll: true });
  }

  function toTitle() {
    show('title');
    $('playLabel').textContent = inProgress() ? `Continue level ${parse(saved.last).index + 1}`
      : totalSolved() && nextUnsolved(saved.rule, saved.supply) >= 0 ? `Play level ${nextUnsolved(saved.rule, saved.supply) + 1}` : 'Play';
  }

  // (Not called play: that is the name of the rules' function, which the pictures and the demo use)
  function startPlaying() {
    if (inProgress()) return open(parse(saved.last));
    const next = nextUnsolved(saved.rule, saved.supply);
    if (next < 0) toPuzzles(); else open({ rule: saved.rule, supply: saved.supply, index: next });
  }

  // Opens a puzzle, where you left it if you're partway through
  function open({ rule, supply, index }) {
    const id = idOf(rule, supply, index);
    Object.assign(saved, { rule, supply, last: id });
    save();
    practice = false;
    show('game');
    Game.load({ rule, supply, index }, saved.going[id]);
    $('heading').textContent = `Level ${index + 1}`;
    $('subheading').textContent = `${RULE_NAMES[rule]} · ${SUPPLIES[supply]}`;
    refresh();
  }

  // ---- The stones in your hand, and the buttons on top ----
  function refresh() {
    const s = Game.state;
    if (!s.rule) return;
    $('queue').classList.toggle('pool', s.pooled);
    if (s.pooled) {
      $('queue').replaceChildren(...['b', 'w'].filter(color => s.left.includes(color)).map(color => {
        const item = document.createElement('li'), button = item.appendChild(document.createElement('button'));
        const count = s.left.split(color).length - 1;
        button.append(Object.assign(document.createElement('i'), { className: `stone ${color}` }), `× ${count}`);
        button.setAttribute('aria-label', `${color === 'b' ? 'Black' : 'White'}, ${count} left`);
        button.setAttribute('aria-pressed', color === s.next);
        button.onclick = () => { Game.choose(color); $('board').focus({ preventScroll: true }); };
        return item;
      }));
    } else {
      // Stones past the ones shown are face down, so you still see how many are left
      const shown = saved.shown === 'all' ? Infinity : +saved.shown;
      $('queue').replaceChildren(...[...s.left].map((color, i) => {
        const item = document.createElement('li');
        item.className = i < shown ? `stone ${color}` : 'stone hidden-stone';
        item.title = i >= shown ? 'Hidden' : color === 'b' ? 'Black' : 'White';
        item.setAttribute('aria-label', item.title);
        return item;
      }));
    }
    const name = c => (c === 'b' ? 'black' : 'white');
    $('status').textContent = s.left
      ? `${s.left.length} to place${s.pooled && !s.next ? ' · pick a stone' : ''}`
      : s.solved ? `Solved! Every stone is ${name(oneColor(s.board))}.` : 'Both colors are still on the board. Undo or restart.';
    $('undo').disabled = !s.canUndo;
    $('restart').disabled = !s.started;
  }

  // ---- The puzzle picker ----
  function toPuzzles() {
    show('puzzles');
    drawPuzzles();
  }
  function chip(title, about, on, onclick, color) {
    const b = document.createElement('button'), name = document.createElement('strong'), note = document.createElement('span');
    b.className = 'chip';
    if (color) b.style.setProperty('--chip', color);
    name.textContent = title; note.textContent = about;
    b.append(name, note);
    b.setAttribute('aria-pressed', on);
    b.onclick = onclick;
    return b;
  }
  function drawPuzzles() {
    const n = totalSolved();
    $('progress').textContent = n === TOTAL ? `All ${n} solved` : `${n} of ${TOTAL} solved`;
    $('rules').replaceChildren(...RULE_IDS.map(rule => chip(RULE_NAMES[rule],
      `${solvedIn(rule, 'queue') + solvedIn(rule, 'pool')} of ${PER_SET * 2}`, rule === saved.rule, () => { saved.rule = rule; save(); drawPuzzles(); }, RULE_COLORS[rule])));
    $('ruleText').textContent = RULE_TEXT[saved.rule];
    $('supplies').replaceChildren(...Object.keys(SUPPLIES).map(supply => chip(SUPPLIES[supply],
      `${SUPPLY_TEXT[supply]} · ${solvedIn(saved.rule, supply)} of ${PER_SET}`, supply === saved.supply, () => { saved.supply = supply; save(); drawPuzzles(); })));
    $('tray').style.setProperty('--chip', RULE_COLORS[saved.rule]);
    $('tray').style.setProperty('--rows', Math.ceil(PER_SET / 4));
    $('tray').replaceChildren(...LEVELS[saved.rule][saved.supply].map((level, i) => {
      const id = idOf(saved.rule, saved.supply, i), done = saved.solved[id], busy = saved.going[id]?.moves.length;
      const b = document.createElement('button'), number = document.createElement('strong'), about = document.createElement('span');
      const big = level.stones.length > 9; // a 13 x 13 board
      b.className = `level stone ${done ? 'w' : 'b'}${done?.clean ? ' clean' : ''}${busy && !done ? ' started' : ''}${big ? ' big' : ''}`;
      number.textContent = i + 1;
      const count = `${level.queue.length} ${level.queue.length === 1 ? 'stone' : 'stones'}`;
      about.textContent = busy ? 'Started' : done ? (done.clean ? 'No undo' : 'Solved') : (big ? `13×13 · ${level.queue.length}` : count);
      b.append(number, about);
      b.setAttribute('aria-label', `Level ${i + 1}, ${big ? 'big board, ' : ''}${count}. ${busy ? 'Started' : done ? (done.clean ? 'Solved without undo' : 'Solved') : 'Not solved'}`);
      b.onclick = () => open({ rule: saved.rule, supply: saved.supply, index: i });
      return b;
    }));
  }

  // Your results as text, for play testers to paste into the feedback form
  async function copyResults() {
    const lines = RULE_IDS.flatMap(rule => Object.keys(SUPPLIES).map(supply => {
      const each = LEVELS[rule][supply].map((_, i) => {
        const s = saved.solved[idOf(rule, supply, i)];
        return `#${i + 1}: ${s ? (s.clean ? 'yes*' : 'yes') : '-'}`;
      });
      return `${RULE_NAMES[rule]}, ${supply}: ${solvedIn(rule, supply)} of ${PER_SET} solved. ${each.join(', ')}`;
    }));
    const text = [...lines, '(* = solved without undo, - = not solved)'].join('\n'), b = $('copyResults');
    let copied = true;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // The old way, for browsers that don't allow it for a page opened from a folder
      const box = Object.assign(document.createElement('textarea'), { value: text });
      document.body.append(box);
      box.select();
      copied = document.execCommand('copy');
      box.remove();
      b.focus();
    }
    b.textContent = copied ? 'Copied!' : 'Couldn’t copy';
    setTimeout(() => { b.textContent = 'Copy my results'; }, 2000);
  }

  // ---- How to play: a puzzle to practice on. Your own puzzle is kept as you left it ----
  function toHowTo() {
    show('howto');
    practice = true;
    learned = new Set();
    Game.load(PRACTICE[saved.rule]);
    $('heading').textContent = 'How to play';
    $('subheading').textContent = `Practice · ${RULE_NAMES[saved.rule]}`;
    $('howRules').replaceChildren(...RULE_IDS.map(rule =>
      chip(RULE_NAMES[rule], '', rule === saved.rule, () => { saved.rule = rule; save(); restart(); }, RULE_COLORS[rule])));
    drawRuleCard();
    showLessons();
    refresh();
  }
  function showLessons() {
    const now = LESSONS.find(([id]) => !learned.has(id));
    $('lessons').replaceChildren(...LESSONS.map(lesson => {
      const [id, title, plain] = lesson, li = document.createElement('li'), about = plain || FLIP_NOTE[saved.rule];
      const name = document.createElement('strong'), text = document.createElement('span');
      name.textContent = title; text.textContent = about;
      li.append(name, text);
      if (learned.has(id)) { li.className = 'learned'; name.append(Object.assign(document.createElement('i'), { textContent: ' (done)' })); }
      else if (lesson === now) li.className = 'now';
      return li;
    }));
  }

  // A picture for each rule, drawn by the real rules: the board before, and after the black stone goes
  // where the dashed ring is. The stones that changed have a red ring
  const SAMPLES = {
    neighbor: { at: [4, 4], stones: [[4, 3, 'w'], [3, 4, 'b'], [5, 4, 'w'], [4, 5, 'w'], [2, 2, 'w'], [6, 6, 'b']] },
    neighborMatch: { at: [4, 4], stones: [[4, 3, 'w'], [3, 4, 'b'], [5, 4, 'w'], [4, 5, 'w'], [2, 6, 'w'], [6, 2, 'b']] },
    match: { at: [4, 4], stones: [[3, 4, 'w'], [2, 4, 'b'], [3, 5, 'w'], [3, 6, 'w'], [6, 2, 'w'], [5, 6, 'b']] },
    group: { at: [4, 4], stones: [[3, 4, 'w'], [2, 4, 'b'], [3, 5, 'w'], [3, 6, 'w'], [6, 2, 'w'], [5, 6, 'b']] },
  };
  function diagram(rule, after) {
    const keep = SIZE; setSize(9); // the pictures are 9 x 9, whatever board is showing
    try { return drawDiagram(rule, after); } finally { setSize(keep); }
  }
  function drawDiagram(rule, after) {
    const { at, stones } = SAMPLES[rule], NS = 'http://www.w3.org/2000/svg', C = 20, PAD = 12;
    let board = Array(SIZE * SIZE).fill(0);
    for (const [x, y, color] of stones) board[y * SIZE + x] = color;
    const where = at[1] * SIZE + at[0];
    const result = play(board, where, 'b', rule);
    if (after) board = result.board;
    const svg = document.createElementNS(NS, 'svg');
    const side = 5 * C + 2 * PAD;
    svg.setAttribute('viewBox', `0 0 ${side} ${side}`);
    svg.setAttribute('aria-hidden', 'true');
    const el = (name, attrs) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.append(e); return e; };
    const px = n => PAD + (n - 2) * C + C / 2; // columns and rows 2 to 6 are shown
    for (let n = 2; n <= 6; n++) {
      el('line', { x1: px(2), y1: px(n), x2: px(6), y2: px(n), class: 'grid' });
      el('line', { x1: px(n), y1: px(2), x2: px(n), y2: px(6), class: 'grid' });
    }
    board.forEach((color, i) => {
      const x = i % SIZE, y = Math.floor(i / SIZE);
      if (!color || x < 2 || x > 6 || y < 2 || y > 6) return;
      el('circle', { cx: px(x), cy: px(y), r: C * 0.45, class: `piece ${color}` });
      if (after && result.flipped.includes(i)) el('circle', { cx: px(x), cy: px(y), r: C * 0.45 + 2, class: 'changed' });
    });
    if (!after) el('circle', { cx: px(at[0]), cy: px(at[1]), r: C * 0.45, class: 'ghost' });
    return svg;
  }
  function drawRuleCard() {
    $('ruleCards').replaceChildren(...[saved.rule].map(rule => {
      const li = document.createElement('li'), text = document.createElement('div'), pictures = document.createElement('div');
      li.style.setProperty('--chip', RULE_COLORS[rule]);
      text.append(Object.assign(document.createElement('strong'), { textContent: RULE_NAMES[rule] }), Object.assign(document.createElement('span'), { textContent: RULE_TEXT[rule] }));
      const arrow = Object.assign(document.createElement('b'), { textContent: '→' });
      pictures.className = 'pictures';
      pictures.append(diagram(rule, false), arrow, diagram(rule, true));
      li.append(text, pictures);
      return li;
    }));
  }

  // ---- What happens as you play ----
  Game.onChange = kind => {
    const s = Game.state;
    if (scene === 'game') {
      const id = idOf(s.rule, s.supply, s.index);
      if (kind === 'place' || kind === 'undo') {
        if (s.solved) {
          // Saved the moment the last stone goes down, so leaving early doesn't lose it
          delete saved.going[id];
          saved.solved[id] = { clean: !!(saved.solved[id]?.clean || s.undos === 0) };
        } else if (s.started) saved.going[id] = Game.progress();
        else delete saved.going[id];
        save();
      }
    } else if (scene === 'howto') {
      if (kind === 'place') { learned.add('place'); if (s.last?.flipped.length) learned.add('flip'); }
      if (kind === 'undo') learned.add('undo');
      if (s.solved) learned.add('solve');
      showLessons();
    }
    refresh();
  };
  Game.onSolved = () => {
    const s = Game.state;
    $('doneAbout').textContent = practice ? 'Practice puzzle' : `${RULE_NAMES[s.rule]} · ${SUPPLIES[s.supply]} · Level ${s.index + 1}`;
    $('placed').textContent = s.total;
    $('undoCount').textContent = s.undos;
    $('setBox').hidden = practice;
    $('setCount').textContent = `${solvedIn(s.rule, s.supply)} of ${PER_SET}`;
    const last = s.index + 1 === PER_SET, allDone = !practice && solvedIn(s.rule, s.supply) === PER_SET;
    $('remark').textContent = practice ? 'Now try a real one.'
      : [s.undos === 0 ? 'No undos needed.' : '', allDone ? 'Set complete!' : ''].filter(Boolean).join(' ');
    $('next').textContent = practice ? 'Start playing' : last ? 'All puzzles' : 'Next level';
    $('donePuzzles').hidden = practice || last;
    $('done').hidden = false;
    document.body.classList.add('finished');
  };

  function restart() {
    if (scene !== 'game' && scene !== 'howto') return;
    $('done').hidden = true;
    document.body.classList.remove('finished');
    if (scene === 'howto') toHowTo(); else Game.restart();
    refresh();
  }
  function next() {
    const s = Game.state;
    if (practice) return startPlaying();
    if (s.index + 1 < PER_SET) open({ rule: s.rule, supply: s.supply, index: s.index + 1 });
    else toPuzzles();
  }

  // ---- Settings ----
  function optionRow([key, name, choices]) {
    const set = document.createElement('fieldset'), legend = document.createElement('legend'), row = document.createElement('div');
    legend.textContent = name;
    // A track with a stop for each choice, and one stone that slides to yours
    const values = Object.keys(choices), slide = value => row.style.setProperty('--at', values.indexOf(value));
    row.className = 'track';
    row.style.setProperty('--n', values.length);
    slide(String(saved[key]));
    for (const [value, text] of Object.entries(choices)) {
      const label = document.createElement('label'), input = document.createElement('input');
      Object.assign(input, { type: 'radio', name: `settings-${key}`, id: `settings-${key}-${value}`, value, checked: String(saved[key]) === value });
      input.onchange = () => { slide(value); choose(key, value); };
      label.append(input, Object.assign(document.createElement('span'), { textContent: text }));
      row.append(label);
    }
    row.append(document.createElement('b'));
    set.append(legend, row);
    return set;
  }
  function showSettings() {
    $('options').replaceChildren(...SETTINGS.map(optionRow));
    $('erase').textContent = 'Erase all my results';
    $('erase').classList.remove('sure');
    $('erase').disabled = !totalSolved() && !Object.keys(saved.going).length;
  }
  function choose(key, value) {
    saved[key] = value;
    if (key === 'volume' && value !== 'off') saved.lastVolume = value;
    save();
    applyLook();
    if (key === 'volume') { Sound.hushed = false; Sound.sample(); Sound.hushed = scene === 'title'; }
    if (key === 'shown') refresh();
  }
  function openSettings() {
    showSettings();
    $('settings').showModal();
  }
  function erase() {
    const b = $('erase');
    if (!b.classList.contains('sure')) {
      b.classList.add('sure');
      b.textContent = 'Really erase them? Press again';
      return;
    }
    saved.solved = {}; saved.going = {}; saved.last = null;
    save();
    showSettings();
    if (scene === 'title') toTitle();
    if (scene === 'puzzles') drawPuzzles();
    if (scene === 'game') open(parse(idOf(Game.state.rule, Game.state.supply, Game.state.index)));
  }

  // ---- The title screen's puzzle, playing itself ----
  let demoToken = 0, demoStep = 0;
  function startDemo() {
    const token = ++demoToken;
    const runLevel = () => {
      if (token !== demoToken) return;
      const [rule, supply, index] = DEMOS[demoStep++ % DEMOS.length], level = LEVELS[rule][supply][index];
      let board = readBoard(level.stones);
      View.setBoard(board);
      if (calm) { // no motion: just a solved board
        level.answer.forEach((at, n) => { board = play(board, at, level.queue[n], rule).board; });
        View.setBoard(board);
        return;
      }
      let n = 0;
      const step = () => {
        if (token !== demoToken) return;
        if (n >= level.answer.length) {
          View.celebrate(level.answer[level.answer.length - 1]);
          setTimeout(runLevel, 3600);
          return;
        }
        const at = level.answer[n], color = level.queue[n++];
        const result = play(board, at, color, rule);
        board = result.board;
        const ripple = rule === 'match' || rule === 'group' ? distances(at, board) : null;
        View.apply(board, { placed: at, flipped: result.flipped, ripple });
        setTimeout(step, 2400);
      };
      setTimeout(step, 1800);
    };
    runLevel();
  }
  function stopDemo() { demoToken++; }

  // ---- Getting going ----
  $('play').onclick = startPlaying;
  $('toPuzzles').onclick = $('donePuzzles').onclick = toPuzzles;
  $('toHowTo').onclick = toHowTo;
  $('toSettings').onclick = $('settingsButton').onclick = openSettings;
  $('menuButton').onclick = $('puzzlesBack').onclick = $('howToBack').onclick = toTitle;
  $('howToPlay').onclick = startPlaying;
  $('copyResults').onclick = copyResults;
  $('undo').onclick = () => { Game.undo(); $('board').focus({ preventScroll: true }); };
  $('restart').onclick = $('again').onclick = restart;
  $('next').onclick = next;
  $('sound').onclick = () => choose('volume', saved.volume === 'off' ? saved.lastVolume : 'off');
  $('theme').onclick = () => choose('theme', isDark() ? 'light' : 'dark');
  $('closeSettings').onclick = () => $('settings').close();
  $('settings').onclick = e => { if (e.target === $('settings')) $('settings').close(); };
  $('erase').onclick = erase;
  prefersDark.addEventListener('change', applyLook);
  // Browsers only start sound after a click or key press, so the music starts with the first one
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => Sound.unlock(), { capture: true });
  addEventListener('keydown', e => {
    if ($('settings').open || e.repeat || e.target.matches?.('select, textarea')) return;
    if (e.key === 'Escape' && scene !== 'title') toTitle();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (scene !== 'game' && scene !== 'howto') return;
    if (key === 'z') Game.undo();
    if (key === 'r') restart();
    if (key === 'b' || key === 'w') Game.choose(key);
  });

  applyLook();
  for (const b of document.querySelectorAll('.menu button')) b.disabled = false;
  toTitle();
})();
