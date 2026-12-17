import express from "express";
import multer from "multer";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { createStorage } from "./storage.js";
import { makeStoryboard, hasClaude } from "./storyboard.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EXT = { "video/webm": "webm", "video/mp4": "mp4", "audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg" };

export function createApp({ env = process.env, storage = createStorage(env) } = {}) {
  const app = express();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 300 * 1024 * 1024 } });

  app.use(express.json({ limit: "1mb" }));
  app.use(express.static(path.join(here, "..", "public")));
  // أداة تصحيح مدة ملفات WebM الناتجة عن MediaRecorder (حتى يمكن التقديم والترجيع في الفيديو)
  app.get("/vendor/fix-webm-duration.js", (req, res) =>
    res.sendFile(path.join(here, "..", "node_modules", "fix-webm-duration", "fix-webm-duration.js")),
  );

  // حماية اختيارية برمز دخول
  const passcode = env.APP_PASSCODE || "";
  const safeEq = (a, b) => {
    const x = Buffer.from(String(a)), y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  };
  app.use("/api", (req, res, next) => {
    if (!passcode || req.path === "/config") return next();
    const given = req.get("x-passcode") ?? req.query.k ?? "";
    if (safeEq(given, passcode)) return next();
    res.status(401).json({ error: "رمز الدخول غير صحيح" });
  });

  const dateParam = (req, res, next) => {
    if (!DATE_RE.test(req.params.date)) return res.status(400).json({ error: "تاريخ غير صالح" });
    next();
  };
  const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
  const readEntry = async (date) => {
    const buf = await storage.get(`entries/${date}.json`);
    return buf ? JSON.parse(buf.toString("utf8")) : null;
  };

  app.get("/api/config", (req, res) => {
    res.json({ ai: hasClaude(env), storage: storage.kind, passcodeRequired: Boolean(passcode) });
  });

  app.post("/api/storyboard", wrap(async (req, res) => {
    const text = String(req.body?.text ?? "").trim();
    const date = DATE_RE.test(req.body?.date) ? req.body.date : new Date().toISOString().slice(0, 10);
    if (text.length < 3) return res.status(400).json({ error: "اكتب أو سجّل شيئاً عن يومك أولاً" });
    if (text.length > 20000) return res.status(400).json({ error: "النص طويل جداً" });
    res.json(await makeStoryboard(text, date, env));
  }));

  app.get("/api/entries", wrap(async (req, res) => {
    const keys = (await storage.list("entries/")).filter((k) => k.endsWith(".json"));
    const entries = await Promise.all(keys.map((k) => readEntry(path.basename(k, ".json"))));
    res.json(
      entries
        .filter(Boolean)
        .map(({ date, title, summary, mood, source, hasVideo, updatedAt, scenes }) => ({
          date, title, summary, mood, source, hasVideo, updatedAt, cover: scenes?.[0]?.emojis?.[0] ?? "✨",
        }))
        .sort((a, b) => b.date.localeCompare(a.date)),
    );
  }));

  app.get("/api/entries/:date", dateParam, wrap(async (req, res) => {
    const entry = await readEntry(req.params.date);
    if (!entry) return res.status(404).json({ error: "لا توجد ذكرى لهذا اليوم" });
    res.json(entry);
  }));

  app.put(
    "/api/entries/:date",
    dateParam,
    upload.fields([{ name: "video", maxCount: 1 }, { name: "audio", maxCount: 1 }]),
    wrap(async (req, res) => {
      const { date } = req.params;
      const text = String(req.body.text ?? "").trim();
      let storyboard;
      try {
        storyboard = JSON.parse(req.body.storyboard ?? "null");
      } catch {
        return res.status(400).json({ error: "سيناريو غير صالح" });
      }
      if (!text || !storyboard?.scenes) return res.status(400).json({ error: "بيانات ناقصة" });

      const prev = await readEntry(date);
      const entry = {
        date,
        text,
        source: req.body.source === "voice" ? "voice" : "text",
        title: storyboard.title,
        summary: storyboard.summary,
        mood: storyboard.mood,
        scenes: storyboard.scenes,
        engine: storyboard.engine,
        createdAt: prev?.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        hasVideo: prev?.hasVideo ?? false,
        hasAudio: prev?.hasAudio ?? false,
        videoType: prev?.videoType,
        audioType: prev?.audioType,
      };
      for (const kind of ["video", "audio"]) {
        const file = req.files?.[kind]?.[0];
        if (!file) continue;
        const type = file.mimetype.split(";")[0];
        if (!type.startsWith(kind + "/")) return res.status(400).json({ error: "نوع ملف غير مدعوم" });
        await storage.put(`${kind}s/${date}`, file.buffer, type);
        entry[kind === "video" ? "hasVideo" : "hasAudio"] = true;
        entry[kind + "Type"] = type;
      }
      await storage.put(`entries/${date}.json`, Buffer.from(JSON.stringify(entry, null, 2)), "application/json");
      res.json(entry);
    }),
  );

  for (const kind of ["video", "audio"]) {
    app.get(`/api/entries/:date/${kind}`, dateParam, wrap(async (req, res) => {
      const entry = await readEntry(req.params.date);
      const buf = entry && (await storage.get(`${kind}s/${req.params.date}`));
      if (!buf) return res.status(404).end();
      const type = entry[kind + "Type"] || `${kind}/webm`;
      res.set({ "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" });
      if (req.query.download) {
        res.attachment(`ذكرى-${req.params.date}.${EXT[type] ?? "webm"}`);
      }
      const range = /bytes=(\d*)-(\d*)/.exec(req.get("range") ?? "");
      if (range) {
        const start = range[1] ? Number(range[1]) : Math.max(0, buf.length - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), buf.length - 1) : buf.length - 1;
        if (start >= buf.length || start > end) return res.status(416).set("Content-Range", `bytes */${buf.length}`).end();
        res.status(206).set("Content-Range", `bytes ${start}-${end}/${buf.length}`);
        return res.end(buf.subarray(start, end + 1));
      }
      res.end(buf);
    }));
  }

  app.delete("/api/entries/:date", dateParam, wrap(async (req, res) => {
    const d = req.params.date;
    await Promise.all([storage.delete(`entries/${d}.json`), storage.delete(`videos/${d}`), storage.delete(`audios/${d}`)]);
    res.json({ ok: true });
  }));

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: "حدث خطأ في الخادم" });
  });

  return app;
}
