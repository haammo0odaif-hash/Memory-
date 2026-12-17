// تسجيل الصوت مع تحويل الكلام إلى نص مباشرة (Web Speech API) ورسم موجة الصوت.

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const speechSupported = Boolean(SR);

export class VoiceRecorder {
  #drawWave;
  constructor({ lang = "ar-SA", onText, onInterim, onTick, wave }) {
    Object.assign(this, { lang, onText, onInterim, onTick, wave });
    this.recording = false;
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg"].find((t) => MediaRecorder.isTypeSupported?.(t));
    this.media = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.chunks = [];
    this.media.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.stopped = new Promise((r) => (this.media.onstop = r));
    this.media.start(500);
    this.recording = true;
    this.startedAt = Date.now();
    this.timer = setInterval(() => this.onTick?.((Date.now() - this.startedAt) / 1000), 250);
    this.#startWave();
    this.#startSpeech();
  }

  #startSpeech() {
    if (!SR) return;
    const rec = new SR();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) this.onText?.(r[0].transcript.trim());
        else interim += r[0].transcript;
      }
      this.onInterim?.(interim);
    };
    // بعض المتصفحات توقف التعرّف بعد صمت قصير؛ نعيد تشغيله ما دام التسجيل مستمراً
    rec.onend = () => {
      if (this.recording) {
        try { rec.start(); } catch { /* يعمل بالفعل */ }
      }
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") this.recognition = null;
    };
    try {
      rec.start();
      this.recognition = rec;
    } catch {
      this.recognition = null;
    }
  }

  #startWave() {
    if (!this.wave) return;
    this.ac = new AudioContext();
    const analyser = this.ac.createAnalyser();
    analyser.fftSize = 512;
    this.ac.createMediaStreamSource(this.stream).connect(analyser);
    const data = new Uint8Array(analyser.fftSize);
    const ctx = this.wave.getContext("2d");
    const draw = () => {
      if (!this.recording) return;
      analyser.getByteTimeDomainData(data);
      const { width: w, height: h } = this.wave;
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = "#ef8f8f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < data.length; i++) {
        const x = (i / data.length) * w;
        const y = (data[i] / 255) * h;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
      requestAnimationFrame(draw);
    };
    this.#drawWave = draw;
    draw();
  }

  pause() {
    if (this.media?.state !== "recording") return;
    this.media.pause();
    this.recording = false;
    this.elapsed = (this.elapsed ?? 0) + (Date.now() - this.startedAt) / 1000;
    clearInterval(this.timer);
    this.recognition?.stop();
    this.onInterim?.("");
  }

  resume() {
    if (this.media?.state !== "paused") return;
    this.media.resume();
    this.recording = true;
    this.startedAt = Date.now();
    this.timer = setInterval(() => this.onTick?.((this.elapsed ?? 0) + (Date.now() - this.startedAt) / 1000), 250);
    try { this.recognition ? this.recognition.start() : this.#startSpeech(); } catch { /* ستُعاد عند onend */ }
    this.#drawWave?.();
  }

  get active() {
    return this.media && this.media.state !== "inactive";
  }

  async stop() {
    this.recording = false;
    clearInterval(this.timer);
    this.recognition?.stop();
    if (this.media.state !== "inactive") this.media.stop();
    await this.stopped;
    this.stream.getTracks().forEach((t) => t.stop());
    this.ac?.close();
    this.onInterim?.("");
    return new Blob(this.chunks, { type: (this.media.mimeType || "audio/webm").split(";")[0] });
  }
}
