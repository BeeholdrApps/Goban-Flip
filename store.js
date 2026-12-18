// What's kept between visits. Add ?test to the address to try things without touching your real
// results. This runs before everything else, so the other files can read `saved` as they start.
//
// solved: { 'group:queue:3': { clean: true } } for every puzzle you've solved. clean means that once
//         you solved it without using undo.
// going:  the puzzles you're partway through: { moves: [[crossing, color], ...], undos }
// last:   the puzzle you played most recently, so the title screen can offer to continue it
const STORE_KEY = new URLSearchParams(location.search).has('test') ? 'goban-flip-test' : 'goban-flip';

const saved = {
  theme: 'auto',            // 'auto', 'light' or 'dark'
  volume: 'normal',         // 'off', 'soft' or 'normal'
  lastVolume: 'normal',
  music: 'soft',            // the background music: 'off', 'soft' or 'normal'
  shown: 'all',             // how many queue stones to show: 'all', '2' or '1'
  look: 'kaya',             // the board: 'kaya' or 'walnut'
  rule: 'neighbor', supply: 'queue', // the set the puzzle picker is showing
  last: null, solved: {}, going: {},
};

(function load() {
  let text = null;
  try { text = localStorage.getItem(STORE_KEY); } catch { /* nothing kept */ }
  if (text) {
    try { Object.assign(saved, JSON.parse(text)); } catch { /* start fresh */ }
    return;
  }
  // The first visit: bring over what the early prototype kept, so nobody loses their checkmarks
  try {
    const old = key => localStorage.getItem(`goban-flip-3d-${key}`);
    if (old('look')) saved.look = old('look');
    if (old('shown')) saved.shown = old('shown');
    if (old('rule')) saved.rule = old('rule');
    if (old('mode')) saved.supply = old('mode');
    if (old('sound') === 'off') saved.volume = 'off';
    for (const rule of ['neighbor', 'neighborMatch', 'match', 'group']) {
      for (const supply of ['queue', 'pool']) {
        for (const n of JSON.parse(old(`solved-${rule}-${supply}`) || '[]')) saved.solved[`${rule}:${supply}:${n}`] = { clean: false };
      }
    }
  } catch { /* nothing to bring over */ }
})();

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch { /* play without saving */ }
}
