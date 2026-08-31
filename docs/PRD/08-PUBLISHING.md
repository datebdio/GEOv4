# Publishing PRD

## Goal

Prepare channel-specific content and maintain an auditable publication record.

## Phase 1

- Channel templates for Zhihu, Baijiahao, Toutiao and Sohu.
- Export Markdown, HTML, DOCX and an asset package.
- Manual publication record with account, time, URL and notes.

## Phase 2

- Optional connectors through `publisher-sdk`.
- Official APIs first; browser automation isolated as replaceable plugins.
- Idempotency keys, draft/publish distinction and failure evidence.
- Publisher account registry for Zhihu, Baijiahao, Toutiao and Sohu.
- One-time interactive authentication bootstrap using isolated browser profiles.
- Session health states: `ready`, `authentication_required`, `unknown`, `error`.
- API/database must never persist plaintext passwords or raw browser cookies.

## Acceptance

An approved version can be exported for a channel, recorded as published and
linked to a valid URL without creating duplicate records.

For browser-connected publishing, an enterprise user can register a publishing
account, check whether its isolated browser session is authenticated, and use
that account for draft/publish dispatch without storing credentials in the main
application database.
