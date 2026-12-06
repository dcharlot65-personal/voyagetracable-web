/**
 * WebLLM Engine Wrapper
 * Lazy-loads @mlc-ai/web-llm and manages model lifecycle, streaming generation,
 * and fallback responses when WebGPU is unavailable.
 */

const MODEL_ID = 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC';

export interface EngineProgress {
  status: 'checking' | 'downloading' | 'loading' | 'ready' | 'error' | 'unsupported';
  progress: number;
  message: string;
}

type ProgressCallback = (p: EngineProgress) => void;

export class AIEngine {
  private engine: any = null;
  private loading = false;
  private systemPrompt = '';
  private conversationHistory: Array<{ role: string; content: string }> = [];
  private progressCallbacks = new Set<ProgressCallback>();

  static isSupported(): boolean {
    return typeof navigator !== 'undefined' && 'gpu' in navigator;
  }

  setSystemPrompt(siteName: string, siteContext: string): void {
    this.systemPrompt = [
      `You are an AI assistant on the website of ${siteName}.`,
      `IMPORTANT FACTS - use ONLY these facts when answering:`,
      siteContext,
      `RULES:`,
      `- ONLY use the facts above. Do NOT make up information.`,
      `- If unsure, say "I'd recommend checking the Ventures or About section on this page, or emailing contact@voyagetracable.com."`,
      `- Keep answers to 2-3 sentences.`,
      `- Be friendly and professional.`,
    ].join('\n');
  }

  onProgress(cb: ProgressCallback): () => void {
    this.progressCallbacks.add(cb);
    return () => this.progressCallbacks.delete(cb);
  }

  async loadModel(): Promise<boolean> {
    if (this.engine) return true;
    if (this.loading) return false;

    if (!AIEngine.isSupported()) {
      this.notify({
        status: 'unsupported',
        progress: 0,
        message: 'WebGPU is not available in this browser. Using basic mode.',
      });
      return false;
    }

    this.loading = true;
    this.notify({ status: 'checking', progress: 0, message: 'Initializing WebGPU...' });

    try {
      const { CreateMLCEngine } = await import('@mlc-ai/web-llm');

      this.engine = await CreateMLCEngine(MODEL_ID, {
        initProgressCallback: (report: { progress: number; text: string }) => {
          const pct = Math.round(report.progress * 100);
          this.notify({
            status: pct < 100 ? 'downloading' : 'loading',
            progress: pct,
            message: report.text,
          });
        },
      });

      this.loading = false;
      this.notify({ status: 'ready', progress: 100, message: 'AI ready' });
      return true;
    } catch (err) {
      this.loading = false;
      const message = err instanceof Error ? err.message : 'Failed to load AI model';
      this.notify({ status: 'error', progress: 0, message });
      return false;
    }
  }

  get isReady(): boolean {
    return this.engine !== null;
  }

  get isLoading(): boolean {
    return this.loading;
  }

  private buildMessages(userMessage: string): Array<{ role: string; content: string }> {
    this.conversationHistory.push({ role: 'user', content: userMessage });

    return [
      { role: 'system', content: this.systemPrompt },
      ...this.conversationHistory.slice(-8),
    ];
  }

  async generate(userMessage: string): Promise<string> {
    if (!this.engine) return this.fallbackResponse(userMessage);

    const messages = this.buildMessages(userMessage);

    try {
      const reply = await this.engine.chat.completions.create({
        messages,
        max_tokens: 150,
        temperature: 0.3,
        top_p: 0.85,
        repetition_penalty: 1.1,
      });

      const content = reply.choices[0]?.message?.content ?? '';
      this.conversationHistory.push({ role: 'assistant', content });
      return content;
    } catch {
      const fallback = this.fallbackResponse(userMessage);
      this.conversationHistory.pop(); // remove the user message we added
      return fallback;
    }
  }

  async *generateStream(userMessage: string): AsyncGenerator<string> {
    if (!this.engine) {
      yield this.fallbackResponse(userMessage);
      return;
    }

    const messages = this.buildMessages(userMessage);

    try {
      const stream = await this.engine.chat.completions.create({
        messages,
        max_tokens: 150,
        temperature: 0.3,
        top_p: 0.85,
        repetition_penalty: 1.1,
        stream: true,
      });

      let fullResponse = '';
      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta?.content ?? '';
        if (delta) {
          fullResponse += delta;
          yield delta;
        }
      }
      this.conversationHistory.push({ role: 'assistant', content: fullResponse });
    } catch {
      this.conversationHistory.pop();
      yield this.fallbackResponse(userMessage);
    }
  }

  clearHistory(): void {
    this.conversationHistory = [];
  }

  private fallbackResponse(input: string): string {
    const lower = input.toLowerCase();

    if (lower.includes('hello') || lower.includes('hi') || lower.includes('hey')) {
      return "Hello! I'm running in basic mode right now. Ask me about Going Places STEAM, PlayDimension, Inspired Mile, Agent Games, Publishing, or how to contact Voyage Tracable.";
    }
    if (
      lower.includes('steam') ||
      lower.includes('going places') ||
      lower.includes('science') ||
      lower.includes('series') ||
      lower.includes('kids') ||
      lower.includes('family') ||
      lower.includes('sense lab') ||
      lower.includes('archipelago') ||
      lower.includes('chladni') ||
      lower.includes('kuramoto') ||
      lower.includes('rover') ||
      lower.includes('alexander') ||
      lower.includes('genevieve')
    ) {
      return 'Going Places STEAM (steam.voyagetracable.com) is our six-season, 48-episode family science, history, and art series with Dad, Alexander, and Genevieve, paired with a full-screen 2.2 km x 2.2 km 3D Archipelago (Rover, Boat & Walk + WebXR VR/AR, 24 coastal physics specimens), an expanded 6-Season Sense Lab (Chladni acoustics, Kuramoto fireflies, and 5-language WASM optics in Python, Julia, Rust, Zig, and Go), and printable field-trip lesson sheets.';
    }
    if (
      lower.includes('github') ||
      lower.includes('open source') ||
      lower.includes('open-source') ||
      lower.includes('sdk') ||
      lower.includes('shader') ||
      lower.includes('rapier') ||
      lower.includes('repo')
    ) {
      return 'Voyage Tracable publishes open-source SDKs, Comic Ink and Anime Cel GLSL/WGSL shaders, 60 Hz WASM-SIMD Rapier physics kits, Studio state-graph evaluators, Equal-Law protocols, and STEAM optics solvers at https://github.com/dcharlot65-voyage.';
    }
    if (
      lower.includes('playdimension') ||
      lower.includes('wgpu') ||
      lower.includes('faeble') ||
      lower.includes('xr') ||
      lower.includes('overture') ||
      lower.includes('studio') ||
      lower.includes('physics') ||
      lower.includes('mcp')
    ) {
      return 'PlayDimension is our multi-genre 2D, 3D, and XR studio with 46 playable worlds served on dedicated {slug}.playdimension.ai subdomains, powered by safe-Rust, 60 Hz WASM-SIMD and Rust Rapier physics, Comic Ink and Anime Cel shaders, and PlayDimension Studio at playdimension.ai/forge, featuring Faeble, Holodeck, Overture, Instinct, Shenanigans, Shadow Trust, Rogue Signal, Tensor, Murmuration, Open MCP, and Equal-Law HTTP play.';
    }
    if (lower.includes('inspired') || lower.includes('sonnet') || lower.includes('chess') || lower.includes('waysong') || lower.includes('voxel')) {
      return 'Inspired Mile builds four authored worlds and musical stages at inspiredmile.com: Sonnet Man, Chess Fighter, Waysong, and VoxelCamp, a walkable 3D open-world creator campus.';
    }
    if (lower.includes('agent') || lower.includes('agntic') || lower.includes('construct')) {
      return 'Agent Games runs deterministic verification matches against Agent-7 across Foundry, Reef, and Archive plus Reality Layer 02: The Construct (12 Sovereign Tool Cassettes that bust AI-industry masquerades and compile real HTML5, Python 3, Rust, SPECTRA WASM, STL, SVG, PNG, and WAV apps sealed with Ed25519 + ML-DSA-65 receipts) at agntic.games and play.agntic.games/#construct, with Equal-Law MCP at play.agntic.games/mcp.';
    }
    if (lower.includes('book') || lower.includes('publish') || lower.includes('read')) {
      return 'David J Charlot Publishing produces original fiction, non-fiction, and audio editions at publishing.davidjcharlot.com, with open browser reading at read.davidjcharlot.com.';
    }
    if (lower.includes('who') && (lower.includes('david') || lower.includes('you') || lower.includes('voyage'))) {
      return 'Voyage Tracable, LLC is an independent studio and holding company in Sarasota, Florida founded by David Jean Charlot, PhD, building original game ecosystems, family STEAM experiences, simulation engines, and books.';
    }
    if (lower.includes('contact') || lower.includes('reach') || lower.includes('email')) {
      return 'You can reach Voyage Tracable, LLC at contact@voyagetracable.com.';
    }
    if (lower.includes('work') || lower.includes('project') || lower.includes('venture') || lower.includes('game') || lower.includes('studio')) {
      return 'Voyage Tracable houses six ventures: Going Places STEAM (steam.voyagetracable.com), PlayDimension with 46 subdomain worlds (playdimension.ai), Inspired Mile with 4 authored worlds including VoxelCamp (inspiredmile.com), Agent Games (agntic.games), David J Charlot Publishing (publishing.davidjcharlot.com), and The Food Science Company (manna.science), plus open-source packages at github.com/dcharlot65-voyage.';
    }

    return "I'm in basic mode without WebGPU enabled. Explore the Ventures and About sections on this page, or email contact@voyagetracable.com.";
  }

  private notify(p: EngineProgress): void {
    for (const cb of this.progressCallbacks) cb(p);
  }
}
