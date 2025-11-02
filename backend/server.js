import express from "express";
import multer from "multer";
import cors from "cors";
import fs from "fs";
import path from "path";
import pdfParse from "pdf-parse";
import mammoth from "mammoth";
import Tesseract from "tesseract.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { fileURLToPath } from "url";
import { dirname } from "path";
import { startOfWeek } from "date-fns";
import "dotenv/config";

import { initDB, createUser, findUserByEmail, saveTimetable, getTimetablesByUser, getTimetableByWeek, updateTimetable } from "./db.js";
//import { callMistral } from "./utils/mistralParser.js";
import { callLLM } from "./utils/llmParser.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || "devsecret";

app.use(express.json({ limit: "20mb" }));
app.use(cors());
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

await initDB();

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const d = path.join(__dirname, "uploads");
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    cb(null, d);
  },
  filename: (req, file, cb) => cb(null, Date.now() + "-" + file.originalname)
});
const upload = multer({ storage });

function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: "Missing auth header" });
  const token = auth.split(" ")[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid token" });
  }
}

app.post("/api/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: "Missing fields" });
    const exists = await findUserByEmail(email);
    if (exists) return res.status(400).json({ error: "Email exists" });
    const ph = await bcrypt.hash(password, 10);
    const u = await createUser({ name, email, password_hash: ph });
    const token = jwt.sign({ id: u.id, email: u.email, name: u.name }, JWT_SECRET, { expiresIn: "7d" });
    res.json({ success: true, token, user: u });
  } catch (err) {
    console.error("Register failed:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await findUserByEmail(email);
    if (!user) return res.status(400).json({ error: "Invalid credentials" });
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(400).json({ error: "Invalid credentials" });
    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET, { expiresIn: "7d" });
    res.json({ success: true, token, user: { id: user.id, name: user.name, email: user.email } });
  } catch (err) {
    console.error("Login failed:", err);
    res.status(500).json({ error: err.message });
  }
});

async function extractTextFromFile(filePath, mimetype) {
  try {
    if (mimetype.includes("pdf")) {
      const data = fs.readFileSync(filePath);
      const res = await pdfParse(data);
      if (res.text && res.text.trim().length > 20) return res.text;
    } else if (mimetype.includes("word") || mimetype.includes("docx")) {
      const doc = await mammoth.extractRawText({ path: filePath });
      if (doc?.value) return doc.value;
    }
    const o = await Tesseract.recognize(filePath, "eng", {
      tessedit_pageseg_mode: 6,
      tessedit_char_whitelist: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789:-() /."
    });
    let t = o.data.text || "";
    t = t.replace(/[^\x20-\x7E\n]/g, "").replace(/\s{2,}/g, " ").replace(/\n{3,}/g, "\n\n");
    return t;
  } catch (err) {
    console.warn("extractTextFromFile err:", err);
    return "";
  }
}

app.post("/api/upload", authMiddleware, upload.single("file"), async (req, res) => {
  try {
    const user_id = req.user?.id;
    if (!user_id) return res.status(401).json({ error: "Missing user" });
    const file = req.file;
    if (!file) return res.status(400).json({ error: "No file" });

    const rawText = await extractTextFromFile(file.path, file.mimetype || "");
    //const parsed = await callMistral(rawText);
    
    const parsed = await callLLM(rawText);


    const now = new Date();
    const weekStartDate = startOfWeek(now, { weekStartsOn: 1 });
    const weekStartISO = weekStartDate.toISOString().split("T")[0];

    const saved = await saveTimetable({
      filename: file.originalname,
      raw_text: rawText,
      parsed_json: parsed,
      week_start_date: weekStartISO,
      user_id,
    });

    res.json({ success: true, parsed, id: saved.id });
  } catch (err) {
    console.error("Upload failed:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/weeks", authMiddleware, async (req, res) => {
  try {
    const user_id = req.user.id;
    const rows = await getTimetablesByUser(user_id);
    const weeks = [...new Set(rows.filter(r => r.week_start_date).map(r => (r.week_start_date instanceof Date ? r.week_start_date.toISOString().split("T")[0] : r.week_start_date)))]
      .sort((a,b)=> new Date(b) - new Date(a));
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.json({ success: true, weeks });
  } catch (err) {
    console.error("weeks err:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/week/:date", authMiddleware, async (req, res) => {
  try {
    const user_id = req.user.id;
    const dateStr = req.params.date;
    const record = await getTimetableByWeek(user_id);
    if (!record) return res.json({ found: false });
    res.set("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.json({ found: true, timetable: record });
  } catch (err) {
    console.error("/api/week err:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/all", authMiddleware, async (req, res) => {
  try {
    const user_id = req.user.id;
    const rows = await getTimetablesByUser(user_id);
    res.json(rows);
  } catch (err) {
    console.error("/api/all err:", err);
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/timetable/:id", authMiddleware, async (req, res) => {
  try {
    const user_id = req.user.id;
    const id = parseInt(req.params.id,10);
    const parsed_json = req.body.parsed_json;
    const updated = await updateTimetable(id, parsed_json, user_id);
    res.json({ success: true, id: updated.id });
  } catch (err) {
    console.error("update timetable err:", err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/", (req, res) => res.send("Timetable extractor API"));

app.listen(PORT, ()=> console.log(`Server running: http://localhost:${PORT}`));
