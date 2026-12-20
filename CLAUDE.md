# Pooch Adventures

## Commits

Always use [Conventional Commits](https://www.conventionalcommits.org): `type(optional-scope): summary`.
Pull request titles follow the same format, because a squash merge turns them into commit messages.
We plan to use release-please, which reads these messages to choose version numbers and write the changelog.

- `feat` and `fix` are for changes that players notice. Otherwise use `docs`, `test`, `refactor`, `perf`,
  `build`, `ci`, `chore` or `style`.
- Mark breaking changes with `!` after the type or a `BREAKING CHANGE:` footer, for example when old saved
  games stop working.
- Make one commit per feature or fix, so that the changelog is useful.

Examples:

```
feat(enemies): add Huffmoth
fix(input): recapture the mouse after a refusal
feat(save)!: replace the saved game format
```
