import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();

const defaultFaqs = [
  {
    question: 'How can I contact the NGF Secretariat or support team?',
    answer:
      'You can contact our team through the contact form on our website at https://www.publicfinance.ngf.org.ng/contact. We will get back to you as soon as possible.',
    category: 'General',
    keywords: ['contact', 'reach', 'email', 'support', 'office', 'help', 'secretariat'],
  },
  {
    question: 'How do I explore state budget and expenditure data?',
    answer:
      'You can check state budget and public finance information on our interactive portal at https://www.publicfinance.ngf.org.ng/state-explorer. There you can filter by state, year, and specific financial indicators.',
    category: 'Budget',
    keywords: ['budget', 'expenditure', 'state', 'explorer', 'revenue', 'allocation', 'finance'],
  },
  {
    question: 'What services and platforms does the NGF Public Finance portal offer?',
    answer:
      'We offer interactive state budget explorers, revenue and expenditure analytics, comparative geo-political zone statistics, policy research reports, and custom public financial management insights.',
    category: 'General',
    keywords: ['service', 'services', 'what we do', 'features', 'platform', 'tools'],
  },
  {
    question: 'What is the difference between Budgeted Expenditure and Actual Expenditure?',
    answer:
      'Budgeted Expenditure represents the planned financial outlay approved by each state government for a fiscal year, while Actual Expenditure represents the verified funds actually spent during that fiscal year.',
    category: 'Budget',
    keywords: ['actual', 'budget', 'difference', 'spending', 'outlay', 'expenditure'],
  },
  {
    question: 'Where can I find Performance Indicators for Nigerian states?',
    answer:
      'Performance Indicators covering fiscal transparency, capital budget execution rates, and debt sustainability can be accessed in the State Explorer and Analytics sections of the platform.',
    category: 'Analytics',
    keywords: ['indicator', 'indicators', 'performance', 'pi', 'execution', 'debt'],
  },
  {
    question: 'Where can I read NGF public finance reports and blog posts?',
    answer:
      'You can read the latest research, policy briefs, and articles on our Blog page at https://www.publicfinance.ngf.org.ng/blog.',
    category: 'Publications',
    keywords: ['blog', 'news', 'reports', 'publications', 'articles', 'updates'],
  },
];

async function main() {
  const count = await prisma.chatFaq.count();
  if (count === 0) {
    console.log('Seeding default chat FAQs...');
    for (const faq of defaultFaqs) {
      await prisma.chatFaq.create({ data: faq });
    }
    console.log(`Successfully seeded ${defaultFaqs.length} chat FAQs.`);
  } else {
    console.log(`Chat FAQs already has ${count} records. Skipping seed.`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
