// مولّد سيناريو محلي بسيط (بدون إنترنت أو مفتاح) — يعمل في المتصفح وفي الخادم.

export const SETTINGS = [
  "home", "work", "city", "nature", "sea", "desert", "car", "mosque",
  "cafe", "school", "hospital", "market", "gym", "family", "sky",
];
export const TIMES = ["dawn", "morning", "noon", "afternoon", "sunset", "night"];
export const MOODS = ["joyful", "calm", "busy", "sad", "tired", "grateful", "excited", "reflective"];
export const WEATHER = ["clear", "cloudy", "rain"];

// ---------- المولّد المحلي (بدون إنترنت أو مفتاح) ----------

const KEYWORDS = [
  { re: /بيت|البيت|منزل|المنزل|غرفت|سرير|نمت|نوم/, setting: "home", emojis: ["🏠", "🛏️"] },
  { re: /عمل|العمل|دوام|الدوام|مكتب|اجتماع|شغل|مدير|زملاء/, setting: "work", emojis: ["💼", "💻"] },
  { re: /مدرسة|جامعة|محاضرة|درس|دراسة|امتحان|اختبار/, setting: "school", emojis: ["📚", "✏️"] },
  { re: /مسجد|المسجد|صلاة|صليت|قرآن|تراويح/, setting: "mosque", emojis: ["🕌", "🤲"] },
  { re: /قهوة|مقهى|كافيه|شاي/, setting: "cafe", emojis: ["☕"] },
  { re: /بحر|شاطئ|سباحة|البحر/, setting: "sea", emojis: ["🌊", "🐚"] },
  { re: /صحراء|بر|البر|رمل|مخيم|كشتة/, setting: "desert", emojis: ["🏜️", "⛺"] },
  { re: /حديقة|منتزه|شجر|طبيعة|مشي|مشيت|جبل/, setting: "nature", emojis: ["🌳", "🚶"] },
  { re: /سيارة|سياقة|قدت|طريق|زحمة|مشوار/, setting: "car", emojis: ["🚗", "🛣️"] },
  { re: /سوق|تسوق|مول|اشتريت|بقالة/, setting: "market", emojis: ["🛍️", "🛒"] },
  { re: /مستشفى|طبيب|دكتور|مريض|موعد طبي/, setting: "hospital", emojis: ["🏥", "🩺"] },
  { re: /نادي|رياضة|تمرين|جري|كرة/, setting: "gym", emojis: ["🏋️", "⚽"] },
  { re: /عائلة|أهلي|أمي|أبي|والدي|والدتي|أخي|أختي|أطفال|ابني|بنتي|زوجتي|زوجي/, setting: "family", emojis: ["👨‍👩‍👧‍👦", "❤️"] },
  { re: /مدينة|شارع|مطعم|سفر|مطار|طائرة/, setting: "city", emojis: ["🏙️", "🍽️"] },
];
const EXTRA = [
  [/فطور|إفطار|غداء|عشاء|أكل|أكلت|طبخ/, "🍲"],
  [/صديق|أصدقاء|صاحبي|ربع/, "🧑‍🤝‍🧑"],
  [/كتاب|قرأت|قراءة/, "📖"],
  [/هاتف|جوال|اتصال|اتصلت/, "📱"],
  [/مطر|أمطار/, "🌧️"],
  [/عيد|احتفال|حفلة|هدية/, "🎉"],
  [/طفل|أطفال|ابني|بنتي/, "🧒"],
  [/قطة|قط/, "🐈"],
];
const TIME_WORDS = [
  [/فجر|الفجر/, "dawn"],
  [/صباح|الصبح|صحيت|استيقظت|فطور|إفطار/, "morning"],
  [/ظهر|الظهر|غداء/, "noon"],
  [/عصر|العصر|بعد الظهر/, "afternoon"],
  [/مغرب|المغرب|غروب/, "sunset"],
  [/ليل|الليل|مساء|المساء|عشاء|العشاء|نمت/, "night"],
];
const MOOD_WORDS = [
  [/سعيد|سعادة|فرح|فرحت|مبسوط|رائع|جميل|ضحك/, "joyful"],
  [/حزين|حزن|زعلت|ضيق|بكيت/, "sad"],
  [/تعبت|تعب|مرهق|متعب|إرهاق/, "tired"],
  [/الحمد|شكر|ممتن|نعمة/, "grateful"],
  [/متحمس|حماس|أخيراً|نجحت|إنجاز/, "excited"],
  [/مشغول|زحمة|ضغط|مستعجل/, "busy"],
  [/هادئ|هدوء|استرخيت|راحة/, "calm"],
  [/فكرت|تأملت|تذكرت/, "reflective"],
];

function splitSentences(text) {
  return text
    .split(/[.!؟?\n،;؛]+|\s(?:ثم|وبعدها|بعد ذلك|بعدين)\s/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
}

export function localStoryboard(text) {
  let parts = splitSentences(text);
  if (parts.length === 0) parts = [text.trim() || "يوم هادئ"];
  // مشهد لكل جملة، وإن زادت عن ثمانٍ ندمج المتجاورة
  const target = Math.min(8, parts.length);
  const groups = Array.from({ length: target }, () => []);
  parts.forEach((p, i) => groups[Math.floor((i * target) / parts.length)].push(p));

  let lastTime = "morning";
  const scenes = groups
    .filter((g) => g.length)
    .map((g, i, all) => {
      const s = g.join("، ");
      const kw = KEYWORDS.find((k) => k.re.test(s));
      const emojis = [...(kw?.emojis ?? ["✨"])];
      for (const [re, e] of EXTRA) if (re.test(s) && !emojis.includes(e)) emojis.push(e);
      const t = TIME_WORDS.find(([re]) => re.test(s))?.[1];
      const time = t ?? (i === 0 ? "morning" : i === all.length - 1 ? "night" : lastTime);
      lastTime = time;
      return {
        caption: s.length > 90 ? s.slice(0, 87) + "…" : s,
        setting: kw?.setting ?? (i === 0 ? "home" : "city"),
        time_of_day: time,
        weather: /مطر|أمطار/.test(s) ? "rain" : /غيوم|غائم|غبار/.test(s) ? "cloudy" : "clear",
        mood: MOOD_WORDS.find(([re]) => re.test(s))?.[1] ?? "calm",
        emojis: emojis.slice(0, 4),
      };
    });
  const mood = MOOD_WORDS.find(([re]) => re.test(text))?.[1] ?? "calm";
  return normalize({ title: "يوم من أيامي", summary: parts[0].slice(0, 120), mood, scenes });
}

export function normalize(sb) {
  const scenes = (sb.scenes ?? []).slice(0, 8).map((s) => ({
    caption: String(s.caption ?? "").slice(0, 140),
    setting: SETTINGS.includes(s.setting) ? s.setting : "home",
    time_of_day: TIMES.includes(s.time_of_day) ? s.time_of_day : "morning",
    weather: WEATHER.includes(s.weather) ? s.weather : "clear",
    mood: MOODS.includes(s.mood) ? s.mood : "calm",
    emojis: (s.emojis ?? []).slice(0, 4).map(String),
  }));
  return {
    title: String(sb.title ?? "يوم من أيامي").slice(0, 60),
    summary: String(sb.summary ?? "").slice(0, 200),
    mood: MOODS.includes(sb.mood) ? sb.mood : "calm",
    scenes,
  };
}

