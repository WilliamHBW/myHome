/**
 * Web server entry point for the HA Smart Home Agent.
 * Serves the chat UI and exposes SSE-based streaming API endpoints.
 *
 * Endpoints:
 *   GET  /                   → index.html
 *   POST /api/chat           → SSE stream of agent events
 *   POST /api/clear          → clear conversation history
 *   GET  /api/status         → HA connection status + agent state
 */

import "dotenv/config";
import express, { type Request, type Response } from "express";
import { fileURLToPath } from "url";
import { dirname, join, resolve } from "path";
import { createAgentBundle, type LlmProvider } from "./agent-factory.js";

// ─── Configuration ────────────────────────────────────────────────────────────

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Error: environment variable '${name}' is required. Copy .env.example to .env.`);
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
const PORT = parseInt(process.env["PORT"] ?? "3000", 10);
const AUTOMATION_OUTPUT_DIR = resolve(
  process.env["AUTOMATION_OUTPUT_DIR"] ?? "./automations"
);

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, "public");

// ─── Agent Bootstrap ──────────────────────────────────────────────────────────

console.log("🏠  HA Smart Home Agent — Web UI");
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

// ─── Logging ──────────────────────────────────────────────────────────────────

function timestamp(): string {
  return new Date().toISOString();
}

function log(tag: string, message: string, detail?: unknown): void {
  const prefix = `[${timestamp()}] [${tag}]`;
  if (detail !== undefined) {
    console.log(`${prefix} ${message}`, detail);
  } else {
    console.log(`${prefix} ${message}`);
  }
}

// ─── SSE helper ───────────────────────────────────────────────────────────────

interface SseEvent {
  type: string;
  [key: string]: unknown;
}

function writeSse(res: Response, event: SseEvent): void {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

// ─── Express App ──────────────────────────────────────────────────────────────

const app = express();
app.use(express.json());
app.use(express.static(PUBLIC_DIR));

// ─── GET /api/status ──────────────────────────────────────────────────────────

app.get("/api/status", async (_req: Request, res: Response) => {
  try {
    await ha.checkConnection();
    res.json({
      ha: { url: HA_URL, connected: true },
      agent: { isStreaming: agent.state.isStreaming },
      provider: LLM_PROVIDER,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    res.json({
      ha: { url: HA_URL, connected: false, error: message },
      agent: { isStreaming: agent.state.isStreaming },
      provider: LLM_PROVIDER,
    });
  }
});

// ─── POST /api/clear ──────────────────────────────────────────────────────────

app.post("/api/clear", (_req: Request, res: Response) => {
  if (agent.state.isStreaming) {
    res.status(409).json({ error: "Cannot clear while agent is processing." });
    return;
  }
  agent.clearMessages();
  res.json({ ok: true });
});

// ─── POST /api/chat ───────────────────────────────────────────────────────────

app.post("/api/chat", async (req: Request, res: Response) => {
  const { content } = req.body as { content?: string };

  if (!content?.trim()) {
    res.status(400).json({ error: "content is required." });
    return;
  }

  if (agent.state.isStreaming) {
    res.status(409).json({ error: "Agent is busy processing another request." });
    return;
  }

  log("IN", `User: ${content.trim()}`);

  // SSE headers
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no"); // disable nginx buffering
  res.flushHeaders();

  let finished = false;

  function finish(): void {
    if (!finished) {
      finished = true;
      unsubscribe();
      res.end();
    }
  }

  // Abort agent when the response stream closes (true client disconnect).
  // req.on("close") fires too early — after express.json() drains the request body —
  // and would abort the agent before any SSE data is sent.
  res.on("close", () => {
    if (!finished) {
      agent.abort();
      finish();
    }
  });

  const unsubscribe = agent.subscribe((event) => {
    switch (event.type) {
      case "message_update": {
        const ae = event.assistantMessageEvent;
        if (ae.type === "text_delta") {
          writeSse(res, { type: "text_delta", delta: ae.delta });
        }
        break;
      }

      case "message_end": {
        const msg = event.message;
        if (msg.role === "assistant") {
          // Emit the complete text for accurate final rendering
          const textBlocks = (msg.content as Array<{ type: string; text?: string }>)
            .filter((c) => c.type === "text")
            .map((c) => c.text ?? "")
            .join("");
          writeSse(res, { type: "text_end", text: textBlocks });
          log("OUT", `Agent: ${textBlocks}`);

          // Surface any LLM-level error embedded in the message
          const errorMessage = (msg as unknown as Record<string, unknown>)["errorMessage"];
          if (errorMessage) {
            writeSse(res, { type: "error", message: String(errorMessage) });
            log("ERROR", `LLM error: ${String(errorMessage)}`);
          }
        }
        break;
      }

      case "tool_execution_start":
        writeSse(res, {
          type: "tool_start",
          toolCallId: event.toolCallId,
          name: event.toolName,
          args: event.args,
        });
        log("TOOL", `→ ${event.toolName}`, event.args);
        break;

      case "tool_execution_end": {
        // Extract first text content block as the summary for the UI
        const resultContent = (
          event.result as { content?: Array<{ type: string; text?: string }> }
        )?.content;
        const summary = Array.isArray(resultContent)
          ? resultContent
              .filter((c) => c.type === "text")
              .map((c) => c.text ?? "")
              .join("")
          : String(event.result ?? "");

        writeSse(res, {
          type: "tool_end",
          toolCallId: event.toolCallId,
          name: event.toolName,
          summary,
          isError: event.isError,
        });
        log("TOOL", `← ${event.toolName} ${event.isError ? "[ERROR]" : "[OK]"} ${summary.slice(0, 200)}`);
        break;
      }

      case "agent_end":
        writeSse(res, { type: "agent_end" });
        finish();
        break;
    }
  });

  try {
    await agent.prompt(content.trim());
  } catch (err: unknown) {
    if (!finished) {
      const message = err instanceof Error ? err.message : String(err);
      log("ERROR", `Agent threw: ${message}`);
      writeSse(res, { type: "error", message });
      finish();
    }
  }
});

// ─── Start ────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log("Open the URL above in your browser to start chatting.");
});
