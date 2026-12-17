// تحويل نص اليوم إلى سيناريو فيديو (مشاهد) باستخدام Claude، مع مولّد محلي احتياطي.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";

import { SETTINGS, TIMES, MOODS, WEATHER, localStoryboard, normalize } from "../public/storyboard-local.js";

export { SETTINGS, TIMES, MOODS, WEATHER, localStoryboard };

const SceneSchema = z.object({
  caption: z.string().describe("جملة عربية قصيرة (أقل من 90 حرفاً) تصف المشهد بصيغة المتكلم"),
  setting: z.enum(SETTINGS),
  time_of_day: z.enum(TIMES),
  weather: z.enum(WEATHER),
  mood: z.enum(MOODS),
  emojis: z.array(z.string()).describe("من 1 إلى 4 رموز تعبيرية تمثل الأشياء والأشخاص في المشهد"),
});

export const StoryboardSchema = z.object({
  title: z.string().describe("عنوان شاعري قصير لليوم (2-5 كلمات)"),
  summary: z.string().describe("خلاصة اليوم في جملة واحدة"),
  mood: z.enum(MOODS),
  scenes: z.array(SceneSchema).describe("من 3 إلى 8 مشاهد بالترتيب الزمني"),
});

const SYSTEM = `أنت مخرج أفلام قصيرة لتطبيق يوميات اسمه «ذكرى».
يكتب المستخدم أو يقول ما جرى في يومه، وأنت تحوّله إلى سيناريو فيديو مصوّر من مشاهد متتابعة بالترتيب الزمني.
- اكتب بالعربية الفصحى البسيطة وبصيغة المتكلم كما رواها صاحب اليوم.
- احفظ التفاصيل المهمة (الأشخاص، الأماكن، المشاعر) ولا تخترع أحداثاً لم تُذكر.
- اختر لكل مشهد المكان والوقت والطقس والمزاج والرموز التعبيرية التي ستُرسم في الفيديو.
- إن كان النص قصيراً فاجعل المشاهد ثلاثة، وإن كان طويلاً فلا تتجاوز ثمانية.`;

let client;
function getClient() {
  client ??= new Anthropic();
  return client;
}

export function hasClaude(env = process.env) {
  return Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN);
}

export async function claudeStoryboard(text, date) {
  const response = await getClient().beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    output_config: { effort: "low", format: betaZodOutputFormat(StoryboardSchema) },
    // عند رفض الطلب من مصنّفات الأمان يُعاد تلقائياً على نموذج بديل
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    messages: [{ role: "user", content: `تاريخ اليوم: ${date}\n\nما جرى في يومي:\n${text}` }],
  });
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error("storyboard unavailable: " + response.stop_reason);
  }
  return normalize(response.parsed_output);
}

export async function makeStoryboard(text, date, env = process.env) {
  if (hasClaude(env)) {
    try {
      return { ...(await claudeStoryboard(text, date)), engine: "claude" };
    } catch (err) {
      console.error("Claude storyboard failed, using local generator:", err.message);
    }
  }
  return { ...localStoryboard(text), engine: "local" };
}
