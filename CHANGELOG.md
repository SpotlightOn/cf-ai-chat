# Changelog

All notable changes to this project are documented here, following
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Markdown answers: code blocks with language and copy button, tables, lists, quotes, links.
- Free toggle that hides paid-plan and AI Gateway models.
- AI Gateway models in the selector when the toggle is off, grouped by Chat/Image and billing.
- Loading skeleton in the model selector.
- `BASIC_AUTH_USER`, `BASIC_AUTH_PASSWORD` and `WORKERS_PAID` variables.

### Changed

- Model list from the Workers AI catalog, without deprecated, non-chat or unavailable models.
- Basic auth credentials come from the environment; the Worker refuses requests when unset.
- The project uses `cf` instead of Wrangler.

### Fixed

- AI errors show the upstream message and a matching status instead of a generic 500.

## [1.0.1] - 2026-11-25

- Node 24 and a dynamic model list from the Workers AI catalog.
- CI workflows for deploy, lint, build, CodeQL and Socket; model info dialog.

## [1.0.0] - 2026-10-26

- Chat UI for Workers AI text and image models, served by one Worker behind Basic Auth.
