# 📄 DocChat — AI-Powered Document Assistant

DocChat is a full-stack AI-powered document analysis and
conversational assistant that enables users to upload documents,
extract meaningful information, and interact with their files
through context-aware AI conversations.

Built with React, Supabase, Google Gemini AI, and Netlify
Serverless Functions.

## 🌐 Live Demo

https://my-docchat.netlify.app/

## 🚀 Features

- 🔐 User authentication using Supabase Auth
- ✉️ Branded email verification
- 📄 PDF document analysis
- 🖼️ AI-powered image analysis
- 📝 Text document processing
- 💬 Multi-turn conversational memory
- 📚 Multi-document context selection
- ⚡ Streaming AI responses
- 📊 Estimated document token usage tracking
- 🕒 Persistent chat history
- 🎨 Rich Markdown rendering
- 🌙 Dark-themed chat interface
- 🛡️ Server-side Gemini API integration

## 🧩 Tech Stack

| Technology | Purpose |
|---|---|
| React | Frontend framework |
| Vite | Build tool |
| JavaScript | Application logic |
| CSS | User interface styling |
| Supabase Auth | Authentication |
| PostgreSQL | Database |
| Google Gemini AI | Document analysis and conversations |
| React Markdown | Rich response rendering |
| Remark GFM | Extended Markdown support |
| Netlify Functions | Serverless backend |
| Netlify | Production deployment |

## 🏗️ System Architecture

```text
                  React + Vite Frontend
                           |
              Supabase Authentication
                           |
                           v
              Netlify Serverless Function
                           |
                Verify User Access Token
                           |
                           v
                   Google Gemini API
                           |
                    Streaming Response
                           |
                           v
                 Markdown Chat Interface

        Supabase PostgreSQL Database
        ├── User document information
        ├── Chat history
        ├── Conversation messages
        └── Chat-document relationships
```

## 🧠 How It Works

1. Users register and verify their email address.
2. Users upload PDF files, images, or text documents.
3. The document is processed through the Netlify backend
   using Google Gemini AI.
4. Extracted information is saved in Supabase PostgreSQL.
5. Users select one or more documents for a conversation.
6. Relevant selected document information is included
   in the AI request.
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

Per-user rate limiting and further database security auditing
are planned improvements.

## 📁 Project Structure

```text
DocChat/
├── netlify/
│   └── functions/
│       └── gemini.mjs
├── public/
├── src/
│   ├── components/
│   │   ├── ChatInterface.jsx
│   │   └── FileUpload.jsx
│   ├── utils/
│   │   └── geminiClient.js
│   ├── App.jsx
│   ├── main.jsx
│   ├── index.css
│   └── supabaseClient.js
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

Configure the Supabase database and environment variables.

Run the frontend and serverless backend together:

```bash
npx netlify-cli dev
```

Open the local URL displayed in the terminal.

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

## 💡 Future Improvements

- Vector embeddings and semantic search
- Hybrid retrieval and document chunking
- Document citations and source references
- Per-user API rate limiting
- Database security auditing
- Custom SMTP email delivery
- Password recovery
- Resend verification email
- Copy and regenerate AI responses
- DOCX document parsing
- Large document processing optimization
- Mobile responsiveness improvements
- Automated integration testing

## 👨‍💻 Author

**Dishank Aswal**

- GitHub: https://github.com/Dishankaswal
- LinkedIn: https://www.linkedin.com/in/dishankaswal/

## ❤️ Acknowledgements

Built with React, Supabase, Google Gemini AI, and Netlify.

**DocChat — Turn documents into conversations.**