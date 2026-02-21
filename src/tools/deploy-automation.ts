/**
 * Tool: deploy_automation
 * Deploys a structured automation config to Home Assistant via the config REST API.
 * HA writes the entry to automations.yaml and reloads it immediately.
 */

import { Type } from "@mariozechner/pi-ai";
import type { Static } from "@sinclair/typebox";
import type { AgentTool } from "@mariozechner/pi-agent-core";
import type { HaClient } from "../ha-client.js";

const AutomationBody = Type.Object({
  alias: Type.String({ description: "Human-readable name." }),
  description: Type.Optional(Type.String()),
  triggers: Type.Array(Type.Record(Type.String(), Type.Unknown())),
  conditions: Type.Optional(
    Type.Array(Type.Record(Type.String(), Type.Unknown()))
  ),
  actions: Type.Array(Type.Record(Type.String(), Type.Unknown())),
  mode: Type.Optional(Type.String()),
});

const DeployAutomationParams = Type.Object({
  automation_id: Type.String({
    description:
      "Unique snake_case identifier used as the HA automation id and the URL path key. " +
      "Must match the id used in generate_automation.",
  }),
  automation: AutomationBody,
});

type DeployAutomationParams = Static<typeof DeployAutomationParams>;

export function buildDeployAutomationTool(ha: HaClient): AgentTool<typeof DeployAutomationParams> {
  return {
    name: "deploy_automation",
    label: "Deploy Automation to HA",
    description:
      "Deploy an automation to Home Assistant by calling POST /api/config/automation/config/{id}. " +
      "HA writes the configuration to automations.yaml and reloads the automation immediately, " +
      "making it active without restarting Home Assistant. " +
      "Call generate_automation first to review the YAML, then call this tool to activate it.",
    parameters: DeployAutomationParams,
    execute: async (_toolCallId, params: DeployAutomationParams) => {
      const { automation_id, automation } = params;

      // Build the payload — HA expects id absent from the body (it's in the URL)
      const payload: Record<string, unknown> = {
        alias: automation.alias,
        ...(automation.description && { description: automation.description }),
        triggers: automation.triggers,
        ...(automation.conditions?.length && { conditions: automation.conditions }),
        actions: automation.actions,
        mode: automation.mode ?? "single",
      };

      try {
        const result = await ha.deployAutomation(automation_id, payload);

        if (result.result === "ok") {
          return {
            content: [
              {
                type: "text",
                text:
                  `Automation '${automation.alias}' (id: ${automation_id}) successfully deployed to Home Assistant.\n` +
                  "It is now active and will trigger according to its configuration.",
              },
            ],
            details: { automation_id, alias: automation.alias, result },
          };
        }

        return {
          content: [
            {
              type: "text",
              text: `Unexpected response from Home Assistant: ${JSON.stringify(result)}`,
            },
          ],
          details: { automation_id, result },
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [
            {
              type: "text",
              text: `Failed to deploy automation '${automation_id}': ${message}`,
            },
          ],
          details: { automation_id, error: message },
        };
      }
    },
  };
}
