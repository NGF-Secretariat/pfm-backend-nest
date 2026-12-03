import { Test, TestingModule } from '@nestjs/testing';
import { ChatService } from './chat.service';
import { PrismaService } from '../prisma/prisma.service';

describe('ChatService', () => {
  let service: ChatService;

  const mockPrismaService = {
    chatFaq: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 1,
          question: 'How do I explore state budget data?',
          answer: 'Visit the state-explorer page.',
          category: 'Budget',
          keywords: ['budget', 'state'],
        },
      ]),
      findUnique: jest.fn().mockImplementation(({ where }) => {
        if (where.id === 1) {
          return Promise.resolve({
            id: 1,
            question: 'How do I explore state budget data?',
            answer: 'Visit the state-explorer page.',
            category: 'Budget',
            keywords: ['budget', 'state'],
          });
        }
        return Promise.resolve(null);
      }),
    },
    state: {
      findFirst: jest.fn().mockResolvedValue({
        id: 1,
        name: 'Lagos',
        profile: null,
      }),
      findUnique: jest.fn().mockResolvedValue({
        id: 1,
        name: 'Lagos',
        profile: null,
      }),
    },
    actualExpenditure: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        const year = where.stateId_year.year;
        const amounts = {
          2022: 8000000000,
          2023: 9000000000,
          2024: 10000000000,
        };
        return Promise.resolve({
          stateId: where.stateId_year.stateId,
          year,
          amount: { toNumber: () => amounts[year] ?? 0 },
        });
      }),
      findMany: jest.fn().mockResolvedValue([
        { year: 2022 },
        { year: 2023 },
        { year: 2024 },
      ]),
    },
    budgetExpenditure: {
      findUnique: jest.fn().mockImplementation(({ where }) => {
        const year = where.stateId_year.year;
        const amounts = {
          2022: 10000000000,
          2023: 11000000000,
          2024: 12000000000,
        };
        return Promise.resolve({
          stateId: where.stateId_year.stateId,
          year,
          amount: { toNumber: () => amounts[year] ?? 0 },
        });
      }),
      findMany: jest.fn().mockResolvedValue([
        { year: 2022 },
        { year: 2023 },
        { year: 2024 },
      ]),
    },
    actualRevenue: {
      findUnique: jest.fn().mockResolvedValue({
        amount: { toNumber: () => 7000000000 },
      }),
    },
    budgetRevenue: {
      findUnique: jest.fn().mockResolvedValue({
        amount: { toNumber: () => 9000000000 },
      }),
    },
    publicFinanceActual: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    publicFinanceBudget: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
    zoneOriginalBudget: {
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ChatService,
        {
          provide: PrismaService,
          useValue: mockPrismaService,
        },
      ],
    }).compile();

    service = module.get<ChatService>(ChatService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should return suggestions on greeting', async () => {
    const res = await service.getResponse('hello');
    expect(res.reply).toContain('Hello!');
    expect(res.options).toBeDefined();
    expect(res.options?.length).toBeGreaterThan(0);
  });

  it('should return matching response list on search query', async () => {
    const res = await service.getResponse('budget');
    expect(res.options).toBeDefined();
    expect(res.options?.[0].label).toBe('How do I explore state budget data?');
  });

  it('should return full answer on selection by faqId', async () => {
    const res = await service.getResponse(undefined, 1);
    expect(res.reply).toBe('Visit the state-explorer page.');
    expect(res.selectedFaq?.id).toBe(1);
  });

  it('should understand a multi-year budget performance prompt', async () => {
    const res = await service.getResponse('Lagos budget performance over the last 3 years');

    expect(res.reply).toContain('Lagos');
    expect(res.reply).toContain('2022');
    expect(res.reply).toContain('2023');
    expect(res.reply).toContain('2024');
    expect(res.reply).toContain('Budget Performance');
  });
});
