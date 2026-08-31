# Provider and Task Engine PRD

## Goal

Run reliable, cost-controlled detections across multiple providers.

## Scope

- OpenAI-compatible and dedicated provider adapters.
- Encrypted credentials, connection tests and model discovery.
- Mock mode clearly separated from production results.
- Queue, retry, timeout, rate limit, cancellation and cost tracking.
- Scheduled and manual detection tasks.

## Acceptance

A failed provider call exposes its reason and retry history. A successful call
stores its raw answer, model, latency, token usage and estimated cost.


## Implemented baseline

- Provider configuration CRUD for OpenAI-compatible, Anthropic and Gemini protocols.
- AES-256-GCM API-key encryption with a deployment-owned 32-byte credential key.
- Public Provider records expose only `hasApiKey`; plaintext and ciphertext are never returned by normal APIs.
- Connection testing and model discovery without sending a billable chat prompt.
- Persisted input/output token usage and estimated cost in integer USD micros.
- Dynamic detection/content-generation routing through active persisted Provider configurations.

Still required for the full task-engine acceptance: queue retries, cancellation, rate limiting and scheduled worker execution.
