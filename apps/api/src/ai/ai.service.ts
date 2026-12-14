import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Role, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  EmbeddingSyncService,
  EMBEDDING_MODEL,
  EMBEDDING_DIMENSIONS,
} from './embedding-sync.service';

@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly embeddings: EmbeddingSyncService,
  ) {}

  private async authorize(user: { id: string; role: Role }) {
    const account = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        role: true,
        status: true,
        departmentId: true,
        startupId: true,
      },
    });

    if (
      !account ||
      account.status !== UserStatus.ACTIVE ||
      account.role !== user.role
    ) {
      throw new ForbiddenException('Account is not authorized');
    }

    return account;
  }

  async health(user: { id: string; role: Role }) {
    await this.authorize(user);

    try {
      const baseUrl =
        process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000';

      const response = await fetch(
        `${baseUrl.replace(/\/+$/, '')}/health`,
        { signal: AbortSignal.timeout(5000) },
      );

      if (!response.ok) throw new Error('AI unavailable');

      const data = await response.json();

      if (data.modelReady !== true) {
        throw new Error('Model unavailable');
      }

      return {
        status: 'ok',
        modelReady: true,
        model: EMBEDDING_MODEL,
        dimensions: EMBEDDING_DIMENSIONS,
        similarity: 'cosine',
      };
    } catch {
      throw new ServiceUnavailableException(
        'AI service unavailable',
      );
    }
  }

  async challenges(user: { id: string; role: Role }) {
    const account = await this.authorize(user);

    if (
      account.role !== Role.ADMIN &&
      account.role !== Role.DEPT
    ) {
      throw new ForbiddenException();
    }

    if (account.role === Role.DEPT && !account.departmentId) {
      throw new ForbiddenException('Department missing');
    }

    return this.prisma.problem.findMany({
      where: {
        status: 'PUBLISHED',
        ...(account.role === Role.DEPT
          ? { departmentId: account.departmentId! }
          : {}),
        OR: [
          { deadline: null },
          { deadline: { gt: new Date() } },
        ],
      },
      select: {
        id: true,
        code: true,
        title: true,
        category: true,
        deadline: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async matchStartups(
    challengeId: string,
    user: { id: string; role: Role },
  ) {
    const account = await this.authorize(user);

    if (
      account.role !== Role.ADMIN &&
      account.role !== Role.DEPT
    ) {
      throw new ForbiddenException();
    }

    if (account.role === Role.DEPT && !account.departmentId) {
      throw new ForbiddenException('Department missing');
    }

    const challenge = await this.prisma.problem.findFirst({
      where: {
        id: challengeId,
        status: 'PUBLISHED',
        ...(account.role === Role.DEPT
          ? { departmentId: account.departmentId! }
          : {}),
        OR: [
          { deadline: null },
          { deadline: { gt: new Date() } },
        ],
      },
      select: {
        id: true,
        code: true,
        title: true,
      },
    });

    if (!challenge) {
      throw new NotFoundException('Challenge not available');
    }

    const matches = await this.prisma.$queryRaw<
      Array<{
        id: string;
        name: string;
        industry: string;
        description: string;
        score: number;
      }>
    >`
      SELECT
        s.id,
        s.name,
        s.industry,
        s.description,
        (1 - (s.embedding <=> p.embedding))::float8 AS score
      FROM startups s
      CROSS JOIN problems p
      WHERE p.id = ${challengeId}::uuid
        AND p.status = 'PUBLISHED'
        AND (p.deadline IS NULL OR p.deadline > CURRENT_TIMESTAMP)
        AND (
          ${account.role === Role.ADMIN}::boolean
          OR p.department_id = ${account.departmentId}::uuid
        )
        AND s.verified = true
        AND EXISTS (
          SELECT 1 FROM users u
          WHERE u.startup_id = s.id
            AND u.role = 'STARTUP'
            AND u.status = 'ACTIVE'
        )
        AND s.embedding IS NOT NULL
        AND p.embedding IS NOT NULL
        AND s.embedding_model = ${EMBEDDING_MODEL}
        AND p.embedding_model = ${EMBEDDING_MODEL}
        AND s.embedding_source_hash IS NOT NULL
        AND p.embedding_source_hash IS NOT NULL
        AND s.embedded_at >= s.updated_at
        AND p.embedded_at >= p.updated_at
      ORDER BY s.embedding <=> p.embedding, s.id
      LIMIT 20
    `;

    return {
      model: EMBEDDING_MODEL,
      dimensions: EMBEDDING_DIMENSIONS,
      challenge,
      total: matches.length,
      matches: matches.map((match, index) => ({
        ...match,
        rank: index + 1,
        score: Number(match.score.toFixed(4)),
      })),
    };
  }

  async recommendations(user: { id: string; role: Role }) {
    const account = await this.authorize(user);

    if (account.role !== Role.STARTUP || !account.startupId) {
      throw new ForbiddenException();
    }

    const startup = await this.prisma.startup.findFirst({
      where: {
        id: account.startupId,
        verified: true,
      },
      select: { id: true, name: true },
    });

    if (!startup) {
      throw new ForbiddenException('Startup is not verified');
    }

    const matches = await this.prisma.$queryRaw<
      Array<{
        id: string;
        code: string;
        title: string;
        category: string;
        description: string;
        deadline: Date | null;
        score: number;
      }>
    >`
      SELECT
        p.id,
        p.code,
        p.title,
        p.category,
        p.description,
        p.deadline,
        (1 - (p.embedding <=> s.embedding))::float8 AS score
      FROM problems p
      CROSS JOIN startups s
      WHERE s.id = ${startup.id}::uuid
        AND s.verified = true
        AND p.status = 'PUBLISHED'
        AND (p.deadline IS NULL OR p.deadline > CURRENT_TIMESTAMP)
        AND p.embedding IS NOT NULL
        AND s.embedding IS NOT NULL
        AND p.embedding_model = ${EMBEDDING_MODEL}
        AND s.embedding_model = ${EMBEDDING_MODEL}
        AND p.embedding_source_hash IS NOT NULL
        AND s.embedding_source_hash IS NOT NULL
        AND p.embedded_at >= p.updated_at
        AND s.embedded_at >= s.updated_at
      ORDER BY p.embedding <=> s.embedding, p.id
      LIMIT 20
    `;

    return {
      model: EMBEDDING_MODEL,
      dimensions: EMBEDDING_DIMENSIONS,
      startup,
      total: matches.length,
      matches: matches.map((match, index) => ({
        ...match,
        rank: index + 1,
        score: Number(match.score.toFixed(4)),
      })),
    };
  }

  async sync(user: { id: string; role: Role }) {
    const account = await this.authorize(user);

    if (account.role !== Role.ADMIN) {
      throw new ForbiddenException();
    }

    return {
      startups: await this.embeddings.syncStartups(),
      problems: await this.embeddings.syncProblems(),
      proposals: await this.embeddings.syncProposals(),
    };
  }
}
