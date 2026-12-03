import { Injectable, Logger } from '@nestjs/common';

export interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiToolDefinition {
  name: string;
  description?: string;
  inputSchema?: Record<string, any>;
}

export interface AiGenerateOptions {
  message: string;
  history?: ChatHistoryItem[];
  systemPrompt: string;
  preferredProvider?: string;
  tools?: AiToolDefinition[];
  executeTool?: (name: string, args: Record<string, any>) => Promise<string>;
  maxTokens?: number;
}

export interface AiGenerateResult {
  reply: string;
  provider: string;
  model: string;
  toolsUsed: string[];
}

interface ProviderConfig {
  name: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
  requiresKey: boolean;
  extraHeaders?: Record<string, string>;
}

interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

interface OpenAiChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
  name?: string;
}

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_COOLDOWN_MS = 60_000;
const MAX_TOOL_ROUNDS = 4;
const MAX_TOOL_RESULT_CHARS = 12_000;

@Injectable()
export class AiProviderService {
  private readonly logger = new Logger(AiProviderService.name);
  private readonly cooldownUntil = new Map<string, number>();
  private roundRobinIndex = 0;

  private getTimeoutMs(): number {
    const parsed = Number(process.env.AI_TIMEOUT_MS);
    return Number.isFinite(parsed) && parsed >= 2000
      ? parsed
      : DEFAULT_TIMEOUT_MS;
  }

  private getStrategy(): 'fallback' | 'round-robin' {
    const raw = (process.env.AI_STRATEGY || 'fallback').trim().toLowerCase();
    return raw === 'round-robin' ? 'round-robin' : 'fallback';
  }

  private buildProviderConfig(name: string): ProviderConfig | null {
    switch (name) {
      case 'groq':
        return {
          name: 'groq',
          baseUrl: 'https://api.groq.com/openai/v1',
          apiKey: process.env.GROQ_API_KEY?.trim(),
          model: process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile',
          requiresKey: true,
        };
      case 'gemini':
        return {
          name: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          apiKey: process.env.GEMINI_API_KEY?.trim(),
          model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
          requiresKey: true,
        };
      case 'openrouter': {
        const extraHeaders: Record<string, string> = {};
        if (process.env.OPENROUTER_SITE_URL?.trim()) {
          extraHeaders['HTTP-Referer'] = process.env.OPENROUTER_SITE_URL.trim();
        }
        if (process.env.OPENROUTER_APP_NAME?.trim()) {
          extraHeaders['X-Title'] = process.env.OPENROUTER_APP_NAME.trim();
        }
        return {
          name: 'openrouter',
          baseUrl: 'https://openrouter.ai/api/v1',
          apiKey: process.env.OPENROUTER_API_KEY?.trim(),
          model:
            process.env.OPENROUTER_MODEL?.trim() ||
            'meta-llama/llama-3.3-70b-instruct:free',
          requiresKey: true,
          extraHeaders,
        };
      }
      case 'ollama': {
        const baseUrl = process.env.OLLAMA_BASE_URL?.trim();
        const enabled =
          process.env.OLLAMA_ENABLED === 'true' || Boolean(baseUrl);
        if (!enabled) {
          return null;
        }
        return {
          name: 'ollama',
          baseUrl: (baseUrl || 'http://localhost:11434/v1').replace(/\/$/, ''),
          apiKey: process.env.OLLAMA_API_KEY?.trim() || 'ollama',
          model: process.env.OLLAMA_MODEL?.trim() || 'llama3.2',
          requiresKey: false,
        };
      }
      default:
        return null;
    }
  }

  getConfiguredProviders(): ProviderConfig[] {
    const names = (process.env.AI_PROVIDERS || 'groq,gemini,openrouter')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const uniqueNames = Array.from(new Set(names));

    return uniqueNames
      .map((name) => this.buildProviderConfig(name))
      .filter(
        (cfg): cfg is ProviderConfig =>
          cfg !== null && (!cfg.requiresKey || Boolean(cfg.apiKey)),
      );
  }

  hasConfiguredProviders(): boolean {
    return this.getConfiguredProviders().length > 0;
  }

  getStatus() {
    const providers = this.getConfiguredProviders();
    return {
      configured: providers.length > 0,
      strategy: this.getStrategy(),
      providers: providers.map((p) => {
        const until = this.cooldownUntil.get(p.name) || 0;
        const remainingSec = Math.max(0, Math.ceil((until - Date.now()) / 1000));
        return {
          name: p.name,
          model: p.model,
          status: remainingSec > 0 ? `cooldown (${remainingSec}s)` : 'ready',
        };
      }),
    };
  }

  private isCoolingDown(providerName: string): boolean {
    const until = this.cooldownUntil.get(providerName) || 0;
    return Date.now() < until;
  }

  private setCooldown(providerName: string, retryAfterHeader?: string | null) {
    const parsedSeconds = Number(retryAfterHeader);
    const durationMs =
      Number.isFinite(parsedSeconds) && parsedSeconds > 0
        ? Math.min(parsedSeconds * 1000, 5 * 60_000)
        : DEFAULT_COOLDOWN_MS;

    this.cooldownUntil.set(providerName, Date.now() + durationMs);
  }

  private orderCandidates(
    providers: ProviderConfig[],
    preferredProvider?: string,
  ): ProviderConfig[] {
    let ordered = [...providers];

    if (this.getStrategy() === 'round-robin' && ordered.length > 1) {
      const start = this.roundRobinIndex % ordered.length;
      this.roundRobinIndex = (this.roundRobinIndex + 1) % ordered.length;
      ordered = [...ordered.slice(start), ...ordered.slice(0, start)];
    }

    const normalizedPref = preferredProvider?.trim().toLowerCase();
    if (normalizedPref) {
      const idx = ordered.findIndex((p) => p.name === normalizedPref);
      if (idx > 0) {
        const [chosen] = ordered.splice(idx, 1);
        ordered.unshift(chosen);
      }
    }

    const ready = ordered.filter((p) => !this.isCoolingDown(p.name));
    const cooling = ordered
      .filter((p) => this.isCoolingDown(p.name))
      .sort(
        (a, b) =>
          (this.cooldownUntil.get(a.name) || 0) -
          (this.cooldownUntil.get(b.name) || 0),
      );

    return [...ready, ...cooling];
  }

  private formatOpenAiTools(tools?: AiToolDefinition[]) {
    if (!tools || tools.length === 0) {
      return undefined;
    }

    return tools.map((tool) => {
      const rawSchema = tool.inputSchema ? { ...tool.inputSchema } : {};
      delete rawSchema.$schema;

      const parameters =
        rawSchema.type === 'object'
          ? {
              type: 'object',
              properties: rawSchema.properties || {},
              ...(Array.isArray(rawSchema.required) &&
              rawSchema.required.length > 0
                ? { required: rawSchema.required }
                : {}),
            }
          : { type: 'object', properties: {} };

      return {
        type: 'function' as const,
        function: {
          name: tool.name,
          description: tool.description || `Call the ${tool.name} MCP tool.`,
          parameters,
        },
      };
    });
  }

  private async callProviderOnce(
    provider: ProviderConfig,
    messages: OpenAiChatMessage[],
    openAiTools?: ReturnType<AiProviderService['formatOpenAiTools']>,
    maxTokens = 700,
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.getTimeoutMs());

    try {
      const body: Record<string, any> = {
        model: provider.model,
        messages,
        max_tokens: maxTokens,
        temperature: 0.3,
      };

      if (openAiTools && openAiTools.length > 0) {
        body.tools = openAiTools;
        body.tool_choice = 'auto';
      }

      const response = await fetch(`${provider.baseUrl}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(provider.apiKey
            ? { Authorization: `Bearer ${provider.apiKey}` }
            : {}),
          ...(provider.extraHeaders || {}),
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        const err: any = new Error(
          `${provider.name} HTTP ${response.status}: ${errorBody.slice(0, 250)}`,
        );
        err.status = response.status;
        err.retryAfter = response.headers.get('retry-after');
        throw err;
      }

      const data = await response.json();
      const assistantMessage = data?.choices?.[0]?.message;

      if (!assistantMessage) {
        const err: any = new Error(`${provider.name} returned no message.`);
        err.status = 502;
        throw err;
      }

      return {
        message: assistantMessage as {
          content?: string | null;
          tool_calls?: OpenAiToolCall[];
        },
        model: (data?.model as string) || provider.model,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async runConversationWithProvider(
    provider: ProviderConfig,
    baseMessages: OpenAiChatMessage[],
    openAiTools?: ReturnType<AiProviderService['formatOpenAiTools']>,
    executeTool?: (name: string, args: Record<string, any>) => Promise<string>,
    maxTokens = 700,
  ): Promise<AiGenerateResult> {
    const messages: OpenAiChatMessage[] = [...baseMessages];
    const toolsUsed: string[] = [];

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const allowToolsThisRound =
        Boolean(openAiTools && executeTool) && round < MAX_TOOL_ROUNDS - 1;

      const { message: assistantMsg, model } = await this.callProviderOnce(
        provider,
        messages,
        allowToolsThisRound ? openAiTools : undefined,
        maxTokens,
      );

      const toolCalls = Array.isArray(assistantMsg.tool_calls)
        ? assistantMsg.tool_calls
        : [];

      if (toolCalls.length === 0 || !executeTool) {
        const reply =
          typeof assistantMsg.content === 'string'
            ? assistantMsg.content.trim()
            : '';

        if (!reply) {
          const err: any = new Error(`${provider.name} returned an empty reply.`);
          err.status = 502;
          throw err;
        }

        return {
          reply,
          provider: provider.name,
          model,
          toolsUsed,
        };
      }

      // Append assistant tool-call turn
      messages.push({
        role: 'assistant',
        content: assistantMsg.content ?? null,
        tool_calls: toolCalls,
      });

      // Execute each requested MCP tool and append tool responses
      for (const call of toolCalls) {
        const toolName = call.function?.name;
        let parsedArgs: Record<string, any> = {};
        if (call.function?.arguments) {
          try {
            parsedArgs = JSON.parse(call.function.arguments);
          } catch {
            parsedArgs = {};
          }
        }

        toolsUsed.push(toolName);
        let toolOutput: string;
        try {
          toolOutput = await executeTool(toolName, parsedArgs);
        } catch (toolErr) {
          toolOutput = JSON.stringify({
            error:
              toolErr instanceof Error
                ? toolErr.message
                : 'Tool execution failed',
          });
        }

        if (toolOutput.length > MAX_TOOL_RESULT_CHARS) {
          toolOutput =
            toolOutput.slice(0, MAX_TOOL_RESULT_CHARS) +
            '\n... [truncated for length]';
        }

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          name: toolName,
          content: toolOutput,
        });
      }
    }

    const err: any = new Error(
      `${provider.name} exceeded maximum tool-calling rounds.`,
    );
    err.status = 502;
    throw err;
  }

  async generateReply(options: AiGenerateOptions): Promise<AiGenerateResult> {
    const providers = this.getConfiguredProviders();
    if (providers.length === 0) {
      const err: any = new Error(
        'No free AI providers are configured. Set GROQ_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY, or OLLAMA_BASE_URL.',
      );
      err.status = 503;
      throw err;
    }

    const sanitizedHistory: OpenAiChatMessage[] = Array.isArray(options.history)
      ? options.history
          .filter(
            (m) => m && typeof m.content === 'string' && m.content.trim().length > 0,
          )
          .slice(-10)
          .map((m) => ({
            role: m.role === 'user' ? 'user' : 'assistant',
            content: m.content.trim().slice(0, 2000),
          }))
      : [];

    const baseMessages: OpenAiChatMessage[] = [
      { role: 'system', content: options.systemPrompt },
      ...sanitizedHistory,
      { role: 'user', content: options.message.trim().slice(0, 2000) },
    ];

    const openAiTools = this.formatOpenAiTools(options.tools);
    const candidates = this.orderCandidates(
      providers,
      options.preferredProvider,
    );
    const errors: Array<{ provider: string; status?: number; message: string }> =
      [];

    for (const provider of candidates) {
      try {
        return await this.runConversationWithProvider(
          provider,
          baseMessages,
          openAiTools,
          options.executeTool,
          options.maxTokens ?? 700,
        );
      } catch (err: any) {
        errors.push({
          provider: provider.name,
          status: err?.status,
          message: err?.message || String(err),
        });

        if (err?.status === 429) {
          this.setCooldown(provider.name, err?.retryAfter);
        }

        this.logger.warn(
          `[AI Switcher] Provider "${provider.name}" failed (${err?.status || err?.name || 'error'}): ${err?.message || err}`,
        );
      }
    }

    const allRateLimited =
      errors.length > 0 && errors.every((e) => e.status === 429);

    const finalError: any = new Error(
      allRateLimited
        ? 'All configured free AI providers are temporarily rate-limited.'
        : 'All configured AI providers failed to respond.',
    );
    finalError.status = allRateLimited ? 429 : 503;
    finalError.details = errors;
    throw finalError;
  }
}
