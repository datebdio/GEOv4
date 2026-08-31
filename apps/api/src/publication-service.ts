import type { PublicationPlatform, PublicationRecord, PublisherAccountRecord, Repositories } from './repositories.js';
import { renderChannelContent } from './publishing.js';

export interface PublishDispatchResult { status: 'drafted' | 'published'; canonicalUrl?: string; remoteId?: string; evidence?: string }
export interface PublisherSessionResult { status: 'ready' | 'authentication_required' | 'unknown'; currentUrl?: string; profileExists?: boolean; checkedAt?: string }
export interface PublisherConnector {
  dispatch(input: { platform: PublicationPlatform; account: string; idempotencyKey: string; title: string; markdown: string; html: string }): Promise<PublishDispatchResult>;
  sessionStatus(input: { platform: PublicationPlatform; account: string }): Promise<PublisherSessionResult>;
}

export class HttpPublisherConnector implements PublisherConnector {
  constructor(private readonly config: { endpoint: string; token: string; timeoutMs?: number }) {}
  private async post<T>(path: string, body: unknown, headers: Record<string, string> = {}, timeoutMs?: number): Promise<T> {
    const response = await fetch(`${this.config.endpoint.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.config.token}`, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs ?? this.config.timeoutMs ?? 120_000),
    });
    if (!response.ok) throw new Error(`publisher_http_${response.status}`);
    return response.json() as Promise<T>;
  }
  async dispatch(input: Parameters<PublisherConnector['dispatch']>[0]): Promise<PublishDispatchResult> {
    const payload = await this.post<PublishDispatchResult>('/v1/publish', input, { 'idempotency-key': input.idempotencyKey });
    if (!['drafted', 'published'].includes(payload.status)) throw new Error('publisher_invalid_response');
    return payload;
  }
  async sessionStatus(input: Parameters<PublisherConnector['sessionStatus']>[0]): Promise<PublisherSessionResult> {
    const payload = await this.post<PublisherSessionResult>('/v1/sessions/status', input, {}, Math.min(this.config.timeoutMs ?? 120_000, 90_000));
    if (!['ready', 'authentication_required', 'unknown'].includes(payload.status)) throw new Error('publisher_invalid_session_response');
    return payload;
  }
}

export class PublicationService {
  constructor(private readonly repositories: Repositories, private readonly connector: PublisherConnector) {}

  async checkAccount(id: string): Promise<PublisherAccountRecord> {
    const account = await this.repositories.publisherAccounts.get(id);
    if (!account) throw new Error('publisher_account_not_found');
    if (!account.active) throw new Error('publisher_account_archived');
    try {
      const result = await this.connector.sessionStatus({ platform: account.platform, account: account.account });
      return (await this.repositories.publisherAccounts.setSessionStatus(id, { status: result.status, checkedAt: result.checkedAt ? new Date(result.checkedAt) : new Date(), lastError: null }))!;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'publisher_session_check_failed';
      await this.repositories.publisherAccounts.setSessionStatus(id, { status: 'error', lastError: message });
      throw error;
    }
  }

  async dispatch(id: string): Promise<PublicationRecord> {
    const publication = await this.repositories.publications.get(id); if (!publication) throw new Error('publication_not_found');
    const content = await this.repositories.contents.get(publication.contentId); if (!content || content.status !== 'approved') throw new Error('content_not_approved');
    const version = content.versions.find((item) => item.id === publication.versionId); if (!version) throw new Error('version_not_found');
    const publisherAccount = (await this.repositories.publisherAccounts.list()).find((item) => item.active && item.platform === publication.platform && item.account === publication.account);
    if (!publisherAccount) throw new Error('publisher_account_not_registered');
    const session = await this.connector.sessionStatus({ platform: publication.platform, account: publication.account });
    await this.repositories.publisherAccounts.setSessionStatus(publisherAccount.id, { status: session.status, checkedAt: session.checkedAt ? new Date(session.checkedAt) : new Date(), lastError: null });
    if (session.status !== 'ready') throw new Error('publisher_authentication_required');
    const rendered = renderChannelContent({ platform: publication.platform, title: content.title, bodyMarkdown: version.bodyMarkdown });
    try {
      const result = await this.connector.dispatch({ platform: publication.platform, account: publication.account, idempotencyKey: publication.idempotencyKey, title: rendered.title, markdown: rendered.markdown, html: rendered.html });
      return (await this.repositories.publications.setResult(id, { status: result.status, canonicalUrl: result.canonicalUrl ?? null, notes: result.evidence ?? null }))!;
    } catch (error) {
      await this.repositories.publications.setResult(id, { status: 'failed', notes: error instanceof Error ? error.message : 'publisher_failed' });
      throw error;
    }
  }
}
