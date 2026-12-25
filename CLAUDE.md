# Pooch Adventures

## The game

A short, friendly 3D action-adventure for desktop browsers, played with keyboard and mouse or a gamepad.

**Purpose:** a small adventure that anyone from 8 to 100 can finish and smile at. It should be cute, funny and
forgiving. When a choice is between harder and friendlier, choose friendlier.

**Story:** the player is Tumble, a sleek greyhound courier in a cowboy outfit. The great bell of Saltwick has gone
quiet, and without it everyone's bad habits have got out of hand. Tumble crosses Saltwick Hills to the Sleepy
Belfry, finds the Echo Whistle, cheers up Mayor Bongwell, who switched the bell off, and rings it again.

**Bunting Fort** is an optional level, open from the start and never needed for the story. Tumble finds the village flag
in the last room and carries it back to the pole in the first. Nothing in it may need the Echo Whistle or a key.

### Core loop

Explore, follow the goal shown on screen, get past or cheer up whoever is in the way, solve one small puzzle per
room, and collect treats.

### Mechanics

- **Greyhound Dash:** twice the running speed for up to 3 seconds. Every dash leaves Tumble tired and slow for a
  moment, and a longer dash needs a longer rest. A tired Tumble can still jump every required gap.
- **Moving:** run, jump, roll and lock on. Jumps are forgiving: late presses count and near misses reach the ledge.
- **Bops and blocking:** up to three swings of a rolled-up bedroll, which can also be held up to block.
- **Tennis balls:** carry up to three. They never hurt anyone. A thrown ball distracts enemies, so a player can get
  past without bopping. Baskets refill, so nobody runs out for good.
- **Echo Whistle:** found halfway. It rings chimes, wakes sleeping platforms and Snoozles, shatters cracked glass
  and spoils the Mayor's song.
- **Puzzles:** floor plates, push blocks, a key and its door, chimes, cracked glass and moving platforms.
- **Treats:** collectables that also restore health.
- **Naps:** at zero health Tumble naps and wakes at the last cushion with all progress kept. Falling costs nothing
  and puts Tumble back on safe ground.
- **Difficulty:** Relaxed (the default) or Adventurous, changeable at any time.
- **Saving:** automatic, in the browser.

### Enemies

Enemies are lovable pests with one bad habit. Nobody is ever killed: enough bops knock the bad mood out of them, then
they say sorry and stay in the world as friends. Every enemy gives a clear warning and reacts to a tennis ball.

| Enemy | Bad habit | What it does | Tennis ball | As a friend |
|---|---|---|---|---|
| Grabbit, a crab | Greedy | Snatches treats and runs | Hugs it | Gives treats |
| Huffmoth, a moth | Grumpy | Huffs that push you back | Huffs at it and chases it | Its breeze lifts you to ledges |
| Snoozle, a dormouse | Lazy | Sleeps in the way until whistled awake; its yawns tire you | Shuffles over and curls up around it | Moves aside |
| Mayor Bongwell, a walrus | Show-off | The boss: three short phases in a bubble that bops bounce off | Balances it, which opens him to bops | Lets you ring the bell |

### Design rules

- Keep it original. Share only the conventions of the genre, and never copy names, characters, levels, art, sound or
  music from other games.
- No blood, death, guns or harsh failure.
- Teach one idea at a time, somewhere safe, before testing it. No mazes.
- The player must never get stuck, whatever they carry and however tired they are.
- Write short, plain sentences. Never rely on colour or sound alone.
- Keep old saved games working.

The numbers behind all this are in `src/rules/tuning.ts` and `src/rules/difficulty.ts`, and the story is in
`src/levels/story.ts`. `README.md` lists the controls.

## Branches and pull requests

Every change reaches `main` through a pull request. Never commit or push to `main` directly.

1. Start a branch from an up-to-date `main`, named `type/short-description`, for example `feat/huffmoth`.
2. Keep to one feature or fix per pull request.
3. Before pushing, run `npm run build`, `npm test` and `npm run test:e2e`. All must pass.
4. Open the pull request with a Conventional Commits title. Say what changed for players, how it was tested
   and what was not, and link issues with `Closes #123` so that they close on merge.
5. The owner reviews and merges. Claude never merges unless asked to.

Squash the commits, so that every pull request becomes one commit on `main`. If it holds several features or fixes,
list the others in the commit message, each as its own Conventional Commits line with a blank line around it.
release-please then gives each one its own line in the changelog.

## Commits

Always use [Conventional Commits](https://www.conventionalcommits.org): `type(optional-scope): summary`.
Pull request titles follow the same format, because the squash merge turns them into commit messages.
We plan to use release-please, which reads these messages to choose version numbers and write the changelog.

- `feat` and `fix` are for changes that players notice. Otherwise use `docs`, `test`, `refactor`, `perf`,
  `build`, `ci`, `chore` or `style`.
- Mark breaking changes with `!` after the type or a `BREAKING CHANGE:` footer, for example when old saved
  games stop working.
- Make one pull request per feature or fix where possible, so that the changelog is useful.

Examples:

```
feat(enemies): add Huffmoth
fix(input): recapture the mouse after a refusal
feat(save)!: replace the saved game format
```
