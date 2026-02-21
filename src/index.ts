/**
 * CLI entry point for the HA Smart Home Agent.
 * For the web UI, run `npm run dev:web` instead.
 */

import "dotenv/config";
import * as readline from "readline";
import { resolve } from "path";
import { createAgentBundle, type LlmProvider } from "./agent-factory.js";

// ─── Configuration ────────────────────────────────────────────────────────────

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Error: environment variable '${name}' is required but not set.`);
    console.error(`Copy .env.example to .env and fill in the values.`);
    process.exit(1);
  }
  return value;
}

const HA_URL = requireEnv("HA_URL");
const HA_TOKEN = requireEnv("HA_TOKEN");
const LLM_PROVIDER = (process.env["LLM_PROVIDER"] ?? "glm") as LlmProvider;
const GLM_API_KEY = process.env["GLM_API_KEY"];
const GLM_MODEL = process.env["GLM_MODEL"];
const GLM_BASE_URL = process.env["GLM_BASE_URL"];
const DEEPSEEK_API_KEY = process.env["DEEPSEEK_API_KEY"];
const DEEPSEEK_MODEL = process.env["DEEPSEEK_MODEL"];
const DEEPSEEK_BASE_URL = process.env["DEEPSEEK_BASE_URL"];
const MINIMAX_API_KEY = process.env["MINIMAX_API_KEY"];
const MINIMAX_MODEL = process.env["MINIMAX_MODEL"];
const MINIMAX_BASE_URL = process.env["MINIMAX_BASE_URL"];
const AUTOMATION_OUTPUT_DIR = resolve(
  process.env["AUTOMATION_OUTPUT_DIR"] ?? "./automations"
);

// ─── Bootstrap ────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log("🏠  HA Smart Home Agent (CLI)");
  console.log(`    HA:       ${HA_URL}`);
  console.log(`    Provider: ${LLM_PROVIDER}`);
  console.log("");

  const { ha, agent } = createAgentBundle({
    haUrl: HA_URL,
    haToken: HA_TOKEN,
    provider: LLM_PROVIDER,
    glmApiKey: GLM_API_KEY,
    glmModel: GLM_MODEL,
    glmBaseUrl: GLM_BASE_URL,
    deepseekApiKey: DEEPSEEK_API_KEY,
    deepseekModel: DEEPSEEK_MODEL,
    deepseekBaseUrl: DEEPSEEK_BASE_URL,
    minimaxApiKey: MINIMAX_API_KEY,
    minimaxModel: MINIMAX_MODEL,
    minimaxBaseUrl: MINIMAX_BASE_URL,
    automationOutputDir: AUTOMATION_OUTPUT_DIR,
  });

  // Verify HA connection before starting the agent loop
  process.stdout.write("Connecting to Home Assistant... ");
  try {
    await ha.checkConnection();
    console.log("OK");
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`FAILED\n${msg}`);
    process.exit(1);
  }

  // Subscribe to streaming events for real-time CLI output
  agent.subscribe((event) => {
    switch (event.type) {
      case "message_update": {
        const ae = event.assistantMessageEvent;
        if (ae.type === "text_delta") {
          process.stdout.write(ae.delta);
        }
        break;
      }

      case "message_end": {
        if (event.message.role === "assistant") {
          console.log("");
        }
        break;
      }

      case "tool_execution_start":
        console.log(`\n[Tool] ${event.toolName} ...`);
        break;

      case "tool_execution_end":
        if (event.isError) {
          console.log(`[Tool] ${event.toolName} — ERROR`);
        }
        break;

      case "agent_end":
        printPrompt();
        break;
    }
  });

  // ─── readline loop ─────────────────────────────────────────────────────────

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  function printPrompt(): void {
    process.stdout.write("\nYou: ");
  }

  console.log('Type your smart home scenario in natural language. Commands: "exit", "clear"');
  printPrompt();

  for await (const line of rl) {
    const input = line.trim();

    if (!input) {
      printPrompt();
      continue;
    }

    if (input.toLowerCase() === "exit" || input.toLowerCase() === "quit") {
      console.log("Goodbye.");
      rl.close();
      break;
    }

    if (input.toLowerCase() === "clear") {
      agent.clearMessages();
      console.log("[Conversation cleared]");
      printPrompt();
      continue;
    }

    process.stdout.write("\nAgent: ");
    try {
      await agent.prompt(input);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`\n[Error] ${msg}`);
      printPrompt();
    }
  }
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`Fatal error: ${msg}`);
  process.exit(1);
});
