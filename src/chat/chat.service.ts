import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { ChatHistoryItem } from './ai-provider.service';
import {
  buildGroupExplorerUrl,
  buildStateExplorerUrl,
  DbSearchEngine,
  formatNairaShort,
  trimToCompleteSentences,
} from './db-search.engine';

export interface ChatOption {
  id: number | string;
  label: string;
  category?: string | null;
}

export interface ChatDeepLink {
  label: string;
  href: string;
}

export interface ChatChartItem {
  label: string;
  value: number;
  formattedValue?: string;
  secondaryValue?: number;
  secondaryFormattedValue?: string;
}

export interface ChatChartData {
  title: string;
  primaryLabel?: string;
  secondaryLabel?: string;
  items: ChatChartItem[];
}

export interface ChatResponseDto {
  reply: string;
  options?: ChatOption[];
  links?: ChatDeepLink[];
  chart?: ChatChartData;
  selectedFaq?: {
    id: number | string;
    question: string;
    answer: string;
    category?: string | null;
  };
}

export type ChatIntent = {
  state?: string;
  year?: number;
  metric?:
    | 'actual_expenditure'
    | 'budget_expenditure'
    | 'actual_revenue'
    | 'budget_revenue';
};

@Injectable()
export class ChatService {
  private readonly dbSearch: DbSearchEngine;

  constructor(private readonly prisma: PrismaService) {
    this.dbSearch = new DbSearchEngine(prisma);
  }

  private readonly states = [
    'Abia',
    'Adamawa',
    'Akwa Ibom',
    'Anambra',
    'Bauchi',
    'Bayelsa',
    'Benue',
    'Borno',
    'Cross River',
    'Delta',
    'Ebonyi',
    'Edo',
    'Ekiti',
    'Enugu',
    'Gombe',
    'Imo',
    'Jigawa',
    'Kaduna',
    'Kano',
    'Katsina',
    'Kebbi',
    'Kogi',
    'Kwara',
    'Lagos',
    'Nasarawa',
    'Niger',
    'Ogun',
    'Ondo',
    'Osun',
    'Oyo',
    'Plateau',
    'Rivers',
    'Sokoto',
    'Taraba',
    'Yobe',
    'Zamfara',
  ];

  private readonly stopWords = new Set([
    'a',
    'about',
    'an',
    'and',
    'are',
    'as',
    'at',
    'be',
    'by',
    'can',
    'could',
    'did',
    'do',
    'does',
    'for',
    'from',
    'how',
    'i',
    'in',
    'is',
    'it',
    'me',
    'my',
    'of',
    'on',
    'or',
    'please',
    'show',
    'tell',
    'the',
    'this',
    'to',
    'what',
    'where',
    'which',
    'who',
    'with',
    'would',
    'you',
  ]);

  /**
   * Helper to format amounts in Nigerian Naira with readable scale (~₦X Billion/Trillion)
   */
  private formatNaira(amount: number | null | undefined): string {
    if (amount === null || amount === undefined || isNaN(amount)) {
      return 'Data not available in records';
    }

    const formattedFull = new Intl.NumberFormat('en-NG', {
      style: 'currency',
      currency: 'NGN',
      maximumFractionDigits: 2,
    }).format(amount);

    let short = '';
    const abs = Math.abs(amount);
    if (abs >= 1e12) {
      short = ` (₦${(amount / 1e12).toFixed(2)} Trillion)`;
    } else if (abs >= 1e9) {
      short = ` (₦${(amount / 1e9).toFixed(2)} Billion)`;
    } else if (abs >= 1e6) {
      short = ` (₦${(amount / 1e6).toFixed(2)} Million)`;
    }

    return `${formattedFull}${short}`;
  }

  /**
   * Helper to extract state name if present in query
   */
  private detectState(text: string): string | null {
    const lower = text.toLowerCase();
    for (const state of this.states) {
      const regex = new RegExp(`\\b${state.toLowerCase()}\\b`, 'i');
      if (regex.test(lower)) {
        return state;
      }
    }
    return null;
  }

  /**
   * Helper to extract 4-digit year if present in query
   */
  private detectYear(text: string): number | null {
    const match = text.match(/\b(201\d|202\d)\b/);
    return match ? parseInt(match[1], 10) : null;
  }

  /**
   * Helper to detect a multi-year prompt such as "last 3 years".
   */
  private detectYearRange(text: string): number | null {
    const match =
      text.match(/(?:over|in|during|for)\s+(?:the\s+)?last\s+(\d+)\s+years?/i) ||
      text.match(/(?:over|in|during|for)\s+(?:the\s+)?previous\s+(\d+)\s+years?/i) ||
      text.match(/\b(\d+)\s*[- ]year\s+trend\b/i);

    return match ? parseInt(match[1], 10) : null;
  }

  /**
   * Check whether a message asks for a budget-performance comparison.
   */
  private isBudgetPerformanceQuestion(text: string): boolean {
    return /(budget.*performance|performance.*budget|budgeted\s+vs\s+actual|budget.*actual|execution\s+rate|budget\s+performance)/i.test(
      text,
    );
  }

  /**
   * Helper to retrieve financial figures for a given state and year from Prisma
   */
  private async getStateFinancialData(
    stateId: number,
    stateName: string,
    year: number,
  ) {
    // 1. Actual Expenditure
    let actualExp: number | null = null;
    const aeRecord = await this.prisma.actualExpenditure.findUnique({
      where: { stateId_year: { stateId, year } },
    });
    if (aeRecord) {
      actualExp = aeRecord.amount.toNumber();
    } else {
      const pfaRecord = await this.prisma.publicFinanceActual.findFirst({
        where: {
          stateId,
          year,
          item: {
            description: { in: ['TOTAL EXPENDITURE', 'Total Expenditure'] },
          },
        },
      });
      if (pfaRecord) {
        actualExp = pfaRecord.amount.toNumber();
      }
    }

    // 2. Budget Expenditure
    let budgetExp: number | null = null;
    const beRecord = await this.prisma.budgetExpenditure.findUnique({
      where: { stateId_year: { stateId, year } },
    });
    if (beRecord) {
      budgetExp = beRecord.amount.toNumber();
    } else {
      const pfbRecord = await this.prisma.publicFinanceBudget.findFirst({
        where: {
          stateId,
          year,
          item: {
            description: {
              in: [
                'TOTAL EXPENDITURE',
                'Total Expenditure',
                'Budgeted Expenditure',
              ],
            },
          },
        },
      });
      if (pfbRecord) {
        budgetExp = pfbRecord.amount.toNumber();
      } else {
        const zoneBudget = await this.prisma.zoneOriginalBudget.findFirst({
          where: {
            stateName: { equals: stateName, mode: 'insensitive' },
            year,
          },
        });
        if (zoneBudget) {
          budgetExp = zoneBudget.originalBudget.toNumber();
        }
      }
    }

    // 3. Actual Revenue
    let actualRev: number | null = null;
    const arRecord = await this.prisma.actualRevenue.findUnique({
      where: { stateId_year: { stateId, year } },
    });
    if (arRecord) {
      actualRev = arRecord.amount.toNumber();
    } else {
      const pfaRev = await this.prisma.publicFinanceActual.findFirst({
        where: {
          stateId,
          year,
          item: {
            description: {
              in: [
                'Revenue',
                'Total Revenue (including Opening Balance)',
                'TOTAL REVENUE',
              ],
            },
          },
        },
      });
      if (pfaRev) {
        actualRev = pfaRev.amount.toNumber();
      }
    }

    // 4. Budget Revenue
    let budgetRev: number | null = null;
    const brRecord = await this.prisma.budgetRevenue.findUnique({
      where: { stateId_year: { stateId, year } },
    });
    if (brRecord) {
      budgetRev = brRecord.amount.toNumber();
    } else {
      const pfbRev = await this.prisma.publicFinanceBudget.findFirst({
        where: {
          stateId,
          year,
          item: {
            description: {
              in: [
                'Revenue',
                'Total Revenue (including Opening Balance)',
                'TOTAL REVENUE',
              ],
            },
          },
        },
      });
      if (pfbRev) {
        budgetRev = pfbRev.amount.toNumber();
      }
    }

    return {
      stateId,
      stateName,
      year,
      actualExpenditure: actualExp,
      budgetExpenditure: budgetExp,
      actualRevenue: actualRev,
      budgetRevenue: budgetRev,
    };
  }

  /**
   * Return a multi-year budget performance summary for a state.
   */
  private async handleStateBudgetPerformanceRange(
    stateId: number,
    stateName: string,
    yearsToShow: number,
  ): Promise<ChatResponseDto> {
    const state = await this.prisma.state.findUnique({
      where: { id: stateId },
      include: { profile: true },
    });

    if (!state) {
      return {
        reply: 'State records could not be found in the database.',
      };
    }

    const availableYears = new Set<number>();
    const [actualYears, budgetYears] = await Promise.all([
      this.prisma.actualExpenditure.findMany({
        where: { stateId },
        select: { year: true },
      }),
      this.prisma.budgetExpenditure.findMany({
        where: { stateId },
        select: { year: true },
      }),
    ]);

    actualYears.forEach(({ year }) => availableYears.add(year));
    budgetYears.forEach(({ year }) => availableYears.add(year));

    const orderedYears = Array.from(availableYears).sort((a, b) => a - b);
    const recentYears = orderedYears.slice(-yearsToShow);

    if (recentYears.length === 0) {
      return {
        reply: `I couldn’t find budget performance records for ${state.name} in the requested period.`,
      };
    }

    const rows = await Promise.all(
      recentYears.map(async (year) => {
        const data = await this.getStateFinancialData(stateId, stateName, year);
        const executionRate =
          data.actualExpenditure !== null &&
          data.budgetExpenditure !== null &&
          data.budgetExpenditure > 0
            ? ((data.actualExpenditure / data.budgetExpenditure) * 100).toFixed(2)
            : 'N/A';

        return {
          year,
          budget: data.budgetExpenditure,
          actual: data.actualExpenditure,
          executionRate,
        };
      }),
    );

    const stateTitle =
      state.name.charAt(0).toUpperCase() + state.name.slice(1).toLowerCase();
    const details = rows
      .map(
        (row) =>
          `- **${row.year}:** Budget ${this.formatNaira(row.budget)} | Actual ${this.formatNaira(row.actual)} | Budget Performance ${row.executionRate === 'N/A' ? 'N/A' : `${row.executionRate}%`}`,
      )
      .join('\n');

    const reply =
      `📊 ${stateTitle} State — Budget Performance Over the Last ${recentYears.length} Years\n\n` +
      details +
      `\n\nThis compares actual expenditure against the approved budget for each year in the selected period.`;

    const latestRangeYear = recentYears[recentYears.length - 1];
    const chartItems = rows
      .map((row) => ({
        label: String(row.year),
        value: row.actual ?? 0,
        formattedValue: formatNairaShort(row.actual),
        secondaryValue: row.budget ?? undefined,
        secondaryFormattedValue:
          row.budget !== null ? formatNairaShort(row.budget) : undefined,
      }))
      .filter((item) => item.value > 0 || (item.secondaryValue ?? 0) > 0);

    return {
      reply,
      chart:
        chartItems.length > 0
          ? {
              title: `${stateTitle} State — Multi-Year Budget vs Actual`,
              primaryLabel: 'Actual Exp.',
              secondaryLabel: 'Budget Exp.',
              items: chartItems,
            }
          : undefined,
      links: [
        {
          label: `Open ${stateTitle} in State Explorer`,
          href: buildStateExplorerUrl(state.name, state.profile?.slug),
        },
        {
          label: `View in Group Explorer (${latestRangeYear})`,
          href: buildGroupExplorerUrl({
            year: latestRangeYear,
            states: [state.name],
            type: 'actual',
          }),
        },
      ],
      selectedFaq: {
        id: `state:${stateId}:years:${recentYears.join('-')}:budget_performance`,
        question: `${stateTitle} State — Budget Performance Over the Last ${recentYears.length} Years`,
        answer: reply,
        category: 'Finance',
      },
      options: recentYears.map((year) => ({
        id: `state:${stateId}:year:${year}:expenditure_comparison`,
        label: `${stateTitle} State (${year}) — Budgeted vs Actual Expenditure`,
        category: 'Finance',
      })),
    };
  }

  /**
   * Return full answer when a specific state financial metric option is selected
   */
  private async handleStateMetricSelection(
    stateId: number,
    year: number,
    metric: string,
  ): Promise<ChatResponseDto> {
    const state = await this.prisma.state.findUnique({
      where: { id: stateId },
      include: { profile: true },
    });

    if (!state) {
      return {
        reply: "State records could not be found in the database.",
      };
    }

    const data = await this.getStateFinancialData(state.id, state.name, year);
    const stateTitle =
      state.name.charAt(0).toUpperCase() + state.name.slice(1).toLowerCase();

    const stateLinks: ChatDeepLink[] = [
      {
        label: `Open ${stateTitle} in State Explorer`,
        href: buildStateExplorerUrl(state.name, state.profile?.slug),
      },
      {
        label: `View in Group Explorer (${year})`,
        href: buildGroupExplorerUrl({
          year,
          states: [state.name],
          type: metric === 'budget_expenditure' ? 'budget' : 'actual',
        }),
      },
    ];

    const summaryChartItems: ChatChartItem[] = [
      ...(data.budgetExpenditure !== null
        ? [
            {
              label: 'Budget Exp.',
              value: data.budgetExpenditure,
              formattedValue: formatNairaShort(data.budgetExpenditure),
            },
          ]
        : []),
      ...(data.actualExpenditure !== null
        ? [
            {
              label: 'Actual Exp.',
              value: data.actualExpenditure,
              formattedValue: formatNairaShort(data.actualExpenditure),
            },
          ]
        : []),
      ...(data.actualRevenue !== null
        ? [
            {
              label: 'Actual Rev.',
              value: data.actualRevenue,
              formattedValue: formatNairaShort(data.actualRevenue),
            },
          ]
        : []),
    ];

    const stateChart: ChatChartData | undefined =
      summaryChartItems.length >= 2
        ? {
            title: `${stateTitle} State (${year}) Overview`,
            primaryLabel: 'Amount',
            items: summaryChartItems,
          }
        : undefined;

    // 1. Budgeted vs Actual Expenditure Comparison
    if (metric === 'expenditure_comparison' || metric === 'expenditure') {
      let executionRateStr = '';
      if (
        data.actualExpenditure !== null &&
        data.budgetExpenditure !== null &&
        data.budgetExpenditure > 0
      ) {
        const rate = (
          (data.actualExpenditure / data.budgetExpenditure) *
          100
        ).toFixed(2);
        executionRateStr = `\n- **Budget Performance (Execution Rate):** ${rate}%`;
      }

      const reply =
        `### 📊 ${stateTitle} State — Expenditure Details (${year})\n\n` +
        `- **Budgeted Expenditure:** ${this.formatNaira(data.budgetExpenditure)}\n` +
        `- **Actual Expenditure:** ${this.formatNaira(data.actualExpenditure)}` +
        executionRateStr +
        `\n\n**Additional Verified Figures (${year}):**\n\n` +
        `- **Actual Revenue:** ${this.formatNaira(data.actualRevenue)}\n\n` +
        `Data source: NGF Public Financial Management Portal (verified state records).`;

      return {
        reply,
        chart: stateChart,
        links: stateLinks,
        selectedFaq: {
          id: `state:${stateId}:year:${year}:expenditure_comparison`,
          question: `${stateTitle} State (${year}) - Budgeted vs Actual Expenditure`,
          answer: reply,
          category: 'Finance',
        },
        options: [
          {
            id: `state:${stateId}:year:${year}:summary`,
            label: `${stateTitle} State (${year}) - Full Financial Summary`,
            category: 'Finance',
          },
          {
            id: `state:${stateId}:year:${year}:actual_revenue`,
            label: `${stateTitle} State (${year}) - Actual Revenue Details`,
            category: 'Finance',
          },
        ],
      };
    }

    // 2. Budgeted Expenditure Only
    if (metric === 'budget_expenditure') {
      const reply =
        `### 📊 ${stateTitle} State — Budgeted Expenditure (${year})\n\n` +
        `- **Budgeted Expenditure:** ${this.formatNaira(data.budgetExpenditure)}\n\n` +
        `Source: Approved State Appropriation Budget on the NGF portal.`;

      return {
        reply,
        links: stateLinks,
        selectedFaq: {
          id: `state:${stateId}:year:${year}:budget_expenditure`,
          question: `${stateTitle} State (${year}) - Budgeted Expenditure`,
          answer: reply,
          category: 'Finance',
        },
        options: [
          {
            id: `state:${stateId}:year:${year}:actual_expenditure`,
            label: `${stateTitle} State (${year}) - Actual Expenditure`,
            category: 'Finance',
          },
          {
            id: `state:${stateId}:year:${year}:expenditure_comparison`,
            label: `${stateTitle} State (${year}) - Compare Budgeted vs Actual`,
            category: 'Finance',
          },
        ],
      };
    }

    // 3. Actual Expenditure Only
    if (metric === 'actual_expenditure') {
      const reply =
        `### 📊 ${stateTitle} State — Actual Expenditure (${year})\n\n` +
        `- **Actual Expenditure:** ${this.formatNaira(data.actualExpenditure)}\n\n` +
        `Source: Audited Financial Statements on the NGF portal.`;

      return {
        reply,
        links: stateLinks,
        selectedFaq: {
          id: `state:${stateId}:year:${year}:actual_expenditure`,
          question: `${stateTitle} State (${year}) - Actual Expenditure`,
          answer: reply,
          category: 'Finance',
        },
        options: [
          {
            id: `state:${stateId}:year:${year}:budget_expenditure`,
            label: `${stateTitle} State (${year}) - Budgeted Expenditure`,
            category: 'Finance',
          },
          {
            id: `state:${stateId}:year:${year}:expenditure_comparison`,
            label: `${stateTitle} State (${year}) - Compare Budgeted vs Actual`,
            category: 'Finance',
          },
        ],
      };
    }

    // 4. Actual Revenue
    if (metric === 'actual_revenue') {
      const reply =
        `### 📊 ${stateTitle} State — Actual Revenue (${year})\n\n` +
        `- **Actual Revenue:** ${this.formatNaira(data.actualRevenue)}\n\n` +
        `Source: Audited Public Finance Records on the NGF portal.`;

      return {
        reply,
        links: stateLinks,
        selectedFaq: {
          id: `state:${stateId}:year:${year}:actual_revenue`,
          question: `${stateTitle} State (${year}) - Actual Revenue`,
          answer: reply,
          category: 'Finance',
        },
        options: [
          {
            id: `state:${stateId}:year:${year}:expenditure_comparison`,
            label: `${stateTitle} State (${year}) - Budgeted vs Actual Expenditure`,
            category: 'Finance',
          },
        ],
      };
    }

    // 5. Complete Financial Summary
    const aboutSummary = state.profile?.about
      ? trimToCompleteSentences(state.profile.about, 320)
      : '';

    const reply =
      `### 📊 ${stateTitle} State — Complete Financial Summary (${year})\n\n` +
      `- **Budgeted Expenditure:** ${this.formatNaira(data.budgetExpenditure)}\n` +
      `- **Actual Expenditure:** ${this.formatNaira(data.actualExpenditure)}\n` +
      `- **Actual Revenue:** ${this.formatNaira(data.actualRevenue)}` +
      (aboutSummary
        ? `\n\n**About ${stateTitle} State:**\n\n${aboutSummary}`
        : '') +
      `\n\nExplore interactive charts on the [NGF State Explorer](https://www.publicfinance.ngf.org.ng/state-explorer).`;

    return {
      reply,
      chart: stateChart,
      links: stateLinks,
      selectedFaq: {
        id: `state:${stateId}:year:${year}:summary`,
        question: `${stateTitle} State (${year}) - Complete Financial Summary`,
        answer: reply,
        category: 'Finance',
      },
      options: [
        {
          id: `state:${stateId}:year:${year}:expenditure_comparison`,
          label: `${stateTitle} State (${year}) - Budgeted vs Actual Expenditure`,
          category: 'Finance',
        },
      ],
    };
  }

  /**
   * Return initial suggestions/prompts when the chat is opened.
   */
  async getSuggestions(): Promise<ChatResponseDto> {
    const faqs = await this.prisma.chatFaq.findMany({
      take: 5,
      orderBy: { id: 'asc' },
    });

    return {
      reply:
        'Hello! 👋 How can I help you today? You can select a topic below or ask about any state and fiscal year:',
      options: faqs.map((f) => ({
        id: f.id,
        label: f.question,
        category: f.category,
      })),
    };
  }

  /**
   * Return the full answer for a selected FAQ by its ID or composite key.
   */
  async getFaqById(faqId: number | string): Promise<ChatResponseDto> {
    // 1. If it's a composite state metric key (e.g. state:28:year:2022:expenditure_comparison)
    if (typeof faqId === 'string' && faqId.startsWith('state:')) {
      const match = faqId.match(/^state:(\d+):year:(\d+):([a-z_]+)$/);
      if (match) {
        const stateId = parseInt(match[1], 10);
        const year = parseInt(match[2], 10);
        const metric = match[3];
        return this.handleStateMetricSelection(stateId, year, metric);
      }
    }

    // 1b. Composite keys from DbSearchEngine (blog:<slug>, profile:<stateId>, zone:<id>:<year>, national:<year>)
    if (typeof faqId === 'string') {
      const compositeResult = await this.dbSearch.handleCompositeSelection(faqId);
      if (compositeResult) {
        return compositeResult;
      }
    }

    // 2. Otherwise look up in ChatFaq model
    const numId = typeof faqId === 'number' ? faqId : parseInt(faqId, 10);
    if (!isNaN(numId)) {
      const faq = await this.prisma.chatFaq.findUnique({
        where: { id: numId },
      });

      if (faq) {
        const related = await this.prisma.chatFaq.findMany({
          where: {
            id: { not: faq.id },
            ...(faq.category ? { category: faq.category } : {}),
          },
          take: 3,
        });

        const followUpOptions =
          related.length > 0
            ? related
            : await this.prisma.chatFaq.findMany({
                where: { id: { not: faq.id } },
                take: 3,
              });

        return {
          reply: faq.answer,
          selectedFaq: {
            id: faq.id,
            question: faq.question,
            answer: faq.answer,
            category: faq.category,
          },
          options: followUpOptions.map((f) => ({
            id: f.id,
            label: f.question,
            category: f.category,
          })),
        };
      }
    }

    // Fallback if not found
    const fallbackFaqs = await this.prisma.chatFaq.findMany({ take: 4 });
    return {
      reply:
        "I'm sorry, I couldn't find the details for that selection. Please select one of the following:",
      options: fallbackFaqs.map((f) => ({
        id: f.id,
        label: f.question,
        category: f.category,
      })),
    };
  }

  /**
   * Process a user message or direct selection.
   * - Checks Prisma models (State, ActualExpenditure, BudgetExpenditure, ChatFaq).
   * - Returns list of candidate responses when a question or search is asked.
   * - Returns the full answer when an option is selected.
   */
  async getResponse(
    message?: string,
    faqId?: number | string,
    history?: ChatHistoryItem[],
  ): Promise<ChatResponseDto> {
    // 1. Explicit selection by ID / composite key
    if (faqId !== undefined && faqId !== null) {
      return this.getFaqById(faqId);
    }

    if (!message || !message.trim()) {
      return this.getSuggestions();
    }

    const trimmed = message.trim();
    const text = trimmed.toLowerCase();

    // 2. Direct numeric ID selection (e.g. typing "1", "2", "#3", "option 2")
    const numericMatch = text.match(/^(?:option\s*|no\.?\s*|#\s*)?(\d+)$/i);
    if (numericMatch) {
      const id = parseInt(numericMatch[1], 10);
      const exists = await this.prisma.chatFaq.findUnique({
        where: { id },
      });
      if (exists) {
        return this.getFaqById(id);
      }
    }

    // 3. Greeting check
    if (
      /^(hi|hello|hey|good day|good morning|good afternoon|good evening|howdy)\b/i.test(
        text,
      )
    ) {
      return this.getSuggestions();
    }

    const detectedStates = this.dbSearch.detectStates(trimmed);
    const explicitYear = this.dbSearch.detectYear(trimmed);
    const detectedZone = this.dbSearch.detectZone(trimmed);
    const { lastState, lastYear } =
      this.dbSearch.extractContextFromHistory(history);

    // 4a. MULTI-STATE COMPARISON (e.g. "Compare Lagos and Kano in 2023")
    if (detectedStates.length >= 2) {
      const comparison = await this.dbSearch.handleStateComparison(
        detectedStates,
        explicitYear ?? lastYear,
      );
      if (comparison) {
        return comparison;
      }
    }

    // 4b. RANKINGS / TOP & BOTTOM STATES (when no specific state is named)
    if (detectedStates.length === 0) {
      const ranking = await this.dbSearch.handleRankings(text, explicitYear);
      if (ranking) {
        return ranking;
      }

      // 4c. NATIONAL AGGREGATES (Nigeria overall revenue & expenditure)
      if (
        /\b(national|nigeria|all\s+states|federation|aggregate|overall\s+budget|total\s+country)\b/i.test(
          text,
        ) &&
        !this.dbSearch.isBlogQuery(text)
      ) {
        const national = await this.dbSearch.handleNationalAggregate(explicitYear);
        if (national) {
          return national;
        }
      }

      // 4d. GEO-POLITICAL ZONE BREAKDOWN
      if (detectedZone) {
        const zoneRes = await this.dbSearch.handleZoneQuery(
          detectedZone,
          explicitYear,
        );
        if (zoneRes) {
          return zoneRes;
        }
      }

      // 4e. SECTOR / FUNCTION & PROGRAMME EXPENDITURE
      const sectorRes = await this.dbSearch.handleSectorOrProgrammeQuery(
        text,
        explicitYear,
      );
      if (sectorRes) {
        return sectorRes;
      }

      // 4f. BLOG POSTS / ARTICLES
      if (this.dbSearch.isBlogQuery(text)) {
        const blogRes = await this.dbSearch.searchBlogPosts(text);
        if (blogRes) {
          return blogRes;
        }
      }
    }

    // 4g. SINGLE-STATE FINANCIAL & PROFILE QUERIES
    // Also inherit the previously discussed state on short follow-ups like
    // "What about 2024?", "What is its population?", or "Show actual revenue".
    const looksLikeFollowUp =
      detectedStates.length === 0 &&
      Boolean(lastState) &&
      (Boolean(explicitYear) ||
        /\b(it|its|their|that\s+state|what\s+about|how\s+about|and\s+for)\b/i.test(
          text,
        ));

    const detectedState =
      detectedStates[0] ?? (looksLikeFollowUp ? lastState : null);

    if (detectedState) {
      const state = await this.prisma.state.findFirst({
        where: { name: { equals: detectedState, mode: 'insensitive' } },
        include: { profile: true, zone: true },
      });

      if (state) {
        const stateTitle =
          state.name.charAt(0).toUpperCase() + state.name.slice(1).toLowerCase();

        // Multi-year budget performance (e.g. "Lagos budget performance over the last 3 years")
        if (
          this.isBudgetPerformanceQuestion(text) &&
          this.detectYearRange(text) !== null
        ) {
          return this.handleStateBudgetPerformanceRange(
            state.id,
            state.name,
            this.detectYearRange(text)!,
          );
        }

        // State profile & demographics (population, GDP, HDI, area, website, about)
        if (
          this.dbSearch.isProfileOrDemographicsQuestion(text) &&
          !/\b(budgeted\s+vs\s+actual|actual\s+expenditure|budgeted\s+expenditure|actual\s+revenue)\b/i.test(
            text,
          )
        ) {
          return this.dbSearch.handleStateProfile(state, explicitYear);
        }

        // Specific finance line-item lookup (IGR, FAAC, VAT, capital, recurrent, personnel, debt, etc.)
        const lineItemResult = await this.dbSearch.handleStateLineItemSearch(
          state,
          text,
          explicitYear,
        );
        if (lineItemResult) {
          return lineItemResult;
        }

        const detectedYear =
          explicitYear ??
          (looksLikeFollowUp ? lastYear : null) ??
          (await this.dbSearch.resolveLatestYear('actualExpenditure', {
            stateId: state.id,
          })) ??
          2022;

        // Direct metric answers when the user clearly asked for a specific figure
        if (
          text.includes('budgeted vs actual expenditure') ||
          text.includes('compare budgeted vs actual') ||
          this.isBudgetPerformanceQuestion(text)
        ) {
          return this.handleStateMetricSelection(
            state.id,
            detectedYear,
            'expenditure_comparison',
          );
        }
        if (
          text === `${stateTitle.toLowerCase()} state (${detectedYear}) - budgeted expenditure` ||
          /\b(budgeted\s+expenditure|approved\s+budget|original\s+budget)\b/i.test(
            text,
          )
        ) {
          return this.handleStateMetricSelection(
            state.id,
            detectedYear,
            'budget_expenditure',
          );
        }
        if (
          text === `${stateTitle.toLowerCase()} state (${detectedYear}) - actual expenditure` ||
          /\b(actual\s+expenditure|total\s+expenditure|total\s+spending)\b/i.test(
            text,
          )
        ) {
          return this.handleStateMetricSelection(
            state.id,
            detectedYear,
            'actual_expenditure',
          );
        }
        if (
          text === `${stateTitle.toLowerCase()} state (${detectedYear}) - actual revenue` ||
          /\b(actual\s+revenue|total\s+revenue|revenue)\b/i.test(text)
        ) {
          return this.handleStateMetricSelection(
            state.id,
            detectedYear,
            'actual_revenue',
          );
        }
        if (
          text === `${stateTitle.toLowerCase()} state (${detectedYear}) - full financial summary` ||
          /\b(summary|financial\s+summary)\b/i.test(text)
        ) {
          return this.handleStateMetricSelection(
            state.id,
            detectedYear,
            'summary',
          );
        }

        // Return candidate response options from Prisma for this state and year
        const options: ChatOption[] = [
          {
            id: `state:${state.id}:year:${detectedYear}:expenditure_comparison`,
            label: `${stateTitle} State (${detectedYear}) — Budgeted vs Actual Expenditure`,
            category: 'Finance',
          },
          {
            id: `state:${state.id}:year:${detectedYear}:budget_expenditure`,
            label: `${stateTitle} State (${detectedYear}) — Budgeted Expenditure`,
            category: 'Finance',
          },
          {
            id: `state:${state.id}:year:${detectedYear}:actual_expenditure`,
            label: `${stateTitle} State (${detectedYear}) — Actual Expenditure`,
            category: 'Finance',
          },
          {
            id: `state:${state.id}:year:${detectedYear}:actual_revenue`,
            label: `${stateTitle} State (${detectedYear}) — Actual Revenue`,
            category: 'Finance',
          },
          {
            id: `profile:${state.id}`,
            label: `${stateTitle} State — Profile, Population & GDP`,
            category: 'Profile',
          },
        ];

        const numberedList = options
          .map((opt, idx) => `${idx + 1}. ${opt.label}`)
          .join('\n');

        return {
          reply:
            `I found records in our database for **${stateTitle} State (${detectedYear})**:\n\n` +
            `${numberedList}\n\n` +
            `Select an option below to view the full details:`,
          options,
        };
      }
    }

    // 5. CHECK PRISMA CHAT FAQ MODEL:
    const faqs = await this.prisma.chatFaq.findMany({
      orderBy: { id: 'asc' },
    });

    if (faqs && faqs.length > 0) {
      // Check if user typed or selected the EXACT question title
      const exactQuestionMatch = faqs.find(
        (f) => f.question.toLowerCase().trim() === text,
      );
      if (exactQuestionMatch) {
        return this.getFaqById(exactQuestionMatch.id);
      }

      // Extract search keywords
      const words = text
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .map((w) => w.trim())
        .filter((w) => w.length > 2 && !this.stopWords.has(w));

      // Score FAQs based on relevance
      const scored = faqs.map((faq) => {
        let score = 0;
        const qLower = faq.question.toLowerCase();
        const aLower = faq.answer.toLowerCase();
        const catLower = (faq.category || '').toLowerCase();
        const kwLower = faq.keywords.map((k) => k.toLowerCase());

        if (qLower.includes(text) || text.includes(qLower)) {
          score += 50;
        }
        if (kwLower.includes(text)) {
          score += 40;
        }
        if (catLower && text.includes(catLower)) {
          score += 25;
        }

        for (const word of words) {
          if (qLower.includes(word)) score += 15;
          if (kwLower.some((kw) => kw.includes(word) || word.includes(kw))) {
            score += 12;
          }
          if (catLower.includes(word)) score += 8;
          if (aLower.includes(word)) score += 4;
        }

        return { faq, score };
      });

      const matches = scored
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score);

      if (matches.length > 0) {
        const candidateOptions = matches.slice(0, 5).map((m) => ({
          id: m.faq.id,
          label: m.faq.question,
          category: m.faq.category,
        }));

        const numberedList = candidateOptions
          .map((opt, idx) => `${idx + 1}. ${opt.label}`)
          .join('\n');

        return {
          reply:
            `I found ${candidateOptions.length} topic${
              candidateOptions.length > 1 ? 's' : ''
            } matching your question:\n\n${numberedList}\n\nPlease select one to view the full answer:`,
          options: candidateOptions,
        };
      }
    }

    // 6. Cross-database fallback (comb BlogPost & PublicFinanceItem before giving up)
    const crossDbMatch = await this.dbSearch.crossDatabaseFallback(trimmed);
    if (crossDbMatch) {
      return crossDbMatch;
    }

    // 7. Fallback if no matches found
    const defaultOptions = faqs.slice(0, 4).map((f) => ({
      id: f.id,
      label: f.question,
      category: f.category,
    }));

    return {
      reply:
        `I couldn't find an exact match for "${trimmed}".\n\n` +
        `**Try asking things like:**\n` +
        `- *"Compare Lagos and Kano in 2023"*\n` +
        `- *"Top 5 states by actual revenue in 2023"*\n` +
        `- *"National aggregate expenditure"*\n` +
        `- *"South West states budget"*\n` +
        `- *"Health and education spending"*\n` +
        `- *"Lagos population and GDP"* or *"Latest blog articles"*\n\n` +
        `Or pick a topic below:`,
      options: defaultOptions,
    };
  }
}
