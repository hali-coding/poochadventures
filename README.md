# Pooch Adventures

An original, friendly 3D adventure for the browser, starring Tumble, a greyhound in a cowboy hat.
Built with TypeScript, Vite 8.4.4, Babylon.js and Havok physics.

**Status:** milestone 3. The story can be played from start to finish, with simple shapes standing in for
the final art: Saltwick village, the crossing, the five rooms of the Sleepy Belfry, the Echo Whistle and the bell.
The game saves by itself in the browser. Add `?level=arena` to the address for the practice paddock, which never saves.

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
| Talk or use | E | Left button |
| Echo Whistle, once found | T | Top button |
| Roll | C | Right button |
| Lock on / change target | Q / Z, X or wheel | Left trigger / flick right stick |
| Camera behind | R | Press right stick |
| Pause and settings | P or Esc | Start |

F3 shows the frame rate. To change how the game feels, edit `src/rules/tuning.ts`.
Adding `?debug` to the address exposes `window.__game` for the automated tests.
