/**
 * Tool: list_ha_entities
 * Fetches entity states from Home Assistant, optionally filtered by domain.
 */

import { Type } from "@mariozechner/pi-ai";
import type { Static } from "@sinclair/typebox";
import type { AgentTool } from "@mariozechner/pi-agent-core";
import type { HaClient } from "../ha-client.js";

const ListEntitiesParams = Type.Object({
  domain: Type.Optional(
    Type.String({
      description:
        "Entity domain to filter by, e.g. 'light', 'switch', 'climate', 'sensor', 'person'. " +
        "Omit to return all entities (may be large).",
    })
  ),
});

type ListEntitiesParams = Static<typeof ListEntitiesParams>;

export function buildListEntitiesTool(ha: HaClient): AgentTool<typeof ListEntitiesParams> {
  return {
    name: "list_ha_entities",
    label: "List HA Entities",
    description:
      "List entities registered in Home Assistant. " +
      "Optionally filter by domain (e.g. 'light', 'switch', 'climate', 'person', 'sensor'). " +
      "Returns entity_id, current state, and key attributes for each entity.",
    parameters: ListEntitiesParams,
    execute: async (_toolCallId, params: ListEntitiesParams) => {
      const states = await ha.getStates(params.domain);

      if (states.length === 0) {
        const msg =
          params.domain
            ? `No entities found for domain '${params.domain}'.`
            : "No entities found in Home Assistant.";
        return {
          content: [{ type: "text", text: msg }],
          details: { count: 0, domain: params.domain ?? null, entities: [] },
        };
      }

      // Return a compact summary: entity_id, state, and trimmed attributes
      const summary = states.map((s) => ({
        entity_id: s.entity_id,
        state: s.state,
        friendly_name: (s.attributes["friendly_name"] as string | undefined) ?? null,
        ...(s.attributes["device_class"] !== undefined && {
          device_class: s.attributes["device_class"],
        }),
        ...(s.attributes["unit_of_measurement"] !== undefined && {
          unit: s.attributes["unit_of_measurement"],
        }),
      }));

      const text = JSON.stringify(summary, null, 2);
      return {
        content: [{ type: "text", text }],
        details: { count: states.length, domain: params.domain ?? null, entities: summary },
      };
    },
  };
}
