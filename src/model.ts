/**
 * Model definitions for supported LLM providers.
 * All providers expose an OpenAI-compatible completions API.
 */

import type { Model } from "@mariozechner/pi-ai";

const GLM_DEFAULT_BASE_URL = "https://open.bigmodel.cn/api/paas/v4";
const DEEPSEEK_DEFAULT_BASE_URL = "https://api.deepseek.com/v1";
const MINIMAX_DEFAULT_BASE_URL = "https://api.minimax.chat/v1";

/**
 * Build a GLM model definition for a given model id and optional base URL.
 * Falls back to "glm-4-plus" / the ZhipuAI endpoint when not provided.
 */
export function buildGlmModel(modelId?: string, baseUrl?: string): Model<"openai-completions"> {
  const id = modelId ?? "glm-4-plus";
  return {
    id,
    name: `GLM ${id} (ZhipuAI)`,
    api: "openai-completions",
    provider: "zhipu",
    baseUrl: baseUrl ?? GLM_DEFAULT_BASE_URL,
    reasoning: false,
    input: ["text"],
    cost: { input: 0.5, output: 0.5, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128000,
    maxTokens: 4096,
    // ZhipuAI does not support OpenAI's `store`, `developer` role,
    // or `reasoning_effort` fields.
    compat: {
      supportsStore: false,
      supportsDeveloperRole: false,
      supportsReasoningEffort: false,
      supportsUsageInStreaming: false,
    },
  };
}

/**
 * Build a DeepSeek model definition.
 * Falls back to "deepseek-chat" / the official endpoint when not provided.
 */
export function buildDeepSeekModel(modelId?: string, baseUrl?: string): Model<"openai-completions"> {
  const id = modelId ?? "deepseek-chat";
  return {
    id,
    name: `DeepSeek ${id}`,
    api: "openai-completions",
    provider: "deepseek",
    baseUrl: baseUrl ?? DEEPSEEK_DEFAULT_BASE_URL,
    reasoning: false,
    input: ["text"],
    cost: { input: 0.27, output: 1.1, cacheRead: 0.07, cacheWrite: 0 },
    contextWindow: 64000,
    maxTokens: 8192,
    compat: {
      supportsStore: false,
      supportsDeveloperRole: false,
      supportsReasoningEffort: false,
      supportsUsageInStreaming: false,
    },
  };
}

/**
 * Build a MiniMax model definition.
 * Falls back to "MiniMax-Text-01" / the official endpoint when not provided.
 */
export function buildMinimaxModel(modelId?: string, baseUrl?: string): Model<"openai-completions"> {
  const id = modelId ?? "MiniMax-Text-01";
  return {
    id,
    name: `MiniMax ${id}`,
    api: "openai-completions",
    provider: "minimax",
    baseUrl: baseUrl ?? MINIMAX_DEFAULT_BASE_URL,
    reasoning: false,
    input: ["text"],
    cost: { input: 1.0, output: 1.0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 1000000,
    maxTokens: 8192,
    compat: {
      supportsStore: false,
      supportsDeveloperRole: false,
      supportsReasoningEffort: false,
      supportsUsageInStreaming: false,
    },
  };
}
