import { PrismaService } from '../prisma/prisma.service';
import type { ChatHistoryItem } from './ai-provider.service';
import type {
  ChatChartData,
  ChatDeepLink,
  ChatOption,
  ChatResponseDto,
} from './chat.service';

export function toStateSlug(name: string, profileSlug?: string | null): string {
  if (profileSlug && profileSlug.trim()) return profileSlug.trim();
  return name.trim().toLowerCase().replace(/\s+/g, '-');
}

export function toGroupExplorerStateCode(name: string): string {
  return name.trim().split(/\s+/).join('_').toUpperCase();
}

export function buildStateExplorerUrl(
  name: string,
  profileSlug?: string | null,
): string {
  return `/state-explorer/${toStateSlug(name, profileSlug)}`;
}

export function buildGroupExplorerUrl(params: {
  year?: number | null;
  states?: string[] | 'all';
  type?: 'actual' | 'budget';
  isRank?: boolean;
}): string {
  const base = params.isRank ? '/rank-data' : '/group-explorer';
  const search = new URLSearchParams();
  search.set('type', params.type || 'actual');
  if (params.year) {
    search.set('year', String(params.year));
  }
  const statesValue =
    !params.states || params.states === 'all' || params.states.length === 0
      ? 'all'
      : params.states.map(toGroupExplorerStateCode).join(',');
  search.set('states', statesValue);
  search.set('categories', 'all');
  return `${base}?${search.toString()}`;
}

export const NIGERIAN_STATES = [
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
  'FCT',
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

const STATE_ALIASES: Record<string, string> = {
  abuja: 'FCT',
  'federal capital territory': 'FCT',
  fct: 'FCT',
};

const GEO_ZONES: Array<{ label: string; patterns: RegExp[] }> = [
  { label: 'North Central', patterns: [/\bnorth[\s-]*central\b/i] },
  { label: 'North East', patterns: [/\bnorth[\s-]*east\b/i] },
  { label: 'North West', patterns: [/\bnorth[\s-]*west\b/i] },
  { label: 'South East', patterns: [/\bsouth[\s-]*east\b/i] },
  { label: 'South South', patterns: [/\bsouth[\s-]*south\b/i] },
  { label: 'South West', patterns: [/\bsouth[\s-]*west\b/i] },
];

const BUDGET_FUNCTIONS: Array<{ enumValue: string; label: string; pattern: RegExp }> = [
  { enumValue: 'HEALTH', label: 'Health', pattern: /\b(health|hospital|medical|healthcare)\b/i },
  { enumValue: 'EDUCATION', label: 'Education', pattern: /\b(education|school|schools|university|universities|tertiary)\b/i },
  { enumValue: 'ECONOMIC_AFFAIRS', label: 'Economic Affairs', pattern: /\b(economic\s+affairs|economy)\b/i },
  { enumValue: 'GENERAL_PUBLIC_SERVICE', label: 'General Public Service', pattern: /\b(general\s+public\s+service|public\s+service)\b/i },
  { enumValue: 'PUBLIC_ORDER_AND_SAFETY', label: 'Public Order and Safety', pattern: /\b(public\s+order|safety|security|police)\b/i },
  { enumValue: 'ENVIRONMENTAL_PROTECTION', label: 'Environmental Protection', pattern: /\b(environmental\s+protection|environment)\b/i },
  { enumValue: 'HOUSING_AND_COMMUNITY_AMENITIES', label: 'Housing and Community Amenities', pattern: /\b(housing|community\s+amenities)\b/i },
  { enumValue: 'RECREATION_AND_CULTURE', label: 'Recreation and Culture', pattern: /\b(recreation|culture|sports)\b/i },
  { enumValue: 'SOCIAL_PROTECTION', label: 'Social Protection', pattern: /\b(social\s+protection|welfare|social\s+safety)\b/i },
];

const BUDGET_PROGRAMMES: Array<{ enumValue: string; label: string; pattern: RegExp }> = [
  { enumValue: 'AGRICULTURE', label: 'Agriculture', pattern: /\b(agriculture|agric|farming|food\s+security)\b/i },
  { enumValue: 'POVERTY_ALLEVIATION', label: 'Poverty Alleviation', pattern: /\b(poverty|alleviation)\b/i },
  { enumValue: 'HEALTH', label: 'Health', pattern: /\b(health|healthcare)\b/i },
  { enumValue: 'EDUCATION', label: 'Education', pattern: /\b(education|schools)\b/i },
  { enumValue: 'HOUSING_AND_URBAN_DEVELOPMENT', label: 'Housing and Urban Development', pattern: /\b(urban\s+development|housing)\b/i },
  { enumValue: 'GENDER', label: 'Gender', pattern: /\b(gender|women)\b/i },
  { enumValue: 'YOUTH', label: 'Youth', pattern: /\b(youth|youths)\b/i },
  { enumValue: 'ENVIRONMENTAL_IMPROVEMENT', label: 'Environmental Improvement', pattern: /\b(environment|sanitation)\b/i },
  { enumValue: 'WATER_RESOURCES_AND_RURAL_DEVELOPMENT', label: 'Water Resources and Rural Development', pattern: /\b(water\s+resources?|rural\s+development)\b/i },
  { enumValue: 'INFORMATION_COMMUNICATION_AND_TECHNOLOGY', label: 'ICT', pattern: /\b(ict|technology|digital|information\s+communication)\b/i },
  { enumValue: 'GROWING_THE_PRIVATE_SECTOR', label: 'Growing the Private Sector', pattern: /\b(private\s+sector|sme|business)\b/i },
  { enumValue: 'REFORM_OF_GOVERNMENT_AND_GOVERNANCE', label: 'Governance Reform', pattern: /\b(governance|government\s+reform)\b/i },
  { enumValue: 'POWER', label: 'Power', pattern: /\b(power|electricity|energy)\b/i },
  { enumValue: 'RAIL', label: 'Rail', pattern: /\b(rail|railway|train)\b/i },
  { enumValue: 'WATER_WAYS', label: 'Water Ways', pattern: /\b(water\s*ways|maritime|ports?)\b/i },
  { enumValue: 'ROAD', label: 'Road', pattern: /\b(road|roads|highway|transport)\b/i },
  { enumValue: 'AIRWAYS', label: 'Airways', pattern: /\b(airways|aviation|airport)\b/i },
  { enumValue: 'COVID_19', label: 'COVID-19', pattern: /\b(covid|pandemic)\b/i },
  { enumValue: 'CLIMATE_CHANGE', label: 'Climate Change', pattern: /\b(climate\s+change|climate)\b/i },
  { enumValue: 'OIL_AND_GAS_INFRASTRUCTURE', label: 'Oil and Gas Infrastructure', pattern: /\b(oil\s+and\s+gas|petroleum)\b/i },
  { enumValue: 'SOLID_MINERALS', label: 'Solid Minerals', pattern: /\b(solid\s+minerals?|mining)\b/i },
  { enumValue: 'SOCIETAL_REORIENTATION', label: 'Societal Reorientation', pattern: /\b(reorientation)\b/i },
];

const LINE_ITEM_HINTS: Array<{ keywords: string[]; pattern: RegExp }> = [
  { keywords: ['igr', 'internally generated'], pattern: /\b(igr|internally\s+generated\s+revenue)\b/i },
  { keywords: ['faac', 'statutory', 'federation'], pattern: /\b(faac|statutory\s+allocation|federation\s+account)\b/i },
  { keywords: ['vat', 'value added tax'], pattern: /\b(vat|value\s+added\s+tax)\b/i },
  { keywords: ['capital expenditure', 'capital'], pattern: /\b(capital\s+expenditure|capex|capital\s+spending)\b/i },
  { keywords: ['recurrent expenditure', 'recurrent'], pattern: /\b(recurrent\s+expenditure|recurrent\s+spending)\b/i },
  { keywords: ['personnel', 'salary', 'salaries', 'wages'], pattern: /\b(personnel|salaries|salary|wages)\b/i },
  { keywords: ['overhead'], pattern: /\b(overhead|overheads)\b/i },
  { keywords: ['debt', 'borrowing', 'loan', 'loans'], pattern: /\b(debt|borrowing|loans?|debt\s+service)\b/i },
  { keywords: ['grant', 'grants', 'aid'], pattern: /\b(grants?|foreign\s+aid)\b/i },
  { keywords: ['opening balance'], pattern: /\b(opening\s+balance)\b/i },
  { keywords: ['closing balance'], pattern: /\b(closing\s+balance)\b/i },
];

const STOP_WORDS = new Set([
  'a', 'about', 'all', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'between',
  'by', 'can', 'compare', 'could', 'data', 'did', 'do', 'does', 'figure',
  'figures', 'find', 'for', 'from', 'give', 'have', 'how', 'i', 'in', 'info',
  'information', 'is', 'it', 'latest', 'list', 'me', 'more', 'my', 'nigeria',
  'nigerian', 'of', 'on', 'or', 'please', 'search', 'show', 'state', 'states',
  'tell', 'the', 'their', 'this', 'to', 'vs', 'what', 'which', 'who', 'with',
  'would', 'year', 'years', 'you',
]);

export function formatNairaShort(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'N/A';
  }
  const abs = Math.abs(amount);
  if (abs >= 1e12) return `₦${(amount / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `₦${(amount / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `₦${(amount / 1e6).toFixed(2)}M`;
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNairaFull(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'Data not available in records';
  }

  const formattedFull = new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 2,
  }).format(amount);

  const abs = Math.abs(amount);
  let short = '';
  if (abs >= 1e12) short = ` (₦${(amount / 1e12).toFixed(2)} Trillion)`;
  else if (abs >= 1e9) short = ` (₦${(amount / 1e9).toFixed(2)} Billion)`;
  else if (abs >= 1e6) short = ` (₦${(amount / 1e6).toFixed(2)} Million)`;

  return `${formattedFull}${short}`;
}

/**
 * Trims prose cleanly to complete sentences rather than chopping mid-word/mid-sentence.
 * Always keeps at least the first complete sentence so summaries end naturally.
 */
export function trimToCompleteSentences(
  text: string,
  maxChars = 320,
): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  const sentences = cleaned
    .match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g)
    ?.map((s) => s.trim())
    .filter(Boolean);

  if (!sentences || sentences.length === 0) {
    return cleaned;
  }

  let result = sentences[0];
  for (let i = 1; i < sentences.length; i++) {
    const candidate = `${result} ${sentences[i]}`;
    if (candidate.length <= maxChars) {
      result = candidate;
    } else {
      break;
    }
  }

  // Ensure it ends cleanly with terminal punctuation if the source omitted one
  return /[.!?]$/.test(result) ? result : `${result}.`;
}

export function toNumber(val: any): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isNaN(val) ? null : val;
  if (typeof val?.toNumber === 'function') return val.toNumber();
  const parsed = Number(val);
  return Number.isNaN(parsed) ? null : parsed;
}

export class DbSearchEngine {
  constructor(private readonly prisma: PrismaService) {}

  detectStates(text: string): string[] {
    const found: Array<{ state: string; index: number }> = [];
    const seen = new Set<string>();

    for (const [alias, canonical] of Object.entries(STATE_ALIASES)) {
      const match = new RegExp(`\\b${alias}\\b`, 'i').exec(text);
      if (match && !seen.has(canonical)) {
        seen.add(canonical);
        found.push({ state: canonical, index: match.index });
      }
    }

    for (const state of NIGERIAN_STATES) {
      if (seen.has(state)) continue;
      const match = new RegExp(`\\b${state}\\b`, 'i').exec(text);
      if (match) {
        seen.add(state);
        found.push({ state, index: match.index });
      }
    }

    return found.sort((a, b) => a.index - b.index).map((item) => item.state);
  }

  detectYear(text: string): number | null {
    const match = text.match(/\b(201\d|202\d)\b/);
    return match ? parseInt(match[1], 10) : null;
  }

  detectZone(text: string): string | null {
    for (const zone of GEO_ZONES) {
      if (zone.patterns.some((p) => p.test(text))) {
        return zone.label;
      }
    }
    return null;
  }

  /**
   * Look back through recent chat history to recover an implicit state or year
   * for short follow-up prompts like "What about 2024?" or "And its population?".
   */
  extractContextFromHistory(history?: ChatHistoryItem[]): {
    lastState: string | null;
    lastYear: number | null;
  } {
    if (!Array.isArray(history) || history.length === 0) {
      return { lastState: null, lastYear: null };
    }

    let lastState: string | null = null;
    let lastYear: number | null = null;

    for (let i = history.length - 1; i >= Math.max(0, history.length - 6); i--) {
      const content = history[i]?.content || '';
      if (!lastState) {
        const states = this.detectStates(content);
        if (states.length === 1) {
          lastState = states[0];
        }
      }
      if (!lastYear) {
        lastYear = this.detectYear(content);
      }
      if (lastState && lastYear) break;
    }

    return { lastState, lastYear };
  }

  extractSearchWords(text: string): string[] {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .map((w) => w.trim())
      .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  }

  async resolveLatestYear(
    modelName:
      | 'actualExpenditure'
      | 'budgetExpenditure'
      | 'actualRevenue'
      | 'budgetRevenue'
      | 'nationalAggregate'
      | 'expenditureByFunction'
      | 'expenditureByProgramme'
      | 'population'
      | 'zoneOriginalBudget',
    where?: Record<string, any>,
  ): Promise<number | null> {
    const delegate = (this.prisma as any)?.[modelName];
    if (!delegate?.findFirst) return null;

    try {
      const latest = await delegate.findFirst({
        ...(where ? { where } : {}),
        orderBy: { year: 'desc' },
        select: { year: true },
      });
      return latest?.year ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Handle composite option clicks introduced by DbSearchEngine:
   * - blog:<slug>
   * - profile:<stateId>
   * - zone:<zoneId>:<year>
   * - national:<year>
   */
  async handleCompositeSelection(id: string): Promise<ChatResponseDto | null> {
    if (id.startsWith('blog:')) {
      const slug = id.slice('blog:'.length).trim();
      return this.getBlogPostBySlug(slug);
    }

    if (id.startsWith('profile:')) {
      const stateId = parseInt(id.slice('profile:'.length), 10);
      if (!Number.isNaN(stateId)) {
        return this.getStateProfileById(stateId);
      }
    }

    if (id.startsWith('zone:')) {
      const parts = id.split(':');
      const zoneId = parseInt(parts[1], 10);
      const year = parts[2] ? parseInt(parts[2], 10) : null;
      if (!Number.isNaN(zoneId)) {
        return this.getZoneBreakdownById(zoneId, year);
      }
    }

    if (id.startsWith('national:')) {
      const year = parseInt(id.slice('national:'.length), 10);
      return this.handleNationalAggregate(Number.isNaN(year) ? null : year);
    }

    return null;
  }

  /**
   * 1. Compare 2+ states side-by-side in a Markdown table
   */
  async handleStateComparison(
    stateNames: string[],
    requestedYear: number | null,
  ): Promise<ChatResponseDto | null> {
    if (!this.prisma.state?.findMany) return null;

    const targetNames = stateNames.slice(0, 5);
    const states = await this.prisma.state.findMany({
      where: {
        OR: targetNames.map((name) => ({
          name: { equals: name, mode: 'insensitive' },
        })),
      },
      include: { profile: true, zone: true },
    });

    if (states.length < 2) return null;

    const year =
      requestedYear ??
      (await this.resolveLatestYear('actualExpenditure')) ??
      (await this.resolveLatestYear('budgetExpenditure')) ??
      2023;

    const stateIds = states.map((s) => s.id);
    const [actualExps, budgetExps, actualRevs, budgetRevs, populations] =
      await Promise.all([
        this.prisma.actualExpenditure?.findMany
          ? this.prisma.actualExpenditure.findMany({
              where: { stateId: { in: stateIds }, year },
            })
          : [],
        this.prisma.budgetExpenditure?.findMany
          ? this.prisma.budgetExpenditure.findMany({
              where: { stateId: { in: stateIds }, year },
            })
          : [],
        this.prisma.actualRevenue?.findMany
          ? this.prisma.actualRevenue.findMany({
              where: { stateId: { in: stateIds }, year },
            })
          : [],
        this.prisma.budgetRevenue?.findMany
          ? this.prisma.budgetRevenue.findMany({
              where: { stateId: { in: stateIds }, year },
            })
          : [],
        this.prisma.population?.findMany
          ? this.prisma.population.findMany({
              where: { stateId: { in: stateIds }, year },
            })
          : [],
      ]);

    const aeMap = new Map<number, number | null>(
      actualExps.map((r) => [r.stateId, toNumber(r.amount)] as [number, number | null]),
    );
    const beMap = new Map<number, number | null>(
      budgetExps.map((r) => [r.stateId, toNumber(r.amount)] as [number, number | null]),
    );
    const arMap = new Map<number, number | null>(
      actualRevs.map((r) => [r.stateId, toNumber(r.amount)] as [number, number | null]),
    );
    const brMap = new Map<number, number | null>(
      budgetRevs.map((r) => [r.stateId, toNumber(r.amount)] as [number, number | null]),
    );
    const popMap = new Map<number, number | null>(
      populations.map((p) => [p.stateId, toNumber(p.population)] as [number, number | null]),
    );

    const orderedStates = targetNames
      .map((name) =>
        states.find((s) => s.name.toLowerCase() === name.toLowerCase()),
      )
      .filter((s): s is (typeof states)[number] => Boolean(s));

    const header =
      '| State | Budget Exp. | Actual Exp. | Exec. Rate | Actual Rev. |\n' +
      '| :--- | ---: | ---: | ---: | ---: |';

    const rows = orderedStates.map((s) => {
      const be = beMap.get(s.id) ?? null;
      const ae = aeMap.get(s.id) ?? null;
      const ar = arMap.get(s.id) ?? null;
      const rate =
        ae !== null && be !== null && be > 0
          ? `${((ae / be) * 100).toFixed(1)}%`
          : 'N/A';

      return `| **${s.name}** | ${formatNairaShort(be)} | ${formatNairaShort(ae)} | ${rate} | ${formatNairaShort(ar)} |`;
    });

    const hasBudgetRev = orderedStates.some((s) => brMap.get(s.id) !== null && brMap.get(s.id) !== undefined);
    const hasPop = orderedStates.some((s) => popMap.get(s.id) !== null && popMap.get(s.id) !== undefined);

    const extras: string[] = [];
    if (hasBudgetRev) {
      extras.push(
        '**Budgeted Revenue:** ' +
          orderedStates
            .map((s) => `${s.name} (${formatNairaShort(brMap.get(s.id))})`)
            .join(', '),
      );
    }
    if (hasPop) {
      extras.push(
        '**Population:** ' +
          orderedStates
            .map((s) => {
              const p = popMap.get(s.id);
              return `${s.name} (${p ? p.toLocaleString('en-NG') : 'N/A'})`;
            })
            .join(', '),
      );
    }

    const reply =
      `### State Comparison (${year})\n\n` +
      `${header}\n${rows.join('\n')}` +
      (extras.length ? `\n\n${extras.join('\n')}` : '') +
      `\n\n*Select a state below to inspect its full breakdown:*`;

    const chartItems = orderedStates
      .map((s) => {
        const ae = aeMap.get(s.id) ?? 0;
        const be = beMap.get(s.id) ?? 0;
        return {
          label: s.name,
          value: ae,
          formattedValue: formatNairaShort(aeMap.get(s.id)),
          secondaryValue: be > 0 ? be : undefined,
          secondaryFormattedValue: be > 0 ? formatNairaShort(be) : undefined,
        };
      })
      .filter((item) => item.value > 0 || (item.secondaryValue ?? 0) > 0);

    const chart: ChatChartData | undefined =
      chartItems.length > 0
        ? {
            title: `Expenditure Comparison (${year})`,
            primaryLabel: 'Actual Exp.',
            secondaryLabel: 'Budget Exp.',
            items: chartItems,
          }
        : undefined;

    const links: ChatDeepLink[] = [
      {
        label: `Compare in Group Explorer (${year})`,
        href: buildGroupExplorerUrl({
          year,
          states: orderedStates.map((s) => s.name),
          type: 'actual',
        }),
      },
      ...orderedStates.slice(0, 2).map((s) => ({
        label: `${s.name} State Explorer`,
        href: buildStateExplorerUrl(s.name, s.profile?.slug),
      })),
    ];

    return {
      reply,
      chart,
      links,
      options: orderedStates.map((s) => ({
        id: `state:${s.id}:year:${year}:summary`,
        label: `${s.name} State (${year}) — Full Financial Summary`,
        category: 'Comparison',
      })),
    };
  }

  /**
   * 2. Rankings: "Top 5 states by revenue in 2023", "Lowest expenditure state", "Highest per capita"
   */
  async handleRankings(
    text: string,
    requestedYear: number | null,
  ): Promise<ChatResponseDto | null> {
    const isTop = /\b(top|highest|largest|biggest|most|leading|best|rank|ranking)\b/i.test(text);
    const isBottom = /\b(bottom|lowest|smallest|least|worst|fewest)\b/i.test(text);

    if (!isTop && !isBottom) return null;

    const countMatch = text.match(/\b(?:top|bottom|highest|lowest)\s+(\d{1,2})\b/i);
    const limit = countMatch
      ? Math.min(Math.max(parseInt(countMatch[1], 10), 1), 15)
      : 5;
    const order: 'desc' | 'asc' = isBottom && !isTop ? 'asc' : 'desc';
    const directionLabel = order === 'desc' ? 'Highest' : 'Lowest';

    // 2a. Per-capita expenditure ranking
    if (/\b(per[\s-]*capita)\b/i.test(text) && this.prisma.populationExpenditureSummary?.findMany) {
      const summaries = await this.prisma.populationExpenditureSummary.findMany({
        where: { perCapitaExpenditure2023: { not: null } },
        include: { state: true },
        orderBy: { perCapitaExpenditure2023: order },
        take: limit,
      });

      if (summaries.length > 0) {
        const rows = summaries.map(
          (row, i) =>
            `| ${i + 1} | **${row.state.name}** | ${formatNairaShort(toNumber(row.perCapitaExpenditure2023))} | ${formatNairaShort(toNumber(row.actualTotalExpenditure2023))} |`,
        );

        return {
          reply:
            `### Top ${summaries.length} States — ${directionLabel} Per-Capita Expenditure (2023)\n\n` +
            `| # | State | Per-Capita Exp. | Actual Exp. (2023) |\n| :---: | :--- | ---: | ---: |\n` +
            rows.join('\n'),
          chart: {
            title: `${directionLabel} Per-Capita Expenditure (2023)`,
            primaryLabel: 'Per-Capita',
            items: summaries.slice(0, 6).map((row) => {
              const val = toNumber(row.perCapitaExpenditure2023) ?? 0;
              return {
                label: row.state.name,
                value: val,
                formattedValue: formatNairaShort(val),
              };
            }),
          },
          links: [
            {
              label: 'Open in Rank Data',
              href: buildGroupExplorerUrl({ year: 2023, states: 'all', type: 'actual', isRank: true }),
            },
          ],
          options: summaries.slice(0, 3).map((row) => ({
            id: `profile:${row.stateId}`,
            label: `${row.state.name} State — Profile & Demographics`,
            category: 'Profile',
          })),
        };
      }
    }

    // 2b. Population ranking
    if (/\b(population|populous|people)\b/i.test(text) && this.prisma.population?.findMany) {
      const year =
        requestedYear ?? (await this.resolveLatestYear('population')) ?? 2024;
      const pops = await this.prisma.population.findMany({
        where: { year },
        include: { state: true },
        orderBy: { population: order },
        take: limit,
      });

      if (pops.length > 0) {
        const rows = pops.map(
          (row, i) =>
            `| ${i + 1} | **${row.state.name}** | ${Math.round(toNumber(row.population) || 0).toLocaleString('en-NG')} |`,
        );

        return {
          reply:
            `### Top ${pops.length} States — ${directionLabel} Population (${year})\n\n` +
            `| # | State | Population |\n| :---: | :--- | ---: |\n` +
            rows.join('\n'),
          chart: {
            title: `${directionLabel} Population (${year})`,
            primaryLabel: 'Population',
            items: pops.slice(0, 6).map((row) => {
              const val = Math.round(toNumber(row.population) || 0);
              return {
                label: row.state.name,
                value: val,
                formattedValue: `${(val / 1e6).toFixed(2)}M`,
              };
            }),
          },
          links: [
            {
              label: 'Browse State Explorer',
              href: '/state-explorer',
            },
          ],
          options: pops.slice(0, 3).map((row) => ({
            id: `profile:${row.stateId}`,
            label: `${row.state.name} State — Full Profile`,
            category: 'Demographics',
          })),
        };
      }
    }

    // 2c. Financial metric rankings
    const isRevenue = /\b(revenue|igr|income)\b/i.test(text);
    const isBudget = /\b(budget|budgeted|appropriation|approved)\b/i.test(text);
    const isActual = /\b(actual|spent|spending)\b/i.test(text);

    let modelKey:
      | 'actualRevenue'
      | 'budgetRevenue'
      | 'budgetExpenditure'
      | 'actualExpenditure';
    let metricTitle: string;

    if (isRevenue && isBudget && !isActual) {
      modelKey = 'budgetRevenue';
      metricTitle = 'Budgeted Revenue';
    } else if (isRevenue) {
      modelKey = 'actualRevenue';
      metricTitle = 'Actual Revenue';
    } else if (isBudget && !isActual) {
      modelKey = 'budgetExpenditure';
      metricTitle = 'Budgeted Expenditure';
    } else {
      modelKey = 'actualExpenditure';
      metricTitle = 'Actual Expenditure';
    }

    const delegate = (this.prisma as any)?.[modelKey];
    if (!delegate?.findMany) return null;

    const year =
      requestedYear ?? (await this.resolveLatestYear(modelKey)) ?? 2023;

    const records = await delegate.findMany({
      where: { year },
      include: { state: true },
      orderBy: { amount: order },
      take: limit,
    });

    if (!records || records.length === 0) {
      return {
        reply: `I couldn't find **${metricTitle}** ranking records for **${year}**. Try specifying another year (e.g. 2022 or 2023).`,
      };
    }

    const rows = records.map(
      (r: any, i: number) =>
        `| ${i + 1} | **${r.state?.name ?? `State #${r.stateId}`}** | ${formatNairaShort(toNumber(r.amount))} |`,
    );

    return {
      reply:
        `### Top ${records.length} States — ${directionLabel} ${metricTitle} (${year})\n\n` +
        `| # | State | ${metricTitle} |\n| :---: | :--- | ---: |\n` +
        rows.join('\n'),
      chart: {
        title: `${directionLabel} ${metricTitle} (${year})`,
        primaryLabel: metricTitle,
        items: records.slice(0, 6).map((r: any) => {
          const val = toNumber(r.amount) ?? 0;
          return {
            label: r.state?.name ?? `State #${r.stateId}`,
            value: val,
            formattedValue: formatNairaShort(val),
          };
        }),
      },
      links: [
        {
          label: `Open in Rank Data (${year})`,
          href: buildGroupExplorerUrl({
            year,
            states: 'all',
            type: isBudget && !isActual ? 'budget' : 'actual',
            isRank: true,
          }),
        },
      ],
      options: records.slice(0, 3).map((r: any) => ({
        id: `state:${r.stateId}:year:${year}:summary`,
        label: `${r.state?.name ?? `State #${r.stateId}`} (${year}) — Full Financial Summary`,
        category: 'Ranking',
      })),
    };
  }

  /**
   * 3. National Aggregates (Nigeria overall revenue & expenditure)
   */
  async handleNationalAggregate(
    requestedYear: number | null,
  ): Promise<ChatResponseDto | null> {
    if (!this.prisma.nationalAggregate?.findMany) return null;

    const records = requestedYear
      ? await this.prisma.nationalAggregate.findMany({
          where: { year: requestedYear },
        })
      : await this.prisma.nationalAggregate.findMany({
          orderBy: { year: 'desc' },
          take: 4,
        });

    if (!records || records.length === 0) return null;

    const ordered = [...records].sort((a, b) => a.year - b.year);
    const rows = ordered.map((r) => {
      const origExp = toNumber(r.originalExpenditure);
      const actExp = toNumber(r.actualExpenditure);
      const rate =
        origExp && actExp && origExp > 0
          ? `${((actExp / origExp) * 100).toFixed(1)}%`
          : 'N/A';

      return `| **${r.year}** | ${formatNairaShort(toNumber(r.originalRevenue))} | ${formatNairaShort(toNumber(r.actualRevenue))} | ${formatNairaShort(origExp)} | ${formatNairaShort(actExp)} | ${rate} |`;
    });

    const latestYear = ordered[ordered.length - 1].year;
    const chartItems = ordered
      .map((r) => {
        const act = toNumber(r.actualExpenditure) ?? 0;
        const bud = toNumber(r.originalExpenditure) ?? 0;
        return {
          label: String(r.year),
          value: act,
          formattedValue: formatNairaShort(toNumber(r.actualExpenditure)),
          secondaryValue: bud > 0 ? bud : undefined,
          secondaryFormattedValue: bud > 0 ? formatNairaShort(bud) : undefined,
        };
      })
      .filter((item) => item.value > 0 || (item.secondaryValue ?? 0) > 0);

    return {
      reply:
        `### National Aggregate Public Finance Summary${requestedYear ? ` (${requestedYear})` : ''}\n\n` +
        `| Year | Budget Rev. | Actual Rev. | Budget Exp. | Actual Exp. | Exec. Rate |\n` +
        `| :--- | ---: | ---: | ---: | ---: | ---: |\n` +
        rows.join('\n'),
      chart:
        chartItems.length > 0
          ? {
              title: 'National Expenditure Trend',
              primaryLabel: 'Actual Exp.',
              secondaryLabel: 'Budget Exp.',
              items: chartItems,
            }
          : undefined,
      links: [
        {
          label: `Explore All States (${latestYear})`,
          href: buildGroupExplorerUrl({
            year: latestYear,
            states: 'all',
            type: 'actual',
          }),
        },
      ],
      options: [
        {
          id: `national:${latestYear}`,
          label: `National Aggregate (${latestYear})`,
          category: 'National',
        },
      ],
    };
  }

  /**
   * 4. Geo-political Zone budgets & states
   */
  async handleZoneQuery(
    zoneName: string,
    requestedYear: number | null,
  ): Promise<ChatResponseDto | null> {
    if (!this.prisma.geoPoliticalZone?.findFirst) return null;

    const zone = await this.prisma.geoPoliticalZone.findFirst({
      where: { name: { contains: zoneName.replace(/-/g, ' '), mode: 'insensitive' } },
      include: { states: { orderBy: { name: 'asc' } } },
    });

    if (!zone) return null;
    return this.buildZoneResponse(zone, requestedYear);
  }

  private async getZoneBreakdownById(
    zoneId: number,
    requestedYear: number | null,
  ): Promise<ChatResponseDto | null> {
    if (!this.prisma.geoPoliticalZone?.findUnique) return null;

    const zone = await this.prisma.geoPoliticalZone.findUnique({
      where: { id: zoneId },
      include: { states: { orderBy: { name: 'asc' } } },
    });

    if (!zone) return null;
    return this.buildZoneResponse(zone, requestedYear);
  }

  private async buildZoneResponse(
    zone: { id: number; name: string; states: Array<{ id: number; name: string }> },
    requestedYear: number | null,
  ): Promise<ChatResponseDto> {
    const stateIds = zone.states.map((s) => s.id);

    // Check zoneOriginalBudget first if year matches or is latest
    const latestZoneBudgetYear = await this.resolveLatestYear(
      'zoneOriginalBudget',
      { zoneId: zone.id },
    );
    const latestActualYear = await this.resolveLatestYear('actualExpenditure', {
      stateId: { in: stateIds },
    });

    const targetYear =
      requestedYear ?? latestActualYear ?? latestZoneBudgetYear ?? 2023;

    const [actualExps, budgetExps, zoneOrigBudgets] = await Promise.all([
      this.prisma.actualExpenditure?.findMany
        ? this.prisma.actualExpenditure.findMany({
            where: { stateId: { in: stateIds }, year: targetYear },
          })
        : [],
      this.prisma.budgetExpenditure?.findMany
        ? this.prisma.budgetExpenditure.findMany({
            where: { stateId: { in: stateIds }, year: targetYear },
          })
        : [],
      this.prisma.zoneOriginalBudget?.findMany
        ? this.prisma.zoneOriginalBudget.findMany({
            where: { zoneId: zone.id, year: requestedYear ?? latestZoneBudgetYear ?? targetYear },
          })
        : [],
    ]);

    const aeMap = new Map<number, number | null>(
      actualExps.map((r) => [r.stateId, toNumber(r.amount)] as [number, number | null]),
    );
    const beMap = new Map<number, number | null>(
      budgetExps.map((r) => [r.stateId, toNumber(r.amount)] as [number, number | null]),
    );
    const zMap = new Map<string, number | null>(
      zoneOrigBudgets.map(
        (z) => [z.stateName.toLowerCase(), toNumber(z.originalBudget)] as [string, number | null],
      ),
    );

    const hasFinRecords = actualExps.length > 0 || budgetExps.length > 0;
    let totalBudget = 0;
    let totalActual = 0;

    const rows = zone.states.map((s) => {
      const budget =
        beMap.get(s.id) ?? zMap.get(s.name.toLowerCase()) ?? null;
      const actual = aeMap.get(s.id) ?? null;
      if (budget) totalBudget += budget;
      if (actual) totalActual += actual;

      return hasFinRecords
        ? `| **${s.name}** | ${formatNairaShort(budget)} | ${formatNairaShort(actual)} |`
        : `| **${s.name}** | ${formatNairaShort(budget)} |`;
    });

    const displayYear = hasFinRecords
      ? targetYear
      : (requestedYear ?? latestZoneBudgetYear ?? targetYear);

    const tableHeader = hasFinRecords
      ? `| State | Budgeted Exp. | Actual Exp. |\n| :--- | ---: | ---: |`
      : `| State | Original Budget |\n| :--- | ---: |`;

    const summaryLine = hasFinRecords
      ? `**Zone Totals (${displayYear}):** Budgeted ${formatNairaShort(totalBudget)} | Actual ${formatNairaShort(totalActual)}`
      : totalBudget > 0
        ? `**Zone Total Original Budget (${displayYear}):** ${formatNairaShort(totalBudget)}`
        : '';

    const chartItems = zone.states
      .map((s) => {
        const budget = beMap.get(s.id) ?? zMap.get(s.name.toLowerCase()) ?? 0;
        const actual = aeMap.get(s.id) ?? 0;
        return hasFinRecords
          ? {
              label: s.name,
              value: actual,
              formattedValue: formatNairaShort(aeMap.get(s.id)),
              secondaryValue: budget > 0 ? budget : undefined,
              secondaryFormattedValue:
                budget > 0 ? formatNairaShort(budget) : undefined,
            }
          : {
              label: s.name,
              value: budget,
              formattedValue: formatNairaShort(budget),
            };
      })
      .filter((item) => item.value > 0 || (item.secondaryValue ?? 0) > 0)
      .slice(0, 7);

    return {
      reply:
        `### ${zone.name} Geo-Political Zone (${displayYear})\n\n` +
        `${tableHeader}\n${rows.join('\n')}` +
        (summaryLine ? `\n\n${summaryLine}` : ''),
      chart:
        chartItems.length > 0
          ? {
              title: `${zone.name} Zone (${displayYear})`,
              primaryLabel: hasFinRecords ? 'Actual Exp.' : 'Original Budget',
              secondaryLabel: hasFinRecords ? 'Budget Exp.' : undefined,
              items: chartItems,
            }
          : undefined,
      links: [
        {
          label: `Compare ${zone.name} in Group Explorer`,
          href: buildGroupExplorerUrl({
            year: displayYear,
            states: zone.states.map((s) => s.name),
            type: hasFinRecords ? 'actual' : 'budget',
          }),
        },
      ],
      options: zone.states.slice(0, 4).map((s) => ({
        id: `state:${s.id}:year:${displayYear}:summary`,
        label: `${s.name} State (${displayYear}) — Financial Summary`,
        category: zone.name,
      })),
    };
  }

  /**
   * 5. Sector / Function & Programme expenditure (Health, Education, Agriculture, Roads, Power, etc.)
   */
  async handleSectorOrProgrammeQuery(
    text: string,
    requestedYear: number | null,
  ): Promise<ChatResponseDto | null> {
    const matchedFuncs = BUDGET_FUNCTIONS.filter((f) => f.pattern.test(text));
    const matchedProgs = BUDGET_PROGRAMMES.filter((p) => p.pattern.test(text));

    const wantsAllFunctions =
      /\b(expenditure\s+by\s+function|functional\s+expenditure|sectors?|sector\s+spending)\b/i.test(
        text,
      );
    const wantsAllProgrammes =
      /\b(expenditure\s+by\s+programme|programmes?|programs?)\b/i.test(text);

    if (
      matchedFuncs.length === 0 &&
      matchedProgs.length === 0 &&
      !wantsAllFunctions &&
      !wantsAllProgrammes
    ) {
      return null;
    }

    const sections: string[] = [];
    let chart: ChatChartData | undefined;
    let chartYear: number | null = requestedYear;

    if (
      (matchedFuncs.length > 0 || wantsAllFunctions) &&
      this.prisma.expenditureByFunction?.findMany
    ) {
      const year =
        requestedYear ??
        (await this.resolveLatestYear('expenditureByFunction')) ??
        2023;
      chartYear = year;

      const records = await this.prisma.expenditureByFunction.findMany({
        where: {
          year,
          ...(matchedFuncs.length > 0 && !wantsAllFunctions
            ? { function: { in: matchedFuncs.map((f) => f.enumValue as any) } }
            : {}),
        },
        orderBy: { total: 'desc' },
      });

      if (records.length > 0) {
        const labelMap = new Map(BUDGET_FUNCTIONS.map((f) => [f.enumValue, f.label]));
        const rows = records.map(
          (r) =>
            `| **${labelMap.get(r.function) || r.function}** | ${formatNairaShort(toNumber(r.recurrent))} | ${formatNairaShort(toNumber(r.capital))} | ${formatNairaShort(toNumber(r.total))} |`,
        );
        sections.push(
          `#### Expenditure by Function (${year})\n\n` +
            `| Sector / Function | Recurrent | Capital | Total |\n| :--- | ---: | ---: | ---: |\n` +
            rows.join('\n'),
        );

        chart = {
          title: `Sector Spending (${year})`,
          primaryLabel: 'Total',
          items: records.slice(0, 6).map((r) => {
            const val = toNumber(r.total) ?? 0;
            return {
              label: labelMap.get(r.function) || r.function,
              value: val,
              formattedValue: formatNairaShort(val),
            };
          }),
        };
      }
    }

    if (
      (matchedProgs.length > 0 || wantsAllProgrammes) &&
      this.prisma.expenditureByProgramme?.findMany
    ) {
      const year =
        requestedYear ??
        (await this.resolveLatestYear('expenditureByProgramme')) ??
        2023;
      chartYear = chartYear ?? year;

      const records = await this.prisma.expenditureByProgramme.findMany({
        where: {
          year,
          ...(matchedProgs.length > 0 && !wantsAllProgrammes
            ? { programme: { in: matchedProgs.map((p) => p.enumValue as any) } }
            : {}),
        },
        orderBy: { total: 'desc' },
        take: 10,
      });

      if (records.length > 0) {
        const labelMap = new Map(BUDGET_PROGRAMMES.map((p) => [p.enumValue, p.label]));
        const rows = records.map(
          (r) =>
            `| **${labelMap.get(r.programme) || r.programme}** | ${formatNairaShort(toNumber(r.recurrent))} | ${formatNairaShort(toNumber(r.capital))} | ${formatNairaShort(toNumber(r.total))} |`,
        );
        sections.push(
          `#### Expenditure by Programme (${year})\n\n` +
            `| Programme | Recurrent | Capital | Total |\n| :--- | ---: | ---: | ---: |\n` +
            rows.join('\n'),
        );

        if (!chart) {
          chart = {
            title: `Programme Spending (${year})`,
            primaryLabel: 'Total',
            items: records.slice(0, 6).map((r) => {
              const val = toNumber(r.total) ?? 0;
              return {
                label: labelMap.get(r.programme) || r.programme,
                value: val,
                formattedValue: formatNairaShort(val),
              };
            }),
          };
        }
      }
    }

    if (sections.length === 0) return null;

    return {
      reply: `### Public Expenditure Breakdown\n\n${sections.join('\n\n')}`,
      chart,
      links: [
        {
          label: `Explore Budgets (${chartYear ?? 2023})`,
          href: buildGroupExplorerUrl({
            year: chartYear ?? 2023,
            states: 'all',
            type: 'actual',
          }),
        },
      ],
      options: [],
    };
  }

  /**
   * 6. State Profile & Demographics (about, population, GDP, HDI, area, website, per-capita)
   */
  isProfileOrDemographicsQuestion(text: string): boolean {
    if (
      /\b(what|how)\s+about\b/i.test(text) &&
      !/\b(profile|population|gdp|hdi|area|website|created|per[\s-]*capita|demographics?)\b/i.test(
        text,
      )
    ) {
      return false;
    }

    return /\b(tell\s+me\s+about|info\s+about|profile|population|gdp|hdi|land\s+area|website|date\s+created|per[\s-]*capita|overview|demographics?)\b/i.test(
      text,
    );
  }

  async getStateProfileById(stateId: number): Promise<ChatResponseDto | null> {
    if (!this.prisma.state?.findUnique) return null;

    const state = await this.prisma.state.findUnique({
      where: { id: stateId },
      include: { profile: true, zone: true },
    });

    if (!state) return null;
    return this.buildStateProfileResponse(state);
  }

  async handleStateProfile(
    state: { id: number; name: string; profile?: any; zone?: any },
    requestedYear: number | null,
  ): Promise<ChatResponseDto> {
    return this.buildStateProfileResponse(state, requestedYear);
  }

  private async buildStateProfileResponse(
    state: { id: number; name: string; profile?: any; zone?: any },
    requestedYear?: number | null,
  ): Promise<ChatResponseDto> {
    const [latestPop, popExpSummary, latestYear] = await Promise.all([
      this.prisma.population?.findFirst
        ? this.prisma.population.findFirst({
            where: {
              stateId: state.id,
              ...(requestedYear ? { year: requestedYear } : {}),
            },
            orderBy: { year: 'desc' },
          })
        : null,
      this.prisma.populationExpenditureSummary?.findUnique
        ? this.prisma.populationExpenditureSummary.findUnique({
            where: { stateId: state.id },
          })
        : null,
      this.resolveLatestYear('actualExpenditure', { stateId: state.id }),
    ]);

    const p = state.profile;
    const bullets: string[] = [];

    if (state.zone?.name) bullets.push(`- **Geo-Political Zone:** ${state.zone.name}`);
    if (p?.population) {
      bullets.push(
        `- **Population:** ${p.population}${p.populationYear ? ` (${p.populationYear})` : ''}`,
      );
    } else if (latestPop) {
      bullets.push(
        `- **Population (${latestPop.year}):** ${Math.round(toNumber(latestPop.population) || 0).toLocaleString('en-NG')}`,
      );
    }
    if (p?.gdp) bullets.push(`- **GDP:** ${p.gdp}${p.gdpYear ? ` (${p.gdpYear})` : ''}`);
    if (p?.hdi) bullets.push(`- **HDI:** ${p.hdi}${p.hdiYear ? ` (${p.hdiYear})` : ''}`);
    if (p?.area) bullets.push(`- **Land Area:** ${p.area}`);
    if (p?.dateCreated) bullets.push(`- **Date Created:** ${p.dateCreated}`);
    if (popExpSummary?.perCapitaExpenditure2023) {
      bullets.push(
        `- **Per-Capita Expenditure (2023):** ${formatNairaFull(toNumber(popExpSummary.perCapitaExpenditure2023))}`,
      );
    }
    if (p?.website) bullets.push(`- **Official Website:** [${p.website}](${p.website})`);

    const aboutText = p?.about
      ? trimToCompleteSentences(p.about, 550)
      : `Profile overview for **${state.name} State**.`;

    const summaryYear = requestedYear ?? latestYear ?? 2023;

    return {
      reply:
        `### ${state.name} State Profile\n\n` +
        `${aboutText}` +
        (bullets.length > 0 ? `\n\n${bullets.join('\n')}` : ''),
      links: [
        {
          label: `Open ${state.name} in State Explorer`,
          href: buildStateExplorerUrl(state.name, p?.slug),
        },
        {
          label: `View in Group Explorer (${summaryYear})`,
          href: buildGroupExplorerUrl({
            year: summaryYear,
            states: [state.name],
            type: 'actual',
          }),
        },
      ],
      options: [
        {
          id: `state:${state.id}:year:${summaryYear}:summary`,
          label: `${state.name} State (${summaryYear}) — Full Financial Summary`,
          category: 'Finance',
        },
        {
          id: `state:${state.id}:year:${summaryYear}:expenditure_comparison`,
          label: `${state.name} State (${summaryYear}) — Budgeted vs Actual Expenditure`,
          category: 'Finance',
        },
      ],
    };
  }

  /**
   * 7. Specific Public Finance line items for a state (IGR, FAAC, Personnel, Capital, Debt, VAT, etc.)
   */
  async handleStateLineItemSearch(
    state: { id: number; name: string },
    text: string,
    requestedYear: number | null,
  ): Promise<ChatResponseDto | null> {
    if (!this.prisma.publicFinanceItem?.findMany) return null;

    const matchedHints = LINE_ITEM_HINTS.filter((h) => h.pattern.test(text));
    if (matchedHints.length === 0) return null;

    const searchTerms = matchedHints.flatMap((h) => h.keywords);

    const items = await this.prisma.publicFinanceItem.findMany({
      where: {
        OR: searchTerms.map((term) => ({
          description: { contains: term, mode: 'insensitive' },
        })),
      },
      take: 8,
    });

    if (items.length === 0) return null;

    const itemIds = items.map((i) => i.id);
    let year = requestedYear;

    if (!year && this.prisma.publicFinanceActual?.findFirst) {
      const latest = await this.prisma.publicFinanceActual.findFirst({
        where: { stateId: state.id, itemId: { in: itemIds } },
        orderBy: { year: 'desc' },
        select: { year: true },
      });
      year = latest?.year ?? null;
    }
    if (!year && this.prisma.publicFinanceBudget?.findFirst) {
      const latest = await this.prisma.publicFinanceBudget.findFirst({
        where: { stateId: state.id, itemId: { in: itemIds } },
        orderBy: { year: 'desc' },
        select: { year: true },
      });
      year = latest?.year ?? null;
    }

    if (!year) return null;

    const [actuals, budgets] = await Promise.all([
      this.prisma.publicFinanceActual?.findMany
        ? this.prisma.publicFinanceActual.findMany({
            where: { stateId: state.id, year, itemId: { in: itemIds } },
            include: { item: true },
          })
        : [],
      this.prisma.publicFinanceBudget?.findMany
        ? this.prisma.publicFinanceBudget.findMany({
            where: { stateId: state.id, year, itemId: { in: itemIds } },
            include: { item: true },
          })
        : [],
    ]);

    if (actuals.length === 0 && budgets.length === 0) return null;

    const actMap = new Map<number, number | null>(
      actuals.map((a) => [a.itemId, toNumber(a.amount)] as [number, number | null]),
    );
    const budMap = new Map<number, number | null>(
      budgets.map((b) => [b.itemId, toNumber(b.amount)] as [number, number | null]),
    );

    const matchedItems = items.filter(
      (i) => actMap.has(i.id) || budMap.has(i.id),
    );
    if (matchedItems.length === 0) return null;

    const rows = matchedItems.map(
      (item) =>
        `| ${item.description} | ${formatNairaShort(budMap.get(item.id))} | ${formatNairaShort(actMap.get(item.id))} |`,
    );

    const chartItems = matchedItems
      .slice(0, 6)
      .map((item) => {
        const act = actMap.get(item.id) ?? 0;
        const bud = budMap.get(item.id) ?? 0;
        return {
          label: item.description.slice(0, 26),
          value: act,
          formattedValue: formatNairaShort(actMap.get(item.id)),
          secondaryValue: bud > 0 ? bud : undefined,
          secondaryFormattedValue: bud > 0 ? formatNairaShort(bud) : undefined,
        };
      })
      .filter((i) => i.value > 0 || (i.secondaryValue ?? 0) > 0);

    return {
      reply:
        `### ${state.name} State — Line-Item Breakdown (${year})\n\n` +
        `| Line Item | Budget | Actual |\n| :--- | ---: | ---: |\n` +
        rows.join('\n'),
      chart:
        chartItems.length > 0
          ? {
              title: `${state.name} Line Items (${year})`,
              primaryLabel: 'Actual',
              secondaryLabel: 'Budget',
              items: chartItems,
            }
          : undefined,
      links: [
        {
          label: `Open ${state.name} in State Explorer`,
          href: buildStateExplorerUrl(state.name),
        },
        {
          label: `View in Group Explorer (${year})`,
          href: buildGroupExplorerUrl({
            year,
            states: [state.name],
            type: 'actual',
          }),
        },
      ],
      options: [
        {
          id: `state:${state.id}:year:${year}:summary`,
          label: `${state.name} State (${year}) — Full Financial Summary`,
          category: 'Finance',
        },
        {
          id: `profile:${state.id}`,
          label: `${state.name} State — Profile & Demographics`,
          category: 'Profile',
        },
      ],
    };
  }

  /**
   * 8. Blog Posts / Articles search
   */
  isBlogQuery(text: string): boolean {
    return /\b(blog|blogs|article|articles|post|posts|news|report|reports|stories|story|publication|publications)\b/i.test(
      text,
    );
  }

  async getBlogPostBySlug(slug: string): Promise<ChatResponseDto | null> {
    if (!this.prisma.blogPost?.findUnique) return null;

    const post = await this.prisma.blogPost.findUnique({
      where: { slug },
    });

    if (!post) return null;

    return {
      reply:
        `### ${post.title}\n\n` +
        `*By ${post.author || 'NGF Secretariat'} • ${post.date}*\n\n` +
        `${post.excerpt}\n\n` +
        `[Read full article](/blog-post/${post.slug})`,
      links: [
        {
          label: 'Read Full Article',
          href: `/blog-post/${post.slug}`,
        },
        {
          label: 'All Blog Posts',
          href: '/blog-post',
        },
      ],
      options: [],
    };
  }

  async searchBlogPosts(text: string): Promise<ChatResponseDto | null> {
    if (!this.prisma.blogPost?.findMany) return null;

    const words = this.extractSearchWords(text).filter(
      (w) =>
        ![
          'blog',
          'blogs',
          'article',
          'articles',
          'post',
          'posts',
          'news',
          'report',
          'reports',
          'story',
          'stories',
          'recent',
          'latest',
        ].includes(w),
    );

    const posts =
      words.length > 0
        ? await this.prisma.blogPost.findMany({
            where: {
              OR: words.flatMap((w) => [
                { title: { contains: w, mode: 'insensitive' } },
                { excerpt: { contains: w, mode: 'insensitive' } },
                { content: { contains: w, mode: 'insensitive' } },
              ]),
            },
            orderBy: { createdAt: 'desc' },
            take: 5,
          })
        : await this.prisma.blogPost.findMany({
            orderBy: { createdAt: 'desc' },
            take: 5,
          });

    if (!posts || posts.length === 0) return null;

    const list = posts
      .map(
        (p, i) =>
          `${i + 1}. **[${p.title}](/blog-post/${p.slug})** (${p.date}) — ${trimToCompleteSentences(p.excerpt, 180)}`,
      )
      .join('\n');

    return {
      reply:
        `### ${words.length > 0 ? 'Matching Articles' : 'Latest Articles'} on the PFM Portal\n\n` +
        `${list}\n\nSelect an article below for a quick summary:`,
      links: [
        {
          label: 'Browse All Blog Posts',
          href: '/blog-post',
        },
      ],
      options: posts.map((p) => ({
        id: `blog:${p.slug}`,
        label: p.title,
        category: 'Article',
      })),
    };
  }

  /**
   * 9. Cross-database fallback search (when ChatFaq has no matches):
   * combs BlogPost and PublicFinanceItem before returning generic defaults.
   */
  async crossDatabaseFallback(text: string): Promise<ChatResponseDto | null> {
    const words = this.extractSearchWords(text);
    if (words.length === 0) return null;

    // Try matching blog posts by keywords
    const blogMatch = await this.searchBlogPosts(text);
    if (blogMatch) return blogMatch;

    // Try matching PublicFinanceItem descriptions
    if (this.prisma.publicFinanceItem?.findMany) {
      const items = await this.prisma.publicFinanceItem.findMany({
        where: {
          OR: words.map((w) => ({
            description: { contains: w, mode: 'insensitive' },
          })),
        },
        take: 6,
      });

      if (items.length > 0) {
        const list = items.map((i) => `- **${i.description}**${i.code ? ` (Code: \`${i.code}\`)` : ''}`).join('\n');
        return {
          reply:
            `I found these matching **Public Finance line items** in the database:\n\n` +
            `${list}\n\n` +
            `Ask with a **state name and year** (e.g., *"Lagos ${items[0].description} in 2023"*) to view exact figures.`,
          options: [],
        };
      }
    }

    return null;
  }
}
