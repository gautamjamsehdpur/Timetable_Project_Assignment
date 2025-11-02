import fetch from "node-fetch";

const MISTRAL_API_KEY = process.env.MISTRAL_API_KEY || "";

function basicExtractor(rawText) {
  const lines = rawText.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const header = {
    schoolName: (lines.find(l => /school/i.test(l)) || "").replace(/.*school[:\s]*/i, "").trim() || null,
    class: (lines.find(l => /^Class/i.test(l)) || "").replace(/Class[:\s]*/i, "").trim() || null,
    term: (lines.find(l => /Term/i.test(l)) || "").replace(/Term[:\s]*/i, "").trim() || null,
    teacher: (lines.find(l => /Teacher/i.test(l)) || "").replace(/Teacher[:\s]*/i, "").trim() || null,
  };

  const days = ["Monday","Tuesday","Wednesday","Thursday","Friday"];
  const eventsByDay = {};
  let currentDay = null;

  for (const line of lines) {
    const dayMatch = days.find(d => line.toLowerCase().startsWith(d.toLowerCase()));
    if (dayMatch) {
      currentDay = dayMatch;
      eventsByDay[currentDay] = [];
      continue;
    }
    const timeRegex = /(\d{1,2}[:.]\d{2}\s?(?:am|pm|AM|PM)?)\s*[-–]\s*(\d{1,2}[:.]\d{2}\s?(?:am|pm|AM|PM)?)/;
    const match = line.match(timeRegex);
    if (match && currentDay) {
      let title = line.replace(match[0], "").trim();
      title = title.replace(/[^\w\s:/&'(),.-]/g, "");
      const start = match[1].replace(".", ":");
      const end = match[2].replace(".", ":");
      eventsByDay[currentDay].push({ start, end, title });
    }
  }

  const outputDays = days.map(d => ({ day: d, events: eventsByDay[d] || [] }));
  return { header, days: outputDays };
}

export async function callMistral(rawText) {
  if (!MISTRAL_API_KEY) {
    console.warn("No Mistral key — using fallback parser");
    return basicExtractor(rawText);
  }

  const prompt = `
Return JSON in this exact schema:
{
  "header": {"schoolName":"", "class":"", "term":"", "teacher":""},
  "days": [
    {"day":"Monday", "events":[{"start":"08:35","end":"08:50","title":"Registration"}]}
  ]
}
Extract from the text below (may contain OCR errors):
${rawText.slice(0, 7000)}
`;

  const payload = {
    model: "mistral-medium",
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: "You are a timetable extraction model. Return only valid JSON; no extra text." },
      { role: "user", content: prompt }
    ],
    temperature: 0,
    max_tokens: 1500
  };

  try {
    const r = await fetch("https://api.mistral.ai/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${MISTRAL_API_KEY}` },
      body: JSON.stringify(payload)
    });

    if (!r.ok) {
      const text = await r.text();
      console.warn("Mistral API error:", text);
      if (text.includes("capacity") || text.includes("3505")) {
        return basicExtractor(rawText);
      }
      return basicExtractor(rawText);
    }

    const j = await r.json();
    const txt = j.choices?.[0]?.message?.content || j.choices?.[0]?.text || "";

    try {
      const cleaned = txt.replace(/```json|```/g, "").replace(/^[^\{]*?(\{.*\})[^\}]*$/s, "$1");
      return JSON.parse(cleaned);
    } catch (err) {
      console.warn("Mistral returned non-JSON; using fallback");
      return basicExtractor(rawText);
    }
  } catch (err) {
    console.warn("Mistral request failed:", err.message);
    return basicExtractor(rawText);
  }
}
