# 📄 DocChat — AI-Powered Document Assistant

DocChat is a full-stack AI document assistant: upload PDFs, images
or text files, then ask questions and get **grounded answers with
inline citations** to the exact document sections they came from.

Retrieval combines Gemini embeddings with Supabase pgvector semantic
search (HNSW cosine index, similarity threshold), merges in local
ranking for any selected document that is not indexed yet, and
degrades gracefully before the database migrations are run or if
embedding quota is unavailable — so chat keeps working, cited, at
$0 on free tiers.

Built with React + TypeScript (strict mode across the frontend and
its tests), Supabase (Auth, Postgres, pgvector), Google Gemini and
Netlify Serverless Functions. The serverless backend and shared
retrieval modules remain JavaScript (`.mjs`), consumed from
TypeScript through typed declarations.

[![CI](https://github.com/Dishankaswal/DocChat/actions/workflows/ci.yml/badge.svg)](https://github.com/Dishankaswal/DocChat/actions/workflows/ci.yml)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

## 🌐 Live Demo

https://my-docchat.netlify.app/

**No sign-in needed for a first look:** open the [guided demo](https://my-docchat.netlify.app/demo) and ask questions about the built-in sample lease — cited answers powered by Gemini through a constrained server-side demo endpoint, with a local fallback.

Try the full product in under a minute:

1. Create an account and verify your email.
2. Upload a PDF or text file from the sidebar.
3. Select the document and ask a question — or tap a sample prompt.
4. Expand the numbered sources under the answer to see exactly which
   sections it was grounded in.

## 🚀 Features

- 🔐 User authentication using Supabase Auth
- ✉️ Branded email verification
- 📄 PDF document analysis
- 🖼️ AI-powered image analysis
- 📝 Text document processing
- 💬 Multi-turn conversational memory
- 🔎 Semantic search over document sections (Gemini embeddings + pgvector)
- 📌 Inline citations with expandable source sections and relevance scores
- 💾 Citations persist with saved chats and restore on reload
- 🎬 Guided demo with a sample document — no account required
- 🧪 Offline RAG evaluation harness (`npm run eval:rag`): 27 answerable paraphrase cases + 10 unanswerable, Recall@k / MRR / local latency
- 🔑 Password reset, resend verification, and a recovery screen for reset links
- 🗑️ Deleting a document also blanks citation excerpts copied into saved chats
- 🔒 In-app privacy notice explaining the browser → Netlify → Gemini / Supabase data flow
- ⌨️ Keyboard shortcuts (Ctrl/Cmd+K new chat, Ctrl/Cmd+/ focus)
- 📚 Multi-document context selection with removable document chips
- ✨ Sample prompts, copy answer and regenerate
- ⚡ Streaming AI responses
- 📊 Estimated document token usage tracking
- 🕒 Persistent chat history
- 🎨 Rich Markdown rendering
- 🌊 Ocean glass workspace design
- 🛡️ Server-built prompts: the browser sends a question + document ids, never a prompt
- 🚦 Durable per-user daily AI quota and usage accounting in Postgres
- 🧱 CSP/security headers; model-emitted images are never fetched
- ⏹️ Stop generating, retry on failure, structured server logs

## 🧩 Tech Stack

| Technology | Purpose |
|---|---|
| React + TypeScript | Frontend framework and strict-typed application logic (`src/`, `tests/`) |
| Vite | Build tool (production build typechecks first) |
| JavaScript (`.mjs`) | Netlify Functions backend and shared retrieval modules |
| CSS | User interface styling |
| Supabase Auth | Authentication |
| PostgreSQL + pgvector | Database and semantic search |
| Google Gemini AI | Document analysis and conversations |
| React Markdown | Rich response rendering |
| Remark GFM | Extended Markdown support |
| Netlify Functions | Serverless backend |
| Netlify | Production deployment |
| Vitest + GitHub Actions | Tests and CI |

## 🏗️ System Architecture

```mermaid
flowchart TD
    subgraph Browser["React + TypeScript + Vite frontend"]
        UI["Chat UI<br/>citations, chips, sample prompts"]
    end

    subgraph Netlify["Netlify Function (server-side)"]
        Auth["Verify Supabase token<br/>validate + daily quota"]
        Embed["Gemini embeddings<br/>768 dimensions"]
        Gen["Server-built cited prompt<br/>system instruction, streaming"]
        Local["Local lexical ranking<br/>unindexed documents / fallback"]
    end

    subgraph Supabase["Supabase (free tier)"]
        SA["Auth"]
        PG[("Postgres + pgvector<br/>documents, chats, chunks<br/>Row Level Security")]
    end

    UI -->|"question + document ids + token"| Auth
    Auth --> Embed
    Auth --> Gen
    Auth --> Local
    Embed -->|"chunk vectors"| PG
    Gen -->|"NDJSON: citations, deltas, done"| UI
    PG -->|"thresholded matching sections"| Auth
    UI --> SA
```

### Retrieval flow

1. On upload, extracted text is split into deterministic, overlapping
   chunks (`shared/rag.mjs`), embedded server-side, and stored in
   pgvector behind Row Level Security.
2. On each question, the server embeds the query and calls
   `match_document_chunks` (similarity threshold 0.35) for the most
   relevant sections from the selected documents only, and always
   merges in lexical ranking over every selected document (hybrid
   retrieval, interleaved and deduplicated). That matters for short
   multi-topic documents that index as one chunk: a specific
   question can fall below the similarity threshold even though the
   exact fact is in the text.
3. The server builds the prompt: rules in the system instruction,
   document text delimited as untrusted data. The model must cite
   sources inline (`[1]`, `[2]`); invented citation numbers are
   stripped, and each source expands to the exact text used.
4. If the migrations have not been run or embedding quota is
   exhausted, local ranking covers every selected document — answers
   stay grounded and cited either way. If nothing relevant is found,
   DocChat says the documents do not cover it instead of guessing.

## 🧠 How It Works

1. Users register and verify their email address.
2. Users upload PDF files, images, or text documents.
3. The document is processed through the Netlify backend
   using Google Gemini AI.
4. Extracted information is saved in Supabase PostgreSQL.
5. Users select one or more documents for a conversation.
6. The most relevant sections are retrieved (semantic search, or
   local ranking as a fallback) and included as numbered sources.
7. Recent conversation history is included to support
   contextual follow-up questions.
8. AI responses are streamed to the frontend and
   rendered using Markdown.
9. Conversations are saved for future access.

## 🔐 API Security

DocChat uses a server-side architecture for Gemini API requests.

- Gemini credentials are stored in private environment variables.
- The frontend communicates with a Netlify serverless function.
- Supabase access tokens are verified by the backend.
- AI requests require authenticated, email-verified users.
- The Gemini model is configured on the server.
- AI output token limits are enforced by the backend.

The function validates request shape and sizes server-side, verifies
file magic bytes (a renamed executable cannot pose as a PDF), caps
request bodies even without a content-length header, and rejects
legacy client-built `contents` prompts outright. A per-user burst
limit (20/minute/instance) sits in front of a durable daily quota in
Postgres (`reserve_ai_request`, advisory-locked so parallel requests
cannot overshoot; default 100 requests / 500k estimated tokens per
day, tunable via `AI_DAILY_REQUEST_LIMIT` / `AI_DAILY_TOKEN_LIMIT`),
with per-request usage recorded in `ai_usage`. Responses carry a
strict CSP and hardening headers, and chat history saves atomically
(`replace_chat_messages`) so re-saving never duplicates messages.

## 📁 Project Structure

```text
DocChat/
├── .github/workflows/ci.yml
├── docs/RAG_SETUP.md
├── netlify/functions/
│   ├── _lib/
│   │   ├── embeddings.mjs
│   │   └── validation.mjs
│   └── gemini.mjs
├── shared/          # chunking, ranking, citations, eval metrics
├── supabase/migrations/
├── public/
├── src/
│   ├── components/  # rendering only (chat/, Auth, ui primitives)
│   ├── styles/      # design-system.css tokens and shared primitives
│   ├── data/        # Supabase repositories (documents/chats, auth)
│   ├── hooks/       # useDocChat orchestration
│   ├── types/       # domain, database, API, routing, session contracts
│   ├── utils/
│   ├── App.tsx
│   ├── main.tsx
│   ├── index.css
│   └── supabaseClient.ts
├── tests/           # strict TypeScript suites (.test.ts / .test.tsx)
├── tsconfig.json    # strict, allowJs: false
├── .env.example
├── package.json
├── package-lock.json
├── setup-database.sql
├── setup-chats-table.sql
└── README.md
```

## ⚙️ Environment Variables

Create a `.env` file in the project root using
`.env.example` as a reference.

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_KEY=your_supabase_publishable_key
GEMINI_API_KEY=your_gemini_api_key
```

Never commit actual API keys or `.env` files to GitHub.

The Gemini API key must remain server-side and must
not use the `VITE_` prefix.

## 💻 Local Development

Clone the repository:

```bash
git clone https://github.com/Dishankaswal/DocChat.git
cd DocChat
```

Install dependencies:

```bash
npm install
```

Configure the Supabase database (`setup-database.sql`,
`setup-chats-table.sql`) and environment variables. To enable
semantic search, also run the pgvector migration — see
[docs/RAG_SETUP.md](docs/RAG_SETUP.md). Then run
`supabase/migrations/20261221000300_audit_phase_a.sql` for atomic chat
saving, RLS ownership fixes, indexed/truncated metadata, the
similarity threshold and durable AI quotas, and
`supabase/migrations/20261221000400_audit_phase_b.sql` for the stored
per-document token estimate and citation blanking on document
delete, and `supabase/migrations/20261221000500_audit_phase_c.sql` for
the private `documents` Storage bucket (owner-folder RLS, 4 MB
cap), original-file storage, ingestion status/retry and
page-level citations. Run
`supabase/migrations/20261228000100_profile_avatars.sql` for profile
pictures: a private owner-scoped `avatars` Storage bucket (JPEG/PNG/
WebP, 2 MB cap) rendered through signed URLs, with server-side image
validation in the avatar function; until it is applied, photo uploads
report storage as unavailable and nothing else is affected. Chat degrades gracefully before the migrations (local
retrieval, duplicate-safe legacy save, in-memory quota, size-based
token estimate, client-side citation blanking), but run them for
the full guarantees.

Dashboard settings the code cannot set for you: add your site URL to
Supabase Auth's redirect allow-list (password reset / verification
links return there) and set the server-side minimum password length
to 8. For signup CAPTCHA: create a free Cloudflare Turnstile widget,
put its site key in Netlify as `VITE_TURNSTILE_SITE_KEY`, and enable
CAPTCHA in Supabase Auth (Turnstile) with the secret key there — the
UI collects and sends the token, and renders no widget until the
site key is set. For self-serve account deletion: create a Supabase
secret key and store it in Netlify env only as `SUPABASE_SECRET_KEY`
(Functions scope, secret) — never in the repo or browser; without
it the delete-account function returns 501. Deletion requires a
valid session, typed DELETE and password re-authentication.

Run the frontend and serverless backend together:

```bash
npx netlify-cli dev
```

Open the local URL displayed in the terminal.

Run quality checks (no real credentials needed):

```bash
npm run lint
npm run typecheck   # strict tsc --noEmit over src + tests
npm test
npm run test:coverage   # gates netlify/functions + shared (80% lines)
npm run eval:rag
npm run audit:prod      # fails on high/critical production advisories
npm run build       # typechecks, then builds
```

## 🌐 Deployment

DocChat is deployed using Netlify.

| Configuration | Value |
|---|---|
| Build command | npm run build |
| Publish directory | dist |
| Functions directory | netlify/functions |

Configure the required environment variables in the
Netlify dashboard.

Store `GEMINI_API_KEY` as a secret with access
to Netlify Functions.

## 📏 Limits and free-tier design

DocChat is designed to run at $0 on free tiers:

- Uploads: PDF/images up to 4 MB (Netlify's ~6 MB function body cap,
  base64-inflated); TXT/MD/CSV up to 1 MB. Originals are stored in
  the private Supabase Storage `documents` bucket under the owner's
  folder (1 GB free tier; deleting a document/account removes the
  object), with ingestion status and retry-from-original on failure.
  PDF extraction is page-marked, so citations name the original page.
  Before the Phase C migration, uploads degrade to extracted-text
  only. DOC/DOCX are not supported yet (there is no Word parser).
- Extracted text stored per document is capped to protect the
  Supabase free-tier database (500 MB).
- Chat/document lists are paginated by limit and select only the
  columns the UI needs, to save free-tier egress. In particular the
  document list never downloads `extracted_info`; token usage comes
  from the stored `token_estimate` column.
- Supabase free projects pause after about a week of inactivity and
  may need a manual restore before a demo; there are no automatic
  backups on the free tier, so export before schema changes.
- Retrieval sends only the top matching sections to the model, not
  whole documents, which keeps prompts small and answers grounded.
- Embeddings are 768 dimensions and documents are capped at 200
  chunks, so one document uses well under 1 MB of vector storage.
- If semantic search is unavailable, local lexical ranking in the
  browser provides the same cited-answer experience at zero cost.

## 📐 Evaluation (honest numbers)

`npm run eval:rag` runs offline against 3 sample documents split
into small sections: **27 answerable questions** (including
paraphrases like "can I keep a dog?" and "how big is the deposit?")
and **10 unanswerable questions** that must retrieve nothing.
Current local-lexical results: **Recall@3 100% (27/27), MRR 0.963,
unanswerable 10/10 correctly empty**, local retrieval latency
p50 ≈ 0.13 ms / p95 ≈ 1 ms on a laptop. That latency is the offline
keyword ranker on tiny documents — it is **not** a production or
semantic-search latency claim, and no sub-2-second claim is made.
The pgvector path is not covered by this offline eval. It was
measured separately against authenticated production on 25 December
2026 (3 indexed non-sensitive documents, 24 labelled cases):
overall 11/24, fact recall 8/22, abstention 5/5, single-document
citations 16/16, multi-document citations 4/6, with timing from
approximate UI observation only (no TTFT/p50/p95 claim). See
`docs/EVAL_PRODUCTION.md`. Hybrid retrieval was added in response;
a production re-run is required before claiming improved recall.
Citation markers in answers are validated against the retrieved set
and invented numbers stripped. The frozen production benchmark
(v1.0.0) can be run by an authorised operator from the hidden
authenticated `/app/eval` page or `npm run eval:live`; both share
one runner and frozen scoring, verify corpus hashes before running,
and export redacted metrics only. Operator access is enforced
server-side via `BENCHMARK_OPERATOR_EMAILS` /
`BENCHMARK_OPERATOR_USER_IDS` and fails closed when unset. See
`docs/EVAL_PRODUCTION.md`.

## 🧠 Engineering Decisions

- **Citations over vibes.** The model only sees numbered source
  sections and must cite them; uncited claims are visible at a glance,
  and every source expands to the exact text used.
- **Graceful degradation.** Semantic search is an enhancement, not a
  dependency. Missing migration, exhausted embedding quota or a
  network failure all fall back to local ranking instead of breaking
  chat — important on free tiers with hard quotas.
- **One shared retrieval module.** Chunking, ranking and citation
  logic live in `shared/rag.mjs` and are used identically by the
  browser, the serverless function and the tests, so both retrieval
  paths behave the same and are unit-tested without live services.
- **Security by construction.** The Gemini key never reaches the
  browser; the function verifies the Supabase token, forwards it so
  Row Level Security applies to every query, validates request shape
  and sizes, and rate-limits per user.
- **Free-tier budgeting as a design constraint.** Upload caps,
  stored-text caps, chunk caps, 768-dimension vectors, column-limited
  paginated queries and lazy-loaded chat UI all exist to keep the app
  comfortably inside Supabase/Netlify/Gemini free quotas.
- **One design system, no UI dependency.** Colour, radius, spacing,
  focus and layout tokens live in `src/styles/design-system.css` and
  shared Button/Chip primitives in `src/components/ui.tsx`, following
  the patterns of established open-source document chat interfaces
  such as AnythingLLM. Landing, auth, demo and workspace all read the
  same tokens, so the product stays consistent without a paid or
  heavyweight component library.
- **Strict TypeScript frontend.** All of `src/` and `tests/` is
  strict TypeScript with `allowJs: false`; lint bans explicit `any`
  and suppressed compiler errors, and the production build runs
  `tsc --noEmit` before Vite. Domain, database, API, routing and
  session contracts live in `src/types/`; the JavaScript backend is
  reached through typed declarations for the shared modules.
- **Deterministic chunking.** The same document always produces the
  same chunks, so re-indexing is idempotent and citation section
  numbers are stable.

## 💡 Future Improvements

- Server-side text extraction from Storage, lifting the 4 MB cap
- Retrieval reranking, and a production re-eval with streaming
  timing after hybrid retrieval
- DOCX document parsing, end-to-end browser tests, screenshot/GIF

## 🔏 Privacy and data flow

A short plain-English overview of this is shown in the app
(sign-in screen and sidebar); the fuller detail:

- Documents and chats live in Supabase Postgres under Row Level
  Security; only the owning account can read them.
- Questions and retrieved document sections go browser → Netlify
  Function → Google Gemini (answers + embeddings). The Gemini key
  stays server-side and never reaches the browser.
- Original files are stored in a private Storage bucket readable
  only by the owning account. Deleting a document removes the
  original, its text and search chunks and blanks citation excerpts
  copied into saved chats.
- Account deletion is self-serve (sidebar, typed DELETE + password
  re-authentication) once `SUPABASE_SECRET_KEY` is set in Netlify
  env; it removes Storage originals, documents, chats, chunks and
  usage rows, then the auth user.

> **Free-tier warning:** content sent to the Gemini API on an unpaid
> tier may be used by Google to improve its products and may be
> reviewed by humans, per Google's Gemini API terms — do not upload
> sensitive or confidential documents to the public demo deployment.
> This deployment is a demo for non-sensitive documents, not a
> production service for confidential material. Documents and chats
> are kept until you delete them; AI usage records are purged after
> 90 days. Export your data any time from Settings, Data & privacy.

## 👨‍💻 Author

**Dishank Aswal**

- GitHub: https://github.com/Dishankaswal
- LinkedIn: https://www.linkedin.com/in/dishankaswal/

## ❤️ Acknowledgements

Built with React, Supabase, Google Gemini AI, and Netlify.

Sidebar coast photo: "Ocean waves drone view of Palm Coast beach", CC0 via Wikimedia Commons, cropped, resized and converted to WebP for the app bundle.

Sign-in ocean photo: "Ocean view towards the pale yellow horizon" by Colin Maynard, CC0 via Wikimedia Commons, resized and converted to WebP for the app bundle.

**DocChat — Turn documents into conversations.**