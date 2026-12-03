/**
 * Speech I/O Module — Studio Neural TTS (Zero Browser OS Voice)
 * - Primary local endpoint: Kokoro neural TTS (/api/tts/v1/audio/speech) when available
 * - Cloud neural engine: Commons Scholar Live (/api/live/turn + 24 kHz Aoede WSS stream)
 * - Canonical character-name phonetic normalization applied before every synthesis call
 * - STT via SpeechRecognition where supported
 */

const TTS_API = '/api/tts/v1/audio/speech';
const TTS_HEALTH = '/api/tts/v1/models';
const TTS_MODEL = 'mlx-community/Kokoro-82M-bf16';
const TTS_VOICE = 'af_heart';
const SCHOLAR_LIVE_TURN = 'https://scholar.askdavidc.ai/api/live/turn';
const SCHOLAR_LIVE_WS = 'wss://scholar.askdavidc.ai/api/live/ws';

const PHONETIC_NORMALIZATION_RULES: Array<[RegExp, string]> = [
  [/\bEsperanza\s+[“"]Ezi[”"]\s+Morales\b/gi, 'Ehsperahnsah Eh-zee Mohrahlehs'],
  [/\bMateos\s+Jean-Philippe\b/gi, 'Mahtayohs Zhahn-Feeleep'],
  [/\bNatania\s+Jean-Philippe\b/gi, 'Nahtaania Zhahn-Feeleep'],
  [/\bGrandma\s+H[ée]l[èe]ne\s+Jean-Philippe\b/gi, 'Grandma Ehlehn Zhahn-Feeleep'],
  [/\bGrandma\s+H[ée]l[èe]ne\b/gi, 'Grandma Ehlehn'],
  [/\bDr\.\s+David\s+Jean\s+Charlot\b/gi, 'Doctor Dayvid Zhahn Shahrloh'],
  [/\bDavid\s+Jean\s+Charlot\b/gi, 'Dayvid Zhahn Shahrloh'],
  [/\bAbuela\s+Rosa\s+Morales\b/gi, 'Ahbwelah Rohsa Mohrahlehs'],
  [/\bAbuela\s+Rosa\b/gi, 'Ahbwelah Rohsa'],
  [/\bT[íi]a\s+Esperanza\b/gi, 'Tee-ah Ehsperahnsah'],
  [/\bMrs\.\s+Amara\s+Okonkwo\b/gi, 'Mrs. Ahmahrah Ohkawnkwoh'],
  [/\bMrs\.\s+Okonkwo\b/gi, 'Mrs. Ohkawnkwoh'],
  [/\bDr\.\s+Oyelaran\b/gi, 'Doctor Oh-yehlahrahn'],
  [/\bMs\.\s+Chen\b/gi, 'Miz Chehn'],
  [/\bJean-Philippe\b/gi, 'Zhahn-Feeleep'],
  [/\bMateos\b/gi, 'Mahtayohs'],
  [/\bNatania\b/gi, 'Nahtaania'],
  [/\bEzi\b/gi, 'Eh-zee'],
  [/\bEsperanza\b/gi, 'Ehsperahnsah'],
  [/\bOkonkwo\b/gi, 'Ohkawnkwoh'],
  [/\bOyelaran\b/gi, 'Oh-yehlahrahn'],
  [/\bTembo\b/gi, 'Tehmboh'],
  [/\bdoudou\b/gi, 'doo-doo'],
  [/\bMaillard\b/gi, 'my-yard'],
  [/\bCulantro\b/gi, 'koolahntroh'],
  [/\bCaguas\b/gi, 'Kahgwahs'],
  [/\bKreyòl\b/gi, 'kray-awl'],
  [/\bTomás\b/gi, 'Tohmahs'],
  [/\bPriya\b/gi, 'Preeyah'],
];

export function normalizeCharacterPronunciation(input: string): string {
  let out = String(input || '');
  for (const [rx, rep] of PHONETIC_NORMALIZATION_RULES) {
    out = out.replace(rx, rep);
  }
  return out;
}

function pcm16Base64ToFloat32(b64: string): Float32Array {
  const bin = atob(b64);
  const len = bin.length >> 1;
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const lo = bin.charCodeAt(i * 2);
    const hi = bin.charCodeAt(i * 2 + 1);
    let s = (hi << 8) | lo;
    if (s & 0x8000) s -= 0x10000;
    out[i] = s / 32768;
  }
  return out;
}

export class SpeechIO {
  private ttsEnabled = false;
  private speaking = false;
  private recognition: any = null;
  private recognizing = false;
  private audioContext: AudioContext | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private activeWs: WebSocket | null = null;
  private activeAbort: AbortController | null = null;
  private kokoroAvailable: boolean | null = null;
  private genId = 0;

  // ---- TTS ----

  get isTTSSupported(): boolean {
    return typeof window !== 'undefined';
  }

  get isTTSEnabled(): boolean {
    return this.ttsEnabled;
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  setTTSEnabled(enabled: boolean): void {
    this.ttsEnabled = enabled;
    if (!enabled) this.stopSpeaking();
  }

  toggleTTS(): boolean {
    this.setTTSEnabled(!this.ttsEnabled);
    return this.ttsEnabled;
  }

  private async ensureContext(): Promise<AudioContext> {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!this.audioContext) this.audioContext = new Ctx();
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume().catch(() => {});
    }
    return this.audioContext;
  }

  private async checkKokoro(): Promise<boolean> {
    if (this.kokoroAvailable !== null) return this.kokoroAvailable;
    try {
      const res = await fetch(TTS_HEALTH, { signal: AbortSignal.timeout(2200) });
      const ctype = res.headers.get('content-type') || '';
      this.kokoroAvailable = res.ok && ctype.includes('application/json');
    } catch {
      this.kokoroAvailable = false;
    }
    return this.kokoroAvailable;
  }

  private async speakKokoro(normalizedText: string, myGen: number): Promise<void> {
    const ctrl = new AbortController();
    this.activeAbort = ctrl;
    const res = await fetch(TTS_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: TTS_MODEL,
        input: normalizedText,
        voice: TTS_VOICE,
        speed: 1.0,
        response_format: 'wav',
      }),
      signal: ctrl.signal,
    });

    if (!res.ok) throw new Error(`Kokoro error: ${res.status}`);

    const audioData = await res.arrayBuffer();
    if (audioData.byteLength === 0 || myGen !== this.genId) throw new Error('Aborted or empty');

    const ctx = await this.ensureContext();
    const audioBuffer = await ctx.decodeAudioData(audioData);
    if (myGen !== this.genId) return;

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(ctx.destination);
    this.activeSources.add(src);

    return new Promise<void>((resolve) => {
      src.onended = () => {
        this.activeSources.delete(src);
        if (this.activeSources.size === 0) this.speaking = false;
        resolve();
      };
      this.speaking = true;
      src.start(0);
    });
  }

  private async speakScholarNeural(normalizedText: string, myGen: number): Promise<void> {
    const siteHost = typeof window !== 'undefined' ? window.location.hostname : 'davidjcharlot.com';
    const ctrl = new AbortController();
    this.activeAbort = ctrl;

    // Grounded Scholar Live turn request (zero OS voice fallback)
    const turnPromise = fetch(SCHOLAR_LIVE_TURN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: normalizedText,
        register: 'general',
        site: siteHost,
      }),
      signal: ctrl.signal,
    }).catch(() => null);

    if (typeof WebSocket === 'undefined') {
      await turnPromise;
      return;
    }

    const ctx = await this.ensureContext();
    if (myGen !== this.genId) return;

    let nextStart = ctx.currentTime + 0.06;

    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const timeout = setTimeout(finish, 6000);

      try {
        const ws = new WebSocket(SCHOLAR_LIVE_WS);
        this.activeWs = ws;

        ws.onopen = () => {
          if (myGen !== this.genId) {
            ws.close();
            finish();
            return;
          }
          ws.send(
            JSON.stringify({
              type: 'start',
              voice: 'Aoede',
              register: 'general',
              site: siteHost,
            })
          );
        };

        ws.onmessage = (ev) => {
          if (myGen !== this.genId) {
            ws.close();
            finish();
            return;
          }
          let msg: any;
          try {
            msg = JSON.parse(ev.data);
          } catch {
            return;
          }

          if (msg.type === 'ready') {
            ws.send(
              JSON.stringify({
                type: 'text',
                text: `Read the following reply aloud warmly, clearly, and verbatim with no extra preamble: "${normalizedText}"`,
              })
            );
          } else if (msg.type === 'audio' && msg.pcm24_b64) {
            clearTimeout(timeout);
            const pcm = pcm16Base64ToFloat32(msg.pcm24_b64);
            const sr = msg.sample_rate || 24000;
            const buf = ctx.createBuffer(1, pcm.length, sr);
            buf.getChannelData(0).set(pcm);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);

            const startAt = Math.max(ctx.currentTime + 0.01, nextStart);
            nextStart = startAt + buf.duration;
            this.activeSources.add(src);
            this.speaking = true;

            src.onended = () => {
              this.activeSources.delete(src);
              if (this.activeSources.size === 0 && !this.activeWs) {
                this.speaking = false;
              }
            };
            src.start(startAt);
          } else if (msg.type === 'turn_complete' || msg.type === 'error') {
            clearTimeout(timeout);
            this.activeWs = null;
            try {
              ws.close();
            } catch {
              /* ignore */
            }
            const waitMs = Math.max(0, (nextStart - ctx.currentTime) * 1000);
            setTimeout(() => {
              if (myGen === this.genId) this.speaking = false;
              finish();
            }, waitMs + 25);
          }
        };

        ws.onerror = () => {
          clearTimeout(timeout);
          this.activeWs = null;
          finish();
        };
        ws.onclose = () => {
          clearTimeout(timeout);
          if (this.activeWs === ws) this.activeWs = null;
          if (this.activeSources.size === 0) finish();
        };
      } catch {
        clearTimeout(timeout);
        finish();
      }
    });

    await turnPromise;
  }

  async speak(text: string): Promise<void> {
    if (!this.ttsEnabled || !this.isTTSSupported || !text.trim()) return;
    this.stopSpeaking();
    const myGen = ++this.genId;
    const normalized = normalizeCharacterPronunciation(text);

    if (await this.checkKokoro()) {
      try {
        return await this.speakKokoro(normalized, myGen);
      } catch {
        this.kokoroAvailable = false;
      }
    }

    if (myGen !== this.genId) return;
    await this.speakScholarNeural(normalized, myGen);
  }

  stopSpeaking(): void {
    this.genId++;
    if (this.activeAbort) {
      try {
        this.activeAbort.abort();
      } catch {
        /* ignore */
      }
      this.activeAbort = null;
    }
    if (this.activeWs) {
      try {
        this.activeWs.close();
      } catch {
        /* ignore */
      }
      this.activeWs = null;
    }
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop(0);
      } catch {
        /* ignore */
      }
    }
    this.activeSources.clear();
    this.speaking = false;
  }

  // ---- STT ----

  get isSTTSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
    );
  }

  get isListening(): boolean {
    return this.recognizing;
  }

  startListening(onResult: (text: string) => void, onEnd?: () => void): void {
    if (!this.isSTTSupported || this.recognizing) return;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    this.recognition = new SpeechRecognition();
    this.recognition.continuous = false;
    this.recognition.interimResults = false;
    this.recognition.lang = 'en-US';

    this.recognition.onresult = (event: any) => {
      const text = event.results[0][0].transcript;
      onResult(text);
    };

    this.recognition.onend = () => {
      this.recognizing = false;
      onEnd?.();
    };

    this.recognition.onerror = () => {
      this.recognizing = false;
      onEnd?.();
    };

    this.recognizing = true;
    this.recognition.start();
  }

  stopListening(): void {
    if (this.recognition && this.recognizing) {
      this.recognition.stop();
      this.recognizing = false;
    }
  }

  dispose(): void {
    this.stopSpeaking();
    this.stopListening();
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
  }
}
