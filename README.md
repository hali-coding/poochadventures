# Pooch Adventures

An original, friendly 3D adventure for the browser, starring Tumble, a greyhound in a cowboy hat.
Built with TypeScript, Vite, Babylon.js and Havok physics.

**Status:** milestone 4. The story can be played from start to finish, with simple shapes standing in for
the final art: Saltwick village, the crossing, the Sleepy Belfry, the Echo Whistle and the bell. Along the way are
greedy Grabbits, grumpy Huffmoths, sleepy Snoozles and Mayor Bongwell, who all turn friendly in the end.
Bunting Fort, west of the village, is an optional level: find the village flag and bring it back to its pole.
The game saves by itself in the browser. Add `?level=arena` to the address for the practice paddock, which never saves.

```
nvm use            # or install Node 26 yourself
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
| Pause and settings | 1, P or Esc | Start |
| Choose a menu button | Mouse, or Tab and Enter | D-pad or left stick, then bottom button |

To begin again from scratch, pause and choose **Start a new game**. It asks first, because it replaces the saved game.

F3 shows the frame rate. To change how the game feels, edit `src/rules/tuning.ts`.
Adding `?debug` to the address exposes `window.__game` for the automated tests.

## Pull requests

Every pull request gets a build, the unit tests and a workflow check, which must pass before merging. The browser
tests are optional: comment `/browser-tests` to run them on GitHub, without the two frame rate tests.

## Deployment

GitHub Actions builds the game and uploads it to a shared web server (`.github/workflows/deploy.yaml`).

- **Test**, https://pooch-test.halicode.com: updated by every merge to `main` that changes the game.
- **Production**, https://pooch.halicode.com: started by hand, after trying the test site. On GitHub, choose
  **Actions → Deploy (sysweb1) → Run workflow**, or run `gh workflow run deploy.yaml -f environment=prod`.
- **Rollback:** do the same with an earlier commit on `main`, for example `-f ref=1a2b3c4`.

The nginx settings are in `deploy/nginx/` and are installed by the same workflow.
