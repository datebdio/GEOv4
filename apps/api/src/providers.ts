import type { ProviderAnswer } from '@geov4/domain';

export interface ProviderRequest {
  prompt: string;
  model?: string;
}

export interface ProviderPricing {
  inputCostMicrosPerMillion: number;
  outputCostMicrosPerMillion: number;
}

export interface AiProvider {
  id: string;
  pricing?: ProviderPricing;
  execute(request: ProviderRequest): Promise<ProviderAnswer>;
  listModels?(): Promise<string[]>;
}

async function jsonResponse<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`provider_http_${response.status}`);
  return response.json() as Promise<T>;
}

export class MockProvider implements AiProvider {
  readonly id = 'mock';
  readonly pricing = { inputCostMicrosPerMillion: 0, outputCostMicrosPerMillion: 0 };
  async execute(request: ProviderRequest): Promise<ProviderAnswer> {
    return {
      provider: this.id,
      model: request.model ?? 'deterministic-fixture-v1',
      rawText: `模拟回答：${request.prompt}`,
      citations: [],
      latencyMs: 0,
      isMock: true,
    };
  }
}

export interface OpenAiCompatibleConfig {
  id: string;
  baseUrl: string;
  apiKey: string;
  defaultModel: string;
  timeoutMs?: number;
  pricing?: ProviderPricing;
}

export class OpenAiCompatibleProvider implements AiProvider {
  readonly id: string;
  readonly pricing?: ProviderPricing;
  constructor(private readonly config: OpenAiCompatibleConfig) { this.id = config.id; this.pricing = config.pricing; }

  async execute(request: ProviderRequest): Promise<ProviderAnswer> {
    const startedAt = Date.now();
    const payload = await jsonResponse<{ model?: string; citations?: Array<string | { url?: string }>; choices?: Array<{ message?: { content?: string }; citations?: Array<string | { url?: string }> }>; usage?: { prompt_tokens?: number; completion_tokens?: number } }>(await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.config.apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: request.model ?? this.config.defaultModel, messages: [{ role: 'user', content: request.prompt }], temperature: 0 }),
      signal: AbortSignal.timeout(this.config.timeoutMs ?? 60_000),
    }));
    const choice = payload.choices?.[0];
    const rawText = choice?.message?.content?.trim();
    if (!rawText) throw new Error('provider_empty_response');
    return {
      provider: this.id,
      model: payload.model ?? request.model ?? this.config.defaultModel,
      rawText,
      citations: [...(payload.citations ?? []), ...(choice?.citations ?? [])].flatMap((item) => typeof item === 'string' ? [item] : item.url ? [item.url] : []),
      latencyMs: Date.now() - startedAt,
      inputTokens: payload.usage?.prompt_tokens,
      outputTokens: payload.usage?.completion_tokens,
      isMock: false,
    };
  }

  async listModels(): Promise<string[]> {
    const payload = await jsonResponse<{ data?: Array<{ id?: string }> }>(await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/models`, {
      headers: { authorization: `Bearer ${this.config.apiKey}` },
      signal: AbortSignal.timeout(this.config.timeoutMs ?? 30_000),
    }));
    return [...new Set((payload.data ?? []).flatMap((item) => item.id ? [item.id] : []))].sort();
  }
}

export class AnthropicProvider implements AiProvider {
  readonly id: string;
  readonly pricing?: ProviderPricing;
  constructor(private readonly config: { id?: string; apiKey: string; defaultModel: string; baseUrl?: string; timeoutMs?: number; pricing?: ProviderPricing }) { this.id = config.id ?? 'anthropic'; this.pricing = config.pricing; }
  async execute(request: ProviderRequest): Promise<ProviderAnswer> {
    const startedAt = Date.now();
    const payload = await jsonResponse<{ model?: string; content?: Array<{ type?: string; text?: string; source?: { url?: string } }>; usage?: { input_tokens?: number; output_tokens?: number } }>(await fetch(`${this.config.baseUrl ?? 'https://api.anthropic.com'}/v1/messages`, { method: 'POST', headers: { 'x-api-key': this.config.apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify({ model: request.model ?? this.config.defaultModel, max_tokens: 4096, temperature: 0, messages: [{ role: 'user', content: request.prompt }] }), signal: AbortSignal.timeout(this.config.timeoutMs ?? 60_000) }));
    const rawText = payload.content?.filter((item) => item.type === 'text').map((item) => item.text ?? '').join('\n').trim(); if (!rawText) throw new Error('provider_empty_response');
    return { provider: this.id, model: payload.model ?? request.model ?? this.config.defaultModel, rawText, citations: payload.content?.flatMap((item) => item.source?.url ? [item.source.url] : []) ?? [], latencyMs: Date.now() - startedAt, inputTokens: payload.usage?.input_tokens, outputTokens: payload.usage?.output_tokens, isMock: false };
  }
  async listModels(): Promise<string[]> {
    const payload = await jsonResponse<{ data?: Array<{ id?: string }> }>(await fetch(`${this.config.baseUrl ?? 'https://api.anthropic.com'}/v1/models`, { headers: { 'x-api-key': this.config.apiKey, 'anthropic-version': '2023-06-01' }, signal: AbortSignal.timeout(this.config.timeoutMs ?? 30_000) }));
    return [...new Set((payload.data ?? []).flatMap((item) => item.id ? [item.id] : []))].sort();
  }
}

export class GeminiProvider implements AiProvider {
  readonly id: string;
  readonly pricing?: ProviderPricing;
  constructor(private readonly config: { id?: string; apiKey: string; defaultModel: string; baseUrl?: string; timeoutMs?: number; pricing?: ProviderPricing }) { this.id = config.id ?? 'gemini'; this.pricing = config.pricing; }
  async execute(request: ProviderRequest): Promise<ProviderAnswer> {
    const startedAt = Date.now(); const model = request.model ?? this.config.defaultModel;
    const payload = await jsonResponse<{ candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string } }> } }>; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }>(await fetch(`${this.config.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta'}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(this.config.apiKey)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: request.prompt }] }], generationConfig: { temperature: 0 } }), signal: AbortSignal.timeout(this.config.timeoutMs ?? 60_000) }));
    const candidate = payload.candidates?.[0]; const rawText = candidate?.content?.parts?.map((part) => part.text ?? '').join('\n').trim(); if (!rawText) throw new Error('provider_empty_response');
    return { provider: this.id, model, rawText, citations: candidate?.groundingMetadata?.groundingChunks?.flatMap((chunk) => chunk.web?.uri ? [chunk.web.uri] : []) ?? [], latencyMs: Date.now() - startedAt, inputTokens: payload.usageMetadata?.promptTokenCount, outputTokens: payload.usageMetadata?.candidatesTokenCount, isMock: false };
  }
  async listModels(): Promise<string[]> {
    const payload = await jsonResponse<{ models?: Array<{ name?: string }> }>(await fetch(`${this.config.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta'}/models?key=${encodeURIComponent(this.config.apiKey)}`, { signal: AbortSignal.timeout(this.config.timeoutMs ?? 30_000) }));
    return [...new Set((payload.models ?? []).flatMap((item) => item.name ? [item.name.replace(/^models\//, '')] : []))].sort();
  }
}

export class ProviderRegistry {
  private readonly providers = new Map<string, AiProvider>();
  constructor(providers: AiProvider[], private readonly resolver?: (id: string) => Promise<AiProvider>) { for (const provider of providers) this.providers.set(provider.id, provider); }
  async get(id: string): Promise<AiProvider> {
    const provider = this.providers.get(id);
    if (provider) return provider;
    if (this.resolver) return this.resolver(id);
    throw new Error('provider_not_configured');
  }
}
