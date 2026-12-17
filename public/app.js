import { VoiceRecorder, speechSupported } from "./recorder.js";
import { renderVideo, arabicDate } from "./renderer.js";

const $ = (id) => document.getElementById(id);
const state = {
  mode: "voice",
  recorder: null,
  audioBlob: null,
  entries: [],
  month: new Date(),
  config: {},
  busy: false,
};

const todayISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const MOOD_COLORS = {
  joyful: "#f3c46b", calm: "#7cc2f4", busy: "#f59e5b", sad: "#6b7fd6",
  tired: "#8a7fa8", grateful: "#e8b86b", excited: "#ef8f8f", reflective: "#b48cf0",
};

function toast(msg, ms = 3200) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), ms);
}

// ---------------- الاتصال بالخادم ----------------

const passcode = () => localStorage.getItem("zikra.passcode") ?? "";
async function api(path, opts = {}) {
  const res = await fetch("/api" + path, { ...opts, headers: { ...(opts.headers ?? {}), "x-passcode": passcode() } });
  if (res.status === 401) {
    openSettings("أدخل رمز الدخول لعرض ذكرياتك");
    throw new Error("رمز الدخول مطلوب");
  }
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error ?? "تعذّر الاتصال بالخادم");
  return data;
}
const mediaUrl = (date, kind, extra = "") =>
  `/api/entries/${date}/${kind}?k=${encodeURIComponent(passcode())}&v=${Date.now()}${extra}`;

// ---------------- التنقل ----------------

function showView(name) {
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + name));
  document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  if (name === "memories") loadEntries();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll(".tabbar button").forEach((b) => (b.onclick = () => showView(b.dataset.view)));

// ---------------- صفحة الكتابة ----------------

function greet() {
  const h = new Date().getHours();
  $("greet").textContent = h < 12 ? "صباح الخير ☀️" : h < 17 ? "طاب يومك 🌤️" : "مساء الخير 🌙";
}

function updateDateLabels() {
  const date = $("entryDate").value;
  const { greg, hijri } = arabicDate(date);
  $("dateGreg").textContent = greg;
  $("dateHijri").textContent = hijri;
  $("existingNotice").classList.toggle("hidden", !state.entries.some((e) => e.date === date));
}

$("entryDate").value = todayISO();
$("entryDate").max = todayISO();
$("entryDate").onchange = updateDateLabels;

function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll(".mode-switch button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  $("voicePanel").classList.toggle("hidden", mode !== "voice");
  $("entryText").placeholder =
    mode === "voice" ? "سيظهر هنا ما تقوله… ويمكنك تعديله بعد التسجيل" : "صحيت الصبح على صوت المطر، شربت قهوتي مع أمي، ثم رحت الدوام…";
}
document.querySelectorAll(".mode-switch button").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));

$("sttNote").textContent = speechSupported
  ? "يتحوّل كلامك إلى نص تلقائياً، ويُحفظ صوتك ليُدمج في الفيديو."
  : "متصفحك لا يدعم تحويل الكلام إلى نص؛ سيُحفظ صوتك في الفيديو، لكن اكتب ملخصاً ليومك في المربع أدناه.";

const textBox = $("entryText");
let interimBase = null;
function updateCount() {
  $("charCount").textContent = `${textBox.value.length} حرف`;
}
textBox.oninput = updateCount;

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

$("recBtn").onclick = async () => {
  const btn = $("recBtn");
  try {
    if (!state.recorder) {
      state.recorder = new VoiceRecorder({
        wave: $("recWave"),
        onTick: (s) => ($("recTimer").textContent = fmt(s)),
        onText: (t) => {
          interimBase = null;
          textBox.value = (textBox.value.trim() + " " + t).trim();
          updateCount();
        },
        onInterim: (t) => {
          if (interimBase === null) interimBase = textBox.value;
          textBox.value = t ? (interimBase.trim() + " " + t).trim() : interimBase;
          if (!t) interimBase = null;
        },
      });
      await state.recorder.start();
      $("recPlayback").classList.add("hidden");
      state.audioBlob = null;
    } else if (state.recorder.recording) {
      state.recorder.pause();
    } else {
      state.recorder.resume();
    }
    const rec = state.recorder.recording;
    btn.classList.toggle("recording", rec);
    btn.setAttribute("aria-label", rec ? "إيقاف مؤقت" : "متابعة التسجيل");
    $("recState").textContent = rec ? "أستمع إليك… احكِ يومك" : "متوقف مؤقتاً — اضغط للمتابعة";
  } catch (err) {
    state.recorder = null;
    toast("تعذّر الوصول إلى الميكروفون: " + err.message);
  }
};

async function finishRecording() {
  if (!state.recorder) return state.audioBlob;
  const blob = await state.recorder.stop();
  state.recorder = null;
  $("recBtn").classList.remove("recording");
  $("recState").textContent = "تم التسجيل ✓ — اضغط لتسجيل جديد";
  if (blob.size > 0) {
    state.audioBlob = blob;
    $("recPlayback").src = URL.createObjectURL(blob);
    $("recPlayback").classList.remove("hidden");
  }
  return state.audioBlob;
}

// ---------------- الاستوديو: من النص إلى الفيديو ----------------

function setStep(step, status) {
  document.querySelector(`#steps [data-step="${step}"]`).className = status;
}

function renderSceneChips(scenes, now = -1) {
  $("sceneList").innerHTML = "";
  scenes.forEach((s, i) => {
    const el = document.createElement("div");
    el.className = "scene-chip" + (i === now ? " now" : "");
    el.textContent = `${s.emojis.join("")} ${s.caption}`;
    $("sceneList").append(el);
  });
  $("sceneList").children[now]?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
}

async function produce({ date, text, audioBlob, source, existingStoryboard }) {
  if (state.busy) return;
  state.busy = true;
  $("createBtn").disabled = true;
  const studio = $("studio");
  studio.classList.remove("hidden");
  $("studioActions").classList.add("hidden");
  $("resultVideo").classList.add("hidden");
  $("stage").classList.remove("hidden");
  $("progressBar").style.width = "0";
  ["script", "render", "save"].forEach((s) => setStep(s, ""));
  studio.scrollIntoView({ behavior: "smooth" });

  try {
    setStep("script", "doing");
    $("studioHint").textContent = "نكتب سيناريو يومك…";
    const storyboard = existingStoryboard ?? (await api("/storyboard", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, date }),
    }));
    setStep("script", "done");
    renderSceneChips(storyboard.scenes);

    setStep("render", "doing");
    $("studioHint").textContent = "نرسم المشاهد ونسجّل الفيديو… أبقِ الصفحة مفتوحة.";
    const video = await renderVideo({
      canvas: $("stage"),
      storyboard,
      date,
      audioBlob,
      music: $("musicToggle").checked,
      onProgress: (p) => ($("progressBar").style.width = `${Math.round(p * 100)}%`),
      onScene: (i) => renderSceneChips(storyboard.scenes, i),
    });
    setStep("render", "done");

    setStep("save", "doing");
    $("studioHint").textContent = "نحفظ ذكراك في السحابة…";
    const form = new FormData();
    form.append("text", text);
    form.append("source", source);
    form.append("storyboard", JSON.stringify(storyboard));
    form.append("video", video, `video.${video.type.includes("mp4") ? "mp4" : "webm"}`);
    if (audioBlob) form.append("audio", audioBlob, "voice");
    await api(`/entries/${date}`, { method: "PUT", body: form });
    setStep("save", "done");

    const url = URL.createObjectURL(video);
    $("stage").classList.add("hidden");
    const rv = $("resultVideo");
    rv.src = url;
    rv.classList.remove("hidden");
    $("downloadLink").href = url;
    $("downloadLink").download = `ذكرى-${date}.${video.type.includes("mp4") ? "mp4" : "webm"}`;
    $("studioActions").classList.remove("hidden");
    $("studioHint").textContent = `حُفظت ذكرى يوم ${arabicDate(date).greg} ✨`;
    toast("حُفظت ذكراك بنجاح ✨");
    await loadEntries();
  } catch (err) {
    console.error(err);
    toast(err.message || "حدث خطأ");
    $("studioHint").textContent = "لم يكتمل الإنتاج: " + (err.message || "خطأ غير معروف");
  } finally {
    state.busy = false;
    $("createBtn").disabled = false;
  }
}

$("createBtn").onclick = async () => {
  const audioBlob = state.mode === "voice" ? await finishRecording() : null;
  const text = textBox.value.trim();
  if (text.length < 3) {
    toast(audioBlob ? "لم نتمكن من تحويل صوتك إلى نص؛ اكتب ملخصاً ليومك ثم أعد المحاولة" : "احكِ لنا شيئاً عن يومك أولاً");
    textBox.focus();
    return;
  }
  await produce({ date: $("entryDate").value || todayISO(), text, audioBlob, source: audioBlob ? "voice" : "text" });
};
$("openMemoriesBtn").onclick = () => showView("memories");

// ---------------- ذكرياتي ----------------

function streak(entries) {
  const set = new Set(entries.map((e) => e.date));
  const d = new Date(todayISO() + "T12:00:00");
  if (!set.has(todayISO())) d.setDate(d.getDate() - 1); // اليوم لم يُدوَّن بعد؛ لا ينقطع التسلسل
  let n = 0;
  while (set.has(d.toISOString().slice(0, 10))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

async function loadEntries() {
  try {
    state.entries = await api("/entries");
  } catch (err) {
    toast(err.message);
    return;
  }
  const s = streak(state.entries);
  $("streak").querySelector("b").textContent = s;
  $("statTotal").textContent = state.entries.length;
  $("statStreak").textContent = s;
  const ym = todayISO().slice(0, 7);
  $("statMonth").textContent = state.entries.filter((e) => e.date.startsWith(ym)).length;
  updateDateLabels();
  renderCalendar();
  renderTimeline();
  renderOnThisDay();
}

function renderOnThisDay() {
  const today = todayISO();
  const md = today.slice(5);
  const candidates = state.entries.filter((e) => e.date !== today && (e.date.slice(5) === md || e.date.slice(8) === today.slice(8)));
  const box = $("onThisDay");
  const pick = candidates.find((e) => e.date.slice(5) === md) ?? candidates[0];
  if (!pick) return box.classList.add("hidden");
  const sameDay = pick.date.slice(5) === md;
  box.innerHTML = "";
  const p = document.createElement("p");
  p.className = "muted";
  p.textContent = sameDay ? "🕰️ في مثل هذا اليوم" : "🕰️ في مثل هذا اليوم من شهر سابق";
  const h = document.createElement("h3");
  h.textContent = `${pick.cover} ${pick.title}`;
  const d = document.createElement("p");
  d.className = "small muted";
  d.textContent = arabicDate(pick.date).greg;
  box.append(p, h, d);
  box.onclick = () => openPlayer(pick.date);
  box.classList.remove("hidden");
}

const WEEKDAYS = ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];
$("calHead").innerHTML = WEEKDAYS.map((d) => `<div>${d}</div>`).join("");

function renderCalendar() {
  const m = state.month;
  const year = m.getFullYear(), month = m.getMonth();
  $("monthLabel").textContent = new Intl.DateTimeFormat("ar", { month: "long", year: "numeric" }).format(m);
  const grid = $("calGrid");
  grid.innerHTML = "";
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const byDate = new Map(state.entries.map((e) => [e.date, e]));
  const today = todayISO();
  for (let i = 0; i < first; i++) grid.append(Object.assign(document.createElement("div"), { className: "cal-day empty" }));
  for (let d = 1; d <= days; d++) {
    const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const e = byDate.get(iso);
    const cell = document.createElement("button");
    cell.className = "cal-day" + (e ? " has" : "") + (iso === today ? " today" : "") + (iso > today ? " future" : "");
    cell.innerHTML = `<span>${d.toLocaleString("ar")}</span>${e ? `<span class="em">${e.cover}</span>` : ""}`;
    cell.title = e ? e.title : iso > today ? "" : "لم تُدوَّن — اضغط للتدوين";
    if (e) cell.style.borderColor = MOOD_COLORS[e.mood] ?? "";
    cell.onclick = () => {
      if (iso > today) return;
      if (e) return openPlayer(iso);
      $("entryDate").value = iso;
      updateDateLabels();
      showView("compose");
      toast(`تدوين يوم ${arabicDate(iso).greg}`);
    };
    grid.append(cell);
  }
}
$("prevMonth").onclick = () => {
  state.month = new Date(state.month.getFullYear(), state.month.getMonth() - 1, 1);
  renderCalendar();
};
$("nextMonth").onclick = () => {
  state.month = new Date(state.month.getFullYear(), state.month.getMonth() + 1, 1);
  renderCalendar();
};

function renderTimeline() {
  const q = $("search").value.trim();
  const list = state.entries.filter((e) => !q || `${e.title} ${e.summary}`.includes(q));
  const tl = $("timeline");
  tl.innerHTML = "";
  $("emptyState").classList.toggle("hidden", state.entries.length > 0);
  for (const e of list) {
    const card = document.createElement("button");
    card.className = "mem-card";
    const cover = document.createElement("div");
    cover.className = "mem-cover";
    cover.style.background = `linear-gradient(135deg, ${MOOD_COLORS[e.mood] ?? "#b48cf0"}55, #ffffff10)`;
    cover.textContent = e.cover;
    const body = document.createElement("div");
    const h = document.createElement("h4");
    h.textContent = e.title;
    const date = document.createElement("p");
    const { greg, hijri } = arabicDate(e.date);
    date.textContent = `${greg}${hijri ? " · " + hijri : ""} ${e.source === "voice" ? "🎙️" : "✍️"}`;
    const sum = document.createElement("p");
    sum.textContent = e.summary;
    body.append(h, date, sum);
    card.append(cover, body);
    card.onclick = () => openPlayer(e.date);
    tl.append(card);
  }
}
$("search").oninput = renderTimeline;

// ---------------- مشغل الذكرى ----------------

let current = null;
async function openPlayer(date) {
  try {
    current = await api(`/entries/${date}`);
  } catch (err) {
    return toast(err.message);
  }
  const { greg, hijri } = arabicDate(date);
  $("playerDate").textContent = `${greg}${hijri ? " — " + hijri : ""}`;
  $("playerTitle").textContent = current.title;
  $("playerSummary").textContent = current.summary;
  $("playerText").textContent = current.text;
  const v = $("playerVideo");
  v.src = current.hasVideo ? mediaUrl(date, "video") : "";
  // نعرض بطاقة العنوان بدل الإطار الأسود الأول
  v.onloadedmetadata = () => {
    if (v.currentTime === 0 && v.paused) v.currentTime = 1.6;
  };
  $("playerDownload").href = mediaUrl(date, "video", "&download=1");
  $("playerDownload").classList.toggle("hidden", !current.hasVideo);
  const a = $("playerAudio");
  a.classList.toggle("hidden", !current.hasAudio);
  a.src = current.hasAudio ? mediaUrl(date, "audio") : "";
  $("player").showModal();
}
$("player").addEventListener("close", () => {
  $("playerVideo").pause();
  $("playerAudio").pause();
});

$("playerDelete").onclick = async () => {
  if (!current || !confirm(`حذف ذكرى ${arabicDate(current.date).greg} نهائياً؟`)) return;
  await api(`/entries/${current.date}`, { method: "DELETE" });
  $("player").close();
  toast("حُذفت الذكرى");
  loadEntries();
};

$("playerRegenerate").onclick = async () => {
  if (!current) return;
  const entry = current;
  $("player").close();
  let audioBlob = null;
  if (entry.hasAudio) {
    audioBlob = await fetch(mediaUrl(entry.date, "audio")).then((r) => (r.ok ? r.blob() : null));
  }
  showView("compose");
  $("entryDate").value = entry.date;
  textBox.value = entry.text;
  updateCount();
  updateDateLabels();
  await produce({ date: entry.date, text: entry.text, audioBlob, source: entry.source });
};

// ---------------- الإعدادات والتذكير ----------------

function openSettings(info = "") {
  $("reminderTime").value = localStorage.getItem("zikra.reminder") ?? "21:30";
  $("passcode").value = passcode();
  $("settingsInfo").textContent =
    info ||
    `التخزين: ${state.config.storage === "s3" ? "سحابي ☁️" : "محلي على الخادم 💾"} · كتابة السيناريو: ${state.config.ai ? "Claude ✨" : "المولّد المحلي"}`;
  document.querySelector(".passcode-row").classList.toggle("hidden", !state.config.passcodeRequired);
  if (!$("settings").open) $("settings").showModal();
}
$("settingsBtn").onclick = () => openSettings();
$("settings").addEventListener("close", async () => {
  if ($("settings").returnValue !== "save") return;
  localStorage.setItem("zikra.passcode", $("passcode").value);
  localStorage.setItem("zikra.reminder", $("reminderTime").value);
  if ($("reminderTime").value && "Notification" in window && Notification.permission === "default") {
    await Notification.requestPermission();
  }
  toast("حُفظت الإعدادات");
  loadEntries();
});

function checkReminder() {
  const time = localStorage.getItem("zikra.reminder");
  if (!time) return;
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const key = "zikra.reminded." + todayISO();
  if (hm >= time && !localStorage.getItem(key) && !state.entries.some((e) => e.date === todayISO())) {
    localStorage.setItem(key, "1");
    const msg = "حان وقت تدوين يومك في «ذكرى» 🌙";
    if ("Notification" in window && Notification.permission === "granted") {
      navigator.serviceWorker?.ready
        .then((reg) => reg.showNotification("ذكرى", { body: msg, icon: "icon.svg", tag: "daily" }))
        .catch(() => new Notification("ذكرى", { body: msg }));
    }
    toast(msg, 6000);
  }
}

// ---------------- بدء التشغيل ----------------

(async function init() {
  greet();
  setMode("voice");
  updateDateLabels();
  try {
    state.config = await (await fetch("/api/config")).json();
  } catch {
    state.config = {};
  }
  $("aiBadge").textContent = state.config.ai ? "✨ يكتب Claude سيناريو الفيديو" : "";
  if (!localStorage.getItem("zikra.reminder")) localStorage.setItem("zikra.reminder", "21:30");
  await loadEntries();
  checkReminder();
  setInterval(checkReminder, 60_000);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
