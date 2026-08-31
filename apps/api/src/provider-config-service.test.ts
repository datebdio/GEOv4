import { describe, expect, it } from 'vitest';
import { createMemoryRepositories } from './repositories.js';
import { CredentialCipher, ProviderConfigService } from './provider-config-service.js';

describe('provider credential security', () => {
  it('encrypts credentials with authenticated encryption and never exposes them in public records', async () => {
    const repositories = createMemoryRepositories();
    const cipher = CredentialCipher.fromString('ab'.repeat(32));
    const service = new ProviderConfigService(repositories, cipher);
    const created = await service.create({ name: '测试 Provider', kind: 'openai-compatible', baseUrl: 'https://api.example/v1', defaultModel: 'test-model', apiKey: 'secret-value' });
    expect(created).toMatchObject({ hasApiKey: true });
    expect(created).not.toHaveProperty('encryptedApiKey');
    const stored = await repositories.providerConfigs.getStored(created.id);
    expect(stored?.encryptedApiKey).toMatch(/^v1:/);
    expect(stored?.encryptedApiKey).not.toContain('secret-value');
    expect(cipher.decrypt(stored!.encryptedApiKey)).toBe('secret-value');
  });

  it('rejects tampered ciphertext', () => {
    const cipher = CredentialCipher.fromString('cd'.repeat(32));
    const payload = cipher.encrypt('secret');
    const tampered = `${payload.slice(0, -1)}${payload.endsWith('A') ? 'B' : 'A'}`;
    expect(() => cipher.decrypt(tampered)).toThrow('provider_credential_decryption_failed');
  });
});
