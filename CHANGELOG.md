# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); the version comes from
`package.json`.

## [Unreleased]

### Added

- Chat answers render as Markdown: fenced code blocks with a language label and a copy
  button, tables, task lists, headings, quotes and links.
- Free toggle next to the model selector; it hides models that need the Workers Paid
  plan or AI Gateway credits.
- Third-party AI Gateway models (text and image) in the model list when the toggle is
  off.
- `BASIC_AUTH_USER`, `BASIC_AUTH_PASSWORD` and `WORKERS_PAID` worker variables,
  documented in `.dev.vars.example` and the README.
- Chat and image endpoints answer `402` for a model that needs paid entitlement,
  `400` for a model that rejects the request, `409` for a removed model.
- README badges for the CI status and the stack.
- `workflow_dispatch` trigger on the Lint and Build workflows.

### Changed

- Model list comes from the account's Workers AI catalog; models past their planned
  deprecation date, models with a non-chat schema and models the account cannot run
  are left out.
- Basic auth reads its credential from the environment and compares both sides through
  a SHA-256 digest; without the variables set, the Worker serves nothing.
- CI installs Node.js and dependencies with `pnpm/setup`; the build runs on Linux only.
- Every workflow declares `permissions`, a concurrency group and a job timeout.

### Fixed

- Issue auto-assign targeted a user who is not an assignee of the repository.

## [1.0.1] - 2026-11-25

- Node 24 and a dynamic model list from the Workers AI catalog.
- CI workflows for deploy, lint, build, CodeQL and Socket; preview of the selected
  model's catalog data.

## [1.0.0] - 2026-10-26

- Chat UI for Workers AI text and image models, served by a single Worker behind
  Basic Auth.
