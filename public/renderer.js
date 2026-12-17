// محرّك الفيديو: يرسم السيناريو على Canvas ويسجّله فيديو مع صوت المستخدم وموسيقى مولّدة.

const W = 720, H = 1280, FPS = 30;
const INTRO = 3.2, OUTRO = 3, FADE = 0.9;

const SKY = {
  dawn: ["#2b2d5c", "#c9748f", "#f7b987"],
  morning: ["#5fa8e8", "#9fd0f5", "#fde9c4"],
  noon: ["#2f8fe0", "#7cc2f4", "#d8f0ff"],
  afternoon: ["#4a8fd6", "#f0c27a", "#f7dfa8"],
  sunset: ["#2a1f4f", "#c4527a", "#f59e5b"],
  night: ["#070a1f", "#15204a", "#2c2f6b"],
};
const MOOD_TINT = {
  joyful: "rgba(255,200,80,0.10)", calm: "rgba(120,200,255,0.08)", busy: "rgba(255,140,60,0.08)",
  sad: "rgba(60,90,180,0.22)", tired: "rgba(90,80,120,0.18)", grateful: "rgba(255,215,130,0.14)",
  excited: "rgba(255,110,150,0.12)", reflective: "rgba(170,140,240,0.14)",
};
const INDOOR = new Set(["home", "family", "cafe", "gym", "school", "hospital", "work"]);
const WALL = {
  home: "#e9d6bd", family: "#f0cfc0", cafe: "#8a5a3c", gym: "#5b6b7c",
  school: "#cfe0c3", hospital: "#dfeef0", work: "#c9ced8",
};
const SETTING_PROP = {
  home: "🛋️", family: "🏡", cafe: "☕", gym: "🏋️", school: "🏫", hospital: "🏥", work: "🖥️",
  mosque: "🕌", market: "🏬", city: "🏙️", nature: "🌳", sea: "⛵", desert: "🐪", car: "🚗", sky: "☁️",
};

// مولّد عشوائي ثابت حتى يكون كل مشهد متسقاً بين الإطارات
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const ease = (t) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

export function arabicDate(date) {
  const d = new Date(date + "T12:00:00");
  const greg = new Intl.DateTimeFormat("ar", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
  let hijri = "";
  try {
    hijri = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric" }).format(d);
  } catch { /* متصفح لا يدعم التقويم الهجري */ }
  return { greg, hijri };
}

export function planTimeline(storyboard, audioDuration = 0) {
  const n = storyboard.scenes.length;
  const natural = storyboard.scenes.map((s) => Math.min(7.5, Math.max(4.2, 2.6 + s.caption.length * 0.06)));
  const sum = natural.reduce((a, b) => a + b, 0);
  // إن وُجد تسجيل صوتي نمدّ المشاهد لتغطي الصوت كله
  const scale = audioDuration > sum + INTRO + OUTRO ? (audioDuration - INTRO - OUTRO) / sum : 1;
  let t = INTRO;
  const scenes = storyboard.scenes.map((s, i) => {
    const d = natural[i] * scale;
    const item = { ...s, start: t, dur: d, index: i, total: n };
    t += d;
    return item;
  });
  return { scenes, total: t + OUTRO };
}

// ---------------- الرسم ----------------

function wrapText(ctx, text, maxW) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSky(ctx, scene, t, x, y, w, h) {
  const c = SKY[scene.time_of_day] ?? SKY.morning;
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, c[0]);
  g.addColorStop(0.55, c[1]);
  g.addColorStop(1, c[2]);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  const r = rng(scene.index * 97 + 13);

  if (scene.time_of_day === "night" || scene.time_of_day === "dawn") {
    for (let i = 0; i < 90; i++) {
      const sx = x + r() * w, sy = y + r() * h * 0.6;
      const tw = 0.5 + 0.5 * Math.sin(t * 2 + i);
      ctx.fillStyle = `rgba(255,255,240,${0.25 + 0.6 * tw * (scene.time_of_day === "dawn" ? 0.4 : 1)})`;
      ctx.fillRect(sx, sy, 2.2, 2.2);
    }
  }
  // شمس أو قمر
  const pos = { dawn: [0.8, 0.55], morning: [0.75, 0.22], noon: [0.5, 0.12], afternoon: [0.3, 0.25], sunset: [0.25, 0.5], night: [0.75, 0.15] }[scene.time_of_day] ?? [0.7, 0.2];
  const cx = x + w * pos[0] + Math.sin(t * 0.2) * 8, cy = y + h * pos[1] + t * 2;
  if (scene.weather !== "rain") {
    const isMoon = scene.time_of_day === "night";
    const glow = ctx.createRadialGradient(cx, cy, 10, cx, cy, isMoon ? 140 : 220);
    glow.addColorStop(0, isMoon ? "rgba(255,250,220,0.55)" : "rgba(255,240,180,0.85)");
    glow.addColorStop(1, "rgba(255,240,180,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = isMoon ? "#fdf6d8" : scene.time_of_day === "sunset" ? "#ffb26b" : "#fff2b8";
    ctx.beginPath();
    ctx.arc(cx, cy, isMoon ? 42 : 58, 0, Math.PI * 2);
    ctx.fill();
    if (isMoon) {
      ctx.fillStyle = SKY.night[0];
      ctx.beginPath();
      ctx.arc(cx + 18, cy - 10, 38, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // غيوم
  const clouds = scene.weather === "clear" ? 3 : 7;
  for (let i = 0; i < clouds; i++) {
    const base = r();
    const cx2 = x + ((base * w + t * (12 + i * 4)) % (w + 300)) - 150;
    const cy2 = y + 80 + r() * h * 0.35;
    const s = 0.7 + r() * 0.9;
    ctx.fillStyle = scene.weather === "clear" ? "rgba(255,255,255,0.55)" : "rgba(200,205,220,0.75)";
    for (const [dx, dy, rr] of [[0, 0, 40], [40, -18, 50], [85, 0, 38], [40, 10, 45]]) {
      ctx.beginPath();
      ctx.arc(cx2 + dx * s, cy2 + dy * s, rr * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawGround(ctx, scene, t) {
  const night = scene.time_of_day === "night";
  const r = rng(scene.index * 31 + 7);
  const horizon = H * 0.62;
  switch (scene.setting) {
    case "sea": {
      for (let layer = 0; layer < 4; layer++) {
        ctx.fillStyle = night ? `rgba(20,40,${90 + layer * 20},1)` : `rgb(${30 + layer * 15},${110 + layer * 20},${180 + layer * 12})`;
        ctx.beginPath();
        const yy = horizon + layer * 60;
        ctx.moveTo(0, H);
        for (let x = 0; x <= W; x += 20) ctx.lineTo(x, yy + Math.sin(x / 60 + t * (1 + layer * 0.4) + layer) * 10);
        ctx.lineTo(W, H);
        ctx.fill();
      }
      ctx.fillStyle = night ? "#4a4256" : "#f1d9a6";
      ctx.beginPath();
      ctx.moveTo(0, H);
      ctx.quadraticCurveTo(W * 0.5, H * 0.84, W, H * 0.9);
      ctx.lineTo(W, H);
      ctx.fill();
      break;
    }
    case "desert": {
      const cols = night ? ["#3d2f4f", "#4a3757", "#56405e"] : ["#e6b674", "#dca463", "#cf9150"];
      cols.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(0, H);
        const yy = horizon + i * 90;
        ctx.lineTo(0, yy);
        ctx.bezierCurveTo(W * 0.3, yy - 90 + i * 20, W * 0.6, yy + 60, W, yy - 30);
        ctx.lineTo(W, H);
        ctx.fill();
      });
      break;
    }
    case "nature": {
      const cols = night ? ["#1d3a35", "#173029", "#11241f"] : ["#7cc47f", "#5aa964", "#3f8b4f"];
      cols.forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(0, H);
        const yy = horizon + i * 80;
        for (let x = 0; x <= W; x += 30) ctx.lineTo(x, yy + Math.sin(x / (160 - i * 30) + i * 2) * 40);
        ctx.lineTo(W, H);
        ctx.fill();
      });
      ctx.font = "70px serif";
      for (let i = 0; i < 6; i++) ctx.fillText(r() > 0.5 ? "🌳" : "🌲", r() * W, horizon + 40 + r() * 200);
      break;
    }
    case "car": {
      ctx.fillStyle = night ? "#1a1b2b" : "#5d6470";
      ctx.fillRect(0, horizon, W, H - horizon);
      ctx.fillStyle = night ? "#2a2c40" : "#7a8290";
      ctx.beginPath();
      ctx.moveTo(W * 0.42, horizon);
      ctx.lineTo(W * 0.58, horizon);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.fill();
      ctx.fillStyle = "#f5e6a8";
      for (let i = 0; i < 8; i++) {
        const p = ((i / 8 + t * 0.35) % 1);
        const yy = horizon + p * p * (H - horizon);
        const ww = 4 + p * 16, hh = 10 + p * 70;
        ctx.fillRect(W / 2 - ww / 2, yy, ww, hh);
      }
      break;
    }
    default: {
      // مدينة / سوق / مسجد / سماء: أفق من المباني
      const count = 9;
      for (let i = 0; i < count; i++) {
        const bw = W / count + 20;
        const bh = 160 + r() * 320;
        const bx = i * (W / count) - 10;
        const by = horizon + 120 - bh;
        ctx.fillStyle = night ? `rgb(${25 + i * 3},${25 + i * 2},${55 + i * 4})` : `rgb(${120 + r() * 40},${130 + r() * 30},${160 + r() * 30})`;
        ctx.fillRect(bx, by, bw, H - by);
        for (let wy = by + 20; wy < horizon + 100; wy += 34) {
          for (let wx = bx + 12; wx < bx + bw - 16; wx += 26) {
            const lit = night ? r() > 0.45 : r() > 0.85;
            ctx.fillStyle = lit ? "rgba(255,214,120,0.9)" : "rgba(255,255,255,0.15)";
            ctx.fillRect(wx, wy, 12, 18);
          }
        }
      }
      if (scene.setting === "mosque") {
        const mx = W * 0.5, my = horizon + 30;
        ctx.fillStyle = night ? "#2d3566" : "#f4efe3";
        ctx.fillRect(mx - 170, my - 120, 340, H - my + 120);
        ctx.beginPath();
        ctx.arc(mx, my - 120, 120, Math.PI, 0);
        ctx.fill();
        ctx.fillRect(mx + 190, my - 360, 46, H);
        ctx.beginPath();
        ctx.moveTo(mx + 180, my - 360);
        ctx.lineTo(mx + 213, my - 430);
        ctx.lineTo(mx + 246, my - 360);
        ctx.fill();
        ctx.fillStyle = "#f3c46b";
        ctx.font = "50px serif";
        ctx.textAlign = "center";
        ctx.fillText("☪", mx, my - 255);
      }
      ctx.fillStyle = night ? "#15142a" : "#8d8f9e";
      ctx.fillRect(0, horizon + 120, W, H);
    }
  }
}

function drawIndoor(ctx, scene, t) {
  const wall = WALL[scene.setting] ?? "#e9d6bd";
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, W, H);
  // نافذة تطل على سماء الوقت الحالي
  const wx = 110, wy = 170, ww = 500, wh = 420;
  ctx.save();
  roundRect(ctx, wx, wy, ww, wh, 18);
  ctx.clip();
  drawSky(ctx, scene, t, wx, wy, ww, wh);
  if (scene.weather === "rain") drawRain(ctx, t, wx, wy, ww, wh);
  ctx.restore();
  ctx.strokeStyle = "#6b4a32";
  ctx.lineWidth = 16;
  roundRect(ctx, wx, wy, ww, wh, 18);
  ctx.stroke();
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(wx + ww / 2, wy);
  ctx.lineTo(wx + ww / 2, wy + wh);
  ctx.moveTo(wx, wy + wh / 2);
  ctx.lineTo(wx + ww, wy + wh / 2);
  ctx.stroke();
  // أرضية
  const floor = ctx.createLinearGradient(0, H * 0.66, 0, H);
  floor.addColorStop(0, "#8b6446");
  floor.addColorStop(1, "#5a3f2c");
  ctx.fillStyle = floor;
  ctx.fillRect(0, H * 0.66, W, H);
  // إضاءة داخلية
  if (scene.time_of_day === "night" || scene.time_of_day === "sunset") {
    const lamp = ctx.createRadialGradient(W * 0.2, H * 0.55, 10, W * 0.2, H * 0.55, 500);
    lamp.addColorStop(0, "rgba(255,200,120,0.45)");
    lamp.addColorStop(1, "rgba(255,200,120,0)");
    ctx.fillStyle = "rgba(10,8,30,0.35)";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = lamp;
    ctx.fillRect(0, 0, W, H);
  }
}

function drawRain(ctx, t, x = 0, y = 0, w = W, h = H) {
  ctx.strokeStyle = "rgba(200,220,255,0.55)";
  ctx.lineWidth = 2;
  const r = rng(99);
  ctx.beginPath();
  for (let i = 0; i < 140; i++) {
    const rx = x + r() * w;
    const ry = y + ((r() * h + t * 900) % h);
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 6, ry + 22);
  }
  ctx.stroke();
}

function drawProps(ctx, scene, lt) {
  const emojis = [...scene.emojis];
  const prop = SETTING_PROP[scene.setting];
  if (prop && !emojis.includes(prop) && emojis.length < 4) emojis.push(prop);
  const baseY = H * 0.6;
  const slots = [
    [W * 0.5, baseY - 40, 230],
    [W * 0.2, baseY + 120, 140],
    [W * 0.8, baseY + 110, 150],
    [W * 0.5, baseY + 230, 120],
  ];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  emojis.slice(0, 4).forEach((e, i) => {
    const [x, y, size] = slots[i];
    const appear = ease((lt - 0.25 - i * 0.35) / 0.6);
    if (appear <= 0) return;
    const bob = Math.sin(lt * 1.6 + i * 1.3) * 10;
    const s = size * (0.6 + 0.4 * appear) * (1 + 0.04 * Math.sin(lt * 2 + i));
    ctx.save();
    ctx.globalAlpha *= appear;
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(x, y + size * 0.55, size * 0.38, size * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `${Math.round(s)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
    ctx.fillStyle = "#000"; // لون معتم حتى لا تظهر الرموز التعبيرية باهتة
    ctx.fillText(e, x, y + bob);
    ctx.restore();
  });
}

function drawParticles(ctx, scene, lt) {
  const r = rng(scene.index * 7 + 3);
  const mood = scene.mood;
  if (mood === "joyful" || mood === "excited") {
    const colors = ["#ffd166", "#ef476f", "#06d6a0", "#a78bfa", "#ffffff"];
    for (let i = 0; i < 40; i++) {
      const x = r() * W + Math.sin(lt + i) * 30;
      const y = ((r() * H + lt * (60 + r() * 80)) % H);
      ctx.fillStyle = colors[i % colors.length];
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(lt * 2 + i);
      ctx.fillRect(-5, -2, 10, 4);
      ctx.restore();
    }
  } else if (mood === "grateful" || mood === "reflective" || mood === "calm") {
    for (let i = 0; i < 26; i++) {
      const x = r() * W, y = H - ((r() * H + lt * (15 + r() * 25)) % H);
      const rad = 4 + r() * 14;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, "rgba(255,236,180,0.55)");
      g.addColorStop(1, "rgba(255,236,180,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
  }
}

function drawCaption(ctx, scene, lt, fontFamily) {
  ctx.save();
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 40px ${fontFamily}`;
  const lines = wrapText(ctx, scene.caption, W - 140).slice(0, 4);
  const lh = 62, boxH = lines.length * lh + 60, boxY = H - boxH - 70;
  const appear = ease((lt - 0.15) / 0.5);
  ctx.globalAlpha *= appear;
  ctx.fillStyle = "rgba(14,10,32,0.62)";
  roundRect(ctx, 40, boxY + (1 - appear) * 30, W - 80, boxH, 28);
  ctx.fill();
  // إظهار تدريجي للكلمات
  const words = scene.caption.split(/\s+/).length;
  const shown = Math.max(1, Math.floor(words * Math.min(1, (lt - 0.3) / Math.max(1.5, scene.dur * 0.55))));
  let count = 0;
  lines.forEach((line, i) => {
    const lw = line.split(/\s+/);
    const visible = lw.slice(0, Math.max(0, shown - count)).join(" ");
    count += lw.length;
    ctx.fillStyle = "#fffaf0";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 8;
    // نرسم السطر كاملاً بشفافية خفيفة ثم الجزء الظاهر فوقه بلا قص لتفادي تقطيع الحروف العربية
    ctx.globalAlpha = appear * 0.18;
    ctx.fillText(line, W / 2, boxY + 30 + lh / 2 + i * lh);
    ctx.globalAlpha = appear;
    if (visible) {
      const full = ctx.measureText(line).width;
      ctx.textAlign = "right";
      ctx.fillText(visible, W / 2 + full / 2, boxY + 30 + lh / 2 + i * lh);
      ctx.textAlign = "center";
    }
  });
  ctx.restore();
}

function drawHud(ctx, scene, dateText, fontFamily) {
  ctx.save();
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.font = `500 26px ${fontFamily}`;
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = 10;
  ctx.fillText(dateText, W / 2, 70);
  const n = scene.total, dotW = 46;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i <= scene.index ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.3)";
    const x = W / 2 + (n / 2 - i - 0.5) * (dotW + 8);
    roundRect(ctx, x - dotW / 2, 100, dotW, 6, 3);
    ctx.fill();
  }
  ctx.restore();
}

function drawScene(ctx, scene, time, dateText, fontFamily) {
  const lt = time - scene.start;
  const zoom = 1.04 + 0.05 * (lt / scene.dur);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-W / 2 + Math.sin(scene.index) * 10, -H / 2);
  if (INDOOR.has(scene.setting)) drawIndoor(ctx, scene, time);
  else {
    drawSky(ctx, scene, time, 0, 0, W, H);
    drawGround(ctx, scene, time);
    if (scene.weather === "rain") drawRain(ctx, time);
  }
  drawProps(ctx, scene, lt);
  ctx.restore();
  ctx.fillStyle = MOOD_TINT[scene.mood] ?? "transparent";
  ctx.fillRect(0, 0, W, H);
  drawParticles(ctx, scene, lt);
  drawHud(ctx, scene, dateText, fontFamily);
  drawCaption(ctx, scene, lt, fontFamily);
}

function drawTitleCard(ctx, storyboard, date, t, fontFamily, outro = false) {
  const { greg, hijri } = arabicDate(date);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#1b1440");
  g.addColorStop(0.6, "#3b2366");
  g.addColorStop(1, "#6b2f5b");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const r = rng(outro ? 5 : 3);
  for (let i = 0; i < 60; i++) {
    const x = r() * W, y = (r() * H - t * 20 * (0.5 + r())) % H;
    ctx.fillStyle = `rgba(255,230,180,${0.2 + 0.5 * r()})`;
    ctx.beginPath();
    ctx.arc(x, y < 0 ? y + H : y, 1 + r() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.direction = "rtl";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const a = ease(t / 1.1);
  ctx.globalAlpha = a;
  ctx.fillStyle = "#f3c46b";
  if (!outro) {
    ctx.font = `500 34px ${fontFamily}`;
    ctx.fillText(greg, W / 2, H * 0.36);
    if (hijri) {
      ctx.font = `400 28px ${fontFamily}`;
      ctx.fillStyle = "rgba(243,196,107,0.75)";
      ctx.fillText(hijri, W / 2, H * 0.36 + 52);
    }
    ctx.fillStyle = "#fffaf0";
    ctx.font = `700 76px "Amiri", serif`;
    const lines = wrapText(ctx, storyboard.title, W - 120);
    lines.forEach((l, i) => ctx.fillText(l, W / 2, H * 0.5 + i * 96 + (1 - a) * 30));
  } else {
    ctx.fillStyle = "#fffaf0";
    ctx.font = `400 40px "Amiri", serif`;
    const lines = wrapText(ctx, storyboard.summary || storyboard.title, W - 140).slice(0, 5);
    lines.forEach((l, i) => ctx.fillText(l, W / 2, H * 0.42 + i * 62));
    ctx.font = `700 64px "Amiri", serif`;
    ctx.fillStyle = "#f3c46b";
    ctx.fillText("ذكرى", W / 2, H * 0.75);
    ctx.font = `400 26px ${fontFamily}`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(greg, W / 2, H * 0.75 + 60);
  }
  ctx.restore();
}

function vignette(ctx) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.75);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.45)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

export function drawFrame(ctx, plan, storyboard, date, time, fontFamily = '"Tajawal", sans-serif') {
  const { greg } = arabicDate(date);
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  if (time < INTRO) {
    drawTitleCard(ctx, storyboard, date, time, fontFamily);
  } else if (time >= plan.total - OUTRO) {
    drawTitleCard(ctx, storyboard, date, time - (plan.total - OUTRO), fontFamily, true);
  } else {
    const i = plan.scenes.findIndex((s) => time < s.start + s.dur);
    drawScene(ctx, plan.scenes[i], time, greg, fontFamily);
  }
  // انتقال بالتلاشي عند كل حد بين مقطعين
  const cuts = [INTRO, ...plan.scenes.map((s) => s.start + s.dur)];
  for (const c of cuts) {
    const d = time - c;
    if (Math.abs(d) < FADE / 2) {
      ctx.fillStyle = `rgba(10,6,25,${1 - Math.abs(d) / (FADE / 2)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  if (time < 0.5) {
    ctx.fillStyle = `rgba(0,0,0,${1 - time / 0.5})`;
    ctx.fillRect(0, 0, W, H);
  }
  vignette(ctx);
}

// ---------------- الموسيقى ----------------

const CHORDS = {
  happy: [[60, 64, 67, 71], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]],
  sad: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]],
};
const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

function scheduleMusic(ac, dest, mood, duration) {
  const prog = mood === "sad" || mood === "tired" || mood === "reflective" ? CHORDS.sad : CHORDS.happy;
  const master = ac.createGain();
  master.gain.value = 0.0001;
  master.gain.exponentialRampToValueAtTime(0.16, ac.currentTime + 2);
  master.gain.setValueAtTime(0.16, ac.currentTime + Math.max(2.1, duration - 2.5));
  master.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 1800;
  master.connect(filter).connect(dest);
  const bar = 3.2;
  for (let t = 0, k = 0; t < duration; t += bar, k++) {
    const chord = prog[k % prog.length];
    chord.forEach((m, j) => {
      // وسادة صوتية
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "triangle";
      o.frequency.value = midi(m - 12);
      g.gain.setValueAtTime(0.0001, ac.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.09, ac.currentTime + t + 0.8);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + bar + 0.6);
      o.connect(g).connect(master);
      o.start(ac.currentTime + t);
      o.stop(ac.currentTime + t + bar + 0.7);
      // نغمات أربيجيو ناعمة
      const p = ac.createOscillator();
      const pg = ac.createGain();
      p.type = "sine";
      p.frequency.value = midi(m + 12);
      const at = ac.currentTime + t + j * (bar / 4);
      pg.gain.setValueAtTime(0.0001, at);
      pg.gain.exponentialRampToValueAtTime(0.12, at + 0.03);
      pg.gain.exponentialRampToValueAtTime(0.0001, at + 1.4);
      p.connect(pg).connect(master);
      p.start(at);
      p.stop(at + 1.5);
    });
  }
}

// ---------------- التسجيل ----------------

function pickMime() {
  const types = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4;codecs=avc1,mp4a", "video/mp4"];
  return types.find((t) => window.MediaRecorder?.isTypeSupported?.(t)) ?? "";
}

export async function audioDuration(blob) {
  if (!blob) return 0;
  const ac = new AudioContext();
  try {
    const buf = await ac.decodeAudioData(await blob.arrayBuffer());
    return buf.duration;
  } catch {
    return 0;
  } finally {
    ac.close();
  }
}

/**
 * يُنتج فيديو للذكرى.
 * @returns {Promise<Blob>}
 */
export async function renderVideo({ canvas, storyboard, date, audioBlob, music = true, bitrate = 4_000_000, onProgress = () => {}, onScene = () => {} }) {
  if (!window.MediaRecorder || !canvas.captureStream) throw new Error("متصفحك لا يدعم إنتاج الفيديو. جرّب Chrome أو Edge أو Safari الحديث.");
  await document.fonts?.load('700 40px "Tajawal"').catch(() => {});
  await document.fonts?.load('700 76px "Amiri"').catch(() => {});

  const ac = new AudioContext();
  await ac.resume();
  const dest = ac.createMediaStreamDestination();
  let voiceBuffer = null;
  if (audioBlob) {
    try {
      voiceBuffer = await ac.decodeAudioData(await audioBlob.arrayBuffer());
    } catch {
      voiceBuffer = null;
    }
  }
  const plan = planTimeline(storyboard, voiceBuffer?.duration ?? 0);
  const ctx = canvas.getContext("2d");
  canvas.width = W;
  canvas.height = H;

  const stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mimeType = pickMime();
  const recorder = new MediaRecorder(stream, { mimeType: mimeType || undefined, videoBitsPerSecond: bitrate });
  const chunks = [];
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const done = new Promise((resolve) => (recorder.onstop = resolve));

  drawFrame(ctx, plan, storyboard, date, 0);
  recorder.start(1000);
  if (music) scheduleMusic(ac, dest, storyboard.mood, plan.total);
  if (voiceBuffer) {
    const src = ac.createBufferSource();
    src.buffer = voiceBuffer;
    const vg = ac.createGain();
    vg.gain.value = 1.15;
    src.connect(vg).connect(dest);
    src.start(ac.currentTime + 0.8);
  }

  const t0 = performance.now();
  let lastScene = -2;
  await new Promise((resolve) => {
    const tick = () => {
      const time = (performance.now() - t0) / 1000;
      if (time >= plan.total) return resolve();
      drawFrame(ctx, plan, storyboard, date, time);
      const idx = time < INTRO ? -1 : plan.scenes.findIndex((s) => time < s.start + s.dur);
      if (idx !== lastScene) onScene((lastScene = idx));
      onProgress(time / plan.total);
      // setTimeout بدلاً من requestAnimationFrame حتى لا يتوقف الرسم تماماً إذا خرج المستخدم من التبويب
      setTimeout(tick, 1000 / FPS);
    };
    tick();
  });
  drawFrame(ctx, plan, storyboard, date, plan.total - 0.01);
  recorder.stop();
  await done;
  stream.getTracks().forEach((t) => t.stop());
  ac.close();
  onProgress(1);
  const type = (mimeType || "video/webm").split(";")[0];
  const blob = new Blob(chunks, { type });
  // MediaRecorder لا يكتب مدة الفيديو في ملفات WebM؛ نصححها ليعمل شريط التقديم
  if (type === "video/webm" && window.ysFixWebmDuration) {
    try {
      return await window.ysFixWebmDuration(blob, plan.total * 1000, { logger: false });
    } catch { /* نعيد الملف كما هو */ }
  }
  return blob;
}
