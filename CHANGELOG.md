# Changelog


## Unreleased

### Changed
- Final closure evidence recorded in `docs/REVIEW_STATUS.md`: all five remaining manual acceptance tests passed live on production on 28 December 2026 (revoked-session API denial, all-device revocation with admission, sign-out/Back/protected routes in both themes, real password reset with sign-in and reused-link rejection rotating the exposed password, profile-photo upload/sync/remove in both themes and across devices). Original 24 December criteria are satisfied or explicitly deferred (retention, server-side ingestion validation, benchmark limitations, free-tier demo). Feature development is frozen; DocChat is in security-only maintenance.

### Security
- Final security closure audit against the 24 December review (see `docs/REVIEW_STATUS.md`): chat reserves the durable AI quota before semantic retrieval embeds the query, and index-document reserves a chunk-scaled estimate before embedding, so quota-denied requests trigger no Gemini spend; account deletion caps its request body at 16 KB before parsing. A daily GitHub Actions uptime workflow checks production availability and security headers on existing free infrastructure.

### Changed
- Cursor trail (Fluid Blue) refined globally: blob diameter halved from 90-140px to 45-70px, peak opacity softened (light 0.28 to 0.16, dark 0.45 to 0.25) and the mid-gradient core gentler (0.8 to 0.5), so the trail no longer overpowers text or buttons. Colours, spawn spacing, movement, fade timing, cursor and click ripple are unchanged.

### Fixed
- Flaky full-suite test timeouts: Testing Library async queries now wait up to 5s (via `tests/setup.ts`) instead of the 1s default, per-test/hook timeouts are 20s, and page-transition snapshot waits no longer override the global timeout with 2s. Real-timer crossfades and lazy workspace renders were exceeding the short defaults under parallel-worker CPU load while passing in isolation; no assertion, UI or security behaviour changed.
- Device-limit password copy now reads "Enter your current password" with a "Current password" placeholder, after the live Safari retest on 28 December 2026 confirmed password confirmation, CAPTCHA and individual remote session revocation work in production. Layout, authentication logic and security controls are unchanged; all-device revocation, revoked-session denial, password reset and sign-out/theme live checks remain pending in `docs/REVIEW_STATUS.md`.
- Password re-authentication errors are now classified by Supabase error code in session revocation and account deletion: only `invalid_credentials` is reported as a wrong password and counts toward the attempt limit; CAPTCHA rejection, rate limiting (429) and upstream failures return distinct codes with redacted structured logging (upstream code/status only). Legacy fixed-colour auth rules are scoped to the ocean auth container so they cannot leak onto themed screens such as the device limit.
- Device-limit revocation could fail after successful CAPTCHA verification: the screen submitted without a live Turnstile token (expired or already consumed), reused the spent single-use token on retry, silently swallowed blocked/target-not-found results, and the shared function client retried password/CAPTCHA 401 responses, resending the spent token and counting a second password attempt per click. Revocation now requires a live token, remounts the widget after every attempt, surfaces blocked errors, and only stale-token 401 responses are retried. Turnstile expiry/timeout clears the stored token and resets the widget. Device-limit headings and labels use explicit semantic text tokens for dark-mode contrast. No session-limit, authentication or layout changes.

### Added
- Profile picture in Settings > Account: upload, change or remove a JPEG, PNG or WebP photo (maximum 2 MB) with a preview dialog, synchronised across Settings, the sidebar and the account popover and persisted across sessions and devices. Photos live in a private owner-scoped Supabase Storage `avatars` bucket (migration `20261228000100_profile_avatars.sql`, to be applied to production) and render through short-lived signed URLs; image content is validated server-side in the avatar Netlify function, replaced and removed photos are cleaned up, and account deletion removes the avatar folder too. Until the migration is applied, uploads report storage as unavailable and the rest of the app is unaffected.
- Live authentication retest evidence recorded for 28 December 2026: third-session blocking, individual remote revocation, new-session admission and revoked-session access denial on reload all passed in production. API-level revoked-session denial, all-device revocation, real password reset and sign-out/protected-route checks in both themes remain pending in `docs/REVIEW_STATUS.md`.
- RLS mutation acceptance completed for the original 24 December 2026 review: all six deliberate breakages (RLS disabled on chat_messages/document_chunks, chat_files/document_chunks insert policies allow anything, chat_messages delete open to everyone, storage insert allows any folder, anon execute on replace_chat_messages, file_uploads select open to everyone) reproduced against isolated PostgreSQL 16 + pgvector, each failing the isolation suite with its named expected security assertion. Mutation checks now enforce the expected assertion (unrelated SQL errors fail the script), the unmodified suite runs twice in a row on the same database before the mutations and again after rollback, and two isolation mutations prove the document_chunks halves independently (16 mutations total). No production policies or UI changed. See `docs/REVIEW_STATUS.md`.
- Authenticated streaming benchmark evidence recorded: frozen v1.0.0 run from `/app/eval` at deployed revision `77f2766` completed 24/24 cases with 0 failed requests, pass rate 24/24, fact recall 22/22, citation accuracy 24/24, abstention 1/1 and security 1/1. TTFT n=24 p50 4878 ms p95 7960 ms; full response n=24 p50 5575 ms p95 8234 ms. Redacted JSON in `docs/eval-production-results-v1.0.0-2026-12-27.json`; single run over a small synthetic corpus, model override not client-verifiable, no Recall@k or baseline-comparison claim. See `docs/EVAL_PRODUCTION.md`.
- Authenticated benchmark runner at `/app/eval`: hidden lazy operator-only page sharing the frozen v1.0.0 case loop and scoring with the `eval:live` CLI, mandatory corpus hash verification, explicit Run/Stop with progress, and redacted JSON export. Access is enforced server-side through the `BENCHMARK_OPERATOR_EMAILS` / `BENCHMARK_OPERATOR_USER_IDS` allowlist and fails closed when unset; benchmark requests still use normal auth, session, quota and rate limits. Latency percentiles now cover successful responses only and report sample counts alongside a failed-request count.
- Streaming evaluation attempt recorded: benchmark v1.0.0 preflight and dry-run passed, but the authenticated `eval:live` run was blocked before any request because secure environment variables were absent, so no TTFT, p50/p95 or per-metric streaming figures are claimed.
- Security audit remediation: revoked-key secret-scanning alert resolved as revoked, stale Dependabot branches removed, major dependency upgrades deferred pending individual assessment, SECURITY.md and REVIEW_STATUS.md refreshed with verified 2026-12-27 evidence.
- GitGuardian incident 44253977 investigated: the flagged password-like string from PR #162 was a synthetic fixture in mocked session tests, not a real credential. Affected tests now use locally generated synthetic password fixtures; no suppression or history rewrite. See `SECURITY.md`.
- Frozen benchmark v1.0.0 current-implementation run recorded: 24/24 overall through the authenticated production UI with approximate timing only and no failed cases. An equivalent pre-hybrid baseline cannot be reproduced under identical production conditions, so no baseline-versus-current comparison or latency percentile is claimed; see `docs/EVAL_PRODUCTION.md`.
- Evaluation consistency: the production RAG benchmark is frozen and versioned (v1.0.0) with corpus/case SHA-256 hashes, controlled model and retrieval parameters, and separate pass-rate, fact-recall, citation-accuracy, abstention, security and latency scoring. Automated corpus-mismatch detection runs in tests, `npm run eval:verify` and the live eval preflight, which now refuses label drift and writes versioned results without tokens or document IDs. No retrieval, UI or scoring-inflation changes.
- Interactive animated logo across landing, authentication, password recovery, guided demo, workspace sidebar and device-limit screens: one reusable React + TypeScript `AnimatedLogo` component, static at rest, replaying a single 600ms document-line redraw (80ms stagger) on hover, click or focus and settling within 700ms with no looping. Existing logo sizes, colours, placement and navigation are preserved, reduced-motion preferences disable the animation, and no dependency was added.
- TypeScript migration phase 7 (hardening): strict TypeScript is now enforced across `src/` and `tests/` with `allowJs: false`, transitional migration configuration removed, lint bans on explicit `any` and suppressed compiler errors, and the production build typechecking before Vite. README and technical documentation now describe the React + TypeScript frontend. Backend JavaScript is unchanged, additional strictness flags remain deferred, and UI, animations and runtime behaviour are unchanged.
- TypeScript migration phase 6 (workspace tests): the remaining 24 workspace JSX test suites migrated to strict TypeScript, completing the frontend test migration; test discovery, lint and format globs narrowed to TypeScript. Assertions, UI, animations and runtime behaviour are unchanged.
- TypeScript migration phase 6 (public tests): the 18 public, authentication, landing, demo, routing, session-gate and theme JSX test suites migrated to strict TypeScript with typed mocks, hoisted state and DOM helpers. Assertions, UI, animations and runtime behaviour are unchanged.
- TypeScript migration phase 6 (core tests): the 31 non-JSX frontend test suites migrated to strict TypeScript with typed mocks, fixtures and helpers, explicit Node types, and Vitest/TypeScript/ESLint discovery for test files. Assertions, coverage gates, backend JavaScript, UI and runtime behaviour are unchanged.
- TypeScript migration phase 5 (workspace shell, app and entry): chat interface shell, application routing/session gate and entry point migrated to strict TypeScript with typed props, route/session contracts, events and refs, completing the workspace component migration. Document selection, PDF rendering, citations, resizing, chat streaming, session management, approved animations, layouts, loading states and accessibility are unchanged.
- TypeScript migration phase 5 (sidebar and settings): sidebar/search/account popover and settings page migrated to strict TypeScript with typed props, refs, session contracts and settings tabs. Navigation, history, account/session flows, layouts, animations and runtime behaviour are unchanged.
- TypeScript migration phase 5 (composer, viewer, messages): document selector composer, PDF/citation source viewer and message list migrated to strict TypeScript with typed props, refs, PDF.js and citation contracts. Document selection, PDF rendering, citations, resizing, chat streaming, scroll anchoring and animations are unchanged.
- TypeScript migration phase 5 (workspace panels): documents page, help centre and document panels migrated to strict TypeScript with typed props, events and refs. Document selection, layouts, animations and runtime behaviour are unchanged.
- TypeScript migration phase 4 (public components): reusable UI primitives, error boundary, Turnstile, privacy notice, ocean splash, Fluid Blue, safe markdown, authentication, landing and demo components migrated to strict TypeScript with typed props, events, refs and callbacks. Approved designs, animations, cursor effects, authentication flows, lazy loading and runtime behaviour are unchanged.
- TypeScript migration phase 3 (hooks): keyboard-shortcut, cursor-ripple and useDocChat hooks migrated to strict TypeScript with typed options, state, refs, callbacks and hook return types. Streaming/cancellation, document selection, persistence, shortcut modal guard, ripple timing, animations and runtime behaviour are unchanged.
- TypeScript migration phase 2: Supabase client, auth headers, Gemini streaming client, RAG indexing client, session-limit client, PDF text extraction and the auth/document data repositories migrated to strict TypeScript with typed database queries, API/streaming contracts and session responses. Request payloads, RLS, two-device enforcement, UI and runtime behaviour are unchanged.
- TypeScript migration phase 1: reusable domain, database, API, routing, session and browser-global type contracts, interim declarations for the shared JavaScript modules, and leaf utilities (username, theme, navigation, file validation, document context, citation persistence, display name, PDF highlight, help content, sample document) migrated to strict TypeScript with an errorMessage helper. No UI, animation, API contract or runtime behaviour changes.
- TypeScript migration phase 0: strict compiler configuration with JavaScript still allowed and unchecked, Vite environment types, TypeScript linting for future .ts/.tsx files, and a CI typecheck gate. No application code, UI or behaviour changes.
- Username can be edited in Settings > Account with validation and persistence to the signed-in user metadata; the saved name synchronises immediately across Settings, the sidebar profile row, account popover, avatar initials and tooltip. The sidebar profile row sits 7px lower with a centred hover background and balanced padding at every sidebar width in both themes.
- Shared motion system across landing, auth, demo and workspace: directional route entrances (Back reads as reverse), coordinated public-page crossfades, shared dialog/menu entrances, document-preview exit, and press/focus feedback on shared tokens. Ordinary clicks stay local, the sidebar/header/composer never move during route changes, and reduced-motion preferences collapse every animation.
- Premium landing-page motion: staggered hero entrance, once-only scroll reveals, smooth FAQ expansion and refined hover states using shared motion tokens, with reduced-motion support. Approved design, content and workspace are unchanged.
- Audit hardening: CI actions/images pinned immutably with a full dependency audit gate, scheduled all-user 90-day AI usage cleanup, server-side document-selection validation (400/404/409), pre-migration fallbacks removed, and a labelled local semantic eval simulation.
- Suggested prompts with no document selected open the document selector with a Continue action instead of creating an empty chat or AI request; dismissing cancels the pending prompt.
- Search chats is a centred dialog with recent chats, keyboard navigation and stable workspace layout.
- Appearance offers Light, Dark and System; Light remains first-visit default and System follows the operating system.
- Maximum two active login sessions with device-limit screen, active-session management and server-side revocation.

### Fixed
- My Documents no longer blinks on open: the documents region had two competing entrance animations, and removing the route-enter class restarted a second fade from opacity 0. The shared route motion now owns the single entrance, loaded documents stay visible during background revalidation, and skeleton rows show only during genuine initial loading.
- Active sessions load faster: the list is prefetched when Settings opens, cached in memory with background revalidation and request deduplication, and skeleton rows reserve the card height while loading. Cache invalidates on login, logout and revocation. Settings tab switches now animate only the tab panel, so headings no longer ghost or shift.
- Intentional sign-out goes directly from the workspace to the landing page without mounting the sign-in page. The route guard previously reacted to the SIGNED_OUT emission before sign-out navigated home, flashing sign-in; an intentional-sign-out state now holds the guard off and renders landing through cleanup, while involuntary session loss still redirects to sign-in with a notice and Back cannot restore authenticated content.
- Document selector dismissal no longer jitters: the pending-prompt Continue footer stays mounted through the exit animation and the prompt is cancelled only after it completes, so the bottom-anchored panel keeps its dimensions and anchor. Opening and closing animate only opacity and a 5px vertical translation.
- Lexical retrieval treats generic question words (allowed/available/many/much/provided) as stop words, so questions like "What export formats are available?" no longer retrieve nothing; a consistency test guards the production eval corpus against its case file after a mismatched rerun was recorded as invalid.
- Hybrid retrieval: lexical ranking now always runs over every selected document and is interleaved with semantic results. Previously, when all selected documents were indexed and semantic search fell below the 0.35 similarity threshold (short multi-topic documents index as a single diluted chunk), lexical retrieval was skipped and the chat abstained despite the fact being present. Found by the authenticated production eval on 25 December 2026 (overall 11/24, fact recall 8/22, abstention 5/5, citations 16/16 single-document and 4/6 multi-document; see docs/EVAL_PRODUCTION.md). Valid production rerun after deploy scored 16/24 overall vs 11/24 baseline, recorded with a per-category label caveat in docs/EVAL_PRODUCTION.md.
- Search chats stays top-anchored with a stationary input while results resize smoothly; sidebar history scrolls independently without appearing behind the footer, and route transitions no longer translate workspace content.
- Settings active sessions show the live device count and confirm sign-out of another device in a dialog; password re-authentication now sends the Turnstile token Supabase CAPTCHA requires, so correct passwords no longer fail as password errors. Export and Delete account buttons stay on one line.
- Account deletion now checks every storage and row cleanup result and pages through all stored originals before deleting the user.
- AI quota reservation fails closed with 503 when the durable quota function is unavailable, instead of using an in-memory fallback.
- Client-sent assistant history is no longer promoted to model turns.
- Removed the unused retrieve action and client helper.
- CI now applies all migrations twice to real Postgres 16 with pgvector and runs two-user/anonymous RLS isolation checks; migrations have unique version timestamps.
- AI usage records older than 90 days are purged; Settings can export documents, chats and messages as JSON; manual live-eval script added.
- Text files and text-based PDFs are stored verbatim (PDF.js text layer with page markers) instead of AI-written extraction; images and scanned PDFs use AI extraction labelled AI-extracted. Text summaries are no longer citable source text.
- Uploads surface original-storage failures and clean up orphan originals; failed or processing documents cannot be selected; opening a chat no longer re-saves it, pending saves queue, and failed new-chat saves roll back.

## Unreleased

### Fixed

- My Documents table no longer lets the Indexed status overlap
  truncated filenames when the source viewer narrows the page:
  columns now respond to the page width itself and filenames
  truncate inside their own column.

- Greetings, gratitude and acknowledgements such as "great
  perfect!" now get a natural reply without document retrieval,
  irrelevant citations or an analysis indicator. Document questions
  and contextual follow-ups keep the full cited RAG pipeline.
- Source panel and excerpt dividers are now a single continuous
  1px neutral line inside an invisible hit area, turning blue on
  hover, focus and drag, with no duplicate border. The cited page
  number in the excerpt heading is clickable and returns to that
  page, distinguished from the currently viewed page.
- Sidebar account row is centred with equal margins and vertically
  aligned avatar, name, token usage and chevron, with the avatar
  centred in the collapsed rail; workspace scrollbars now share one
  subtle theme-aware treatment.
- Selecting or removing documents no longer shifts the composer or
  the welcome content: the selected-document chips strip is a
  reserved fixed-height row that scrolls horizontally instead of
  mounting, unmounting or wrapping. The document selector also
  drops its redundant header counter, keeping the footer counter.
- Open PDF in the source viewer header is no longer clipped by a
  legacy fixed-width header-action rule, and the source panel
  divider has a wider hit area with pointer capture so dragging
  resizes reliably on the My Documents route.

- Source viewer header no longer clips at narrow panel widths: the
  filename truncates while Open PDF and the close button stay fully
  visible, and the PDF toolbar wraps as whole control groups
  instead of cutting controls off.

### Changed

- Light theme is now the default for first-time visitors on every
  surface and the operating system setting is no longer followed.
  Dark remains available from the theme toggles and Settings, an
  explicit choice is remembered, and a previously stored system
  preference migrates to light.
- Document selector now aligns its left edge with the composer and
  stays clear of selected-document chips as they wrap, with the
  document list scrolling independently.
- Source viewer width can be dragged smoothly without re-rendering
  the chat or PDF during the drag, is restored after refresh, and
  the PDF re-renders once at fit width after resizing settles.
- Cited excerpt uses a neutral theme-aware surface instead of a
  full yellow background, keeping highlights on the PDF page itself.
- Open PDF action stays on one line with an external-link icon, and
  long filenames truncate instead of pushing the header actions.
- PDF toolbar zoom control is wide enough to read "Fit width", and
  manual page navigation returns the preview to the top.
- App loading and refresh show a stable workspace shell skeleton
  instead of a plain loading screen.

### Added

- Draggable, keyboard-accessible divider between the cited excerpt
  and the PDF preview. The excerpt height is remembered, collapse
  and expand are preserved, and each area scrolls independently.
