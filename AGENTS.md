# Project rules

## Never start the dev server

- Do not run `cf dev` (or `vite`, `wrangler dev`) yourself, in the foreground or in the
  background. The owner runs it, so they stay able to stop and restart it.
- When a running server is needed to verify something, ask the owner to start or
  restart it and report the result. Verification without a server: `pnpm lint`,
  `pnpm build`, and reading the code.

## CSS uses BEM

- Class names: `block`, `block__element`, `block--modifier`. Lowercase, hyphens inside a
  word, no abbreviations (`mp-dot` is wrong, `picker__skeleton-dot` is right).
- Blocks in `src/App.css`: `app`, `topbar`, `picker`, `chat`, `empty`, `message`, `typing`,
  `alert`, `composer`, `info`, `markdown`.
- Every styled node carries its own class in the markup. Tag selectors are not used on our
  own JSX; the only descendant selectors allowed are a modifier scoping its block
  (`.message--user .message__content`) and structural edges (`.markdown > :first-child`).
- `src/index.css` holds resets and custom properties only; sizes and colours shared by
  several rules live there as variables (`--picker-control-width`, `--font-mono`).
- Keyframes are prefixed by their block: `picker-skeleton-pulse`, `typing-bounce`,
  `composer-spin`, `message-enter`.
- No `style={}` in components and no `!important`.
- When a class is renamed, update the rule and the markup in the same commit; then check
  that no class is used without a rule and none is styled without use:
  `grep -oE "className=.\{?\`?\"[A-Za-z0-9_ -]+" src/*.tsx` against
  `grep -oE "^\.[a-z][a-z0-9_-]*" src/App.css`.
