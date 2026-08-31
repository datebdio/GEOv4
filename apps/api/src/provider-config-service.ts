import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Repositories, ProviderConfigKind, ProviderConfigRecord, ProviderConfigStoredRecord } from './repositories.js';
import { AnthropicProvider, GeminiProvider, OpenAiCompatibleProvider, type AiProvider } from './providers.js';

export class CredentialCipher {
  constructor(private readonly key: Buffer) {
    if (key.length !== 32) throw new Error('provider_credential_key_must_be_32_bytes');
  }

  static fromString(value: string): CredentialCipher {
    const trimmed = value.trim();
    const key = /^[a-f0-9]{64}$/i.test(trimmed) ? Buffer.from(trimmed, 'hex') : Buffer.from(trimmed, 'base64');
    return new CredentialCipher(key);
  }

  encrypt(secret: string): string {
    if (!secret) throw new Error('provider_api_key_required');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return `v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
  }

  decrypt(payload: string): string {
    const [version, ivValue, tagValue, encryptedValue] = payload.split(':');
    if (version !== 'v1' || !ivValue || !tagValue || !encryptedValue) throw new Error('provider_credential_invalid');
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(ivValue, 'base64url'));
      decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(encryptedValue, 'base64url')), decipher.final()]).toString('utf8');
    } catch {
      throw new Error('provider_credential_decryption_failed');
    }
  }
}

export interface ProviderConfigInput {
  name: string;
  kind: ProviderConfigKind;
  baseUrl?: string | null;
  defaultModel: string;
  apiKey: string;
  inputCostMicrosPerMillion?: number;
  outputCostMicrosPerMillion?: number;
}

export class ProviderConfigService {
  constructor(private readonly repositories: Repositories, private readonly cipher: CredentialCipher) {}

  list(): Promise<ProviderConfigRecord[]> { return this.repositories.providerConfigs.list(); }
  get(id: string): Promise<ProviderConfigRecord | null> { return this.repositories.providerConfigs.get(id); }

  async create(input: ProviderConfigInput): Promise<ProviderConfigRecord> {
    return this.repositories.providerConfigs.create({
      name: input.name,
      kind: input.kind,
      baseUrl: input.baseUrl ?? null,
      defaultModel: input.defaultModel,
      encryptedApiKey: this.cipher.encrypt(input.apiKey),
      inputCostMicrosPerMillion: input.inputCostMicrosPerMillion ?? 0,
      outputCostMicrosPerMillion: input.outputCostMicrosPerMillion ?? 0,
    });
  }

  async update(id: string, input: Partial<ProviderConfigInput> & { active?: boolean }): Promise<ProviderConfigRecord | null> {
    const update: Parameters<Repositories['providerConfigs']['update']>[1] = { ...input };
    delete (update as { apiKey?: string }).apiKey;
    if (input.apiKey !== undefined) update.encryptedApiKey = this.cipher.encrypt(input.apiKey);
    return this.repositories.providerConfigs.update(id, update);
  }

  archive(id: string): Promise<boolean> { return this.repositories.providerConfigs.archive(id); }

  async resolve(id: string): Promise<AiProvider> {
    const config = await this.repositories.providerConfigs.getStored(id);
    if (!config) throw new Error('provider_not_configured');
    if (!config.active) throw new Error('provider_inactive');
    return this.instantiate(config);
  }

  async discoverModels(id: string): Promise<string[]> {
    const provider = await this.resolve(id);
    if (!provider.listModels) throw new Error('provider_model_discovery_unsupported');
    return provider.listModels();
  }

  async test(id: string): Promise<{ status: 'ok'; models: string[] }> {
    try {
      const models = await this.discoverModels(id);
      await this.repositories.providerConfigs.setTestResult(id, { status: 'ok', error: null });
      return { status: 'ok', models };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'provider_connection_failed';
      await this.repositories.providerConfigs.setTestResult(id, { status: 'error', error: message });
      throw error;
    }
  }

  private instantiate(config: ProviderConfigStoredRecord): AiProvider {
    const apiKey = this.cipher.decrypt(config.encryptedApiKey);
    const pricing = { inputCostMicrosPerMillion: config.inputCostMicrosPerMillion, outputCostMicrosPerMillion: config.outputCostMicrosPerMillion };
    if (config.kind === 'anthropic') return new AnthropicProvider({ id: config.id, apiKey, defaultModel: config.defaultModel, baseUrl: config.baseUrl ?? undefined, pricing });
    if (config.kind === 'gemini') return new GeminiProvider({ id: config.id, apiKey, defaultModel: config.defaultModel, baseUrl: config.baseUrl ?? undefined, pricing });
    return new OpenAiCompatibleProvider({ id: config.id, apiKey, defaultModel: config.defaultModel, baseUrl: config.baseUrl ?? 'https://api.openai.com/v1', pricing });
  }
}
