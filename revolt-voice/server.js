// server.js
import express from "express";
import { WebSocketServer } from "ws";
import fetch from "node-fetch";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// --- IMPORTANT: normalize model name (remove accidental "models/" prefix) ---
const RAW_MODEL = process.env.GEMINI_MODEL || "gemini-2.0-flash";
const GEMINI_MODEL = RAW_MODEL.replace(/^models\//, ""); // <- prevents models/models/...
const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY;

// --- Health route so visiting http://localhost:5000 doesn't 404 ---
app.get("/", (_req, res) => {
  res.send("✅ Backend running with Gemini Live API (WS proxy + text REST)");
});

// Start HTTP server and attach WS
const server = app.listen(PORT, () => {
  console.log(`🚀 Backend listening on http://localhost:${PORT}`);
  console.log(`🔧 Using model: ${GEMINI_MODEL}`);
});

// WebSocket server
const wss = new WebSocketServer({ server });

wss.on("connection", (ws) => {
  console.log("🔗 Frontend connected via WebSocket");

  ws.on("message", async (message) => {
    const userText = message.toString();
    console.log("📩 User:", userText);

    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GOOGLE_API_KEY}`;
      const body = {
        contents: [{ role: "user", parts: [{ text: userText }] }],
      };

      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const raw = await resp.text();

      if (!resp.ok) {
        // Log full details to help diagnose (e.g., 404 from wrong model name)
        console.error("❌ Gemini HTTP error:", resp.status, resp.statusText, raw);
        ws.send(`⚠️ Gemini HTTP ${resp.status}: ${resp.statusText}`);
        return;
      }

      let data;
      try {
        data = JSON.parse(raw);
      } catch (e) {
        console.error("❌ Failed to parse Gemini JSON:", e, raw);
        ws.send("⚠️ Bad JSON from Gemini");
        return;
      }

      const reply =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text)
          .join("") || "⚠️ No response from Gemini";
      ws.send(reply);
    } catch (err) {
      console.error("❌ Gemini fetch failed:", err);
      ws.send("⚠️ Error contacting Gemini. Check server logs.");
    }
  });

  ws.on("close", () => console.log("❌ Frontend disconnected"));
});
