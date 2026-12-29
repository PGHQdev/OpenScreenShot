# Contributing to One Frame

Thanks for your interest in contributing! 🎉 One Frame is an open-source Chrome and Firefox
extension, and we welcome bug reports, feature ideas, and pull requests.

## Getting set up

1. Fork and clone the repo.
2. Install Node.js 22.19+ and pnpm 10.33.0.
3. Run `pnpm install --frozen-lockfile`.
4. Run `pnpm run icons` to generate the extension icons.
5. Run `pnpm run dev` and load `dist/` as an unpacked extension (see [README](./README.md)).

## Development workflow

- **TypeScript strict mode** is on. Please keep types clean — no `any` unless justified in a comment.
- Design values live in `src/shared/tokens.css`, the single source. Stylesheets read the custom
  properties; canvas code imports `src/shared/design-tokens.ts`, which `pnpm run tokens` generates
  from that CSS (`pnpm run build` runs it too). Edit the CSS, regenerate, and commit both — a test
  fails when the generated module is stale. Don't hard-code hex values.
- Run the checks locally before pushing:

  ```bash
  pnpm lint
  pnpm typecheck
  pnpm test
  pnpm run build
  ```

- Format with `pnpm run format` (Prettier).

## Commit messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(capture): scroll-and-stitch full-page capture
fix(popup): correct focus ring color in dark mode
docs(readme): add install instructions
chore(deps): bump vite to 7.3
```

## Branching

- Branch from `main`: `feat/...`, `fix/...`, `chore/...`.
- Keep PRs focused. One feature or fix per PR.
- Rebase onto `main` before requesting review.

## Pull requests

- Describe what changed and why.
- Include screenshots/GIFs for UI changes.
- Add or update tests where reasonable.
- Make sure CI is green.

## Milestones

We build in milestones (see [ROADMAP.md](./ROADMAP.md)). If you'd like to take on a chunk of work, open an issue first to discuss scope.
