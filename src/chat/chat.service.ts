import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface ChatOption {
  id: number | string;
  label: string;
  category?: string | null;
}

export interface ChatResponseDto {
  reply: string;
  options?: ChatOption[];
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
  constructor(private readonly prisma: PrismaService) {}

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
      short = ` (~₦${(amount / 1e12).toFixed(2)} Trillion)`;
    } else if (abs >= 1e9) {
      short = ` (~₦${(amount / 1e9).toFixed(2)} Billion)`;
    } else if (abs >= 1e6) {
      short = ` (~₦${(amount / 1e6).toFixed(2)} Million)`;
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
          `• ${row.year}: Budget ${this.formatNaira(row.budget)} | Actual ${this.formatNaira(row.actual)} | Budget Performance ${row.executionRate === 'N/A' ? 'N/A' : `${row.executionRate}%`}`,
      )
      .join('\n');

    const reply =
      `📊 ${stateTitle} State — Budget Performance Over the Last ${recentYears.length} Years\n\n` +
      details +
      `\n\nThis compares actual expenditure against the approved budget for each year in the selected period.`;

    return {
      reply,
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
        executionRateStr = `\n• Budget Performance (Execution Rate): ${rate}%`;
      }

      const reply =
        `📊 ${stateTitle} State — Expenditure Details for Year ${year}:\n\n` +
        `• Budgeted Expenditure: ${this.formatNaira(data.budgetExpenditure)}\n` +
        `• Actual Expenditure: ${this.formatNaira(data.actualExpenditure)}` +
        executionRateStr +
        `\n\nAdditional Verified Figures (${year}):\n` +
        `• Actual Revenue: ${this.formatNaira(data.actualRevenue)}\n\n` +
        `Data source: NGF Public Financial Management Portal (verified state records).`;

      return {
        reply,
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
        `📊 ${stateTitle} State — Budgeted Expenditure for Year ${year}:\n\n` +
        `• Budgeted Expenditure: ${this.formatNaira(data.budgetExpenditure)}\n\n` +
        `Source: Approved State Appropriation Budget on the NGF portal.`;

      return {
        reply,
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
        `📊 ${stateTitle} State — Actual Expenditure for Year ${year}:\n\n` +
        `• Actual Expenditure: ${this.formatNaira(data.actualExpenditure)}\n\n` +
        `Source: Audited Financial Statements on the NGF portal.`;

      return {
        reply,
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
        `📊 ${stateTitle} State — Actual Revenue for Year ${year}:\n\n` +
        `• Actual Revenue: ${this.formatNaira(data.actualRevenue)}\n\n` +
        `Source: Audited Public Finance Records on the NGF portal.`;

      return {
        reply,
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
    const reply =
      `📊 ${stateTitle} State — Complete Financial Summary (${year}):\n\n` +
      `• Budgeted Expenditure: ${this.formatNaira(data.budgetExpenditure)}\n` +
      `• Actual Expenditure: ${this.formatNaira(data.actualExpenditure)}\n` +
      `• Actual Revenue: ${this.formatNaira(data.actualRevenue)}\n` +
      (state.profile?.about
        ? `\nAbout ${stateTitle} State:\n${state.profile.about.slice(0, 220)}...\n`
        : '') +
      `\nExplore interactive charts at https://www.publicfinance.ngf.org.ng/state-explorer`;

    return {
      reply,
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

    // 4. CHECK PRISMA STATE FINANCIAL DATA:
    // Detect if a Nigerian state is mentioned
    const detectedState = this.detectState(text);
    if (detectedState) {
      const state = await this.prisma.state.findFirst({
        where: { name: { equals: detectedState, mode: 'insensitive' } },
        include: { profile: true },
      });

      if (state) {
        const detectedYear = this.detectYear(text) || 2022; // default to 2022 if not specified or available
        const stateTitle =
          state.name.charAt(0).toUpperCase() + state.name.slice(1).toLowerCase();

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

        // Check if user selected or typed one of the exact option titles
        if (
          text.includes('budgeted vs actual expenditure') ||
          text.includes('compare budgeted vs actual')
        ) {
          return this.handleStateMetricSelection(
            state.id,
            detectedYear,
            'expenditure_comparison',
          );
        }
        if (
          text === `${stateTitle.toLowerCase()} state (${detectedYear}) - budgeted expenditure` ||
          text.endsWith('budgeted expenditure')
        ) {
          return this.handleStateMetricSelection(
            state.id,
            detectedYear,
            'budget_expenditure',
          );
        }
        if (
          text === `${stateTitle.toLowerCase()} state (${detectedYear}) - actual expenditure` ||
          text.endsWith('actual expenditure')
        ) {
          return this.handleStateMetricSelection(
            state.id,
            detectedYear,
            'actual_expenditure',
          );
        }
        if (
          text === `${stateTitle.toLowerCase()} state (${detectedYear}) - actual revenue` ||
          text.endsWith('actual revenue')
        ) {
          return this.handleStateMetricSelection(
            state.id,
            detectedYear,
            'actual_revenue',
          );
        }
        if (
          text === `${stateTitle.toLowerCase()} state (${detectedYear}) - full financial summary`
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
            id: `state:${state.id}:year:${detectedYear}:summary`,
            label: `${stateTitle} State (${detectedYear}) — Full Financial Summary`,
            category: 'Finance',
          },
        ];

        const numberedList = options
          .map((opt, idx) => `${idx + 1}. ${opt.label}`)
          .join('\n');

        return {
          reply:
            `I found financial records in our database for ${stateTitle} State in ${detectedYear}:\n\n` +
            `${numberedList}\n\n` +
            `Please select one to view the full answer:`,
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

    // 6. Fallback if no matches found
    const defaultOptions = faqs.slice(0, 4).map((f) => ({
      id: f.id,
      label: f.question,
      category: f.category,
    }));

    const fallbackNumberedList = defaultOptions
      .map((opt, idx) => `${idx + 1}. ${opt.label}`)
      .join('\n');

    return {
      reply:
        `I couldn't find an exact match for "${trimmed}". Here are some topics you can explore:\n\n` +
        `${fallbackNumberedList}\n\nPlease select one to view the full answer:`,
      options: defaultOptions,
    };
  }
}
