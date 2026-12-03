import 'dotenv/config';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import * as z from 'zod/v4';
import { ChatService } from '../chat/chat.service';
import { PrismaService } from '../prisma/prisma.service';

const prismaService = new PrismaService();
const prisma = prismaService;
const chatService = new ChatService(prismaService);

function formatToolResponse(payload: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export function createMcpServer() {
  const server = new McpServer({
    name: 'pfm-backend-mcp',
    version: '1.0.0',
  });

  server.registerTool(
    'get_health',
    {
      description: 'Check whether the backend and database layer are available.',
      inputSchema: {},
    },
    async () => {
      try {
        await prisma.$queryRaw`SELECT 1 as ok`;
        return formatToolResponse({
          ok: true,
          service: 'pfm-backend-nestjs',
          database: 'connected',
        });
      } catch (error) {
        return formatToolResponse({
          ok: false,
          service: 'pfm-backend-nestjs',
          database: 'disconnected',
          error: error instanceof Error ? error.message : 'Unknown database error',
        });
      }
    },
  );

  server.registerTool(
    'get_users',
    {
      description: 'List recent users from the admin portal.',
      inputSchema: {
        limit: z.number().int().min(1).max(50).optional(),
      },
    },
    async ({ limit }: { limit?: number }) => {
      try {
        const users = await prisma.user.findMany({
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            createdAt: true,
          },
          take: limit ?? 10,
          orderBy: { createdAt: 'desc' },
        });

        return formatToolResponse({ users });
      } catch (error) {
        return formatToolResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

  server.registerTool(
    'get_blog_posts',
    {
      description: 'List recent blog posts for the public website.',
      inputSchema: {
        limit: z.number().int().min(1).max(20).optional(),
      },
    },
    async ({ limit }: { limit?: number }) => {
      try {
        const posts = await prisma.blogPost.findMany({
          select: {
            id: true,
            slug: true,
            title: true,
            excerpt: true,
            author: true,
            date: true,
            createdAt: true,
          },
          take: limit ?? 10,
          orderBy: { createdAt: 'desc' },
        });

        return formatToolResponse({ posts });
      } catch (error) {
        return formatToolResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

  server.registerTool(
    'get_state_profiles',
    {
      description: 'Return state profile summaries from the database.',
      inputSchema: {
        limit: z.number().int().min(1).max(20).optional(),
        stateId: z.number().int().optional(),
      },
    },
    async ({ limit, stateId }: { limit?: number; stateId?: number }) => {
      try {
        const profiles = await prisma.stateProfile.findMany({
          where: stateId ? { stateId } : undefined,
          select: {
            id: true,
            stateId: true,
            slug: true,
            about: true,
            population: true,
            website: true,
          },
          take: limit ?? 10,
          orderBy: { id: 'asc' },
        });

        return formatToolResponse({ profiles });
      } catch (error) {
        return formatToolResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

  server.registerTool(
    'get_chat_faqs',
    {
      description: 'Return the most relevant chat FAQ entries.',
      inputSchema: {
        limit: z.number().int().min(1).max(20).optional(),
        category: z.string().optional(),
      },
    },
    async ({ limit, category }: { limit?: number; category?: string }) => {
      try {
        const faqs = await prisma.chatFaq.findMany({
          where: category ? { category } : undefined,
          select: {
            id: true,
            question: true,
            answer: true,
            category: true,
            keywords: true,
          },
          take: limit ?? 10,
          orderBy: { createdAt: 'desc' },
        });

        return formatToolResponse({ faqs });
      } catch (error) {
        return formatToolResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

  server.registerTool(
    'get_blog_post',
    {
      description: 'Fetch a single blog article by slug.',
      inputSchema: {
        slug: z.string().min(1),
      },
    },
    async ({ slug }: { slug: string }) => {
      try {
        const post = await prisma.blogPost.findUnique({
          where: { slug },
          select: {
            id: true,
            slug: true,
            title: true,
            excerpt: true,
            content: true,
            author: true,
            date: true,
            image: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        return formatToolResponse({ post });
      } catch (error) {
        return formatToolResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

  server.registerTool(
    'get_state_profile',
    {
      description: 'Fetch a state profile by slug or stateId.',
      inputSchema: {
        slug: z.string().optional(),
        stateId: z.number().int().optional(),
      },
    },
    async ({ slug, stateId }: { slug?: string; stateId?: number }) => {
      try {
        const profile = await prisma.stateProfile.findFirst({
          where: slug
            ? { slug }
            : stateId
              ? { stateId }
              : undefined,
          include: {
            state: true,
          },
        });

        return formatToolResponse({ profile });
      } catch (error) {
        return formatToolResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

  server.registerTool(
    'get_landing_page_summary',
    {
      description: 'Return a grouped public finance summary for a year.',
      inputSchema: {
        year: z.number().int().min(2000).max(2100).optional(),
      },
    },
    async ({ year }: { year?: number }) => {
      try {
        const targetYear = year ?? new Date().getFullYear();

        const [states, actualRevenues, actualExpenditures, budgetRevenues, budgetExpenditures, populations, nationalAggregate] = await Promise.all([
          prisma.state.findMany({ include: { zone: true } }),
          prisma.actualRevenue.findMany({ where: { year: targetYear } }),
          prisma.actualExpenditure.findMany({ where: { year: targetYear } }),
          prisma.budgetRevenue.findMany({ where: { year: targetYear } }),
          prisma.budgetExpenditure.findMany({ where: { year: targetYear } }),
          prisma.population.findMany({ where: { year: targetYear } }),
          prisma.nationalAggregate.findUnique({ where: { year: targetYear } }),
        ]);

        const actualRevMap = new Map(actualRevenues.map((r) => [r.stateId, Number(r.amount)]));
        const actualExpMap = new Map(actualExpenditures.map((e) => [e.stateId, Number(e.amount)]));
        const budgetRevMap = new Map(budgetRevenues.map((r) => [r.stateId, Number(r.amount)]));
        const budgetExpMap = new Map(budgetExpenditures.map((e) => [e.stateId, Number(e.amount)]));
        const populationMap = new Map(populations.map((p) => [p.stateId, Number(p.population)]));

        const statesSummary = states.map((state) => {
          const population = populationMap.get(state.id) ?? null;
          const actualRevenue = actualRevMap.get(state.id) ?? null;
          const actualExpenditure = actualExpMap.get(state.id) ?? null;
          const budgetRevenue = budgetRevMap.get(state.id) ?? null;
          const budgetExpenditure = budgetExpMap.get(state.id) ?? null;
          const perCapitaExpenditure =
            actualExpenditure !== null && population && population > 0
              ? actualExpenditure / population
              : null;

          return {
            stateId: state.id,
            stateName: state.name,
            zoneName: state.zone?.name ?? null,
            population,
            actualRevenue,
            actualExpenditure,
            budgetRevenue,
            budgetExpenditure,
            perCapitaExpenditure,
          };
        });

        return formatToolResponse({
          year: targetYear,
          data: {
            statesSummary,
            nationalAggregate,
          },
        });
      } catch (error) {
        return formatToolResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

  server.registerTool(
    'chat_with_backend',
    {
      description:
        'Search across the NGF public finance database (state comparisons, rankings, national aggregates, zones, sectors, state profiles, finance line items, blog posts, and FAQs).',
      inputSchema: {
        message: z.string().optional(),
        faqId: z.union([z.number(), z.string()]).optional(),
        history: z
          .array(
            z.object({
              role: z.enum(['user', 'assistant']),
              content: z.string(),
            }),
          )
          .optional(),
      },
    },
    async ({
      message,
      faqId,
      history,
    }: {
      message?: string;
      faqId?: number | string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    }) => {
      try {
        const result = await chatService.getResponse(
          message?.trim(),
          faqId,
          history,
        );
        return formatToolResponse(result);
      } catch (error) {
        return formatToolResponse({
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    },
  );

  return server;
}

export async function startMcpServer() {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // IMPORTANT: Never use console.log() in an MCP stdio server — stdout carries JSON-RPC frames.
  console.error('MCP server running on stdio');
  return server;
}

if (require.main === module) {
  startMcpServer().catch((error) => {
    console.error('Failed to start MCP server:', error);
    process.exit(1);
  });
}
