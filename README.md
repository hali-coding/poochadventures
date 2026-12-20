# Pooch Adventures

An original, friendly 3D adventure for the browser, starring Tumble, a greyhound in a cowboy hat.
Built with TypeScript, Vite 8.4.4, Babylon.js and Havok physics.

**Status:** milestone 2. The practice paddock now has Grabbits to cheer up, bedroll bops and blocking,
tennis balls, treats, cushions to rest on and a choice of difficulty.

```
npm install
npm run dev        # play at the address it prints
npm test           # game rules
npm run build      # type-check and build to dist/
npm run test:e2e   # browser tests; needs Google Chrome and a fresh build
```

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move / look | WASD / mouse or arrows | Left / right stick |
| Jump | Space | Bottom button |
| Dash | Hold Shift | Right trigger |
| Bop (up to 3 in a row) | Left click or F | Left button |
| Block | Right click or V | Right bumper |
| Throw a ball (hold to aim) | E | Left bumper |
| Roll | C | Right button |
| Lock on / change target | Q / Z, X or wheel | Left trigger / flick right stick |
| Camera behind | R | Press right stick |
| Pause and settings | P or Esc | Start |

F3 shows the frame rate. To change how the game feels, edit `src/rules/tuning.ts`.
Adding `?debug` to the address exposes `window.__game` for the automated tests.
