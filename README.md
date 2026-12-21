# 📄 DocChat — AI-Powered Document Assistant

DocChat is a full-stack AI document assistant: upload PDFs, images
or text files, then ask questions and get **grounded answers with
inline citations** to the exact document sections they came from.

Retrieval combines Gemini embeddings with Supabase pgvector semantic
search, and degrades gracefully to local ranking before the database
migration is run or if embedding quota is unavailable — so chat keeps
working, cited, at $0 on free tiers.

Built with React, Supabase (Auth, Postgres, pgvector), Google Gemini
and Netlify Serverless Functions.

[![CI](https://github.com/Dishankaswal/DocChat/actions/workflows/ci.yml/badge.svg)](https://github.com/Dishankaswal/DocChat/actions/workflows/ci.yml)
[![License: ISC](https://img.shields.io/badge/License-ISC-blue.svg)](LICENSE)

## 🌐 Live Demo

https://my-docchat.netlify.app/

**No sign-in needed for a first look:** open the [guided demo](https://my-docchat.netlify.app/?demo=1) and ask questions about the built-in sample lease — cited answers powered by Gemini through a constrained server-side demo endpoint, with a local fallback.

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
- 🧪 Offline RAG evaluation harness (`npm run eval:rag`) with Recall@k / MRR
- ⌨️ Keyboard shortcuts (Ctrl/Cmd+K new chat, Ctrl/Cmd+/ focus, Ctrl/Cmd+Shift+L theme) and light/dark themes
- 📚 Multi-document context selection with removable document chips
- ✨ Sample prompts, copy answer and regenerate
- ⚡ Streaming AI responses
- 📊 Estimated document token usage tracking
- 🕒 Persistent chat history
- 🎨 Rich Markdown rendering
- 🌙 Light/dark chat themes
- 🛡️ Server-side Gemini API integration

## 🧩 Tech Stack

| Technology | Purpose |
|---|---|
| React | Frontend framework |
| Vite | Build tool |
| JavaScript | Application logic |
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
    subgraph Browser["React + Vite frontend"]
        UI["Chat UI<br/>citations, chips, sample prompts"]
        Local["Local lexical retrieval<br/>(fallback, zero cost)"]
    end

    subgraph Netlify["Netlify Function (server-side)"]
        Auth["Verify Supabase token<br/>+ rate limit + validation"]
        Embed["Gemini embeddings<br/>768 dimensions"]
        Gen["Gemini generation<br/>streaming, cited prompt"]
    end

    subgraph Supabase["Supabase (free tier)"]
        SA["Auth"]
        PG[("Postgres + pgvector<br/>documents, chats, chunks<br/>Row Level Security")]
    end

    UI -->|"upload / question + access token"| Auth
    Auth --> Embed
    Auth --> Gen
    Embed -->|"chunk vectors"| PG
    Gen -->|"streamed answer"| UI
    PG -->|"top matching sections"| Auth
    UI -.->|"if vector search unavailable"| Local
    UI --> SA
```

### Retrieval flow

1. On upload, extracted text is split into deterministic, overlapping
   chunks (`shared/rag.mjs`), embedded server-side, and stored in
   pgvector behind Row Level Security.
2. On each question, the server embeds the query and calls
   `match_document_chunks` for the most relevant sections from the
   selected documents only.
3. The model receives only those numbered sections and must cite them
   inline (`[1]`, `[2]`); the UI renders each cited source expandably.
4. If the migration has not been run or embedding quota is exhausted,
   the browser ranks chunks locally instead — answers stay grounded
   and cited either way.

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

The function also validates request shape, message/file sizes and
inline file types server-side, and applies a best-effort per-user
burst rate limit (20 requests/minute per serverless instance) to
protect free-tier quotas. Durable rate limiting and further database
security auditing are planned improvements.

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
├── shared/rag.mjs
├── supabase/migrations/
├── public/
├── src/
│   ├── components/
│   │   ├── Auth.jsx
│   │   └── ChatInterface.jsx
│   ├── utils/
│   │   ├── fileValidation.js
│   │   ├── geminiClient.js
│   │   └── ragClient.js
│   ├── App.jsx
│   ├── main.jsx
│   ├── index.css
│   └── supabaseClient.js
├── tests/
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
[docs/RAG_SETUP.md](docs/RAG_SETUP.md). To persist citations with
saved chats, run `supabase/migrations/20261221_chat_message_citations.sql`.
Chat works without either migration via local retrieval and
session-only sources.

Run the frontend and serverless backend together:

```bash
npx netlify-cli dev
```

Open the local URL displayed in the terminal.

Run quality checks (no real credentials needed):

```bash
npm run lint
npm test
npm run eval:rag
npm run build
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

- Uploads: PDF/images up to 10 MB; TXT/MD/CSV up to 1 MB.
  DOC/DOCX are not supported yet (there is no Word parser).
- Extracted text stored per document is capped to protect the
  Supabase free-tier database (500 MB).
- Chat/document lists are paginated by limit and select only the
  columns the UI needs, to save free-tier egress.
- Supabase free projects pause after about a week of inactivity and
  may need a manual restore before a demo; there are no automatic
  backups on the free tier, so export before schema changes.
- Retrieval sends only the top matching sections to the model, not
  whole documents, which keeps prompts small and answers grounded.
- Embeddings are 768 dimensions and documents are capped at 200
  chunks, so one document uses well under 1 MB of vector storage.
- If semantic search is unavailable, local lexical ranking in the
  browser provides the same cited-answer experience at zero cost.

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
- **Deterministic chunking.** The same document always produces the
  same chunks, so re-indexing is idempotent and citation section
  numbers are stable.

## 💡 Future Improvements

- Hybrid retrieval (vector + keyword) with reranking
- Durable per-user API rate limiting
- Database security auditing
- Custom SMTP email delivery
- Password recovery
- Resend verification email
- DOCX document parsing
- Large document processing optimization
- End-to-end browser tests
- Screenshot/GIF walkthrough in this README

## 👨‍💻 Author

**Dishank Aswal**

- GitHub: https://github.com/Dishankaswal
- LinkedIn: https://www.linkedin.com/in/dishankaswal/

## ❤️ Acknowledgements

Built with React, Supabase, Google Gemini AI, and Netlify.

**DocChat — Turn documents into conversations.**