import { Test, TestingModule } from '@nestjs/testing';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { McpBridgeService } from '../mcp/mcp-bridge.service';
import { AiProviderService } from './ai-provider.service';

describe('ChatController', () => {
  let controller: ChatController;

  const mockChatService = {
    getSuggestions: jest.fn().mockResolvedValue({
      reply: 'Hello! How can I help you?',
      options: [],
    }),
    getFaqById: jest.fn().mockResolvedValue({
      reply: 'Detailed answer',
    }),
    getResponse: jest.fn().mockResolvedValue({
      reply: 'Response message',
      options: [],
    }),
  };

  const mockMcpBridgeService = {
    sendChatRequest: jest.fn().mockResolvedValue({
      reply: 'MCP response',
      options: [],
    }),
  };

  const mockAiProviderService = {
    hasConfiguredProviders: jest.fn().mockReturnValue(false),
    generateReply: jest.fn(),
    getStatus: jest.fn().mockReturnValue({
      configured: false,
      strategy: 'fallback',
      providers: [],
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockAiProviderService.hasConfiguredProviders.mockReturnValue(false);

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ChatController],
      providers: [
        {
          provide: ChatService,
          useValue: mockChatService,
        },
        {
          provide: McpBridgeService,
          useValue: mockMcpBridgeService,
        },
        {
          provide: AiProviderService,
          useValue: mockAiProviderService,
        },
      ],
    }).compile();

    controller = module.get<ChatController>(ChatController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should handle sendMessage with message (fallback when no AI keys configured)', async () => {
    const res = await controller.sendMessage({ message: 'budget' });
    expect(mockChatService.getResponse).toHaveBeenCalledWith('budget', undefined);
    expect(res).toEqual({ reply: 'Response message', options: [] });
  });

  it('should handle sendMessage with faqId', async () => {
    const res = await controller.sendMessage({ faqId: 1 });
    expect(mockChatService.getResponse).toHaveBeenCalledWith(undefined, 1);
    expect(res).toEqual({ reply: 'Response message', options: [] });
  });

  it('should handle MCP chat requests with a message', async () => {
    const res = await controller.sendMcpMessage({ message: 'budget' });
    expect(mockMcpBridgeService.sendChatRequest).toHaveBeenCalledWith(
      'budget',
      undefined,
    );
    expect(res).toEqual({ reply: 'MCP response', options: [] });
  });

  it('should forward history and provider in MCP chat requests', async () => {
    const history = [{ role: 'user' as const, content: 'Hi' }];
    await controller.sendMcpMessage({
      message: 'Tell me about Lagos',
      history,
      provider: 'gemini',
    });
    expect(mockMcpBridgeService.sendChatRequest).toHaveBeenCalledWith(
      'Tell me about Lagos',
      undefined,
      { history, provider: 'gemini' },
    );
  });

  it('should handle MCP suggestions and FAQ routes', async () => {
    await controller.getMcpSuggestions();
    await controller.getMcpFaqById('4');

    expect(mockChatService.getSuggestions).toHaveBeenCalled();
    expect(mockChatService.getFaqById).toHaveBeenCalledWith(4);
  });

  it('should return AI provider status', () => {
    const status = controller.getProviders();
    expect(status).toEqual({
      configured: false,
      strategy: 'fallback',
      providers: [],
    });
  });
});
