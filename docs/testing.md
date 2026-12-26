# Testing & Quality Assurance Guide

## Automated Test Suite (Vitest)

```bash
npm test
```

### Coverage Matrix

| Area | File | Scenarios Covered |
| --- | --- | --- |
| TMS Client & Resilience | `tests/unit/tms-client.test.ts` | HTTP 500 retry (max 3), HTTP 429 `Retry-After`, timeout `AbortController`, centralized sliding-window rate limiter, pagination deduplication, lost write response reconciliation, duplicate re-attempt prevention (different note), halted retry when reconciliation read fails |
| Conversation Engine & Safety | `tests/unit/conversation-engine.test.ts` | Confirmation gate, IST Sunday rejection, invalid 5-digit & unserviceable pincodes, `STOP` opt-out blocking further messages, human takeover AI pause, brand `allowedActions`, single reminder guarantee, honest TMS failure response, PII masking |
| 300-Case Multilingual Eval | `tests/unit/conversation-engine.test.ts` | Runs all 300 `data/sample_conversations.jsonl` cases across `en`, `hi`, `hinglish`, `ta` |
| Mandatory Eval API Contracts | `tests/integration/eval-api.test.ts` | Exact request/response schemas for `POST /api/eval/conversations` and `POST /api/eval/conversations/{id}/messages`, synchronous TMS write-back, `ENABLE_EVAL_API=false` returning `403` |

## Terminal Evaluation Harness

```bash
npm run eval:run -- --mode deterministic
```

To benchmark Gemini hybrid mode when `GEMINI_API_KEY` is set:

```bash
npm run eval:run -- --mode auto
```

## Pre-Deploy Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```
