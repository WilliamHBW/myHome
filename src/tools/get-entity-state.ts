/**
 * Tool: get_entity_state
 * Fetches the full state and attributes of a specific entity from Home Assistant.
 */

import { Type } from "@mariozechner/pi-ai";
import type { Static } from "@sinclair/typebox";
import type { AgentTool } from "@mariozechner/pi-agent-core";
import type { HaClient } from "../ha-client.js";

const GetEntityStateParams = Type.Object({
  entity_id: Type.String({
    description:
      "The full entity ID, e.g. 'light.living_room', 'climate.bedroom', 'person.alice'.",
  }),
});

type GetEntityStateParams = Static<typeof GetEntityStateParams>;

export function buildGetEntityStateTool(ha: HaClient): AgentTool<typeof GetEntityStateParams> {
  return {
    name: "get_entity_state",
    label: "Get Entity State",
    description:
      "Get the current state and all attributes of a specific Home Assistant entity. " +
      "Use this to verify an entity exists and check its capabilities before generating an automation.",
    parameters: GetEntityStateParams,
    execute: async (_toolCallId, params: GetEntityStateParams) => {
      try {
        const state = await ha.getEntityState(params.entity_id);
        const result = {
          entity_id: state.entity_id,
          state: state.state,
          attributes: state.attributes,
          last_changed: state.last_changed,
          last_updated: state.last_updated,
        };
        return {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          details: result,
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        // Surface a clear not-found signal so the LLM can pick a valid entity
        const isNotFound = message.includes("404");
        const text = isNotFound
          ? `Entity '${params.entity_id}' does not exist in Home Assistant.`
          : `Failed to get state for '${params.entity_id}': ${message}`;
        return {
          content: [{ type: "text", text }],
          details: { entity_id: params.entity_id, error: message },
        };
      }
    },
  };
}
