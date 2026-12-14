import 'dotenv/config';
import { PrismaService } from '../src/prisma/prisma.service';
import { EmbeddingSyncService } from '../src/ai/embedding-sync.service';

async function main() {
  const databaseUrl = new URL(process.env.DATABASE_URL || '');

  if (
    !['localhost', '127.0.0.1'].includes(databaseUrl.hostname) ||
    databaseUrl.port !== '5432' ||
    databaseUrl.pathname !== '/startexel'
  ) {
    throw new Error('Unexpected database target');
  }

  const prisma = new PrismaService();

  try {
    await prisma.$connect();

    const service = new EmbeddingSyncService(prisma);

    console.log('===== AI EMBEDDING SYNCHRONIZATION =====');

    const startups = await service.syncStartups();
    console.log('Startups:', startups);

    const problems = await service.syncProblems();
    console.log('Problems:', problems);

    const proposals = await service.syncProposals();
    console.log('Proposals:', proposals);

    const results = [startups, problems, proposals];

    const totals = {
      records: results.reduce((s, r) => s + r.total, 0),
      generated: results.reduce((s, r) => s + r.generated, 0),
      skipped: results.reduce((s, r) => s + r.skipped, 0),
      conflicts: results.reduce((s, r) => s + r.conflicts, 0),
    };

    console.log('\n===== FINAL RESULTS =====');
    console.table(totals);

    if (totals.conflicts > 0) {
      throw new Error('Some records changed during synchronization');
    }

    console.log('AI EMBEDDING SYNCHRONIZATION COMPLETED');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('Synchronization failed:', error.message);
  process.exitCode = 1;
});
