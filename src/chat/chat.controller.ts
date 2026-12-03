import {
  Controller,
  Post,
  Get,
  BadRequestException,
  Body,
  Param,
  Logger,
} from '@nestjs/common';
import { ChatService } from './chat.service';
import { McpBridgeService } from '../mcp/mcp-bridge.service';
import { AiProviderService, ChatHistoryItem } from './ai-provider.service';

interface ChatRequestBody {
  message?: string;
  faqId?: number | string;
  history?: ChatHistoryItem[];
  provider?: string;
}

const API_SYSTEM_PROMPT = `You are the AI assistant for the Nigeria Governors' Forum (NGF) Public Finance Database (PFM).
Help users understand Nigerian state public finance concepts, budgets, revenue (IGR), expenditure, and how to use the platform.
Never invent exact budget figures—if exact numbers are needed, direct the user to the State Explorer or ask for a specific state and year.
Keep responses clear, concise, and formatted cleanly in Markdown.`;

@Controller('chat')
export class ChatController {
  private readonly logger = new Logger(ChatController.name);

  constructor(
    private readonly chatService: ChatService,
    private readonly mcpBridgeService: McpBridgeService,
    private readonly aiProviderService: AiProviderService,
  ) {}

  @Get('providers')
  getProviders() {
    return this.aiProviderService.getStatus();
  }

  @Get('mcp/providers')
  getMcpProviders() {
    return this.aiProviderService.getStatus();
  }

  @Get('suggestions')
  async getSuggestions() {
    return this.chatService.getSuggestions();
  }

  @Get('mcp/suggestions')
  async getMcpSuggestions() {
    return this.chatService.getSuggestions();
  }

  @Get('faq/:id')
  async getFaqById(@Param('id') id: string) {
    const numId = parseInt(id, 10);
    return this.chatService.getFaqById(
      !isNaN(numId) && /^\d+$/.test(id) ? numId : id,
    );
  }

  @Get('mcp/faq/:id')
  async getMcpFaqById(@Param('id') id: string) {
    const numId = parseInt(id, 10);
    return this.chatService.getFaqById(
      !isNaN(numId) && /^\d+$/.test(id) ? numId : id,
    );
  }

  private validateChatBody(body: ChatRequestBody) {
    if (
      body?.faqId === undefined &&
      (!body?.message ||
        typeof body.message !== 'string' ||
        !body.message.trim())
    ) {
      throw new BadRequestException('A message or faqId must be provided.');
    }

    if (body.message && body.message.length > 2000) {
      throw new BadRequestException(
        'Message must contain at most 2000 characters.',
      );
    }
  }

  @Post()
  async sendMessage(@Body() body: ChatRequestBody) {
    this.validateChatBody(body);

    const trimmedMessage = body.message?.trim();

    if (
      body.faqId === undefined &&
      trimmedMessage &&
      this.aiProviderService.hasConfiguredProviders()
    ) {
      try {
        const aiResult = await this.aiProviderService.generateReply({
          message: trimmedMessage,
          history: body.history,
          systemPrompt: API_SYSTEM_PROMPT,
          preferredProvider: body.provider,
        });

        return {
          reply: aiResult.reply,
          options: [],
          provider: aiResult.provider,
          model: aiResult.model,
        };
      } catch (err: any) {
        this.logger.warn(
          `[API chat] AI providers failed (${err?.message || err}); falling back to FAQ/DB chat service.`,
        );
      }
    }

    if (Array.isArray(body.history) && body.history.length > 0) {
      return this.chatService.getResponse(
        trimmedMessage,
        body.faqId,
        body.history,
      );
    }

    return this.chatService.getResponse(trimmedMessage, body.faqId);
  }

  @Post('mcp')
  async sendMcpMessage(@Body() body: ChatRequestBody) {
    this.validateChatBody(body);

    const hasOptions =
      (Array.isArray(body.history) && body.history.length > 0) ||
      Boolean(body.provider);

    if (hasOptions) {
      return this.mcpBridgeService.sendChatRequest(
        body.message?.trim(),
        body.faqId,
        {
          history: body.history,
          provider: body.provider,
        },
      );
    }

    return this.mcpBridgeService.sendChatRequest(
      body.message?.trim(),
      body.faqId,
    );
  }
}
