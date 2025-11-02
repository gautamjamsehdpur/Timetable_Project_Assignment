# 🧠 Timetable Extraction & Visualization System

A full-stack system that enables teachers to **upload, extract, and manage weekly class timetables** — even from **handwritten or scanned documents**.  
This system uses **OCR + LLM-based extraction** and a **React + Express + PostgreSQL** stack for end-to-end automation.

---

## 🚀 Features

- Upload timetable files (`PDF`, `DOCX`, `JPEG`, `PNG`)
- Automatic OCR text extraction (via **Tesseract.js**)
- LLM-powered structured timetable parsing (supports **Gemini**, **Mistral**, **OpenAI**, **Anthropic**, **OpenRouter**)
- Week-based timetable management
- Editable timetable blocks with **drag & drop**
- Secure user authentication (JWT)
- Persistent data in **PostgreSQL**
- Responsive **React** frontend with clean UI

---

## ⚙️ Setup Instructions

### 1️⃣ Prerequisites

Make sure you have the following installed:
- **Node.js** (v18 or above)
- **PostgreSQL** (v14 or above)
- **npm** or **yarn**

---

### 2️⃣ Backend Setup

```bash
# Clone the repository
git clone https://github.com/<your-username>/timetable-extraction-system.git
cd timetable-extraction-system/backend

# Install dependencies
npm install

# Create .env file
touch .env
```

Add the following environment variables to your `.env` file:

```env
PORT=5000
DATABASE_URL=postgresql://postgres:<password>@localhost:5432/timetable_db

# LLM Providers
LLM_PROVIDER=MISTRAL

MISTRAL_API_KEY=your_mistral_key
GEMINI_API_KEY=your_gemini_key
OPENAI_API_KEY=your_openai_key
ANTHROPIC_API_KEY=your_anthropic_key
OPENROUTER_API_KEY=your_openrouter_key
```

Run the backend:
```bash
npm start
```

---

### 3️⃣ Frontend Setup

```bash
cd ../frontend
npm install
npm start
```

Your app should now be available at:  
👉 http://localhost:3000

---

### 4️⃣ Database Setup

Run PostgreSQL and create the database:

```sql
CREATE DATABASE timetable_db;
```

The backend automatically initializes required tables on startup:
- `users`
- `timetables`

---

## 🧩 API Documentation

| Endpoint | Method | Description | Auth Required |
|-----------|---------|-------------|----------------|
| `/api/register` | POST | Register a new teacher account | ❌ |
| `/api/login` | POST | Authenticate and receive JWT | ❌ |
| `/api/upload` | POST | Upload timetable document (PDF, DOCX, Image) | ✅ |
| `/api/weeks` | GET | Retrieve all available week start dates | ✅ |
| `/api/week/:date` | GET | Get timetable for a specific week | ✅ |
| `/api/update/:id` | PUT | Update a timetable entry | ✅ |
| `/api/user` | GET | Fetch current logged-in teacher details | ✅ |

---

### 📦 Request/Response Examples

#### `POST /api/upload`

**Request (Form Data)**:
```bash
file: timetable.pdf
week_start_date: 2025-10-28
```

**Response:**
```json
{
  "success": true,
  "id": 3,
  "parsed_json": {
    "header": {
      "schoolName": "Little Thurrock Primary School",
      "class": "2EJ",
      "term": "Autumn 2 2024",
      "teacher": "Miss Joynes"
    },
    "days": [
      {
        "day": "Monday",
        "events": [
          {"start": "08:35", "end": "08:50", "title": "Registration"},
          {"start": "09:00", "end": "09:30", "title": "Maths"}
        ]
      }
    ]
  }
}
```

---

## 🧠 AI Integration Strategy

This project leverages multiple **Large Language Models (LLMs)** and **OCR** tools to achieve highly adaptable timetable extraction.

| Component | Tool | Purpose |
|------------|------|----------|
| OCR | Tesseract.js | Convert scanned image text into digital text |
| PDF Parsing | pdfplumber / PyMuPDF | Extract text from digital PDFs |
| LLMs | Gemini, Mistral, OpenAI, Anthropic, OpenRouter | Convert unstructured text → structured timetable JSON |
| Fallback | Regex-based extractor | Used when LLM JSON output fails or is incomplete |

### Prompting Strategy
Each LLM call enforces a **strict JSON schema**:
```json
{
  "header": {"schoolName":"", "class":"", "term":"", "teacher":""},
  "days":[{"day":"Monday","events":[{"start":"08:35","end":"08:50","title":"Registration"}]}]
}
```
The system retries and falls back to regex parsing if JSON is invalid.

---

## ⚠️ Known Issues / Limitations

- OCR accuracy may vary for **handwritten** or **low-quality scans**.  
- LLMs may occasionally miss rare custom events or break formatting.  
- **Free-tier API limits** (especially for Mistral/Gemini) can cause extraction delays.  
- Uploads larger than 10MB are currently restricted.

---

## 🤖 AI-Assisted Development

AI tools were used during the build process for:
- Code generation and debugging (via **ChatGPT / Gemini Code Assist**)
- Prompt tuning and LLM schema design
- Auto-generation of system diagrams and documentation
- Enhancing UX layout ideas for the React frontend

All AI-generated code was reviewed and tested for correctness.

---

## 🧰 Tech Stack Summary

| Layer | Technology |
|-------|-------------|
| Frontend | React.js, Tailwind CSS |
| Backend | Node.js, Express |
| Database | PostgreSQL |
| AI / OCR | Mistral, Gemini, Tesseract.js |
| Auth | JWT |
| Deployment | Localhost / Docker-ready |

---

## 🧑‍💻 Contributing

Pull requests are welcome!  
To contribute:
1. Fork the repo  
2. Create a feature branch  
3. Commit your changes  
4. Submit a PR 🚀

---

## 📄 License

MIT License © 2025 — Open Source Timetable Management Initiative
