// server.js  — Time Capsule backend (Hugging Face edition)
// - Serves index.html from the same folder
// - POST /api/generate-template  -> calls Hugging Face Inference API
// - Uses env var OPENAI_API_KEY to hold your HF token (so you don't change other code)

import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: "1mb" }));

/* ---- Dev-friendly CORS (optional) ---- */
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(200);
  next();
});

/* ---- Static site ---- */
app.use(express.static(__dirname, { extensions: ["html"] }));

/* ---- Health check ---- */
app.get("/api/health", (req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

/* ---- AI endpoint (Hugging Face) ---- */
// Reuse OPENAI_API_KEY env var to keep your index.html unchanged
// You can also set HF_MODEL to change the model if you want.
const HF_MODEL =
  process.env.HF_MODEL ||
  "mistralai/Mistral-7B-Instruct-v0.2"; // good general-purpose instruct model

app.post("/api/generate-template", async (req, res) => {
  const key = process.env.OPENAI_API_KEY; // put your hf_xxx token here via env
  const { prompt } = req.body || {};
  console.log("[AI] model:", HF_MODEL);
  console.log("[AI] prompt:", prompt);

  if (!key) return res.status(500).json({ error: "API key missing (set OPENAI_API_KEY)" });
  if (!prompt || !prompt.trim()) return res.status(400).json({ error: "Missing prompt" });

  try {
    // Hugging Face Inference API
    const r = await fetch(`https://api-inference.huggingface.co/models/${HF_MODEL}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        inputs:
          `You are a helpful template writer.\n` +
          `Return clean plaintext only.\n` +
          `Format:\nNAME: <short catchy template name>\nBODY:\n<the template content with bullets/checklists and helpful prompts using ASCII bullets (•, -, □)>\n\n` +
          `Create a journaling template for: ${prompt}`,
        parameters: { max_new_tokens: 400, temperature: 0.7, return_full_text: false }
      }),
    });

    const raw = await r.json();
    console.log("[AI] status:", r.status);
    if (!r.ok) {
      console.error("[AI] error payload:", raw);
      return res.status(r.status).json(raw);
    }

    // HF text generation responses are usually an array with { generated_text }
    // But some models return { generated_text } directly or other shapes.
    const text =
      (Array.isArray(raw) && raw[0]?.generated_text) ||
      raw.generated_text ||
      JSON.stringify(raw);

    // Parse NAME / BODY from plaintext (best-effort)
    const nameMatch = text.match(/^\s*NAME:\s*(.+)$/im);
    const bodyMatch = text.match(/^\s*BODY:\s*([\s\S]+)$/im);
    const name = (nameMatch?.[1] || "Custom Template").trim();
    const body = (bodyMatch?.[1] || text).trim();

    res.json({ name, body });
  } catch (e) {
    console.error("[AI] exception:", e);
    res.status(500).json({ error: e.message || "Internal error" });
  }
});

/* ---- Fallback to index.html (single-page) ---- */
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

/* ---- Start ---- */
const PORT = process.env.PORT || 5173;
app.listen(PORT, () => {
  console.log(`Time Capsule running on http://localhost:${PORT}`);
  console.log(`HF model: ${HF_MODEL}`);
});
