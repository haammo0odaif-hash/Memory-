// نسخة «ذكرى» المنشورة على claude.ai: Claude يكتب السيناريو، والذكريات تُحفظ في حسابك.
import { renderVideo, arabicDate } from "./renderer.js";
import { localStoryboard, normalize, SETTINGS, TIMES, MOODS, WEATHER } from "./storyboard-local.js";

const $ = (id) => document.getElementById(id);
const state = { mode: "voice", entries: [], month: new Date(), busy: false, listening: false };
const caps = {};

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const MOOD_COLORS = {
  joyful: "#f3c46b", calm: "#7cc2f4", busy: "#f59e5b", sad: "#6b7fd6",
  tired: "#8a7fa8", grateful: "#e8b86b", excited: "#ef8f8f", reflective: "#b48cf0",
};

function toast(msg, ms = 3500) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), ms);
}

function ask(text) {
  const box = $("confirmBox");
  $("confirmText").textContent = text;
  box.showModal();
  return new Promise((r) => box.addEventListener("close", () => r(box.returnValue === "yes"), { once: true }));
}

// ---------------- التخزين (قاعدة بيانات خاصة بك + ملفات الفيديو) ----------------

const entriesCol = () => caps.db.collection("data/users/" + caps.uid);
const entryDoc = (date) => caps.db.doc("data/users/" + caps.uid + "/" + date);
const LOCAL_KEY = "zikra.entries";
const localLoad = () => {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "[]"); } catch { return []; }
};
const localSave = (list) => {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(list)); } catch { /* لا تخزين محلي */ }
};

async function listEntries() {
  if (!caps.db) return localLoad();
  const snap = await entriesCol().get();
  return snap.docs.map((d) => d.data());
}
async function getEntry(date) {
  if (!caps.db) return localLoad().find((e) => e.date === date) ?? null;
  const snap = await entryDoc(date).get();
  return snap.exists ? snap.data() : null;
}
async function putEntry(entry) {
  if (!caps.db) return localSave([...localLoad().filter((e) => e.date !== entry.date), entry]);
  await entryDoc(entry.date).set(entry);
}
async function deleteEntry(entry) {
  if (caps.assets && entry.videoId) await caps.assets.delete(entry.videoId).catch(() => {});
  if (!caps.db) return localSave(localLoad().filter((e) => e.date !== entry.date));
  await entryDoc(entry.date).delete();
}
const videoUrl = (e) => (e.videoId ? "/_blob/" + e.videoId : e.videoUrl ?? "");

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
  const date = $("entryDate").value || todayISO();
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

const textBox = $("entryText");
const updateCount = () => ($("charCount").textContent = `${textBox.value.length} حرف`);
textBox.oninput = updateCount;

// ---------------- الإملاء الصوتي ----------------

let base = "";
let started = 0;
let tick;
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function setListening(on) {
  state.listening = on;
  $("recBtn").classList.toggle("recording", on);
  $("recBtn").setAttribute("aria-label", on ? "إيقاف" : "ابدأ الحديث");
  $("recState").textContent = on ? "أستمع إليك… احكِ يومك" : "اضغط وتابع الحديث";
  clearInterval(tick);
  if (on) {
    started = Date.now();
    tick = setInterval(() => ($("recTimer").textContent = fmt((Date.now() - started) / 1000)), 500);
  }
}

$("recBtn").onclick = () => {
  const d = caps.dictation;
  if (!d) return;
  if (state.listening) {
    d.stop().catch(() => {});
    return;
  }
  base = textBox.value;
  // يُستدعى start مباشرة من الضغطة
  d.start().catch((e) => {
    setListening(false);
    if (e?.code === "not_granted") {
      $("sttNote").textContent = "لم يُسمح بالميكروفون؛ يمكنك الكتابة بدلاً من ذلك.";
      setMode("text");
    } else if (e?.code !== "dismissed") toast("تعذّر بدء الإملاء");
  });
};

function wireDictation(d) {
  d.onState(({ state: s }) => setListening(s === "listening"));
  d.onPartial(({ text }) => {
    textBox.value = (base.trim() + " " + text).trim();
    updateCount();
  });
  d.onFinal(({ text }) => {
    base = (base.trim() + " " + text).trim();
    textBox.value = base;
    updateCount();
  });
}

// ---------------- السيناريو عبر Claude ----------------

const PROMPT = (text, date) => `أنت مخرج أفلام قصيرة لتطبيق يوميات اسمه «ذكرى».
حوّل ما رواه المستخدم عن يومه إلى سيناريو فيديو مصوّر من مشاهد متتابعة بالترتيب الزمني.
- اكتب بالعربية الفصحى البسيطة وبصيغة المتكلم كما رواها صاحب اليوم.
- احفظ التفاصيل المهمة (الأشخاص، الأماكن، المشاعر) ولا تخترع أحداثاً لم تُذكر.
- من 3 إلى 8 مشاهد. كل عبارة أقل من 90 حرفاً.

أعد كائن JSON فقط بهذا الشكل:
{"title": "عنوان شاعري قصير (2-5 كلمات)", "summary": "خلاصة اليوم في جملة", "mood": "<mood>",
 "scenes": [{"caption": "...", "setting": "<setting>", "time_of_day": "<time>", "weather": "<weather>", "mood": "<mood>", "emojis": ["1 إلى 4 رموز تعبيرية للأشياء والأشخاص في المشهد"]}]}
القيم المسموحة:
setting: ${SETTINGS.join(", ")}
time_of_day: ${TIMES.join(", ")}
weather: ${WEATHER.join(", ")}
mood: ${MOODS.join(", ")}

تاريخ اليوم: ${date}
ما جرى في يومي:
${text}`;

async function makeStoryboard(text, date) {
  if (caps.sample) {
    try {
      const sb = await caps.sample.json(PROMPT(text.slice(0, 20000), date), { cache: false });
      if (sb && Array.isArray(sb.scenes) && sb.scenes.length) return { ...normalize(sb), engine: "claude" };
    } catch (e) {
      if (e?.code === "not_granted" || e?.code === "sampling_disabled") caps.sample = null;
      console.warn("sample failed", e?.code);
    }
  }
  return { ...localStoryboard(text), engine: "local" };
}

// ---------------- الاستوديو ----------------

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

let lastVideo = null;
async function produce({ date, text, source, storyboard: given }) {
  if (state.busy) return;
  state.busy = true;
  $("createBtn").disabled = true;
  $("studio").classList.remove("hidden");
  $("studioActions").classList.add("hidden");
  $("resultVideo").classList.add("hidden");
  $("stage").classList.remove("hidden");
  $("progressBar").style.width = "0";
  ["script", "render", "save"].forEach((s) => setStep(s, ""));
  $("studio").scrollIntoView({ behavior: "smooth" });
  try {
    setStep("script", "doing");
    $("studioHint").textContent = caps.sample ? "يكتب Claude سيناريو يومك… (قد يستغرق دقيقة)" : "نكتب سيناريو يومك…";
    const storyboard = given ?? (await makeStoryboard(text, date));
    setStep("script", "done");
    renderSceneChips(storyboard.scenes);

    setStep("render", "doing");
    $("studioHint").textContent = "نرسم المشاهد ونسجّل الفيديو… أبقِ الصفحة مفتوحة.";
    const video = await renderVideo({
      canvas: $("stage"),
      storyboard,
      date,
      music: $("musicToggle").checked,
      bitrate: 2_500_000,
      onProgress: (p) => ($("progressBar").style.width = `${Math.round(p * 100)}%`),
      onScene: (i) => renderSceneChips(storyboard.scenes, i),
    });
    setStep("render", "done");

    setStep("save", "doing");
    $("studioHint").textContent = "نحفظ ذكراك…";
    const prev = await getEntry(date).catch(() => null);
    const entry = {
      date, text, source,
      title: storyboard.title, summary: storyboard.summary, mood: storyboard.mood,
      scenes: storyboard.scenes, engine: storyboard.engine,
      createdAt: prev?.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      videoId: null, videoType: video.type,
    };
    if (caps.assets) {
      const up = await caps.assets.upload(video);
      entry.videoId = up.id;
      if (prev?.videoId && prev.videoId !== up.id) caps.assets.delete(prev.videoId).catch(() => {});
    }
    await putEntry(entry);
    setStep("save", "done");

    lastVideo = { blob: video, date };
    const url = URL.createObjectURL(video);
    $("stage").classList.add("hidden");
    $("resultVideo").src = url;
    $("resultVideo").classList.remove("hidden");
    $("downloadBtn").classList.toggle("hidden", !caps.downloads);
    $("studioActions").classList.remove("hidden");
    $("studioHint").textContent = caps.assets
      ? `حُفظت ذكرى يوم ${arabicDate(date).greg} ✨`
      : "حُفظ نص الذكرى. حفظ الفيديو نفسه متاح لصاحب الصفحة فقط — نزّله الآن لتحتفظ به.";
    toast("حُفظت ذكراك ✨");
    await loadEntries();
  } catch (err) {
    console.error(err);
    const msg = err?.message || "حدث خطأ";
    toast(msg);
    $("studioHint").textContent = "لم يكتمل الإنتاج: " + msg;
  } finally {
    state.busy = false;
    $("createBtn").disabled = false;
  }
}

$("createBtn").onclick = async () => {
  if (state.listening) await caps.dictation?.stop().catch(() => {});
  const text = textBox.value.trim();
  if (text.length < 3) {
    toast("احكِ لنا شيئاً عن يومك أولاً");
    textBox.focus();
    return;
  }
  await produce({ date: $("entryDate").value || todayISO(), text, source: state.mode === "voice" ? "voice" : "text" });
};
$("openMemoriesBtn").onclick = () => showView("memories");

async function saveVideo(blob, date) {
  if (!caps.downloads) return;
  try {
    await caps.downloads.save({ filename: `zikra-${date}.${blob.type.includes("mp4") ? "mp4" : "webm"}`, data: blob });
  } catch (e) {
    if (e?.code !== "declined") toast("تعذّر التنزيل");
  }
}
$("downloadBtn").onclick = () => lastVideo && saveVideo(lastVideo.blob, lastVideo.date);

// ---------------- ذكرياتي ----------------

function streak(entries) {
  const set = new Set(entries.map((e) => e.date));
  const d = new Date();
  const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  if (!set.has(iso(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(iso(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

async function loadEntries() {
  try {
    state.entries = (await listEntries()).sort((a, b) => b.date.localeCompare(a.date));
  } catch (err) {
    console.error(err);
    toast("تعذّر تحميل الذكريات");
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

const cover = (e) => e.scenes?.[0]?.emojis?.[0] ?? "✨";

function renderOnThisDay() {
  const today = todayISO();
  const md = today.slice(5);
  const candidates = state.entries.filter((e) => e.date !== today && (e.date.slice(5) === md || e.date.slice(8) === today.slice(8)));
  const box = $("onThisDay");
  const pick = candidates.find((e) => e.date.slice(5) === md) ?? candidates[0];
  if (!pick) return box.classList.add("hidden");
  box.innerHTML = "";
  const p = document.createElement("p");
  p.className = "muted";
  p.textContent = pick.date.slice(5) === md ? "🕰️ في مثل هذا اليوم" : "🕰️ في مثل هذا اليوم من شهر سابق";
  const h = document.createElement("h3");
  h.textContent = `${cover(pick)} ${pick.title}`;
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
    const num = document.createElement("span");
    num.textContent = d.toLocaleString("ar");
    cell.append(num);
    if (e) {
      const em = document.createElement("span");
      em.className = "em";
      em.textContent = cover(e);
      cell.append(em);
      cell.style.borderColor = MOOD_COLORS[e.mood] ?? "";
    }
    cell.title = e ? e.title : iso > today ? "" : "لم تُدوَّن — اضغط للتدوين";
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
  const list = state.entries.filter((e) => !q || `${e.title} ${e.summary} ${e.text}`.includes(q));
  const tl = $("timeline");
  tl.innerHTML = "";
  $("emptyState").classList.toggle("hidden", state.entries.length > 0);
  for (const e of list) {
    const card = document.createElement("button");
    card.className = "mem-card";
    const cv = document.createElement("div");
    cv.className = "mem-cover";
    cv.style.background = `linear-gradient(135deg, ${MOOD_COLORS[e.mood] ?? "#b48cf0"}55, #ffffff10)`;
    cv.textContent = cover(e);
    const body = document.createElement("div");
    const h = document.createElement("h4");
    h.textContent = e.title;
    const date = document.createElement("p");
    const { greg, hijri } = arabicDate(e.date);
    date.textContent = `${greg}${hijri ? " · " + hijri : ""} ${e.source === "voice" ? "🎙️" : "✍️"}`;
    const sum = document.createElement("p");
    sum.textContent = e.summary;
    body.append(h, date, sum);
    card.append(cv, body);
    card.onclick = () => openPlayer(e.date);
    tl.append(card);
  }
}
$("search").oninput = renderTimeline;

// ---------------- مشغل الذكرى ----------------

let current = null;
async function openPlayer(date) {
  current = await getEntry(date).catch(() => null);
  if (!current) return toast("لا توجد ذكرى لهذا اليوم");
  const { greg, hijri } = arabicDate(date);
  $("playerDate").textContent = `${greg}${hijri ? " — " + hijri : ""}`;
  $("playerTitle").textContent = current.title;
  $("playerSummary").textContent = current.summary;
  $("playerText").textContent = current.text;
  const v = $("playerVideo");
  const url = videoUrl(current);
  v.classList.toggle("hidden", !url);
  v.src = url;
  v.onloadedmetadata = () => {
    if (v.currentTime === 0 && v.paused) v.currentTime = 1.6;
  };
  $("playerDownload").classList.toggle("hidden", !url || !caps.downloads);
  $("player").showModal();
}
$("player").addEventListener("close", () => $("playerVideo").pause());

$("playerDownload").onclick = async () => {
  if (!current) return;
  try {
    const blob = await (await fetch(videoUrl(current))).blob();
    await saveVideo(blob, current.date);
  } catch {
    toast("تعذّر التنزيل");
  }
};

$("playerDelete").onclick = async () => {
  if (!current) return;
  const entry = current;
  $("player").close();
  if (!(await ask(`حذف ذكرى ${arabicDate(entry.date).greg} نهائياً؟`))) return;
  await deleteEntry(entry);
  toast("حُذفت الذكرى");
  loadEntries();
};

$("playerRegenerate").onclick = async () => {
  if (!current) return;
  const entry = current;
  $("player").close();
  showView("compose");
  $("entryDate").value = entry.date;
  textBox.value = entry.text;
  updateCount();
  updateDateLabels();
  await produce({ date: entry.date, text: entry.text, source: entry.source });
};

// ---------------- بدء التشغيل ----------------

greet();
setMode("voice");
updateDateLabels();
$("sttNote").textContent = "جارٍ تجهيز الإملاء الصوتي…";
$("recBtn").disabled = true;
loadEntries();

(async () => {
  const use = (n) => (window.claude?.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
  const [db, user, assets, sample, dictation, downloads] = await Promise.all(
    ["db", "user", "assets", "sample", "dictation", "downloads"].map(use),
  );
  Object.assign(caps, { assets, sample, downloads });
  if (db && user) {
    caps.uid = await user.id().catch(() => null);
    if (caps.uid) caps.db = db;
  }
  if (dictation) {
    caps.dictation = dictation;
    wireDictation(dictation);
    $("recBtn").disabled = false;
    $("sttNote").textContent = "اضغط وتحدّث؛ يتحوّل كلامك إلى نص يمكنك تعديله قبل إنتاج الفيديو.";
  } else {
    $("sttNote").textContent = "الإملاء الصوتي يعمل في Chrome أو Edge أو تطبيق Claude لسطح المكتب. يمكنك الكتابة هنا.";
    setMode("text");
  }
  $("aiBadge").textContent = sample ? "✨ يكتب Claude سيناريو الفيديو" : "";
  await loadEntries();
})();
