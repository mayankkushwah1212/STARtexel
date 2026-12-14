import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';

export const EMBEDDING_MODEL =
  'sentence-transformers/all-MiniLM-L6-v2';

export const EMBEDDING_DIMENSIONS = 384;

export function buildEmbeddingText(parts: string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join('\n')
    .slice(0, 10000);
}

export function embeddingSourceHash(text: string): string {
  return createHash('sha256')
    .update(`v1\n${EMBEDDING_MODEL}\n${text}`)
    .digest('hex');
}

@Injectable()
export class EmbeddingSyncService {
  constructor(private readonly prisma: PrismaService) {}

  async embedTexts(texts: string[]): Promise<number[][]> {
    const baseUrl =
      process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000';

    try {
      const response = await fetch(
        `${baseUrl.replace(/\/+$/, '')}/embed`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ texts }),
          signal: AbortSignal.timeout(60000),
        },
      );

      if (!response.ok) {
        throw new Error(`AI HTTP ${response.status}`);
      }

      const data = await response.json();

      if (
        data.model !== EMBEDDING_MODEL ||
        data.dimensions !== EMBEDDING_DIMENSIONS ||
        data.count !== texts.length ||
        !Array.isArray(data.embeddings) ||
        data.embeddings.length !== texts.length
      ) {
        throw new Error('Invalid embedding response');
      }

      for (const vector of data.embeddings) {
        if (
          !Array.isArray(vector) ||
          vector.length !== EMBEDDING_DIMENSIONS ||
          !vector.every(
            (value: unknown) =>
              typeof value === 'number' &&
              Number.isFinite(value),
          )
        ) {
          throw new Error('Invalid vector');
        }

        const norm = Math.sqrt(
          vector.reduce(
            (sum: number, value: number) =>
              sum + value * value,
            0,
          ),
        );

        if (Math.abs(norm - 1) > 0.001) {
          throw new Error('Vector is not normalized');
        }
      }

      return data.embeddings;
    } catch {
      throw new ServiceUnavailableException(
        'AI embedding service unavailable',
      );
    }
  }


  private async hasFreshVector(
    table: 'startups' | 'problems' | 'proposals',
    id: string,
  ): Promise<boolean> {
    const queries = {
      startups: () => this.prisma.$queryRaw<
        Array<{ valid: boolean }>
      >`
        SELECT (
          embedding IS NOT NULL
          AND embedded_at IS NOT NULL
          AND embedded_at >= updated_at
        ) AS valid
        FROM startups WHERE id = ${id}::uuid
      `,
      problems: () => this.prisma.$queryRaw<
        Array<{ valid: boolean }>
      >`
        SELECT (
          embedding IS NOT NULL
          AND embedded_at IS NOT NULL
          AND embedded_at >= updated_at
        ) AS valid
        FROM problems WHERE id = ${id}::uuid
      `,
      proposals: () => this.prisma.$queryRaw<
        Array<{ valid: boolean }>
      >`
        SELECT (
          embedding IS NOT NULL
          AND embedded_at IS NOT NULL
          AND embedded_at >= updated_at
        ) AS valid
        FROM proposals WHERE id = ${id}::uuid
      `,
    };

    const rows = await queries[table]();
    return rows[0]?.valid === true;
  }

  async syncStartups() {
    const records = await this.prisma.startup.findMany({
      select: {
        id: true,
        name: true,
        industry: true,
        description: true,
        embeddingModel: true,
        embeddingSourceHash: true,
        updatedAt: true,
      },
    });

    let generated = 0;
    let skipped = 0;
    let conflicts = 0;

    for (const record of records) {
      const text = buildEmbeddingText([
        record.name,
        record.industry,
        record.description,
      ]);

      const hash = embeddingSourceHash(text);

      if (
        record.embeddingModel === EMBEDDING_MODEL &&
        record.embeddingSourceHash === hash &&
        await this.hasFreshVector('startups', record.id)
      ) {
        skipped++;
        continue;
      }

      const [vector] = await this.embedTexts([text]);
      const literal = JSON.stringify(vector);

      const updated = await this.prisma.$executeRaw`
        UPDATE startups
        SET embedding = ${literal}::vector,
            embedding_model = ${EMBEDDING_MODEL},
            embedding_source_hash = ${hash},
            embedded_at = CURRENT_TIMESTAMP
        WHERE id = ${record.id}::uuid
          AND updated_at = ${record.updatedAt}
      `;

      generated += updated;
      if (updated === 0) conflicts++;
    }

    return {
      total: records.length,
      generated,
      skipped,
      conflicts,
    };
  }

  async syncProblems() {
    const records = await this.prisma.problem.findMany({
      select: {
        id: true,
        title: true,
        category: true,
        tags: true,
        description: true,
        expectedOutcomes: true,
        embeddingModel: true,
        embeddingSourceHash: true,
        updatedAt: true,
      },
    });

    let generated = 0;
    let skipped = 0;
    let conflicts = 0;

    for (const record of records) {
      const text = buildEmbeddingText([
        record.title,
        record.category,
        record.tags.join(', '),
        record.description,
        record.expectedOutcomes || '',
      ]);

      const hash = embeddingSourceHash(text);

      if (
        record.embeddingModel === EMBEDDING_MODEL &&
        record.embeddingSourceHash === hash &&
        await this.hasFreshVector('problems', record.id)
      ) {
        skipped++;
        continue;
      }

      const [vector] = await this.embedTexts([text]);
      const literal = JSON.stringify(vector);

      const updated = await this.prisma.$executeRaw`
        UPDATE problems
        SET embedding = ${literal}::vector,
            embedding_model = ${EMBEDDING_MODEL},
            embedding_source_hash = ${hash},
            embedded_at = CURRENT_TIMESTAMP
        WHERE id = ${record.id}::uuid
          AND updated_at = ${record.updatedAt}
      `;

      generated += updated;
      if (updated === 0) conflicts++;
    }

    return {
      total: records.length,
      generated,
      skipped,
      conflicts,
    };
  }

  async syncProposals() {
    const records = await this.prisma.proposal.findMany({
      select: {
        id: true,
        title: true,
        summary: true,
        technicalApproach: true,
        embeddingModel: true,
        embeddingSourceHash: true,
        updatedAt: true,
      },
    });

    let generated = 0;
    let skipped = 0;
    let conflicts = 0;

    for (const record of records) {
      const text = buildEmbeddingText([
        record.title,
        record.summary,
        record.technicalApproach,
      ]);

      const hash = embeddingSourceHash(text);

      if (
        record.embeddingModel === EMBEDDING_MODEL &&
        record.embeddingSourceHash === hash &&
        await this.hasFreshVector('proposals', record.id)
      ) {
        skipped++;
        continue;
      }

      const [vector] = await this.embedTexts([text]);
      const literal = JSON.stringify(vector);

      const updated = await this.prisma.$executeRaw`
        UPDATE proposals
        SET embedding = ${literal}::vector,
            embedding_model = ${EMBEDDING_MODEL},
            embedding_source_hash = ${hash},
            embedded_at = CURRENT_TIMESTAMP
        WHERE id = ${record.id}::uuid
          AND updated_at = ${record.updatedAt}
      `;

      generated += updated;
      if (updated === 0) conflicts++;
    }

    return {
      total: records.length,
      generated,
      skipped,
      conflicts,
    };
  }
}
