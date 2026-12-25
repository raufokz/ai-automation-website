import "server-only";

/**
 * Model providers. All of them speak the OpenAI chat-completions protocol, so
 * one request shape covers the free tiers (Groq, Gemini, OpenRouter), a local
 * Ollama and, for anyone who already pays for it, OpenAI.
 */

export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

export interface ChatMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
}

export interface ToolSpec {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface CompletionRequest {
  messages: ChatMessage[];
  /** The model saved on a bot or agent. Only used by the provider that owns it. */
  model?: string;
  temperature?: number;
  maxTokens?: number;
  tools?: ToolSpec[];
}

export interface Completion {
  text: string;
  toolCalls: ToolCall[];
  /** The raw assistant message, to append before tool results. */
  message: ChatMessage;
  provider: string;
  model: string;
}

interface Provider {
  id: string;
  label: string;
  baseUrl: () => string;
  key: () => string;
  configured: () => boolean;
  model: (requested?: string) => Promise<string> | string;
  body?: (model: string, maxTokens: number) => Record<string, unknown>;
}

const env = (name: string) => process.env[name]?.trim() ?? "";

const PROVIDERS: Provider[] = [
  {
    id: "groq",
    label: "Groq (free tier)",
    baseUrl: () => "https://api.groq.com/openai/v1",
    key: () => env("GROQ_API_KEY"),
    configured: () => Boolean(env("GROQ_API_KEY")),
    model: () => env("GROQ_MODEL") || "openai/gpt-oss-20b",
    // gpt-oss thinks before it answers and that thinking counts against the limit.
    body: (model, maxTokens) =>
      model.includes("gpt-oss")
        ? { max_completion_tokens: maxTokens + 1_000, reasoning_effort: "low" }
        : { max_completion_tokens: maxTokens },
  },
  {
    id: "gemini",
    label: "Google Gemini (free tier)",
    baseUrl: () => "https://generativelanguage.googleapis.com/v1beta/openai",
    key: () => env("GEMINI_API_KEY"),
    configured: () => Boolean(env("GEMINI_API_KEY")),
    model: () => env("GEMINI_MODEL") || "gemini-flash-latest",
    body: (_model, maxTokens) => ({ max_tokens: maxTokens + 2_000 }),
  },
  {
    id: "openrouter",
    label: "OpenRouter (free models)",
    baseUrl: () => "https://openrouter.ai/api/v1",
    key: () => env("OPENROUTER_API_KEY"),
    configured: () => Boolean(env("OPENROUTER_API_KEY")),
    model: () => env("OPENROUTER_MODEL") || "openrouter/free",
  },
  {
    id: "openai",
    label: "OpenAI",
    baseUrl: () => "https://api.openai.com/v1",
    key: () => env("OPENAI_API_KEY"),
    configured: () => Boolean(env("OPENAI_API_KEY")),
    model: (requested) => (requested?.startsWith("gpt-") ? requested : env("OPENAI_MODEL") || "gpt-4o-mini"),
  },
  {
    id: "ollama",
    label: "Ollama (on this computer)",
    baseUrl: () => `${env("OLLAMA_URL").replace(/\/+$/, "")}/v1`,
    key: () => "ollama",
    configured: () => Boolean(env("OLLAMA_URL")),
    model: async () => {
      if (env("OLLAMA_MODEL")) return env("OLLAMA_MODEL");
      const response = await fetch(`${env("OLLAMA_URL").replace(/\/+$/, "")}/api/tags`, {
        signal: AbortSignal.timeout(5_000),
      });
      const json = (await response.json()) as { models?: { name: string }[] };
      const first = json.models?.[0]?.name;
      if (!first) throw new Error("Ollama has no model installed. Run: ollama pull llama3.2");
      return first;
    },
  },
];

function chain(): Provider[] {
  const ready = PROVIDERS.filter((provider) => provider.configured());
  const preferred = env("AI_PROVIDER").toLowerCase();
  return ready.sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred));
}

export function aiConfigured() {
  return chain().length > 0;
}

export function aiProviderLabel() {
  return chain()[0]?.label ?? null;
}

export const AI_SETUP_HINT =
  "No AI provider is configured. Add a free GROQ_API_KEY (console.groq.com) or GEMINI_API_KEY (aistudio.google.com) to the environment variables.";

/** Try each configured provider in turn, so one exhausted free quota does not stop the app. */
export async function complete(request: CompletionRequest): Promise<Completion> {
  const providers = chain();
  if (!providers.length) throw new Error(AI_SETUP_HINT);

  const failures: string[] = [];
  for (const provider of providers) {
    try {
      const model = await provider.model(request.model);
      const maxTokens = request.maxTokens ?? 800;
      const response = await fetch(`${provider.baseUrl()}/chat/completions`, {
        method: "POST",
        signal: AbortSignal.timeout(45_000),
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.key()}` },
        body: JSON.stringify({
          model,
          messages: request.messages,
          temperature: request.temperature ?? 0.3,
          ...(provider.body?.(model, maxTokens) ?? { max_tokens: maxTokens }),
          ...(request.tools?.length ? { tools: request.tools, tool_choice: "auto" } : {}),
        }),
      });

      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw new Error(`returned ${response.status}. ${detail.slice(0, 200)}`);
      }

      const json: any = await response.json();
      const message = json?.choices?.[0]?.message;
      const text = typeof message?.content === "string" ? message.content.trim() : "";
      const toolCalls: ToolCall[] = Array.isArray(message?.tool_calls) ? message.tool_calls : [];
      if (!text && !toolCalls.length) throw new Error("returned an empty response.");

      return {
        text,
        toolCalls,
        message: { role: "assistant", content: message.content ?? null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) },
        provider: provider.id,
        model,
      };
    } catch (error) {
      failures.push(`${provider.label} ${error instanceof Error ? error.message : "failed"}`);
    }
  }

  throw new Error(failures.join(" | ").slice(0, 600));
}
