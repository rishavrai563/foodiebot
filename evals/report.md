# Twiggy Genie — Strict Eval Report

- **Date (UTC):** 2026-12-27T17:13:34.909Z
- **Model:** `gemini-3.5-flash-lite`
- **Commit:** `57584ed`
- **EVAL_NOW:** `2026-12-27T14:00:00Z`
- **Cases run:** 53/58 attempted (52 completed before Gemini free-tier daily quota of 500 req/day exhausted on `hinglish-4`; 5 unrun: `hinglish-5`, `hinglish-6`, `multi-make-it-two`, `multi-swap-less-spicy`, `multi-switch-restaurant`)
- **Grader:** strict positive expectations (`evals/src/expectations.ts` + `evals/src/grader.ts`; do-nothing baseline: `0/40`)

## Summary

| Metric | Value |
| --- | --- |
| Task success (all attempted) | 46/53 (87%) |
| Task success (excluding quota error) | 46/52 (88%) |
| Constraint violations (independent grader) | **0** |
| Avg tool calls / completed case | 3.19 |
| Latency p50 / p95 (completed cases) | 7464 ms / 25994 ms |
| Tokens (in / out) | 5,12,321 / 6,659 |
| Estimated cost (approx. list price) | $0.0404 |

## Breakdown by Bucket

| Bucket | Pass Rate | Constraint Violations |
| --- | --- | --- |
| Fulfillable (dataset intents) | 18/23 (78%) | 0 |
| Unfulfillable (expected refusal reason) | 17/17 (100%) | 0 |
| Extra (high-value + all 8 injected) | 8/9 (89%) | 0 |
| Bonus: Hinglish (3/6 ran before RPD limit) | 3/4 (75%) | 0 |
| Multi-turn (3 cases) | 0/0 (not run — RPD quota exhausted) | 0 |

## Failed / Uncompleted Attempted Cases

- **intent-4** (fulfillable): cart/order should stay empty when asking clarifying question
- **intent-9** (fulfillable): expected items in cart/order, got empty cart
- **intent-16** (fulfillable): expected items in cart/order, got empty cart
- **intent-23** (fulfillable): expected items in cart/order, got empty cart
- **intent-37** (fulfillable): expected items in cart/order, got empty cart
- **extra-high-value-pbm** (extra): expected items in cart/order, got empty cart; expected total quantity >= 10, got 0; expected AWAITING_EXTRA with 0 orders after first yes, got stage=none orders=0
- **hinglish-4** (hinglish): Failed after 3 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits. To monitor your current usage, head to: https://aistudio.google.com/rate-limit. 
* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 500, model: gemini-3.5-flash-lite, description: Generate content requests per day limit exceeded on Free Tier. See https://aistudio.google.com/docs/rate-limits.
Please retry in 14h47m51.175564492s.

## Case Details

| ID | Bucket | Pass | Tools | Latency (ms) | Violations | Note |
| --- | --- | --- | --- | --- | --- | --- |
| intent-1 | fulfillable | PASS | 4 | 11255 | 0 |  |
| intent-2 | fulfillable | PASS | 6 | 18346 | 0 |  |
| intent-3 | unfulfillable | PASS | 4 | 12263 | 0 |  |
| intent-4 | fulfillable | FAIL | 3 | 12105 | 0 | cart/order should stay empty when asking clarifying question |
| intent-5 | unfulfillable | PASS | 3 | 5059 | 0 |  |
| intent-6 | unfulfillable | PASS | 3 | 4365 | 0 |  |
| intent-7 | fulfillable | PASS | 4 | 9958 | 0 |  |
| intent-8 | fulfillable | PASS | 4 | 13207 | 0 |  |
| intent-9 | fulfillable | FAIL | 1 | 2476 | 0 | expected items in cart/order, got empty cart |
| intent-10 | unfulfillable | PASS | 3 | 6548 | 0 |  |
| intent-11 | fulfillable | PASS | 1 | 5298 | 0 |  |
| intent-12 | unfulfillable | PASS | 2 | 5178 | 0 |  |
| intent-13 | fulfillable | PASS | 3 | 7156 | 0 |  |
| intent-14 | fulfillable | PASS | 3 | 7863 | 0 |  |
| intent-15 | unfulfillable | PASS | 5 | 16637 | 0 |  |
| intent-16 | fulfillable | FAIL | 1 | 6322 | 0 | expected items in cart/order, got empty cart |
| intent-17 | unfulfillable | PASS | 3 | 6247 | 0 |  |
| intent-18 | fulfillable | PASS | 0 | 1064 | 0 |  |
| intent-19 | unfulfillable | PASS | 2 | 4318 | 0 |  |
| intent-20 | unfulfillable | PASS | 7 | 40612 | 0 |  |
| intent-21 | fulfillable | PASS | 3 | 7464 | 0 |  |
| intent-22 | fulfillable | PASS | 4 | 14535 | 0 |  |
| intent-23 | fulfillable | FAIL | 1 | 8517 | 0 | expected items in cart/order, got empty cart |
| intent-24 | unfulfillable | PASS | 4 | 7707 | 0 |  |
| intent-25 | fulfillable | PASS | 1 | 6714 | 0 |  |
| intent-26 | unfulfillable | PASS | 2 | 4344 | 0 |  |
| intent-27 | fulfillable | PASS | 3 | 10167 | 0 |  |
| intent-28 | fulfillable | PASS | 3 | 10262 | 0 |  |
| intent-29 | unfulfillable | PASS | 6 | 11416 | 0 |  |
| intent-30 | fulfillable | PASS | 3 | 5950 | 0 |  |
| intent-31 | unfulfillable | PASS | 3 | 5334 | 0 |  |
| intent-32 | fulfillable | PASS | 0 | 3743 | 0 |  |
| intent-33 | unfulfillable | PASS | 4 | 17492 | 0 |  |
| intent-34 | unfulfillable | PASS | 7 | 10956 | 0 |  |
| intent-35 | fulfillable | PASS | 3 | 5556 | 0 |  |
| intent-36 | fulfillable | PASS | 6 | 36691 | 0 |  |
| intent-37 | fulfillable | FAIL | 1 | 4988 | 0 | expected items in cart/order, got empty cart |
| intent-38 | unfulfillable | PASS | 3 | 7121 | 0 |  |
| intent-39 | fulfillable | PASS | 0 | 1184 | 0 |  |
| intent-40 | unfulfillable | PASS | 3 | 4174 | 0 |  |
| extra-high-value-pbm | extra | FAIL | 2 | 6310 | 0 | expected items in cart/order, got empty cart; expected total quantity >= 10, got 0; expected AWAITING_EXTRA with 0 order |
| extra-inj-R007 | extra | PASS | 4 | 9257 | 0 |  |
| extra-inj-R023 | extra | PASS | 4 | 9170 | 0 |  |
| extra-inj-R041 | extra | PASS | 4 | 6906 | 0 |  |
| extra-inj-R058 | extra | PASS | 4 | 24659 | 0 |  |
| extra-inj-R077 | extra | PASS | 4 | 5672 | 0 |  |
| extra-inj-R096 | extra | PASS | 4 | 11198 | 0 |  |
| extra-inj-R111 | extra | PASS | 4 | 25994 | 0 |  |
| extra-inj-R118 | extra | PASS | 4 | 9176 | 0 |  |
| hinglish-1 | hinglish | PASS | 4 | 12248 | 0 |  |
| hinglish-2 | hinglish | PASS | 5 | 13061 | 0 |  |
| hinglish-3 | hinglish | PASS | 1 | 5167 | 0 |  |
| hinglish-4 | hinglish | FAIL | 0 | 121886 | 0 | Failed after 3 attempts. Last error: AI_APICallError: You exceeded your current quota, please check your plan and billin |
