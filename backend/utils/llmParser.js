/**
 * backend/utils/llmParser.js
 *
 * Multi-provider LLM parser (OpenAI, Mistral, OpenRouter, Anthropic).
 * Usage:
 *   - Put this file in backend/utils/
 *   - Set env: LLM_PROVIDER=OPENAI (or MISTRAL / OPENROUTER / ANTHROPIC)
 *   - For OpenAI set OPENAI_API_KEY
 *   - For OpenRouter set OPENROUTER_API_KEY, OPENROUTER_MODEL (optional)
 *   - For Mistral set MISTRAL_API_KEY
 *   - For Anthropic set ANTHROPIC_API_KEY
 *
 * The function exported is `callLLM(rawText)` which returns parsed JSON
 * in the timetable schema or falls back to `basicExtractor`.
 */

import fetch from "node-fetch";

const PROVIDER = (process.env.LLM_PROVIDER || "MISTRAL").toUpperCase();
const OPENAI_KEY = process.env.OPENAI_API_KEY || "";
const MISTRAL_KEY = process.env.MISTRAL_API_KEY || "";
const OPENROUTER_KEY = process.env.OPENROUTER_API_KEY || "";
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || "";

function basicExtractor(rawText) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const header = {
    schoolName:
      (lines.find((l) => /school/i.test(l)) || "")
        .replace(/.*school[:\s]*/i, "")
        .trim() || null,
    class:
      (lines.find((l) => /^Class/i.test(l)) || "")
        .replace(/Class[:\s]*/i, "")
        .trim() || null,
    term:
      (lines.find((l) => /Term/i.test(l)) || "")
        .replace(/Term[:\s]*/i, "")
        .trim() || null,
    teacher:
      (lines.find((l) => /Teacher/i.test(l)) || "")
        .replace(/Teacher[:\s]*/i, "")
        .trim() || null,
  };

  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const eventsByDay = {};
  let currentDay = null;

  for (const line of lines) {
    const dayMatch = days.find((d) =>
      line.toLowerCase().startsWith(d.toLowerCase())
    );
    if (dayMatch) {
      currentDay = dayMatch;
      eventsByDay[currentDay] = [];
      continue;
    }

    const timeRegex =
      /(\d{1,2}[:.]\d{2}\s?(?:am|pm|AM|PM)?)\s*[-–]\s*(\d{1,2}[:.]\d{2}\s?(?:am|pm|AM|PM)?)/;
    const match = line.match(timeRegex);
    if (match && currentDay) {
      let title = line.replace(match[0], "").trim();
      title = title.replace(/[^\w\s:/&'(),.-]/g, "");
      const start = match[1].replace(".", ":");
      const end = match[2].replace(".", ":");
      eventsByDay[currentDay].push({ start, end, title });
    }
  }

  const outputDays = days.map((d) => ({ day: d, events: eventsByDay[d] || [] }));
  return { header, days: outputDays };
}

/* --- Utilities for JSON cleaning --- */
function cleanModelJson(text) {
  if (!text || typeof text !== "string") return null;
  // Remove code fences
  let cleaned = text.replace(/```(?:json)?/g, "");
  // Extract first {...} block
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (m) cleaned = m[0];
  // Replace problematic trailing commas
  cleaned = cleaned.replace(/,(\s*[\]}])/g, "$1");
  // Remove weird control characters
  cleaned = cleaned.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "");
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    return null;
  }
}

/* --- Provider implementations --- */

async function callOpenAI(rawText) {
  if (!OPENAI_KEY) {
    console.warn("OpenAI key missing—falling back.");
    return basicExtractor(rawText);
  }

  // Short, strict schema + instruction
  const prompt = `Return JSON in this exact schema:
{
  "header": {"schoolName":"", "class":"", "term":"", "teacher":""},
  "days": [
    {"day":"Monday","events":[{"start":"08:35","end":"08:50","title":"Registration"}]}
  ]
}
Extract the timetable information from the text below. Return only valid JSON (no explanation, no markdown).
Text:
${rawText.slice(0, 7000)}
`;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini", // or "gpt-4o" / "gpt-4o-mini-preview" depending on availability
        messages: [
          { role: "system", content: "You are a timetable extraction assistant. Output only JSON." },
          { role: "user", content: prompt },
        ],
        temperature: 0,
        max_tokens: 1500,
      }),
    });

    if (!res.ok) {
      const t = await res.text();
      console.warn("OpenAI error:", t);
      return basicExtractor(rawText);
    }

    const j = await res.json();
    const txt = j.choices?.[0]?.message?.content || j.choices?.[0]?.text || "";
    const parsed = cleanModelJson(txt);
    if (parsed) return parsed;
    console.warn("OpenAI returned invalid JSON — falling back.");
    return basicExtractor(rawText);
  } catch (err) {
    console.warn("OpenAI request failed:", err.message || err);
    return basicExtractor(rawText);
  }
}

async function callMistral(rawText) {
  if (!MISTRAL_KEY) {
    console.warn("Mistral key missing—falling back.");
    return basicExtractor(rawText);
  }

  const prompt = `Return JSON in this exact schema:
{
  "header": {"schoolName":"", "class":"", "term":"", "teacher":""},
  "days": [
    {"day":"Monday","events":[{"start":"08:35","end":"08:50","title":"Registration"}]}
  ]
}
Extract the timetable information from the text below. Return only valid JSON (no explanation, no markdown).
Text:
${rawText.slice(0, 7000)}
`;

  const payload = {
    model: "mistral-medium",
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: "You are a timetable extraction model. Return only JSON." },
      { role: "user", content: prompt },
    ],
    temperature: 0,
    max_tokens: 1500,
  };

  try {
    const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${MISTRAL_KEY}`,
      },
      body: JSON.stringify(payload),
    });

    if (!r.ok) {
      const t = await r.text();
      console.warn("Mistral error:", t);
      return basicExtractor(rawText);
    }

    const j = await r.json();
    const txt = j.choices?.[0]?.message?.content || j.choices?.[0]?.text || "";
    const parsed = cleanModelJson(txt);
    if (parsed) return parsed;
    console.warn("Mistral returned invalid JSON — falling back.");
    return basicExtractor(rawText);
  } catch (err) {
    console.warn("Mistral call failed:", err.message || err);
    return basicExtractor(rawText);
  }
}

async function callOpenRouter(rawText) {
  if (!OPENROUTER_KEY) {
    console.warn("OpenRouter key missing — falling back.");
    return basicExtractor(rawText);
  }

  const prompt = `Return JSON in this exact schema:
{
  "header": {"schoolName":"", "class":"", "term":"", "teacher":""},
  "days": [
    {"day":"Monday","events":[{"start":"08:35","end":"08:50","title":"Registration"}]}
  ]
}
Extract the timetable information from the text below. Return only valid JSON (no explanation, no markdown).
Text:
${rawText.slice(0, 7000)}
`;

  const model = process.env.OPENROUTER_MODEL || "mistral-small"; // or other model name available on OpenRouter
  try {
    const r = await fetch("https://openrouter.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${OPENROUTER_KEY}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: "You are a timetable extraction model. Return only JSON." },
          { role: "user", content: prompt },
        ],
        temperature: 0,
        max_tokens: 1500,
      }),
    });

    if (!r.ok) {
      const t = await r.text();
      console.warn("OpenRouter error:", t);
      return basicExtractor(rawText);
    }

    const j = await r.json();
    const txt = j.choices?.[0]?.message?.content || j.choices?.[0]?.text || "";
    const parsed = cleanModelJson(txt);
    if (parsed) return parsed;
    console.warn("OpenRouter returned invalid JSON — falling back.");
    return basicExtractor(rawText);
  } catch (err) {
    console.warn("OpenRouter call failed:", err.message || err);
    return basicExtractor(rawText);
  }
}

async function callAnthropic(rawText) {
  if (!ANTHROPIC_KEY) {
    console.warn("Anthropic key missing — falling back.");
    return basicExtractor(rawText);
  }

  // Anthropic's Claude API uses a different schema (this is a simple wrapper)
  const prompt = `You are Claude. Return only JSON matching this schema:
{
  "header": {"schoolName":"", "class":"", "term":"", "teacher":""},
  "days":[{"day":"Monday","events":[{"start":"08:35","end":"08:50","title":"Registration"}]}]
}
Extract from this text:
${rawText.slice(0,7000)}
Return strictly JSON only.`;

  try {
    const r = await fetch("https://api.anthropic.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_KEY,
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || "claude-2.1",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 1500,
        temperature: 0,
      }),
    });

    if (!r.ok) {
      const t = await r.text();
      console.warn("Anthropic error:", t);
      return basicExtractor(rawText);
    }

    const j = await r.json();
    const txt = j?.completion?.content || j.choices?.[0]?.message?.content || JSON.stringify(j);
    const parsed = cleanModelJson(txt);
    if (parsed) return parsed;
    console.warn("Anthropic returned invalid JSON — falling back.");
    return basicExtractor(rawText);
  } catch (err) {
    console.warn("Anthropic call failed:", err.message || err);
    return basicExtractor(rawText);
  }
}

/* --- Exported call function --- */
export async function callLLM(rawText) {
  // Small pre-clean to remove long binary artifacts
  const cleanedInput = (rawText || "").replace(/\u0000/g, "").slice(0, 12000);

  try {
    switch (PROVIDER) {
      case "OPENAI":
        return await callOpenAI(cleanedInput);
      case "OPENROUTER":
        return await callOpenRouter(cleanedInput);
      case "ANTHROPIC":
        return await callAnthropic(cleanedInput);
      case "MISTRAL":
      default:
        return await callMistral(cleanedInput);
    }
  } catch (err) {
    console.warn("LLM provider error, using fallback:", err);
    return basicExtractor(cleanedInput);
  }
}
