import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "../server/app.js";
import { createStorage } from "../server/storage.js";
import { localStoryboard, SETTINGS } from "../server/storyboard.js";

const SAMPLE =
  "صحيت الصبح على صوت المطر وشربت قهوتي مع أمي. ثم رحت الدوام وكان عندي اجتماع مهم. العصر مشيت في الحديقة مع صديقي، وفي الليل قرأت كتاباً وأنا سعيد.";

test("المولّد المحلي ينتج مشاهد صالحة", () => {
  const sb = localStoryboard(SAMPLE);
  assert.ok(sb.scenes.length >= 3 && sb.scenes.length <= 8);
  for (const s of sb.scenes) {
    assert.ok(SETTINGS.includes(s.setting));
    assert.ok(s.emojis.length >= 1);
    assert.ok(s.caption.length > 0);
  }
  assert.ok(sb.scenes.some((s) => s.weather === "rain"));
  assert.ok(sb.scenes.some((s) => s.setting === "work"));
});

async function withServer(env, fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "zikra-"));
  const app = createApp({ env, storage: createStorage({}, dir) });
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("دورة كاملة: سيناريو ثم حفظ ثم قراءة ثم حذف", () =>
  withServer({}, async (base) => {
    const sb = await (await fetch(base + "/api/storyboard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: SAMPLE, date: "2026-12-17" }),
    })).json();
    assert.equal(sb.engine, "local");

    const form = new FormData();
    form.append("text", SAMPLE);
    form.append("source", "voice");
    form.append("storyboard", JSON.stringify(sb));
    form.append("video", new Blob([new Uint8Array(1000).fill(7)], { type: "video/webm" }), "v.webm");
    form.append("audio", new Blob([new Uint8Array(10)], { type: "audio/webm" }), "a.webm");
    const put = await fetch(base + "/api/entries/2026-12-17", { method: "PUT", body: form });
    assert.equal(put.status, 200);

    const list = await (await fetch(base + "/api/entries")).json();
    assert.equal(list.length, 1);
    assert.equal(list[0].hasVideo, true);
    assert.equal(list[0].source, "voice");

    const ranged = await fetch(base + "/api/entries/2026-12-17/video", { headers: { range: "bytes=10-19" } });
    assert.equal(ranged.status, 206);
    assert.equal((await ranged.arrayBuffer()).byteLength, 10);

    assert.equal((await fetch(base + "/api/entries/../etc")).status, 404);
    assert.equal((await fetch(base + "/api/entries/2026-13-99x")).status, 400);

    await fetch(base + "/api/entries/2026-12-17", { method: "DELETE" });
    assert.equal((await fetch(base + "/api/entries/2026-12-17")).status, 404);
  }));

test("رمز الدخول يحمي الواجهة البرمجية", () =>
  withServer({ APP_PASSCODE: "1234" }, async (base) => {
    assert.equal((await fetch(base + "/api/entries")).status, 401);
    assert.equal((await fetch(base + "/api/entries", { headers: { "x-passcode": "1234" } })).status, 200);
    const cfg = await (await fetch(base + "/api/config")).json();
    assert.equal(cfg.passcodeRequired, true);
  }));
