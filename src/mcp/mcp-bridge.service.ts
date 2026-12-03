import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  AiProviderService,
  AiToolDefinition,
  ChatHistoryItem,
} from '../chat/ai-provider.service';

// Only expose public read-only MCP tools to anonymous website chatbot users.
// Admin tools like "get_users" are intentionally excluded.
const PUBLIC_CHAT_TOOLS = new Set([
  'get_health',
  'get_blog_posts',
  'get_blog_post',
  'get_state_profiles',
  'get_state_profile',
  'get_chat_faqs',
  'get_landing_page_summary',
  'chat_with_backend',
]);

const MCP_SYSTEM_PROMPT = `You are the AI assistant for the Nigeria Governors' Forum (NGF) Public Finance Database (PFM).
You have live read-only MCP tools connected to the NGF PostgreSQL database.
- Whenever a user asks about Nigerian state budgets, revenue, expenditure, population, state profiles, blog posts, or FAQs, call the appropriate MCP tool(s) first rather than guessing.
- Never fabricate budget figures or statistics. If a tool returns no data for a state/year, clearly state that the record is not available.
- Format monetary figures clearly in Nigerian Naira (₦) with readable Billion/Trillion summaries when helpful.
- Keep responses concise, accurate, and formatted cleanly in Markdown.`;

@Injectable()
export class McpBridgeService implements OnModuleDestroy {
  private readonly logger = new Logger(McpBridgeService.name);
  private client: Client | null = null;
  private transport: StdioClientTransport | null = null;
  private connectionPromise: Promise<void> | null = null;
  private cachedPublicTools: AiToolDefinition[] | null = null;

  constructor(private readonly aiProviderService: AiProviderService) {}

  async onModuleDestroy() {
    await this.disconnect();
  }

  private async disconnect() {
    const client = this.client;
    const transport = this.transport;
    this.client = null;
    this.transport = null;
    this.connectionPromise = null;
    this.cachedPublicTools = null;

    try {
      await client?.close();
    } catch {
      // ignore shutdown errors
    }
    try {
      await transport?.close();
    } catch {
      // ignore shutdown errors
    }
  }

  private resetConnection() {
    this.client = null;
    this.transport = null;
    this.connectionPromise = null;
    this.cachedPublicTools = null;
  }

  async sendChatRequest(
    message?: string,
    faqId?: number | string,
    options?: {
      history?: ChatHistoryItem[];
      provider?: string;
    },
  ) {
    await this.ensureConnected();

    // Direct FAQ / option click: answer directly via MCP without spending AI quota
    if (faqId !== undefined && faqId !== null) {
      return this.callChatWithBackendTool(message, faqId, options?.history);
    }

    // Free-text message: use free multi-provider AI + live MCP tools when configured
    if (message && this.aiProviderService.hasConfiguredProviders()) {
      try {
        const tools = await this.getPublicTools();
        const aiResult = await this.aiProviderService.generateReply({
          message,
          history: options?.history,
          systemPrompt: MCP_SYSTEM_PROMPT,
          preferredProvider: options?.provider,
          tools,
          executeTool: (toolName, args) =>
            this.executePublicTool(toolName, args),
        });

        return {
          reply: aiResult.reply,
          options: [],
          provider: aiResult.provider,
          model: aiResult.model,
          toolsUsed: aiResult.toolsUsed,
        };
      } catch (error: any) {
        this.logger.warn(
          `[MCP bridge] AI providers failed (${error?.message || error}); falling back to deterministic MCP tool.`,
        );
      }
    }

    return this.callChatWithBackendTool(message, faqId, options?.history);
  }

  private async getPublicTools(): Promise<AiToolDefinition[]> {
    if (this.cachedPublicTools) {
      return this.cachedPublicTools;
    }

    await this.ensureConnected();
    const listed = await this.client!.listTools();
    const rawTools = Array.isArray(listed?.tools) ? listed.tools : [];

    this.cachedPublicTools = rawTools
      .filter((t) => PUBLIC_CHAT_TOOLS.has(t.name))
      .map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema as Record<string, any> | undefined,
      }));

    return this.cachedPublicTools;
  }

  private async executePublicTool(
    name: string,
    args: Record<string, any>,
  ): Promise<string> {
    if (!PUBLIC_CHAT_TOOLS.has(name)) {
      return JSON.stringify({
        error: `Tool "${name}" is not allowed in public chat.`,
      });
    }

    await this.ensureConnected();
    this.logger.log(
      `[MCP bridge] AI -> MCP tool "${name}": ${JSON.stringify(args)}`,
    );

    const result = await this.client!.callTool({
      name,
      arguments: args || {},
    });

    const text = this.extractTextResponse(result);
    return text ?? JSON.stringify(result ?? { ok: true });
  }

  private async callChatWithBackendTool(
    message?: string,
    faqId?: number | string,
    history?: ChatHistoryItem[],
  ) {
    const payload = {
      ...(message ? { message } : {}),
      ...(faqId !== undefined ? { faqId } : {}),
      ...(Array.isArray(history) && history.length > 0 ? { history } : {}),
    };

    this.logger.log(
      `[MCP bridge] Backend request -> MCP: ${JSON.stringify(payload)}`,
    );

    const result = await this.client!.callTool({
      name: 'chat_with_backend',
      arguments: payload,
    });

    const textResponse = this.extractTextResponse(result);
    if (textResponse) {
      try {
        return JSON.parse(textResponse);
      } catch {
        this.logger.warn(
          `[MCP bridge] Could not parse tool text response as JSON: ${textResponse}`,
        );
        return {
          reply: textResponse,
        };
      }
    }

    return result ?? { ok: true };
  }

  private extractTextResponse(result: any): string | null {
    const content = Array.isArray(result?.content) ? result.content : [];
    const textEntry = content.find(
      (entry: any) => entry?.type === 'text' && typeof entry?.text === 'string',
    );

    return textEntry?.text ?? null;
  }

  private async ensureConnected() {
    if (this.client && this.transport) {
      return;
    }

    if (!this.connectionPromise) {
      this.connectionPromise = (async () => {
        const filteredEnv: Record<string, string> = {};
        for (const [key, value] of Object.entries(process.env)) {
          if (value !== undefined) {
            filteredEnv[key] = value;
          }
        }

        const transport = new StdioClientTransport({
          command: 'npx',
          args: ['tsx', 'src/mcp/server.ts'],
          cwd: process.cwd(),
          env: filteredEnv,
          stderr: 'pipe',
        });

        const client = new Client(
          {
            name: 'pfm-backend-http-bridge',
            version: '1.0.0',
          },
          { capabilities: {} },
        );

        transport.stderr?.on('data', (chunk) => {
          const message = chunk.toString().trim();
          if (message) {
            this.logger.log(`[MCP server] ${message}`);
          }
        });

        transport.onclose = () => {
          this.logger.warn('[MCP bridge] stdio transport closed; will reconnect on next request');
          this.resetConnection();
        };

        client.onerror = (error) => {
          this.logger.error('[MCP bridge] client error', error);
        };

        await client.connect(transport);

        this.transport = transport;
        this.client = client;

        this.logger.log('[MCP bridge] connected to MCP stdio server');
      })().catch((error) => {
        this.resetConnection();
        throw error;
      });
    }

    await this.connectionPromise;
  }
}
