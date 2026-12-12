export interface ModelEntry {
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

export const DEFAULT_MODEL = "@cf/zai-org/glm-4.7-flash";

/**
 * Used when the catalog cannot be read (missing token, API error or timeout) and
 * as the starting list of the browser while /api/models is still loading.
 *
 * Every entry is a Workers AI model that answers on the free plan; verified
 * against the API on 2026-12-12.
 */
export const FALLBACK_MODELS: ModelEntry[] = [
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
    id: "@cf/openai/gpt-oss-20b",
    name: "GPT OSS 20B",
    type: "text",
    task: "Text Generation",
    description: "Open-weight model designed for reasoning, agentic tasks and developer use cases.",
  },
  {
    id: "@cf/google/gemma-4-26b-a4b-it",
    name: "Gemma 4 26B A4B IT",
    type: "text",
    task: "Text Generation",
    description: "Gemma open model with a 256,000 token context window, tuned for instruction following.",
  },
  {
    id: "@cf/meta/llama-4-scout-17b-16e-instruct",
    name: "Llama 4 Scout 17B 16E Instruct",
    type: "text",
    task: "Text Generation",
    description: "Llama 4 Scout, 17B parameters across 16 experts, natively multimodal.",
  },
  {
    id: "@cf/black-forest-labs/flux-1-schnell",
    name: "Flux 1 Schnell",
    type: "image",
    task: "Text-to-Image",
    description: "FLUX.1 [schnell] is a 12 billion parameter rectified flow transformer for generating images from text descriptions.",
  },
  {
    id: "@cf/black-forest-labs/flux-2-klein-4b",
    name: "Flux 2 Klein 4B",
    type: "image",
    task: "Text-to-Image",
    description: "FLUX.2 [klein] is an ultra-fast, distilled image model that unifies image generation and editing.",
  },
];
