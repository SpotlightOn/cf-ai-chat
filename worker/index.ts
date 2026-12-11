export interface Env {
  AI: Ai;
  ASSETS: Fetcher;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  BASIC_AUTH_USER?: string;
  BASIC_AUTH_PASSWORD?: string;
  WORKERS_PAID?: string;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

interface ChatRequest {
  messages: ChatMessage[];
  model?: string;
}

interface ImageGenerateRequest {
  prompt: string;
  model?: string;
  width?: number;
  height?: number;
  num_steps?: number;
}

interface ModelEntry {
  id: string;
  name: string;
  type: "text" | "image";
  description?: string;
  task?: string;
  requiresPaidPlan?: boolean;
  thirdParty?: boolean;
  properties?: Array<{ id: string; value: string }>;
  [key: string]: unknown;
}

const DEFAULT_MODEL = "@cf/zai-org/glm-4.7-flash";

const FALLBACK_MODELS: ModelEntry[] = [
  {
    id: "@cf/zai-org/glm-4.7-flash",
    name: "GLM 4.7 Flash",
    type: "text",
    task: "Text Generation",
    description: "Fast and efficient multilingual text generation model with a 131,072 token context window.",
  },
  {
    id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    name: "Llama 3.3 70B Instruct FP8 Fast",
    type: "text",
    task: "Text Generation",
    description: "Llama 3.3 70B quantized to fp8 precision, optimized to be faster.",
  },
  {
    id: "@cf/black-forest-labs/flux-1-schnell",
    name: "Flux 1 Schnell",
    type: "image",
    task: "Text-to-Image",
    description: "FLUX.1 [schnell] is a 12 billion parameter rectified flow transformer for generating images from text descriptions.",
  },
];

const MODEL_CACHE_TTL_MS = 5 * 60 * 1000;

let modelCache: { models: ModelEntry[]; expiresAt: number } | null = null;
let modelFetch: Promise<ModelEntry[]> | null = null;

// Keeps the missing-credentials message to once per isolate.
let authConfigured = false;

const SYSTEM_PROMPT =
  "You are a helpful and friendly AI assistant. Answer clearly and concisely. Respond in the same language the user writes in unless they explicitly ask otherwise.";

function modelTypeFromTask(taskName?: string): ModelEntry["type"] | null {
  const task = (taskName || "").toLowerCase();
  if (task === "text generation") return "text";
  if (task === "text-to-image") return "image";
  return null;
}

// Catalog models with a non-chat input schema (decision and classification).
const NON_CHAT_MODEL_PREFIXES = [
  "@cf/cloudflare/clef",
  "@cf/cloudflare/clairic",
  "@cf/meta/llama-guard",
];

// Catalog models that this account cannot run. Codes from live probes:
// 4003 no config, 5018 account not allowed.
const UNAVAILABLE_MODEL_IDS = [
  "@cf/utter-project/eurollm-9b-it",
  "@cf/swiss-ai/apertus-v1.5-8b",
];

// Past their catalog deprecation date, hidden by the API by default, but still
// answering requests. Verified against the API on 2026-12-11.
const DEPRECATED_BUT_WORKING = ["@cf/meta/llama-3.2-3b-instruct"];

function isSelectableModel(id: string): boolean {
  if (UNAVAILABLE_MODEL_IDS.includes(id)) return false;
  return !NON_CHAT_MODEL_PREFIXES.some((prefix) => id.startsWith(prefix));
}

// The catalog reports a planned deprecation date; models past it are gone.
function isDeprecated(properties: Array<{ property_id?: string; value?: unknown }>): boolean {
  const entry = properties.find((p) => p.property_id === "planned_deprecation_date");
  if (!entry || typeof entry.value !== "string") return false;
  const date = Date.parse(entry.value);
  return Number.isFinite(date) && date <= Date.now();
}

function formatModelName(id: string): string {
  const part = id.split("/").pop() || id;
  return part
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => (/^\d/.test(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

async function fetchModelsFromCloudflare(env: Env): Promise<ModelEntry[]> {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken) {
    console.warn(
      "CLOUDFLARE_ACCOUNT_ID/CLOUDFLARE_API_TOKEN not set; using fallback models"
    );
    return FALLBACK_MODELS;
  }

  const models: ModelEntry[] = [];
  let page = 1;

  while (true) {
    const url = new URL(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/models/search`
    );
    url.searchParams.set("per_page", "100");
    url.searchParams.set("page", String(page));
    url.searchParams.set("include_deprecated", "true");

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${apiToken}` },
    });
    if (!res.ok) {
      throw new Error(`Cloudflare API error: ${res.status} ${await res.text()}`);
    }

    const data = (await res.json()) as {
      success?: boolean;
      result?: Array<{
        name?: string;
        description?: string;
        task?: { name?: string };
        properties?: Array<{ property_id?: string; value?: string }>;
      }>;
      result_info?: { page?: number; total_pages?: number };
    };
    if (!data.success || !Array.isArray(data.result)) {
      throw new Error("Invalid Cloudflare API response");
    }

    for (const item of data.result) {
      const type = modelTypeFromTask(item.task?.name);
      if (!type || !item.name || !isSelectableModel(item.name)) continue;
      const rawProperties = Array.isArray(item.properties) ? item.properties : [];
      if (
        isDeprecated(rawProperties) &&
        !DEPRECATED_BUT_WORKING.includes(item.name)
      ) {
        continue;
      }
      const properties = Array.isArray(item.properties)
        ? item.properties
            .filter(
              (p): p is { property_id: string; value: string } =>
                typeof p?.property_id === "string" && typeof p?.value === "string"
            )
            .map((p) => ({ id: p.property_id, value: p.value }))
        : undefined;
      const requiresPaidPlan = Array.isArray(item.properties)
        ? item.properties.some(
            (p) =>
              p?.property_id === "require_workers_paid" && String(p?.value) === "true"
          )
        : false;
      models.push({
        ...item,
        id: item.name,
        name: formatModelName(item.name),
        type,
        description: item.description || undefined,
        task: item.task?.name || undefined,
        requiresPaidPlan: requiresPaidPlan || undefined,
        properties: properties && properties.length > 0 ? properties : undefined,
      });
    }

    const totalPages = data.result_info?.total_pages ?? page;
    if (page >= totalPages) break;
    page += 1;
  }

  try {
    models.push(...(await fetchThirdPartyModels(env)));
  } catch (err) {
    console.warn("Failed to load third-party models:", err);
  }

  const deduped = Array.from(new Map(models.map((m) => [m.id, m])).values());
  deduped.sort((a, b) => {
    if (a.type !== b.type) return a.type === "text" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return deduped.length > 0 ? deduped : FALLBACK_MODELS;
}

// Third-party models routed through AI Gateway. They are billed per request
// via Unified Billing, so they only show up when the Free filter is off.
async function fetchThirdPartyModels(env: Env): Promise<ModelEntry[]> {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !apiToken) return [];

  const models: ModelEntry[] = [];
  let page = 1;
  let totalPages = 1;

  do {
    const url = new URL(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/models`);
    url.searchParams.set("per_page", "100");
    url.searchParams.set("page", String(page));

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${apiToken}` },
    });
    if (!res.ok) {
      throw new Error(`Cloudflare API error: ${res.status} ${await res.text()}`);
    }

    const data = (await res.json()) as {
      success?: boolean;
      result?: Array<{
        model_id?: string;
        name?: string;
        description?: string;
        task?: string;
        pricing?: Record<string, number>;
      }>;
      result_info?: { per_page?: number; total_count?: number };
    };
    if (!data.success || !Array.isArray(data.result)) {
      throw new Error("Invalid Cloudflare API response");
    }

    for (const item of data.result) {
      const type = modelTypeFromTask(item.task);
      if (!type || !item.model_id) continue;
      models.push({
        id: item.model_id,
        name: item.name || formatModelName(item.model_id),
        type,
        description: item.description || undefined,
        task: item.task,
        requiresPaidPlan: true,
        thirdParty: true,
      });
    }

    totalPages = Math.ceil((data.result_info?.total_count ?? 0) / (data.result_info?.per_page ?? 100)) || 1;
    page += 1;
  } while (page <= totalPages);

  return models;
}

async function getModels(env: Env): Promise<ModelEntry[]> {
  if (modelCache && modelCache.expiresAt > Date.now()) return modelCache.models;
  if (!modelFetch) {
    modelFetch = fetchModelsFromCloudflare(env)
      .then((models) => {
        modelCache = { models, expiresAt: Date.now() + MODEL_CACHE_TTL_MS };
        return models;
      })
      .catch((err) => {
        console.error("Failed to fetch models:", err);
        return modelCache?.models ?? FALLBACK_MODELS;
      })
      .finally(() => {
        modelFetch = null;
      });
  }
  return modelFetch;
}

function getDefaultModel(models: ModelEntry[]): string {
  if (models.some((m) => m.id === DEFAULT_MODEL)) return DEFAULT_MODEL;
  return models.find((m) => m.type === "text")?.id ?? models[0]?.id ?? DEFAULT_MODEL;
}

function resolveModel(modelId: string | undefined, models: ModelEntry[]): ModelEntry | undefined {
  if (modelId) {
    const found = models.find((m) => m.id === modelId);
    if (found) return found;
  }
  const defaultId = getDefaultModel(models);
  return models.find((m) => m.id === defaultId);
}

// The catalog marks paid-plan and third-party models. WORKERS_PAID states that the
// operator pays for them; without it the Worker refuses them, so the Free filter in
// the browser is not the only gate.
function isEntitled(model: ModelEntry, env: Env): boolean {
  return !model.requiresPaidPlan || env.WORKERS_PAID === "true";
}

function entitlementError(model: ModelEntry): Response {
  return Response.json(
    {
      error:
        `Model ${model.id} requires a paid Workers plan or AI Gateway credits. ` +
        "Set WORKERS_PAID=true on the Worker to allow it.",
    },
    { status: 402 }
  );
}

function deprecatedModelError(err: unknown): Response | null {
  const message = err instanceof Error ? err.message : String(err);
  const match = message.match(/(@cf\/[^\s`]+) was deprecated/);
  if (!match) return null;
  return Response.json(
    { error: `Model ${match[1]} is no longer available. Please select another model.` },
    { status: 409 }
  );
}

function modelRequestError(err: unknown): Response | null {
  const message = err instanceof Error ? err.message : String(err);
  if (!/\b(4003|5006|5016|5018|5035)\b/.test(message)) return null;
  return Response.json({ error: message }, { status: 400 });
}

// AI Gateway rejects third-party calls when no credits are available.
function billingError(err: unknown): Response | null {
  const message = err instanceof Error ? err.message : String(err);
  if (!/\b2021\b/.test(message)) return null;
  return Response.json({ error: message }, { status: 402 });
}

function unauthorized(): Response {
  return new Response("Unauthorized", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Cloudflare AI Chat"',
      "Content-Type": "text/plain",
    },
  });
}

// Both sides are reduced to a SHA-256 digest first, so the string comparison
// below runs in constant time with respect to the secret.
async function digest(value: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function secretsMatch(given: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  return a === b;
}

async function checkBasicAuth(request: Request, env: Env): Promise<Response | null> {
  const user = env.BASIC_AUTH_USER;
  const password = env.BASIC_AUTH_PASSWORD;

  // Fail closed: without credentials configured, nothing is served.
  if (!user || !password) {
    if (!authConfigured) {
      authConfigured = true;
      console.error(
        "BASIC_AUTH_USER/BASIC_AUTH_PASSWORD is not set. Set them as Worker secrets " +
          "(wrangler secret put BASIC_AUTH_PASSWORD) or in .dev.vars. Refusing requests."
      );
    }
    return Response.json(
      { error: "Basic auth is not configured on this Worker" },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Basic ")) {
    return unauthorized();
  }

  const base64 = authHeader.slice("Basic ".length);
  let decoded: string;
  try {
    decoded = atob(base64);
  } catch {
    return unauthorized();
  }

  const separator = decoded.indexOf(":");
  if (separator === -1) {
    return unauthorized();
  }

  const givenUser = decoded.slice(0, separator);
  const givenPassword = decoded.slice(separator + 1);

  if (!(await secretsMatch(givenUser, user)) || !(await secretsMatch(givenPassword, password))) {
    return unauthorized();
  }

  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // CORS headers for API routes
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // Basic Auth
    const authError = await checkBasicAuth(request, env);
    if (authError) {
      return authError;
    }

    // API route for chat
    if (url.pathname === "/api/chat" && request.method === "POST") {
      const res = await handleChat(request, env);
      const newHeaders = new Headers(res.headers);
      Object.entries(corsHeaders).forEach(([k, v]) => newHeaders.set(k, v));
      return new Response(res.body, { status: res.status, headers: newHeaders });
    }

    // API route for image generation
    if (url.pathname === "/api/image" && request.method === "POST") {
      const res = await handleImage(request, env);
      const newHeaders = new Headers(res.headers);
      Object.entries(corsHeaders).forEach(([k, v]) => newHeaders.set(k, v));
      return new Response(res.body, { status: res.status, headers: newHeaders });
    }

    // List available models
    if (url.pathname === "/api/models" && request.method === "GET") {
      const models = await getModels(env);
      const res = Response.json({
        models,
        defaultModel: getDefaultModel(models),
      });
      const newHeaders = new Headers(res.headers);
      Object.entries(corsHeaders).forEach(([k, v]) => newHeaders.set(k, v));
      return new Response(res.body, { status: res.status, headers: newHeaders });
    }

    // Health check
    if (url.pathname === "/api/health") {
      const models = await getModels(env);
      const res = Response.json({
        status: "ok",
        defaultModel: getDefaultModel(models),
        models: models.length,
      });
      const newHeaders = new Headers(res.headers);
      Object.entries(corsHeaders).forEach(([k, v]) => newHeaders.set(k, v));
      return new Response(res.body, { status: res.status, headers: newHeaders });
    }

    // Serve static assets (SPA)
    return env.ASSETS.fetch(request);
  },
};

async function handleChat(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json()) as ChatRequest;

    if (!body.messages || !Array.isArray(body.messages) || body.messages.length === 0) {
      return Response.json({ error: "Messages array is required" }, { status: 400 });
    }

    // Validate messages
    for (const msg of body.messages) {
      if (!msg.role || !["system", "user", "assistant"].includes(msg.role)) {
        return Response.json({ error: "Invalid message role" }, { status: 400 });
      }
      if (typeof msg.content !== "string") {
        return Response.json({ error: "Message content must be a string" }, { status: 400 });
      }
    }

    const models = await getModels(env);
    const modelConfig = resolveModel(body.model, models);
    if (!modelConfig) {
      return Response.json({ error: "No available model found" }, { status: 500 });
    }

    if (!isEntitled(modelConfig, env)) {
      return entitlementError(modelConfig);
    }

    // Image models don't support chat completions
    if (modelConfig.type === "image") {
      return Response.json(
        { error: "Selected model is for image generation. Use /api/image endpoint." },
        { status: 400 }
      );
    }

    // Keep only last 20 messages to stay within context limits
    const recentMessages = body.messages.slice(-20);

    const messages: ChatMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
      ...recentMessages,
    ];

    const result = await env.AI.run(modelConfig.id, {
      messages,
      max_tokens: 1024,
      temperature: 0.7,
    });

    const raw = result as {
      response?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    const reply = raw.response || raw.choices?.[0]?.message?.content || "";

    return Response.json({ reply, model: modelConfig.id });

  } catch (err) {
    const deprecated = deprecatedModelError(err);
    if (deprecated) return deprecated;
    const modelError = modelRequestError(err);
    if (modelError) return modelError;
    const billing = billingError(err);
    if (billing) return billing;
    console.error("Chat error:", err);
    return Response.json({ error: "An error occurred while processing your request" }, { status: 500 });
  }
}

async function handleImage(request: Request, env: Env): Promise<Response> {
  try {
    const body = (await request.json()) as ImageGenerateRequest;

    if (!body.prompt || typeof body.prompt !== "string" || body.prompt.trim().length === 0) {
      return Response.json({ error: "Prompt is required" }, { status: 400 });
    }

    const models = await getModels(env);
    const requested = body.model ? models.find((m) => m.id === body.model) : undefined;
    const modelConfig =
      requested?.type === "image"
        ? requested
        : models.find((m) => m.id === getDefaultModel(models) && m.type === "image") ??
          models.find((m) => m.type === "image");

    if (!modelConfig) {
      return Response.json({ error: "No image model available" }, { status: 500 });
    }

    if (requested && requested.type !== "image") {
      return Response.json(
        { error: "Selected model does not support image generation" },
        { status: 400 }
      );
    }

    const result = await env.AI.run(modelConfig.id, {
      prompt: body.prompt.trim(),
      ...(body.width && { width: body.width }),
      ...(body.height && { height: body.height }),
      ...(body.num_steps && { num_steps: body.num_steps }),
    });

    // Workers AI image models typically return binary image data or base64
    if (result instanceof ReadableStream) {
      return new Response(result, {
        headers: { "Content-Type": "image/png" },
      });
    }

    // Some models return base64 or object with image
    const raw = result as any;

    // Third-party image models (AI Gateway) return { state, result: { image: <url> } }
    const resultUrl = raw.result?.image;
    if (typeof resultUrl === "string" && /^https?:\/\//.test(resultUrl)) {
      const imgRes = await fetch(resultUrl);
      if (!imgRes.ok) {
        return Response.json(
          { error: `Failed to download generated image: ${imgRes.status}` },
          { status: 502 }
        );
      }
      return new Response(imgRes.body, {
        headers: {
          "Content-Type": imgRes.headers.get("content-type") ?? "image/png",
        },
      });
    }

    if (raw.image) {
      // Could be base64
      if (typeof raw.image === "string") {
        const imageData = raw.image.startsWith("data:")
          ? raw.image.split(",")[1]
          : raw.image;
        const binary = Uint8Array.from(atob(imageData), (c) => c.charCodeAt(0));
        return new Response(binary, {
          headers: { "Content-Type": "image/png" },
        });
      }
    }

    if (raw.images && Array.isArray(raw.images) && raw.images[0]) {
      const img = raw.images[0];
      if (typeof img === "string") {
        const imageData = img.startsWith("data:") ? img.split(",")[1] : img;
        const binary = Uint8Array.from(atob(imageData), (c) => c.charCodeAt(0));
        return new Response(binary, {
          headers: { "Content-Type": "image/png" },
        });
      }
    }

    // If it's an object with response containing image
    return Response.json({ result: raw }, { status: 200 });

  } catch (err) {
    const deprecated = deprecatedModelError(err);
    if (deprecated) return deprecated;
    const modelError = modelRequestError(err);
    if (modelError) return modelError;
    const billing = billingError(err);
    if (billing) return billing;
    console.error("Image generation error:", err);
    return Response.json({ error: "An error occurred while generating the image" }, { status: 500 });
  }
}
