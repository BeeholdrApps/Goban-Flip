# Goban Flip 3D

A 9×9 Go-board puzzle. Place every stone you're given; stones change color by a rule. Win when every stone on the board is one color (the last stone's color).

Runs offline: double-click `index.html`. No server, no internet.

## Puzzles
Four rules (Neighbor Flip, Neighbor Match, Group Match, Group Flip) × two supplies (Queue = fixed order, Pool = you pick the color) × 11 levels = 88 levels. Levels 1–8 are 9×9; levels 9–11 are on a 13×13 board with more stones and longer queues (`levels13.js`, made with `tools/big.js`).

## Screens
Title (Play/Continue, Puzzles, How to play, Settings, with a live demo board), Puzzles (rule and supply chips, solved tray, red dot = solved without undo, Copy my results), How to play (pick a play mode, then see its rule diagram and 4 lessons on a practice puzzle for that mode), the game with a hand panel, a result card, and a Settings dialog (stones shown, board Kaya/Walnut, theme, sound, Erase all my results).

## Controls
Click or arrows + Enter/Space to place. Undo: Z. Restart: R. Pool: B / W pick a color. Esc: back to the title.

## Files
- `store.js` saved progress and settings (localStorage `goban-flip`; `?test` uses `goban-flip-test`)
- `rules.js`, `levels.js` rules and the 64 levels
- `game.js` DOM-free engine (`Game`)
- `screens.js` menus, panels and dialogs
- `view.js` three.js board, stones, wood grain, flip animation
- `sound.js` Web Audio stone sounds (filtered noise fitted to a reference recording) and the generative background music (a shamisen line in the hirajoshi scale, with flute, temple bell and a soft drone, with a Music setting: Off, Soft, Normal). The title demo plays its stone sounds too, once the browser has allowed sound
- `tools/finder.html`, `tools/solver.js` level finder and solution counter (open `finder.html`; uses `../rules.js`)
- `vendor/three.js` bundled three.js, `style.css`, `index.html`

## Notes
- The built-in preview pane mutes audio; test sound in Chrome or Edge.
- Verified: all 64 levels solve through the real game handlers.
