/**
 * Tool: generate_automation
 * Converts a structured automation config to HA-compatible YAML and saves it locally.
 */

import { Type } from "@mariozechner/pi-ai";
import type { Static } from "@sinclair/typebox";
import type { AgentTool } from "@mariozechner/pi-agent-core";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import yaml from "js-yaml";

const AutomationBody = Type.Object({
  alias: Type.String({ description: "Human-readable name for the automation." }),
  description: Type.Optional(
    Type.String({ description: "Brief description of what this automation does." })
  ),
  triggers: Type.Array(Type.Record(Type.String(), Type.Unknown()), {
    description: "List of trigger definitions following HA automation trigger syntax.",
  }),
  conditions: Type.Optional(
    Type.Array(Type.Record(Type.String(), Type.Unknown()), {
      description: "Optional list of condition definitions.",
    })
  ),
  actions: Type.Array(Type.Record(Type.String(), Type.Unknown()), {
    description: "List of action definitions following HA automation action syntax.",
  }),
  mode: Type.Optional(
    Type.String({
      description:
        "Execution mode: 'single' (default), 'restart', 'queued', or 'parallel'.",
    })
  ),
});

const GenerateAutomationParams = Type.Object({
  automation_id: Type.String({
    description:
      "Unique snake_case identifier for the automation, e.g. 'arrive_home_lights_on'. " +
      "Used as the filename and the HA automation id.",
  }),
  automation: AutomationBody,
});

type GenerateAutomationParams = Static<typeof GenerateAutomationParams>;

export function buildGenerateAutomationTool(outputDir: string): AgentTool<typeof GenerateAutomationParams> {
  return {
    name: "generate_automation",
    label: "Generate Automation YAML",
    description:
      "Convert a structured automation configuration to Home Assistant YAML format and save it " +
      "to a local file. Returns the generated YAML content so you can review it before deploying.",
    parameters: GenerateAutomationParams,
    execute: async (_toolCallId, params: GenerateAutomationParams) => {
      const { automation_id, automation } = params;

      // Build the YAML document — include id so the file is self-contained
      const doc = {
        id: automation_id,
        alias: automation.alias,
        ...(automation.description && { description: automation.description }),
        triggers: automation.triggers,
        ...(automation.conditions?.length && { conditions: automation.conditions }),
        actions: automation.actions,
        mode: automation.mode ?? "single",
      };

      const yamlContent = yaml.dump([doc], {
        indent: 2,
        lineWidth: 120,
        quotingType: '"',
      });

      await mkdir(outputDir, { recursive: true });
      const filename = `${automation_id}.yaml`;
      const filePath = join(outputDir, filename);
      await writeFile(filePath, yamlContent, "utf-8");

      const text =
        `Automation YAML saved to: ${filePath}\n\n` +
        "```yaml\n" +
        yamlContent +
        "```";

      return {
        content: [{ type: "text", text }],
        details: { automation_id, filePath, yaml: yamlContent, config: doc },
      };
    },
  };
}
