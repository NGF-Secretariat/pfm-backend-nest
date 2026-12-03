import { AiProviderService } from './ai-provider.service';

describe('AiProviderService', () => {
  const originalEnv = { ...process.env };
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      AI_PROVIDERS: 'groq,gemini',
      AI_STRATEGY: 'fallback',
      GROQ_API_KEY: 'test-groq-key',
      GEMINI_API_KEY: 'test-gemini-key',
    };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('fails over from groq (429) to gemini and places groq in cooldown', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Headers({ 'retry-after': '30' }),
        text: async () => 'Rate limit exceeded',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          model: 'gemini-2.5-flash',
          choices: [{ message: { content: 'Answer from Gemini' } }],
        }),
      });

    global.fetch = fetchMock as any;

    const service = new AiProviderService();
    const result = await service.generateReply({
      message: 'What is IGR?',
      systemPrompt: 'Test prompt',
    });

    expect(result.provider).toBe('gemini');
    expect(result.reply).toBe('Answer from Gemini');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const status = service.getStatus();
    const groqStatus = status.providers.find((p) => p.name === 'groq');
    expect(groqStatus?.status).toContain('cooldown');
  });

  it('alternates providers in round-robin mode', async () => {
    process.env.AI_STRATEGY = 'round-robin';

    const fetchMock = jest.fn().mockImplementation((url: string) => {
      const isGroq = url.includes('groq.com');
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          model: isGroq ? 'llama-3.3-70b-versatile' : 'gemini-2.5-flash',
          choices: [
            { message: { content: isGroq ? 'From Groq' : 'From Gemini' } },
          ],
        }),
      });
    });

    global.fetch = fetchMock as any;

    const service = new AiProviderService();
    const first = await service.generateReply({
      message: 'Q1',
      systemPrompt: 'Test',
    });
    const second = await service.generateReply({
      message: 'Q2',
      systemPrompt: 'Test',
    });
    const third = await service.generateReply({
      message: 'Q3',
      systemPrompt: 'Test',
    });

    expect(first.provider).toBe('groq');
    expect(second.provider).toBe('gemini');
    expect(third.provider).toBe('groq');
  });

  it('executes MCP tools during a tool-calling turn', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          model: 'llama-3.3-70b-versatile',
          choices: [
            {
              message: {
                content: null,
                tool_calls: [
                  {
                    id: 'call_1',
                    type: 'function',
                    function: {
                      name: 'get_state_profile',
                      arguments: JSON.stringify({ slug: 'lagos' }),
                    },
                  },
                ],
              },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          model: 'llama-3.3-70b-versatile',
          choices: [
            {
              message: {
                content: 'Lagos State has a population of 15 million.',
              },
            },
          ],
        }),
      });

    global.fetch = fetchMock as any;

    const executeTool = jest
      .fn()
      .mockResolvedValue(JSON.stringify({ profile: { slug: 'lagos', population: 15000000 } }));

    const service = new AiProviderService();
    const result = await service.generateReply({
      message: 'Tell me about Lagos',
      systemPrompt: 'Test',
      tools: [
        {
          name: 'get_state_profile',
          description: 'Fetch a state profile',
          inputSchema: {
            type: 'object',
            properties: { slug: { type: 'string' } },
          },
        },
      ],
      executeTool,
    });

    expect(executeTool).toHaveBeenCalledWith('get_state_profile', {
      slug: 'lagos',
    });
    expect(result.toolsUsed).toEqual(['get_state_profile']);
    expect(result.reply).toContain('Lagos State');
  });
});
