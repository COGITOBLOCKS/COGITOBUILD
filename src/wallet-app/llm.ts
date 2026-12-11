// AI providers for the wallet's chat. The person brings their own API key; the wallet calls the
// provider straight from their device (the key is never sent to a Cogita node), and the key is
// stored only inside the password vault (vault.ts).
//
// Three wire formats cover most providers:
//   anthropic  Messages API
//   openai     Chat Completions (OpenAI, OpenRouter, Groq, DeepSeek, Mistral, xAI, Ollama, any compatible server)
//   gemini     Google Generative Language API

export type Wire = 'anthropic' | 'openai' | 'gemini';

export interface ProviderPreset { id: string; label: string; wire: Wire; baseUrl: string; needsKey: boolean; keyHint: string; note?: string }

export const PROVIDERS: ProviderPreset[] = [
  { id: 'openai', label: 'OpenAI', wire: 'openai', baseUrl: 'https://api.openai.com/v1', needsKey: true, keyHint: 'sk-…' },
  { id: 'anthropic', label: 'Anthropic', wire: 'anthropic', baseUrl: 'https://api.anthropic.com', needsKey: true, keyHint: 'sk-ant-…' },
  { id: 'gemini', label: 'Google Gemini', wire: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', needsKey: true, keyHint: 'AIza…', note: 'Has a free tier.' },
  { id: 'openrouter', label: 'OpenRouter (many models, some free)', wire: 'openai', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true, keyHint: 'sk-or-…', note: 'Offers free models.' },
  { id: 'groq', label: 'Groq', wire: 'openai', baseUrl: 'https://api.groq.com/openai/v1', needsKey: true, keyHint: 'gsk_…', note: 'Has a free tier.' },
  { id: 'deepseek', label: 'DeepSeek', wire: 'openai', baseUrl: 'https://api.deepseek.com/v1', needsKey: true, keyHint: 'sk-…' },
  { id: 'mistral', label: 'Mistral', wire: 'openai', baseUrl: 'https://api.mistral.ai/v1', needsKey: true, keyHint: '' },
  { id: 'xai', label: 'xAI', wire: 'openai', baseUrl: 'https://api.x.ai/v1', needsKey: true, keyHint: 'xai-…' },
  { id: 'ollama', label: 'Ollama on this computer', wire: 'openai', baseUrl: 'http://localhost:11434/v1', needsKey: false, keyHint: '', note: 'Start Ollama with OLLAMA_ORIGINS set to allow this wallet.' },
  { id: 'custom', label: 'Other (OpenAI-compatible)', wire: 'openai', baseUrl: '', needsKey: false, keyHint: '' },
];

export interface LlmSettings { provider: string; baseUrl: string; apiKey: string; model: string }

export interface ToolSpec { name: string; description: string; parameters: { type: 'object'; properties: Record<string, unknown>; required: string[] } }
export interface ToolCall { id: string; name: string; args: Record<string, unknown> }

/** The chat transcript in a neutral form, translated for each provider. */
export type Msg =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; calls: ToolCall[] }
  | { role: 'tool'; results: { id: string; name: string; content: string }[] };

export interface LlmReply { text: string; calls: ToolCall[] }

export function preset(id: string): ProviderPreset {
  return PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[PROVIDERS.length - 1];
}

/** The API key may only ever go to https (or to this device for local models). */
export function baseUrlProblem(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'enter the full address of the AI service, starting with https://';
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return 'the AI service address must start with https:// (http:// only for localhost)';
  if (u.username || u.password) return 'the address must not contain a user name or password';
  return null;
}

const trimSlash = (s: string) => s.replace(/\/+$/, '');

function parseArgs(s: unknown): Record<string, unknown> {
  if (s && typeof s === 'object') return s as Record<string, unknown>;
  try {
    const v = JSON.parse(String(s || '{}'));
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export class LlmClient {
  readonly wire: Wire;
  readonly base: string;
  constructor(readonly settings: LlmSettings, private readonly fetchImpl: typeof fetch = (...a) => fetch(...a)) {
    const p = preset(settings.provider);
    this.wire = p.wire;
    this.base = trimSlash(settings.baseUrl || p.baseUrl);
    const problem = baseUrlProblem(this.base);
    if (problem) throw new Error(problem);
    if (p.needsKey && !settings.apiKey) throw new Error(`add your ${p.label} API key in Settings`);
    if (!settings.model) throw new Error('pick a model in Settings');
  }

  private headers(): Record<string, string> {
    const k = this.settings.apiKey;
    if (this.wire === 'anthropic') return { 'content-type': 'application/json', 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
    if (this.wire === 'gemini') return { 'content-type': 'application/json', 'x-goog-api-key': k };
    return { 'content-type': 'application/json', ...(k ? { authorization: `Bearer ${k}` } : {}) };
  }

  private async post(url: string, body: unknown, ms = 120_000): Promise<any> {
    let res: Response;
    try {
      res = await this.fetchImpl(url, { method: 'POST', headers: this.headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
    } catch (e) {
      throw new Error(`could not reach the AI service (${(e as Error).message}). If it blocks browser apps, try OpenRouter or the browser extension`);
    }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`the AI service said: ${j?.error?.message ?? j?.error ?? j?.message ?? res.status}`);
    return j;
  }

  /** Model ids the key can use, for the Settings picker. */
  async listModels(): Promise<string[]> {
    const url = this.wire === 'anthropic' ? `${this.base}/v1/models?limit=100` : this.wire === 'gemini' ? `${this.base}/models?pageSize=200` : `${this.base}/models`;
    const res = await this.fetchImpl(url, { headers: this.headers(), signal: AbortSignal.timeout(20_000) });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`the AI service said: ${j?.error?.message ?? res.status}`);
    if (this.wire === 'gemini') return (j.models ?? []).filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent')).map((m: any) => String(m.name).replace(/^models\//, ''));
    return (j.data ?? j.models ?? []).map((m: any) => String(m.id ?? m.name)).filter(Boolean);
  }

  /** One model turn: text and/or tool calls. */
  async chat(system: string, messages: Msg[], tools: ToolSpec[] = [], maxTokens = 1500): Promise<LlmReply> {
    if (this.wire === 'anthropic') return this.anthropic(system, messages, tools, maxTokens);
    if (this.wire === 'gemini') return this.gemini(system, messages, tools, maxTokens);
    return this.openai(system, messages, tools, maxTokens);
  }

  private async anthropic(system: string, messages: Msg[], tools: ToolSpec[], maxTokens: number): Promise<LlmReply> {
    const out: { role: 'user' | 'assistant'; content: any[] }[] = [];
    const push = (role: 'user' | 'assistant', blocks: any[]) => {
      const last = out[out.length - 1];
      if (last && last.role === role) {
        // tool_result blocks must come first in a user turn
        last.content = role === 'user' ? [...last.content.filter((b) => b.type === 'tool_result'), ...blocks.filter((b) => b.type === 'tool_result'), ...last.content.filter((b) => b.type !== 'tool_result'), ...blocks.filter((b) => b.type !== 'tool_result')] : [...last.content, ...blocks];
      } else out.push({ role, content: blocks });
    };
    for (const m of messages) {
      if (m.role === 'user') push('user', [{ type: 'text', text: m.text }]);
      else if (m.role === 'assistant') push('assistant', [...(m.text ? [{ type: 'text', text: m.text }] : []), ...m.calls.map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: c.args }))]);
      else push('user', m.results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.content })));
    }
    const j = await this.post(`${this.base}/v1/messages`, {
      model: this.settings.model, max_tokens: maxTokens, system, messages: out,
      ...(tools.length ? { tools: tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) } : {}),
    });
    const blocks: any[] = j.content ?? [];
    return {
      text: blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(),
      calls: blocks.filter((b) => b.type === 'tool_use').map((b) => ({ id: String(b.id), name: String(b.name), args: parseArgs(b.input) })),
    };
  }

  private async openai(system: string, messages: Msg[], tools: ToolSpec[], maxTokens: number): Promise<LlmReply> {
    const out: any[] = [{ role: 'system', content: system }];
    for (const m of messages) {
      if (m.role === 'user') out.push({ role: 'user', content: m.text });
      else if (m.role === 'assistant') out.push({ role: 'assistant', content: m.text || null, ...(m.calls.length ? { tool_calls: m.calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) });
      else for (const r of m.results) out.push({ role: 'tool', tool_call_id: r.id, content: r.content });
    }
    const j = await this.post(`${this.base}/chat/completions`, {
      model: this.settings.model, messages: out, max_tokens: maxTokens,
      ...(tools.length ? { tools: tools.map((t) => ({ type: 'function', function: t })) } : {}),
    });
    const msg = j.choices?.[0]?.message ?? {};
    return {
      text: typeof msg.content === 'string' ? msg.content.trim() : Array.isArray(msg.content) ? msg.content.map((p: any) => p.text ?? '').join('').trim() : '',
      calls: (msg.tool_calls ?? []).map((c: any, i: number) => ({ id: String(c.id ?? `call_${i}`), name: String(c.function?.name), args: parseArgs(c.function?.arguments) })),
    };
  }

  private async gemini(system: string, messages: Msg[], tools: ToolSpec[], maxTokens: number): Promise<LlmReply> {
    const contents: { role: 'user' | 'model'; parts: any[] }[] = [];
    const push = (role: 'user' | 'model', parts: any[]) => {
      const last = contents[contents.length - 1];
      if (last && last.role === role) last.parts.push(...parts);
      else contents.push({ role, parts });
    };
    for (const m of messages) {
      if (m.role === 'user') push('user', [{ text: m.text }]);
      else if (m.role === 'assistant') push('model', [...(m.text ? [{ text: m.text }] : []), ...m.calls.map((c) => ({ functionCall: { name: c.name, args: c.args } }))]);
      else push('user', m.results.map((r) => ({ functionResponse: { name: r.name, response: { content: r.content } } })));
    }
    const j = await this.post(`${this.base}/models/${encodeURIComponent(this.settings.model)}:generateContent`, {
      systemInstruction: { parts: [{ text: system }] }, contents, generationConfig: { maxOutputTokens: maxTokens },
      ...(tools.length ? { tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, ...(Object.keys(t.parameters.properties).length ? { parameters: t.parameters } : {}) })) }] } : {}),
    });
    const parts: any[] = j.candidates?.[0]?.content?.parts ?? [];
    return {
      text: parts.filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('').trim(),
      calls: parts.filter((p) => p.functionCall).map((p, i) => ({ id: `gem_${Date.now()}_${i}`, name: String(p.functionCall.name), args: parseArgs(p.functionCall.args) })),
    };
  }
}
