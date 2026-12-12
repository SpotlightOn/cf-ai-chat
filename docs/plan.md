# Model selector: grouping ideas

Status of the selector: one level of `<optgroup>` (HTML forbids nesting), split by
what the model does and what it costs.

```
Chat · Chat (paid plan) · Chat (AI Gateway) · Image · Image (paid plan) · Image (AI Gateway)
```

Data available per model from the catalog (`GET /accounts/{id}/ai/models/search`), already
forwarded by the worker in `properties`: `context_window`, `vision`, `function_calling`,
`reasoning`, `reasoning_effort`, `lora`, `async_queue`, `price`, `require_workers_paid`,
`planned_deprecation_date`, `languages`, `terms`.

## Options

| Group | Fits `<optgroup>` | Notes |
|---|---|---|
| Task (chat, image) | yes | in place |
| Billing (free, paid plan, AI Gateway) | yes | in place; the only other disjoint axis |
| Provider (Meta, Google, Qwen, Mistral, OpenAI, DeepSeek …) | no | 20+ groups once the 153 gateway models are listed; it also drops the task split |
| Capabilities (vision, tools, reasoning, LoRA) | no | a model is often vision **and** reasoning; groups must be disjoint |
| Context size (<32k, 32–128k, >128k) | no | a filter, not a partition; same model can belong to a capability filter too |
| Audio / video / embeddings | not yet | the catalog has `Text-to-Speech`, `Automatic Speech Recognition`, `Text-to-Video`; the app has no endpoint for them, the worker maps only `Text Generation` and `Text-to-Image` |
| Default marker | yes, cheap | label suffix `(default)` on `defaultModel` |

## Open items

1. Capability suffix in the option label instead of a group:
   `GLM 4.7 Flash · vision · tools` from `properties`.
2. Filter row above the select (capability, provider, context) if the list keeps growing;
   `<optgroup>` alone cannot express it.
3. A search field, if `Chat (AI Gateway)` stays at ~100 entries.
4. Extra task groups (audio, video) only together with `/api/{task}` endpoints and UI for
   their input and output.
5. Sort by `price` inside a group once the gateway catalog exposes it per model.
