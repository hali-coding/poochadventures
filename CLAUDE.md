# Pooch Adventures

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
