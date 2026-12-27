# ⚡ Histeria-AI

> **Autonomous Research & Document Intelligence Engine**  
> Powered by LangChain, LangGraph ReAct execution loops, Groq LPU ultra-fast inference, real-time multi-source web intelligence, multi-format document analysis with Vision OCR, and structured Pydantic synthesis.

[![Frontend Deployment](https://img.shields.io/badge/Frontend-Vercel-black?style=flat&logo=vercel)](https://histeria-ai.vercel.app)
[![Backend Deployment](https://img.shields.io/badge/Backend-Render-46E3B7?style=flat&logo=render)](https://histeria-ai.onrender.com)
[![API Status](https://img.shields.io/badge/API%20Status-Live%20%26%20Operational-success?style=flat)](https://histeria-ai.onrender.com/)
[![Python](https://img.shields.io/badge/Python-3.10%2B-blue?style=flat&logo=python)](https://python.org)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?style=flat&logo=fastapi)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/React-19.2-61DAFB?style=flat&logo=react)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=flat&logo=vite)](https://vite.dev)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

### 🌐 Live Deployments
- **Web Application**: [https://histeria-ai.vercel.app](https://histeria-ai.vercel.app)
- **Custom System & API Docs**: [https://histeria-ai.vercel.app/#/docs](https://histeria-ai.vercel.app/#/docs)
- **Production API**: [https://histeria-ai.onrender.com](https://histeria-ai.onrender.com)
- **API Health Telemetry**: [https://histeria-ai.onrender.com/](https://histeria-ai.onrender.com/)

---

## 🌟 Overview

**Histeria-AI** is a full-stack autonomous research agent engineered to conduct multi-step web investigations, analyze uploaded documents (including scanned PDFs via Vision OCR), cross-examine real-time data, and return strictly structured, citation-grounded research dossiers.

Unlike standard conversational chatbots that rely on static or hallucinated outputs, Histeria-AI operates on an autonomous **Action → Observation → Reflection** loop. It dynamically classifies each inquiry, routes it to either fast direct synthesis or a LangGraph ReAct research agent (with dedicated document research guidance when files are attached), maintains conversation state via LangGraph thread checkpointing, and streams live execution telemetry to a responsive, dark-mode-ready neo-brutalist frontend.

---

## 🏗️ System Architecture

```
                ┌──────────────────────────────────────┐
                │          React 19 Neo-Client         │
                │  (Vite 8 + Dark Mode + Mobile UI)    │
                └──────────────────┬───────────────────┘
                                   │ SSE Stream (/query or /query-with-docs)
                                   ▼
                ┌──────────────────────────────────────┐
                │            FastAPI Engine            │
                │   (Async Event & Upload Pipeline)    │
                └──────────────────┬───────────────────┘
                                   │
                     ┌─────────────┴─────────────┐
                     │ (optional files)          │ (text only)
                     ▼                           │
       ┌──────────────────────────┐              │
       │   Document Extractor     │              │
       │  PDF (PyMuPDF + Vision   │              │
       │  OCR), DOCX, TXT         │              │
       └─────────────┬────────────┘              │
                     └─────────────┬─────────────┘
                                   ▼
                ┌──────────────────────────────────────┐
                │        1. Intent Classifier          │
                │   (Complexity, Intent & Routing)     │
                └──────────────────┬───────────────────┘
                                   │
                 ┌─────────────────┴─────────────────┐
                 ▼                                   ▼
    [ Direct Synthesis Path ]           [ ReAct Research Agent ]
    (Conversational / Creative)         (Research / Doc Research)
                 │                                   │
                 │                     ┌─────────────┴─────────────┐
                 │                     ▼                           ▼
                 │          ┌──────────────────┐        ┌──────────────────┐
                 │          │   search_tool    │        │ get_data_from_url│
                 │          │ (Tavily, cached) │        │ (BeautifulSoup4) │
                 │          └──────────────────┘        └──────────────────┘
                 │                                   │
                 └─────────────────┬─────────────────┘
                                   ▼
                ┌──────────────────────────────────────┐
                │       LangGraph Checkpointer         │
                │      (InMemorySaver / threads)       │
                └──────────────────┬───────────────────┘
                                   ▼
                ┌──────────────────────────────────────┐
                │      Structured JSON Synthesizer     │
                │       (Strict Pydantic Schema)       │
                └──────────────────┬───────────────────┘
                                   ▼
                ┌──────────────────────────────────────┐
                │       Final Research Dossier         │
                │ (Answer, Key Points, Sources, Lims)  │
                └──────────────────────────────────────┘
```

---

## ⚡ Core Capabilities

### 📄 Multi-Format Document Intelligence & OCR
- Accepts up to **3 files per query** (**10 MB max each**) via `POST /query-with-docs` alongside a required prompt.
- Supported formats:
  - **PDF (`.pdf`)**: Text extraction via `pymupdf` with automatic **Groq Vision OCR** fallback for scanned or image-heavy pages (`meta-llama/llama-4-scout-17b-16e-instruct`, configurable via `GROQ_VISION_MODEL`, up to 20 OCR pages per PDF).
  - **Word (`.docx`)**: Extracts paragraphs and table contents via `python-docx`.
  - **Plain Text (`.txt`)**: Decodes with `utf-8-sig`, `utf-8`, and `latin-1` fallbacks.
- Packages extracted content within a **24,000-character context budget** and routes it through a dedicated document research agent (`DOCUMENT_RESEARCH_PROMPT`) that can also invoke live web search tools.
- Includes client-side validation, attached document badges in user message bubbles, and a `doc_extractor` tool indicator in the sidebar.

### 🧠 Autonomous ReAct Agent Loop
- Implements an iterative reasoning loop using LangChain agents and LangGraph checkpointers that dynamically selects next actions based on live observations.
- Scales recursion depth based on classified query complexity: `simple: 25`, `moderate: 50`, `complex: 100` steps.
- Includes graceful recovery when hitting recursion limits, rate/token limits, or empty transcripts—falling back to direct model synthesis rather than failing hard.

### 🌐 Real-Time Web Intelligence
- **`search_tool` (Tavily Search)**: Discovers up-to-date web sources, scores and returns the top 5 results, and caches up to 256 queries in memory via `lru_cache`.
- **`get_data_from_url` (Deep Webpage Extractor)**: Validates `http`/`https` URLs, fetches pages asynchronously with `httpx`, strips `<script>`, `<style>`, and `<noscript>` tags using `BeautifulSoup4`, and returns up to 3,000 characters of clean readable text.

### 🎯 Adaptive Query Classification & Routing
- Classifies queries into five intents: `factual`, `research`, `comparison`, `creative`, and `conversational`.
- Estimates complexity (`simple`, `moderate`, `complex`) and generates a targeted `research_directive`.
- Bypasses web tools for purely conversational or creative prompts (unless documents are attached) for faster responses.

### 🔒 Strictly Structured Pydantic Output
- Enforces JSON-mode synthesis validated against the `ResponseFormat` Pydantic schema:
  - **`answer`**: Direct executive synthesis answering the prompt.
  - **`key_points`**: Supporting points, critical facts, and analytical takeaways.
  - **`sources`**: Citations with titles, URLs (or document references), and relevance descriptions.
  - **`limitations`**: Explicit notes on knowledge gaps, data boundaries, or recovery fallbacks.

### 📡 Server-Sent Events (SSE) Live Telemetry
- Streams real-time status updates, query classification, final structured results, errors, and completion signals over `text/event-stream`.
- Status events include document analysis notices, classification, tool invocation, research progress, recovery notices, and final synthesis.

### 🎨 Cyber-Retro Neo-Brutalist UI
- Built with **React 19.2**, **Vite 8.3**, `lucide-react`, `canvas-confetti`, and custom neo-brutalist CSS (`index.css` & `neo-style.css`).
- **Dark Mode**: Light/dark theme toggle persisted in `localStorage` (`histeria-theme`) with `prefers-color-scheme` detection and high-contrast output styling.
- **Mobile Responsive**: Collapsible sidebar drawer (`TOOLS` toggle button on smaller screens) and responsive header/console layout.
- **Rich Research Dossier**: Dedicated `ResearchDossier`, `MarkdownRenderer`, and `InlineMarkdown` components with structured parsing via `dossierParser.js`.
- **In-App Documentation (`/#/docs`)**: Custom Neo-Brutalist `DocsPage` featuring a live Render API healthcheck probe and latency telemetry.
- **Live Backend Monitoring**: Periodic and focus-triggered health checks displayed in both Header and Sidebar with latency metrics (`ONLINE` / `CONNECTING / SLEEPING`).

---

## 📋 Structured Output Specification

Every query returns a JSON payload matching `ResponseFormat`:

```json
{
  "answer": "Anthropic announced Claude 3.5 Sonnet on June 20, 2024, setting benchmarks in reasoning and coding proficiency...",
  "key_points": [
    "Operates at 2x the speed of Claude 3 Opus with cost parity to previous Sonnet tiers.",
    "Introduced Artifacts for real-time code execution and visual workspaces.",
    "Achieved 92.0% on HumanEval and 59.4% on GPQA Diamond."
  ],
  "sources": [
    {
      "title": "Anthropic - Claude 3.5 Sonnet Announcement",
      "url": "https://www.anthropic.com/news/claude-3-5-sonnet",
      "relevance": "Official announcement details, benchmarks, and pricing."
    }
  ],
  "limitations": [
    "Enterprise pricing may vary based on API token volume tier."
  ]
}
```

---

## 🔌 API Reference

### Health Check & Status
```http
GET /
HEAD /
```
Returns backend readiness, environment configuration status, and active model names.

**Response `200 OK`**:
```json
{
  "service": "Histeria-AI Backend",
  "status": "ok",
  "env": {
    "groq_configured": true,
    "tavily_configured": true
  },
  "models": {
    "classifier": "openai/gpt-oss-20b",
    "research": "openai/gpt-oss-120b",
    "synthesizer": "openai/gpt-oss-120b"
  }
}
```

---

### Research Query (Streaming)
```http
POST /query
Content-Type: application/json
```

**Request Body**:
```json
{
  "query": "Compare state-of-the-art open-weights LLMs released in 2026",
  "thread_id": "optional-uuid-session-identifier"
}
```

**Response**: `text/event-stream` (each frame is a JSON object with `type` and optional `content`):
```
data: {"type": "status", "content": "Classifying query…"}

data: {"type": "classification", "content": {"intent": "comparison", "complexity": "complex", "needs_tools": true}}

data: {"type": "status", "content": "Starting research…"}

data: {"type": "status", "content": "Using research tools…"}

data: {"type": "status", "content": "Synthesizing final report…"}

data: {"type": "result", "content": {"answer": "...", "key_points": [...], "sources": [...], "limitations": [...]}}

data: {"type": "done"}
```

---

### Document Research Query (Multipart Streaming)
```http
POST /query-with-docs
Content-Type: multipart/form-data
```

**Form Fields**:
- `query` *(string, required)*: Non-empty research prompt (required even when files are attached).
- `thread_id` *(string, optional)*: Session identifier for thread checkpointing.
- `files` *(file[], optional, max 3)*: Up to 3 files (`.pdf`, `.txt`, `.docx`), max 10 MB each.

**Example**:
```bash
curl -N -X POST http://localhost:8000/query-with-docs \
  -F "query=Summarize the key metrics and compare them with industry benchmarks" \
  -F "files=@report.pdf" \
  -F "files=@notes.docx"
```

Returns the same `text/event-stream` SSE format as `POST /query`, beginning with an `Analyzing N submitted document(s)…` status update. Invalid uploads (empty prompt, >3 files, >10 MB, unsupported extension, or unreadable content) return HTTP `400` with a descriptive `detail` message.

---

## 🗂️ Project Structure

```
Histeria-Ai/
├── backend/
│   ├── controllers.py        # SSE stream orchestration, ReAct agents & JSON synthesis
│   ├── doc_extractor.py      # PDF (PyMuPDF + Vision OCR), DOCX & TXT extraction
│   ├── main.py               # FastAPI entrypoint, CORS, /query & /query-with-docs
│   ├── models.py             # ChatGroq LLM configurations & env loading
│   ├── prompts.py            # System prompts (classifier, web, document & formatter)
│   ├── schemas.py            # Pydantic schemas (Query, QueryClassification, ResponseFormat)
│   ├── test_doc_extractor.py # Unit tests for document extraction & upload validation
│   ├── tools.py              # Tavily search_tool (cached) & BeautifulSoup URL scraper
│   ├── requirements.txt      # Python backend dependencies
│   ├── .env.example          # Sample backend environment variables
│   └── Procfile              # Render production start command
│
├── frontend/
│   ├── public/               # Static icons & assets
│   ├── src/
│   │   ├── components/
│   │   │   ├── ConfirmModal.jsx     # Confirmation modal (e.g., purge session)
│   │   │   ├── DocsPage.jsx         # Custom /#/docs page with live Render health probe
│   │   │   ├── Header.jsx           # Marquee, brand, API status, theme & nav controls
│   │   │   ├── InlineMarkdown.jsx   # Inline markdown formatting
│   │   │   ├── MarkdownRenderer.jsx # Block markdown rendering
│   │   │   ├── MessageBubble.jsx    # Chat bubbles with attached document badges
│   │   │   ├── NeoComponents.jsx    # Neo-brutalist UI primitives
│   │   │   ├── ResearchDossier.jsx  # Structured report card viewer
│   │   │   └── Sidebar.jsx          # Telemetry, active tools & rapid prompts drawer
│   │   ├── services/
│   │   │   ├── api.js               # SSE client (/query, /query-with-docs) & healthcheck
│   │   │   └── dossierParser.js     # Structured dossier parsing utilities
│   │   ├── App.jsx           # Root app state, routing, dark mode & file upload UI
│   │   ├── index.css         # Base styles & CSS variables
│   │   └── neo-style.css     # Neo-brutalist theme, dark mode & responsive styles
│   ├── .env.example          # Sample frontend environment variables
│   ├── package.json          # Node dependencies & scripts (Vite, React 19, oxlint)
│   └── vite.config.js        # Vite build configuration
│
├── .env.example              # Root sample environment variables
├── .gitignore                # Global git ignore configuration
├── Procfile                  # Platform deployment configuration
└── README.md                 # Project documentation
```

---

## 🛠️ Getting Started

### Prerequisites
- **Python**: 3.10 or higher
- **Node.js**: 18.x or higher & npm
- **API Keys**:
  - [Groq Console](https://console.groq.com/keys) (LLM inference & Vision OCR)
  - [Tavily](https://tavily.com) (Live web search engine)

---

### 1. Backend Setup

```bash
# Navigate to the backend directory
cd backend

# Create and activate a virtual environment
python -m venv venv
# On Windows:
venv\Scripts\activate
# On macOS / Linux:
# source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Configure environment variables
cp .env.example .env
```

Edit `backend/.env` with your API credentials:
```env
GROQ_API_KEY=gsk_your_groq_api_key_here
TAVILY_API_KEY=tvly-your_tavily_api_key_here
ALLOWED_ORIGINS=https://histeria-ai.vercel.app,http://localhost:5173
```

Start the FastAPI development server:
```bash
uvicorn main:app --reload --port 8000
```
API runs locally at `http://localhost:8000`. Check status at `http://localhost:8000/`.

---

### 2. Frontend Setup

```bash
# Open a new terminal and navigate to frontend
cd frontend

# Install dependencies
npm install

# Configure environment variables
cp .env.example .env
```

Ensure `frontend/.env` points to your backend instance:
```env
VITE_API_BASE_URL=http://localhost:8000
```

Launch the Vite development server:
```bash
npm run dev
```
The client will be running at `http://localhost:5173`.

---

## 🧪 Testing & Linting

### Backend Unit Tests
Run unit tests for document extraction (TXT, DOCX with tables, text PDF, scanned PDF OCR mock) and `/query-with-docs` validation:
```bash
cd backend
python -m unittest test_doc_extractor.py
```

### Frontend Lint & Build
```bash
cd frontend
npm run lint
npm run build
```

---

## ⚙️ Environment Variables Reference

| Variable | Scope | Required | Default | Description |
| :--- | :---: | :---: | :---: | :--- |
| `GROQ_API_KEY` | Backend | **Yes** | — | API key for high-speed Groq LLM inference and Vision OCR. |
| `TAVILY_API_KEY` | Backend | **Yes** | — | API key for real-time web discovery & search. |
| `GROQ_MODEL` | Backend | No | `openai/gpt-oss-120b` | Default base model for research and synthesis. |
| `GROQ_CLASSIFIER_MODEL` | Backend | No | `openai/gpt-oss-20b` | Fast model for query classification. |
| `GROQ_RESEARCH_MODEL` | Backend | No | `GROQ_MODEL` (`openai/gpt-oss-120b`) | Model for ReAct research and document agents. |
| `GROQ_SYNTHESIZER_MODEL` | Backend | No | `GROQ_MODEL` (`openai/gpt-oss-120b`) | Model for structured JSON formatting. |
| `GROQ_VISION_MODEL` | Backend | No | `meta-llama/llama-4-scout-17b-16e-instruct` | Vision model used for OCR on scanned PDF pages. |
| `ALLOWED_ORIGINS` | Backend | No | `https://histeria-ai.vercel.app,...` | Comma-separated origins for CORS policies. |
| `PORT` | Backend | No | `8000` | Server port when running `python main.py`. |
| `VITE_API_BASE_URL` | Frontend | No | `https://histeria-ai.onrender.com` | Backend API base URL consumed by the web client. |

---

## 🚀 Production Deployment

### Backend (Render)
- **Environment**: Python 3.10+
- **Root Directory**: `backend`
- **Build Command**: `pip install -r requirements.txt`
- **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables**: Add `GROQ_API_KEY`, `TAVILY_API_KEY`, and `ALLOWED_ORIGINS` in the Render Environment tab.

### Frontend (Vercel)
- **Framework Preset**: Vite
- **Root Directory**: `frontend`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**: Set `VITE_API_BASE_URL=https://histeria-ai.onrender.com`.

---

## 🔧 Diagnostics & Troubleshooting

| Issue | Root Cause | Solution |
| :--- | :--- | :--- |
| **`404 - Model not found`** | Specified Groq model is retired or unsupported on your tier. | Use `openai/gpt-oss-120b` or `openai/gpt-oss-20b` in `backend/.env`. Refer to [Groq Supported Models](https://console.groq.com/docs/models). |
| **`401 - Unauthorized`** | Missing or incorrect `GROQ_API_KEY`. | Verify the key in the [Groq Console](https://console.groq.com/keys) and update `backend/.env`. |
| **`429 - Rate Limit Exceeded`** | Exceeded TPM/RPM limit on Groq tier. | Wait 30–60 seconds or set `GROQ_MODEL=openai/gpt-oss-20b` in `backend/.env` for a lighter token footprint. |
| **`Tavily Search Error`** | Invalid or missing `TAVILY_API_KEY`. | Obtain a key at [Tavily](https://tavily.com) and add it to `backend/.env`. |
| **Scanned PDF returns empty text** | Missing `GROQ_API_KEY` or Vision OCR model failure. | Ensure `GROQ_API_KEY` is set and `GROQ_VISION_MODEL` points to an accessible Groq vision model. |
| **CORS Network Error** | Frontend URL is not in backend allowed origins. | Append your frontend URL to `ALLOWED_ORIGINS` in `backend/.env`. |

---

## 📄 License

This project is open-source and licensed under the [MIT License](LICENSE).
