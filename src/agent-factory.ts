/**
 * Shared factory for creating the HA client and pi-agent-core Agent.
 * Used by both the CLI entry point and the web server.
 */

import { Agent } from "@mariozechner/pi-agent-core";
import { HaClient } from "./ha-client.js";
import { buildGlmModel, buildDeepSeekModel, buildMinimaxModel } from "./model.js";
import { buildListEntitiesTool } from "./tools/list-entities.js";
import { buildGetEntityStateTool } from "./tools/get-entity-state.js";
import { buildGenerateAutomationTool } from "./tools/generate-automation.js";
import { buildDeployAutomationTool } from "./tools/deploy-automation.js";
import { SYSTEM_PROMPT } from "./system-prompt.js";

export type LlmProvider = "glm" | "deepseek" | "minimax";

export interface AgentFactoryConfig {
  haUrl: string;
  haToken: string;
  provider: LlmProvider;
  // GLM (ZhipuAI)
  glmApiKey?: string;
  glmModel?: string;
  glmBaseUrl?: string;
  // DeepSeek
  deepseekApiKey?: string;
  deepseekModel?: string;
  deepseekBaseUrl?: string;
  // MiniMax
  minimaxApiKey?: string;
  minimaxModel?: string;
  minimaxBaseUrl?: string;
  automationOutputDir: string;
}

export interface AgentBundle {
  ha: HaClient;
  agent: Agent;
}

function resolveModel(config: AgentFactoryConfig) {
  switch (config.provider) {
    case "deepseek":
      return buildDeepSeekModel(config.deepseekModel, config.deepseekBaseUrl);
    case "minimax":
      return buildMinimaxModel(config.minimaxModel, config.minimaxBaseUrl);
    case "glm":
    default:
      return buildGlmModel(config.glmModel, config.glmBaseUrl);
  }
}

function resolveApiKey(config: AgentFactoryConfig): string {
  switch (config.provider) {
    case "deepseek":
      if (!config.deepseekApiKey) throw new Error("DEEPSEEK_API_KEY is required when LLM_PROVIDER=deepseek");
      return config.deepseekApiKey;
    case "minimax":
      if (!config.minimaxApiKey) throw new Error("MINIMAX_API_KEY is required when LLM_PROVIDER=minimax");
      return config.minimaxApiKey;
    case "glm":
    default:
      if (!config.glmApiKey) throw new Error("GLM_API_KEY is required when LLM_PROVIDER=glm");
      return config.glmApiKey;
  }
}

/**
 * Creates a fully configured HaClient and Agent.
 * The active provider's API key is resolved per request (supports token refresh).
 */
export function createAgentBundle(config: AgentFactoryConfig): AgentBundle {
  const ha = new HaClient({ baseUrl: config.haUrl, token: config.haToken });
  const model = resolveModel(config);
  const apiKey = resolveApiKey(config);

  const agent = new Agent({
    initialState: {
      systemPrompt: SYSTEM_PROMPT,
      model,
      thinkingLevel: "off",
      tools: [
        buildListEntitiesTool(ha),
        buildGetEntityStateTool(ha),
        buildGenerateAutomationTool(config.automationOutputDir),
        buildDeployAutomationTool(ha),
      ],
    },
    getApiKey: () => apiKey,
  });

  return { ha, agent };
}
