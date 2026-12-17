import { createApp } from "./app.js";

try {
  process.loadEnvFile?.(".env");
} catch {
  // لا يوجد ملف .env — نكمل بمتغيرات البيئة الحالية
}

const port = Number(process.env.PORT) || 3000;
createApp().listen(port, () => {
  console.log(`ذكرى تعمل على http://localhost:${port}`);
});
