import { ChatService } from './chat.service';
import { trimToCompleteSentences } from './db-search.engine';

describe('ChatService + DbSearchEngine (Zero-API-Key DB Search)', () => {
  const decimal = (n: number) => ({ toNumber: () => n });

  const mockPrisma: any = {
    chatFaq: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    state: {
      findMany: jest.fn().mockResolvedValue([
        { id: 1, name: 'Lagos', profile: null, zone: { id: 1, name: 'South West' } },
        { id: 2, name: 'Kano', profile: null, zone: { id: 2, name: 'North West' } },
      ]),
      findFirst: jest.fn().mockImplementation(({ where }) => {
        const name = where?.name?.equals?.toLowerCase();
        if (name === 'lagos') {
          return Promise.resolve({
            id: 1,
            name: 'Lagos',
            zone: { id: 1, name: 'South West' },
            profile: {
              slug: 'lagos',
              about: 'Lagos is Nigeria’s commercial hub.',
              population: '15,000,000',
              populationYear: '2024',
              gdp: '$100B',
              gdpYear: '2023',
              hdi: '0.68',
              hdiYear: '2023',
              website: 'https://lagosstate.gov.ng',
            },
          });
        }
        return Promise.resolve(null);
      }),
      findUnique: jest.fn().mockResolvedValue({
        id: 1,
        name: 'Lagos',
        zone: { id: 1, name: 'South West' },
        profile: {
          slug: 'lagos',
          about: 'Lagos is Nigeria’s commercial hub.',
          population: '15,000,000',
          gdp: '$100B',
        },
      }),
    },
    actualExpenditure: {
      findFirst: jest.fn().mockResolvedValue({ year: 2023 }),
      findUnique: jest.fn().mockResolvedValue({ amount: decimal(1_500_000_000_000) }),
      findMany: jest.fn().mockResolvedValue([
        { stateId: 1, year: 2023, amount: decimal(1_500_000_000_000), state: { id: 1, name: 'Lagos' } },
        { stateId: 2, year: 2023, amount: decimal(350_000_000_000), state: { id: 2, name: 'Kano' } },
      ]),
    },
    budgetExpenditure: {
      findFirst: jest.fn().mockResolvedValue({ year: 2023 }),
      findUnique: jest.fn().mockResolvedValue({ amount: decimal(1_760_000_000_000) }),
      findMany: jest.fn().mockResolvedValue([
        { stateId: 1, year: 2023, amount: decimal(1_760_000_000_000), state: { id: 1, name: 'Lagos' } },
        { stateId: 2, year: 2023, amount: decimal(400_000_000_000), state: { id: 2, name: 'Kano' } },
      ]),
    },
    actualRevenue: {
      findFirst: jest.fn().mockResolvedValue({ year: 2023 }),
      findUnique: jest.fn().mockResolvedValue({ amount: decimal(1_200_000_000_000) }),
      findMany: jest.fn().mockResolvedValue([
        { stateId: 1, year: 2023, amount: decimal(1_200_000_000_000), state: { id: 1, name: 'Lagos' } },
        { stateId: 2, year: 2023, amount: decimal(280_000_000_000), state: { id: 2, name: 'Kano' } },
      ]),
    },
    budgetRevenue: {
      findFirst: jest.fn().mockResolvedValue({ year: 2023 }),
      findUnique: jest.fn().mockResolvedValue({ amount: decimal(1_400_000_000_000) }),
      findMany: jest.fn().mockResolvedValue([
        { stateId: 1, year: 2023, amount: decimal(1_400_000_000_000) },
        { stateId: 2, year: 2023, amount: decimal(300_000_000_000) },
      ]),
    },
    nationalAggregate: {
      findFirst: jest.fn().mockResolvedValue({ year: 2023 }),
      findMany: jest.fn().mockResolvedValue([
        {
          year: 2023,
          originalRevenue: decimal(15_000_000_000_000),
          actualRevenue: decimal(12_500_000_000_000),
          originalExpenditure: decimal(18_000_000_000_000),
          actualExpenditure: decimal(14_400_000_000_000),
        },
      ]),
    },
    geoPoliticalZone: {
      findFirst: jest.fn().mockResolvedValue({
        id: 1,
        name: 'South West',
        states: [
          { id: 1, name: 'Lagos' },
          { id: 3, name: 'Ogun' },
        ],
      }),
    },
    zoneOriginalBudget: {
      findFirst: jest.fn().mockResolvedValue({ year: 2026 }),
      findMany: jest.fn().mockResolvedValue([
        { stateName: 'Lagos', originalBudget: decimal(2_200_000_000_000) },
        { stateName: 'Ogun', originalBudget: decimal(700_000_000_000) },
      ]),
    },
    expenditureByFunction: {
      findFirst: jest.fn().mockResolvedValue({ year: 2023 }),
      findMany: jest.fn().mockResolvedValue([
        {
          year: 2023,
          function: 'HEALTH',
          recurrent: decimal(500_000_000_000),
          capital: decimal(300_000_000_000),
          total: decimal(800_000_000_000),
        },
      ]),
    },
    expenditureByProgramme: {
      findFirst: jest.fn().mockResolvedValue({ year: 2023 }),
      findMany: jest.fn().mockResolvedValue([
        {
          year: 2023,
          programme: 'AGRICULTURE',
          recurrent: decimal(100_000_000_000),
          capital: decimal(250_000_000_000),
          total: decimal(350_000_000_000),
        },
      ]),
    },
    population: {
      findFirst: jest.fn().mockResolvedValue({ year: 2024, population: decimal(15_000_000) }),
      findMany: jest.fn().mockResolvedValue([
        { stateId: 1, year: 2023, population: decimal(15_000_000) },
        { stateId: 2, year: 2023, population: decimal(14_000_000) },
      ]),
    },
    populationExpenditureSummary: {
      findUnique: jest.fn().mockResolvedValue({
        stateId: 1,
        population2024: decimal(15_000_000),
        actualTotalExpenditure2023: decimal(1_500_000_000_000),
        perCapitaExpenditure2023: decimal(100_000),
      }),
    },
    publicFinanceItem: {
      findMany: jest.fn().mockResolvedValue([
        { id: 10, code: '1201', description: 'Internally Generated Revenue (IGR)' },
      ]),
    },
    publicFinanceActual: {
      findFirst: jest.fn().mockResolvedValue({ year: 2023 }),
      findMany: jest.fn().mockResolvedValue([
        {
          stateId: 1,
          year: 2023,
          itemId: 10,
          amount: decimal(800_000_000_000),
          item: { id: 10, description: 'Internally Generated Revenue (IGR)' },
        },
      ]),
    },
    publicFinanceBudget: {
      findFirst: jest.fn().mockResolvedValue({ year: 2023 }),
      findMany: jest.fn().mockResolvedValue([
        {
          stateId: 1,
          year: 2023,
          itemId: 10,
          amount: decimal(900_000_000_000),
          item: { id: 10, description: 'Internally Generated Revenue (IGR)' },
        },
      ]),
    },
    blogPost: {
      findMany: jest.fn().mockResolvedValue([
        {
          slug: 'tax-reform-2025',
          title: 'Understanding State Tax Reform',
          date: '2025-05-01',
          author: 'NGF Secretariat',
          excerpt: 'How states are growing IGR sustainably.',
        },
      ]),
      findUnique: jest.fn().mockResolvedValue({
        slug: 'tax-reform-2025',
        title: 'Understanding State Tax Reform',
        date: '2025-05-01',
        author: 'NGF Secretariat',
        excerpt: 'How states are growing IGR sustainably.',
      }),
    },
  };

  let service: ChatService;

  beforeEach(() => {
    service = new ChatService(mockPrisma);
  });

  it('compares multiple states side-by-side in a Markdown table', async () => {
    const res = await service.getResponse('Compare Lagos and Kano in 2023');
    expect(res.reply).toContain('State Comparison (2023)');
    expect(res.reply).toContain('**Lagos**');
    expect(res.reply).toContain('**Kano**');
    expect(res.options?.length).toBe(2);
    expect(res.chart?.items.length).toBe(2);
    expect(res.links?.[0]?.href).toBe(
      '/group-explorer?type=actual&year=2023&states=LAGOS%2CKANO&categories=all',
    );
  });

  it('ranks top states by actual revenue', async () => {
    const res = await service.getResponse('Top 2 states by actual revenue in 2023');
    expect(res.reply).toContain('Highest Actual Revenue (2023)');
    expect(res.reply).toContain('**Lagos**');
    expect(res.reply).toContain('₦1.20T');
    expect(res.chart?.items.length).toBe(2);
    expect(res.links?.[0]?.href).toContain('/rank-data?');
  });

  it('returns national aggregate totals', async () => {
    const res = await service.getResponse('Show national aggregate budget for 2023');
    expect(res.reply).toContain('National Aggregate Public Finance Summary');
    expect(res.reply).toContain('80.0%');
  });

  it('returns geo-political zone breakdown', async () => {
    const res = await service.getResponse('South West states budget');
    expect(res.reply).toContain('South West Geo-Political Zone');
    expect(res.reply).toContain('**Lagos**');
    expect(res.reply).toContain('**Ogun**');
  });

  it('returns sector/function and programme expenditure tables', async () => {
    const res = await service.getResponse('Health and Agriculture spending in 2023');
    expect(res.reply).toContain('Expenditure by Function (2023)');
    expect(res.reply).toContain('**Health**');
    expect(res.reply).toContain('Expenditure by Programme (2023)');
    expect(res.reply).toContain('**Agriculture**');
  });

  it('returns state profile & demographics', async () => {
    const res = await service.getResponse('Tell me about Lagos population and GDP');
    expect(res.reply).toContain('Lagos State Profile');
    expect(res.reply).toContain('$100B');
    expect(res.reply).toContain('15,000,000');
  });

  it('searches specific public finance line items like IGR', async () => {
    const res = await service.getResponse('What was Lagos IGR in 2023?');
    expect(res.reply).toContain('Lagos State — Line-Item Breakdown (2023)');
    expect(res.reply).toContain('Internally Generated Revenue (IGR)');
    expect(res.reply).toContain('₦800.00B');
  });

  it('searches blog posts and supports clicking blog composite options', async () => {
    const res = await service.getResponse('Articles about tax reform');
    expect(res.reply).toContain('Understanding State Tax Reform');
    expect(res.options?.[0]?.id).toBe('blog:tax-reform-2025');

    const detail = await service.getFaqById('blog:tax-reform-2025');
    expect(detail.reply).toContain('/blog-post/tax-reform-2025');
  });

  it('inherits state context from conversation history on follow-up questions', async () => {
    const res = await service.getResponse('What about 2024?', undefined, [
      { role: 'user', content: 'Show Lagos actual expenditure in 2023' },
      { role: 'assistant', content: 'Lagos State actual expenditure for 2023...' },
    ]);
    expect(res.reply).toContain('Lagos State (2024)');
  });

  it('trims long state descriptions at complete sentence boundaries without mid-sentence ellipsis', () => {
    const sample =
      'Adamawa State is in the North-East geopolitical zone of Nigeria, bordered by Borno to the north-west, Gombe to the west and Taraba to the south-west, while its eastern boundary forms part of the international border with Cameroon. Its capital is Yola and agriculture is a major economic driver.';
    const trimmed = trimToCompleteSentences(sample, 220);
    expect(trimmed).toBe(
      'Adamawa State is in the North-East geopolitical zone of Nigeria, bordered by Borno to the north-west, Gombe to the west and Taraba to the south-west, while its eastern boundary forms part of the international border with Cameroon.',
    );
    expect(trimmed.endsWith('...')).toBe(false);
  });
});
