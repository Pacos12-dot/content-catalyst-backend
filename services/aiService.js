import "dotenv/config";
import OpenAI from "openai";

// Robustní inicializace OpenAI s try-catch
let openai = null;
try {
  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey) {
    openai = new OpenAI({ apiKey });
    console.log("✓ OpenAI initialized successfully");
  } else {
    console.warn("⚠️  OPENAI_API_KEY not found - AI features disabled");
  }
} catch (err) {
  console.warn("⚠️  Failed to initialize OpenAI:", err.message);
  console.warn("⚠️  AI features will be disabled");
}

function buildSystemPrompt(tone) {
  return (
    "Jsi expert na content repurposing pro sociální sítě. " +
    "Dostaneš dlouhý text (blog, přepis podcastu) a tvým úkolem je vytvořit stručné, vysoce použitelné výstupy pro různé kanály. " +
    `Použij tón: "${tone || "neutral"}". ` +
    "Tvůj výstup MUSÍ být validní JSON (bez vysvětlení nebo jiného textu) se čtyřmi klíči přesně: " +
    "linkedin, twitter, instagram, newsletter. " +
    "Požadavky:\n" +
    "- linkedin: 1-2 krátké odstavce + 3-5 hashtagů, bez emoji.\n" +
    "- twitter: 1 stručný tweet do ~240 znaků, 1-3 hashtagy, bez @mention.\n" +
    "- instagram: krátký popisek s 1-2 emoji, 5-8 hashtagů.\n" +
    "- newsletter: 2-3 odstavce jako shrnutí s CTA.\n" +
    "Přísně vrať pouze JSON. Pokud cokoliv není jasné, rozumně doplň."
  );
}

function safeParseJson(text) {
  try {
    return JSON.parse(text);
  } catch (_) {
    // Try to extract JSON from code fences if model wrapped it
    const match = text.match(/```json\n([\s\S]*?)```/i) || text.match(/```\n([\s\S]*?)```/i);
    if (match) {
      return JSON.parse(match[1]);
    }
    // Try to locate first and last braces
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(text.slice(start, end + 1));
    }
    throw new Error("Invalid JSON output from model");
  }
}

export async function generateContent(inputText, tone) {
  if (!openai) {
    throw new Error("OpenAI is not configured. Please set OPENAI_API_KEY environment variable.");
  }
  if (!inputText || typeof inputText !== "string") {
    throw new Error("inputText must be a non-empty string");
  }

  const systemPrompt = buildSystemPrompt(tone);

  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      temperature: 0.7,
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content:
            "Vstupní dlouhý obsah pro repurposing (převyprávěj do sociálních výstupů):\n" +
            inputText,
        },
      ],
    });

    const text = response?.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error("Empty response from model");
    }

    const parsed = safeParseJson(text);

    // Basic shape validation
    for (const key of ["linkedin", "twitter", "instagram", "newsletter"]) {
      if (typeof parsed[key] !== "string") {
        throw new Error(`Missing or invalid key: ${key}`);
      }
    }

    return parsed;
  } catch (err) {
    const message = err?.message || "Unknown AI error";
    throw new Error(`AI generation failed: ${message}`);
  }
}


