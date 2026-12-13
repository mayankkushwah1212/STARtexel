import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuditService, canonicalJsonStringify } from '../src/audit/audit.service';
import { AuditAnchorService } from '../src/audit/audit-anchor.service';
import { AuditAnchorStatus, PrismaClient, UserStatus } from '@prisma/client';
import {
  DeleteObjectCommand,
  DeleteBucketCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { execSync } from 'child_process';
import * as crypto from 'crypto';
import * as path from 'path';


function getTestPostgresContainer(): string {
  const container = process.env.TEST_POSTGRES_CONTAINER;

  if (container !== 'startexel-test-postgres-1') {
    throw new Error('Unsafe PostgreSQL test container.');
  }

  return container;
}

function getPostgresOwner(): string {
  const url = process.env.DIRECT_URL;

  if (!url) {
    throw new Error('DIRECT_URL is not set.');
  }

  const username = decodeURIComponent(new URL(url).username);

  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(username)) {
    throw new Error('Invalid PostgreSQL owner username.');
  }

  return username;
}


function createTestS3Client(): S3Client {
  return new S3Client({
    endpoint: process.env.AUDIT_ANCHOR_ENDPOINT || process.env.MINIO_ENDPOINT || 'http://localhost:9000',
    region: process.env.AUDIT_ANCHOR_REGION || 'us-east-1',
    credentials: {
      accessKeyId: process.env.AUDIT_ANCHOR_ACCESS_KEY || process.env.MINIO_ROOT_USER || 'minioadmin',
      secretAccessKey: process.env.AUDIT_ANCHOR_SECRET_KEY || process.env.MINIO_ROOT_PASSWORD || 'minioadmin',
    },
    forcePathStyle: true,
  });
}

async function cleanupDisposableBucket(s3: S3Client, bucket: string) {
  try {
    let keyMarker: string | undefined;
    let versionIdMarker: string | undefined;
    while (true) {
      const page = await s3.send(
        new ListObjectVersionsCommand({
          Bucket: bucket,
          KeyMarker: keyMarker,
          VersionIdMarker: versionIdMarker,
        }),
      );
      for (const v of page.Versions || []) {
        if (v.Key && v.VersionId) {
          await s3.send(
            new DeleteObjectCommand({
              Bucket: bucket,
              Key: v.Key,
              VersionId: v.VersionId,
              BypassGovernanceRetention: true,
            }),
          );
        }
      }
      for (const dm of page.DeleteMarkers || []) {
        if (dm.Key && dm.VersionId) {
          await s3.send(
            new DeleteObjectCommand({
              Bucket: bucket,
              Key: dm.Key,
              VersionId: dm.VersionId,
            }),
          );
        }
      }
      if (!page.IsTruncated) break;
      keyMarker = page.NextKeyMarker;
      versionIdMarker = page.NextVersionIdMarker;
    }
    await s3.send(new DeleteBucketCommand({ Bucket: bucket }));
  } catch {
    // Ignore if bucket was never created
  }
}

describe('AuditService & Cryptographic Chain Verification', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let auditService: AuditService;
  let superuserPrisma: PrismaClient;
  let auditorToken: string;
  let adminToken: string;
  let startupToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    auditService = app.get(AuditService);
    await auditService.flushPendingAnchors();

    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password: 'Password123!' })
        .expect(200);
      return res.body.accessToken as string;
    };

    auditorToken = await login('auditor.general@startexel.gov');
    adminToken = await login('admin@startexel.gov');
    startupToken = await login('founder@aerovantage.io');

    superuserPrisma = new PrismaClient({
      datasources: {
        db: {
          url: process.env.DIRECT_URL,
        },
      },
    });
    await superuserPrisma.$connect();
  });

  afterAll(async () => {
    if (superuserPrisma) {
      await superuserPrisma.$disconnect();
    }
    await app.close();
  });

  it('should verify that the existing seeded audit chain has backfilled seq and is cryptographically intact', async () => {
    const logs = await prisma.auditLog.findMany({ orderBy: { seq: 'asc' } });
    expect(logs.length).toBeGreaterThan(0);
    logs.forEach((row, idx) => {
      expect(Number(row.seq)).toBe(idx + 1);
    });

    const result = await auditService.verifyChain();
    expect(result.valid).toBe(true);
    expect(result.status).toBe('VERIFIED');
    expect(result.totalRecords).toBe(logs.length);
    expect(result.genesisHash).toBe('GENESIS');
    expect(result.latestHash).toBeDefined();
    expect(result.retentionDays).toBeGreaterThanOrEqual(1);

    const response = await request(app.getHttpServer())
      .get('/audit/verify')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);

    expect(response.body.valid).toBe(true);
    expect(response.body.status).toBe('VERIFIED');
    expect(response.body.totalRecords).toBe(result.totalRecords);
  });

  it('should write a new hash-chained record with monotonic seq inside advisory-locked tx without altering hash formula', async () => {
    const latestBefore = await prisma.auditLog.findFirst({
      orderBy: { seq: 'desc' },
    });
    const expectedPrevHash = latestBefore ? latestBefore.hash : 'GENESIS';
    const expectedSeq = latestBefore ? Number(latestBefore.seq) + 1 : 1;

    const entry = await auditService.record({
      action: 'SECURITY_INTEGRITY_CHECK',
      entity: 'AuditTest',
      entityId: 'TEST-001',
      payload: { testRun: true, timestamp: Date.now() },
    });

    expect(entry.id).toBeDefined();
    expect(entry.seq).toBe(expectedSeq);
    expect(entry.prevHash).toBe(expectedPrevHash);

    const dataToHash = `${expectedPrevHash}|SYSTEM|${entry.action}|${entry.entity}|${entry.entityId}|${canonicalJsonStringify(entry.payload)}|${entry.createdAt.toISOString()}`;
    const expectedHash = crypto.createHash('sha256').update(dataToHash).digest('hex');
    expect(entry.hash).toBe(expectedHash);

    const verifyResult = await auditService.verifyChain();
    expect(verifyResult.valid).toBe(true);
    expect(verifyResult.status).toBe('VERIFIED');
    expect(verifyResult.latestHash).toBe(entry.hash);
  });


  it('should normalize Date payloads before hashing and persistence', async () => {
    const dueDate = new Date('2027-06-30T12:00:00.000Z');

    const entry = await auditService.record({
      action: 'DATE_SERIALIZATION_REGRESSION',
      entity: 'AuditTest',
      entityId: 'DATE-TEST-001',
      payload: {
        dueDate,
        nested: {
          timestamp: dueDate,
        },
        dates: [dueDate],
      },
    });

    const stored = await prisma.auditLog.findUniqueOrThrow({
      where: { id: entry.id },
    });

    expect(stored.payload).toEqual({
      dueDate: dueDate.toISOString(),
      nested: {
        timestamp: dueDate.toISOString(),
      },
      dates: [dueDate.toISOString()],
    });

    const dataToHash = `${stored.prevHash}|SYSTEM|${stored.action}|${stored.entity}|${stored.entityId}|${canonicalJsonStringify(stored.payload)}|${stored.createdAt.toISOString()}`;

    const expectedHash = crypto
      .createHash('sha256')
      .update(dataToHash)
      .digest('hex');

    expect(stored.hash).toBe(expectedHash);

    const result = await auditService.verifyChain();

    expect(result.valid).toBe(true);
    expect(result.status).toBe('VERIFIED');
    expect(result.latestHash).toBe(stored.hash);
  });

  it('should call audit log on every state transition inside a DB transaction', async () => {
    const testUser = await prisma.user.create({
      data: {
        email: `audit-transition-${Date.now()}@test.com`,
        passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz123456',
        firstName: 'Audit',
        lastName: 'Tester',
        role: 'STARTUP',
        status: UserStatus.PENDING,
      },
    });

    const previousStatus = testUser.status;
    const newStatus = UserStatus.ACTIVE;

    const { entity: updatedUser, auditRecord } = await auditService.transitionState({
      entity: 'User',
      entityId: testUser.id,
      fromState: previousStatus,
      toState: newStatus,
      action: 'USER_APPROVED',
      metadata: { email: testUser.email, role: testUser.role },
      updateFn: async (tx) => {
        return tx.user.update({
          where: { id: testUser.id },
          data: { status: newStatus },
        });
      },
    });

    expect(updatedUser.status).toBe(UserStatus.ACTIVE);
    expect(auditRecord).toBeDefined();
    expect(auditRecord.action).toBe('USER_APPROVED');

    const chainCheck = await auditService.verifyChain();
    expect(chainCheck.valid).toBe(true);
    expect(chainCheck.latestHash).toBe(auditRecord.hash);

    await prisma.user.delete({ where: { id: testUser.id } });
  });

  it('should handle callers providing their own transaction (atomic rollback leaves zero phantom anchors; commit anchors cleanly)', async () => {
    const beforeCount = await prisma.auditLog.count();

    // 1. Rolled-back outer transaction
    await expect(
      prisma.$transaction(async (tx) => {
        await auditService.record(
          {
            action: 'OUTER_TX_ROLLBACK_TEST',
            entity: 'TransactionTest',
            entityId: 'ROLLBACK-001',
            payload: { shouldRollback: true },
          },
          tx,
        );
        throw new Error('Intentional outer transaction rollback');
      }),
    ).rejects.toThrow('Intentional outer transaction rollback');

    const afterRollbackCount = await prisma.auditLog.count();
    expect(afterRollbackCount).toBe(beforeCount);
    const verifyAfterRollback = await auditService.verifyChain();
    expect(verifyAfterRollback.valid).toBe(true);

    // 2. Committed outer transaction
    const committedRecord = await prisma.$transaction(async (tx) => {
      return auditService.record(
        {
          action: 'OUTER_TX_COMMIT_TEST',
          entity: 'TransactionTest',
          entityId: 'COMMIT-001',
          payload: { committed: true },
        },
        tx,
      );
    });
    expect(committedRecord.id).toBeDefined();
    await auditService.flushPendingAnchors();

    const verifyAfterCommit = await auditService.verifyChain();
    expect(verifyAfterCommit.valid).toBe(true);
    expect(verifyAfterCommit.latestHash).toBe(committedRecord.hash);
  });

  it('should prevent referenced audit actor deletion and ID mutation', async () => {
    const before = await prisma.auditLog.findFirstOrThrow({
      where: { actorId: { not: null } },
      orderBy: { seq: 'asc' },
    });

    const actorId = before.actorId!;

    const constraints = await prisma.$queryRaw<
      Array<{ deleteAction: string; updateAction: string; validated: boolean }>
    >`
      SELECT
        confdeltype::text AS "deleteAction",
        confupdtype::text AS "updateAction",
        convalidated AS "validated"
      FROM pg_constraint
      WHERE conname = 'audit_logs_actor_id_fkey'
        AND conrelid = 'public.audit_logs'::regclass
        AND contype = 'f'
    `;

    expect(constraints).toEqual([
      {
        deleteAction: 'r',
        updateAction: 'r',
        validated: true,
      },
    ]);


    const actorBefore = await prisma.user.findUniqueOrThrow({
      where: { id: actorId },
    });

    // Deleting a referenced actor must fail.
    await expect(
      prisma.user.delete({
        where: { id: actorId },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });

    // Changing a referenced actor ID must fail.
    await expect(
      prisma.user.update({
        where: { id: actorId },
        data: {
          id: '98765432-1234-4321-8765-123456789abc',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });

    // Account status changes must remain possible.
    try {
      const updated = await prisma.user.update({
        where: { id: actorId },
        data: { status: 'INACTIVE' },
      });

      expect(updated.status).toBe('INACTIVE');
    } finally {
      await prisma.user.update({
        where: { id: actorId },
        data: { status: actorBefore.status },
      });
    }

    // Historical audit record must remain unchanged.
    const after = await prisma.auditLog.findUniqueOrThrow({
      where: { id: before.id },
    });

    expect(after).toEqual(before);

    await auditService.flushPendingAnchors();

    const verification = await auditService.verifyChain();

    expect(verification.valid).toBe(true);
    expect(verification.status).toBe('VERIFIED');
  });

  it('should enforce revoked UPDATE/DELETE on audit_logs and DELETE/immutable-column UPDATE restrictions on audit_anchor_outbox', async () => {
    const appendTest = await auditService.record({
      action: 'APP_USER_APPEND_PERMITTED',
      entity: 'Security',
      entityId: 'PERM-001',
      payload: { permissionTest: true },
    });
    expect(appendTest.id).toBeDefined();

    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE audit_logs SET action = 'MALICIOUS_UPDATE' WHERE id = $1::uuid`,
        appendTest.id,
      ),
    ).rejects.toThrow(/permission denied for table audit_logs/i);

    await expect(
      prisma.$executeRawUnsafe(
        `DELETE FROM audit_logs WHERE id = $1::uuid`,
        appendTest.id,
      ),
    ).rejects.toThrow(/permission denied for table audit_logs/i);

    await expect(
      prisma.$executeRawUnsafe(
        `DELETE FROM audit_anchor_outbox WHERE audit_log_id = $1::uuid`,
        appendTest.id,
      ),
    ).rejects.toThrow(/permission denied for (table|relation) audit_anchor_outbox/i);

    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE audit_anchor_outbox SET hash = 'deadbeef' WHERE audit_log_id = $1::uuid`,
        appendTest.id,
      ),
    ).rejects.toThrow(/permission denied for (table|relation) audit_anchor_outbox/i);

    const check = await auditService.verifyChain();
    expect(check.valid).toBe(true);
  });

  it('should rerun the anchor flush when another request arrives during an active flush', async () => {
    const anchorService = new AuditAnchorService(prisma as any);

    let releaseFirstFlush!: () => void;
    let notifyFirstFlushStarted!: () => void;

    const firstFlushGate = new Promise<void>((resolve) => {
      releaseFirstFlush = resolve;
    });

    const firstFlushStarted = new Promise<void>((resolve) => {
      notifyFirstFlushStarted = resolve;
    });

    const flushSpy = jest
      .spyOn(anchorService as any, 'runFlushLoop')
      .mockImplementationOnce(async () => {
        notifyFirstFlushStarted();
        await firstFlushGate;
      })
      .mockResolvedValue(undefined);

    try {
      const first = anchorService.flushPendingBestEffort();

      await firstFlushStarted;

      const second = anchorService.flushPendingBestEffort();

      expect(flushSpy).toHaveBeenCalledTimes(1);

      releaseFirstFlush();

      await Promise.all([first, second]);

      expect(flushSpy).toHaveBeenCalledTimes(2);
    } finally {
      releaseFirstFlush();
      await anchorService.onModuleDestroy();
      flushSpy.mockRestore();
    }
  });

  it('should handle 20 concurrent record() calls alongside concurrent verifyChain() calls', async () => {
    const concurrentCount = 20;

    const recordPromises = Array.from({ length: concurrentCount }, (_, i) =>
      auditService.record({
        action: 'CONCURRENT_AUDIT_STRESS',
        entity: 'ConcurrentWorker',
        entityId: `WORKER-${i + 1}`,
        payload: {
          workerIndex: i + 1,
          timestamp: Date.now(),
          entropy: crypto.randomBytes(6).toString('hex'),
        },
      }),
    );

    const verifyDuringWrites = Array.from({ length: 5 }, () =>
      auditService.verifyChain(),
    );

    const [results, concurrentVerifies] = await Promise.all([
      Promise.all(recordPromises),
      Promise.all(verifyDuringWrites),
    ]);

    expect(results).toHaveLength(concurrentCount);
    const idSet = new Set(results.map((r) => r.id));
    const seqSet = new Set(results.map((r) => r.seq));
    expect(idSet.size).toBe(concurrentCount);
    expect(seqSet.size).toBe(concurrentCount);

    // None of the concurrent verify calls should ever falsely claim tampering
    for (const v of concurrentVerifies) {
      expect(v.status).not.toBe('TAMPERED');
    }

    await auditService.flushPendingAnchors();
    const verifyResult = await auditService.verifyChain();
    expect(verifyResult.valid).toBe(true);
    expect(verifyResult.status).toBe('VERIFIED');
  });

  it('should catch database tampering when payload or prev_hash is modified', async () => {
    const testLog = await auditService.record({
      action: 'CONTRACT_PAYMENT_DISBURSED',
      entity: 'Procurement',
      entityId: 'PROC-TAMPER-TEST',
      payload: { amount: 50000.0, recipient: 'LegitimateVendor' },
    });

    const beforeTampering = await auditService.verifyChain();
    expect(beforeTampering.valid).toBe(true);

    // Payload tamper
    const originalPayload = testLog.payload;
    await superuserPrisma.$executeRawUnsafe(
      `UPDATE audit_logs SET payload = $1::jsonb WHERE id = $2::uuid`,
      JSON.stringify({ amount: 9999999.0, recipient: 'AttackerAccount' }),
      testLog.id,
    );

    const afterTampering = await auditService.verifyChain();
    expect(afterTampering.valid).toBe(false);
    expect(afterTampering.status).toBe('TAMPERED');
    expect(afterTampering.brokenRecordId).toBe(testLog.id);
    expect(afterTampering.reason).toBe('HASH_MISMATCH');

    await superuserPrisma.$executeRawUnsafe(
      `UPDATE audit_logs SET payload = $1::jsonb WHERE id = $2::uuid`,
      JSON.stringify(originalPayload),
      testLog.id,
    );
    expect((await auditService.verifyChain()).valid).toBe(true);

    // prev_hash tamper
    const originalPrevHash = testLog.prevHash;
    const fakePrevHash = 'deadbeef'.repeat(8);
    await superuserPrisma.$executeRawUnsafe(
      `UPDATE audit_logs SET prev_hash = $1 WHERE id = $2::uuid`,
      fakePrevHash,
      testLog.id,
    );

    const prevHashTamper = await auditService.verifyChain();
    expect(prevHashTamper.valid).toBe(false);
    expect(prevHashTamper.status).toBe('TAMPERED');
    expect(prevHashTamper.reason).toBe('PREV_HASH_MISMATCH');

    await superuserPrisma.$executeRawUnsafe(
      `UPDATE audit_logs SET prev_hash = $1 WHERE id = $2::uuid`,
      originalPrevHash,
      testLog.id,
    );
    expect((await auditService.verifyChain()).valid).toBe(true);
  });

  describe('RBAC for GET /audit/verify, GET /audit/logs, and POST /audit/anchors/requeue', () => {
    it('returns 401 when no token is provided', async () => {
      await request(app.getHttpServer()).get('/audit/verify').expect(401);
      await request(app.getHttpServer()).get('/audit/logs').expect(401);
      await request(app.getHttpServer()).post('/audit/anchors/requeue').expect(401);
    });

    it('returns 403 for STARTUP role', async () => {
      await request(app.getHttpServer())
        .get('/audit/verify')
        .set('Authorization', `Bearer ${startupToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get('/audit/logs')
        .set('Authorization', `Bearer ${startupToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .post('/audit/anchors/requeue')
        .set('Authorization', `Bearer ${startupToken}`)
        .expect(403);
    });

    it('returns 200 for AUDITOR and ADMIN roles', async () => {
      for (const token of [auditorToken, adminToken]) {
        const verifyRes = await request(app.getHttpServer())
          .get('/audit/verify')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        expect(verifyRes.body.valid).toBe(true);

        const logsRes = await request(app.getHttpServer())
          .get('/audit/logs')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        expect(Array.isArray(logsRes.body)).toBe(true);

        const requeueRes = await request(app.getHttpServer())
          .post('/audit/anchors/requeue')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        expect(typeof requeueRes.body.requeuedCount).toBe('number');
      }
    });
  });

  describe('External MinIO Anchoring, Outbox Failures, Requeue & Tampering Cases (Isolated Disposable DB & Bucket)', () => {
    const isoDbName = `startexel_audit_iso_${Date.now()}`;
    const isoBucket = `audit-iso-bucket-${Date.now()}`;
    const apiRoot = path.resolve(__dirname, '..');

    let isoS3: S3Client;
    let isoSuperuserPrisma: PrismaClient;
    let isoPrisma: PrismaService;
    let isoAnchorService: AuditAnchorService;
    let isoAuditService: AuditService;

    const buildDbUrl = (dbName: string, useOwner: boolean) => {
      const sourceUrl = useOwner
        ? process.env.DIRECT_URL
        : process.env.DATABASE_URL;

      if (!sourceUrl) {
        throw new Error('Missing isolated database URL.');
      }

      const base = new URL(sourceUrl);

      if (
        base.hostname !== '127.0.0.1' ||
        base.port !== '15432'
      ) {
        throw new Error('Unsafe isolated database connection.');
      }
      base.pathname = `/${dbName}`;
      return base.toString();
    };

    const origEnv = {
      DATABASE_URL: process.env.DATABASE_URL,
      AUDIT_ANCHOR_BUCKET: process.env.AUDIT_ANCHOR_BUCKET,
      AUDIT_ANCHOR_POLL_MS: process.env.AUDIT_ANCHOR_POLL_MS,
      AUDIT_ANCHOR_MAX_ATTEMPTS: process.env.AUDIT_ANCHOR_MAX_ATTEMPTS,
      AUDIT_ANCHOR_LOCK_MODE: process.env.AUDIT_ANCHOR_LOCK_MODE,
    };

    beforeAll(async () => {
      const directIsoUrl = buildDbUrl(isoDbName, true);
      const appIsoUrl = buildDbUrl(isoDbName, false);

      execSync(
        `docker exec ${getTestPostgresContainer()} psql -U ${getPostgresOwner()} -d postgres -c "CREATE DATABASE ${isoDbName};"`,
        { stdio: 'pipe' },
      );
      execSync(
        `docker exec ${getTestPostgresContainer()} psql -U ${getPostgresOwner()} -d postgres -c "GRANT CONNECT ON DATABASE ${isoDbName} TO startexel_app;"`,
        { stdio: 'pipe' },
      );
      execSync('npx prisma migrate deploy', {
        cwd: apiRoot,
        env: { ...process.env, DIRECT_URL: directIsoUrl, DATABASE_URL: directIsoUrl },
        stdio: 'pipe',
      });

      isoSuperuserPrisma = new PrismaClient({
        datasources: { db: { url: directIsoUrl } },
      });
      await isoSuperuserPrisma.$connect();

      // Create an isolated PrismaService connected to the disposable DB via app role
      process.env.DATABASE_URL = appIsoUrl;
      process.env.AUDIT_ANCHOR_BUCKET = isoBucket;
      process.env.AUDIT_ANCHOR_POLL_MS = '0';
      process.env.AUDIT_ANCHOR_MAX_ATTEMPTS = '3';
      process.env.AUDIT_ANCHOR_LOCK_MODE = 'GOVERNANCE';

      isoPrisma = new PrismaService();
      await isoPrisma.$connect();
      isoAnchorService = new AuditAnchorService(isoPrisma);
      isoAuditService = new AuditService(isoPrisma, isoAnchorService);
      isoS3 = createTestS3Client();
    });

    afterAll(async () => {
      for (const [k, v] of Object.entries(origEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
      if (isoAnchorService) {
        await isoAnchorService.onModuleDestroy();
      }
      if (isoPrisma) {
        await isoPrisma.$disconnect();
      }
      if (isoSuperuserPrisma) {
        await isoSuperuserPrisma.$disconnect();
      }
      await cleanupDisposableBucket(isoS3, isoBucket);
      try {
        execSync(
          `docker exec ${getTestPostgresContainer()} psql -U ${getPostgresOwner()} -d postgres -c "DROP DATABASE IF EXISTS ${isoDbName} WITH (FORCE);"`,
          { stdio: 'pipe' },
        );
      } catch {
        // Ignore cleanup failure
      }
    });

    it('1) never fails committed action when MinIO fails, marks PENDING -> INDETERMINATE, handles mid-chain PENDING gap, still catches real mismatch as TAMPERED, alerts on FAILED_PERMANENT, and requeues safely', async () => {
      // Seed 2 valid anchored records first
      const r1 = await isoAuditService.record({
        action: 'ISO_STEP_1',
        entity: 'Test',
        entityId: '1',
        payload: { n: 1 },
      });
      const r2 = await isoAuditService.record({
        action: 'ISO_STEP_2',
        entity: 'Test',
        entityId: '2',
        payload: { n: 2 },
      });
      expect((await isoAuditService.verifyChain()).valid).toBe(true);

      // Force S3 send failure while committing r3
      const s3Client = (isoAnchorService as any).s3 as S3Client;
      jest.spyOn(s3Client as any, 'send').mockRejectedValue(new Error('Simulated MinIO outage'));

      // Committed action MUST succeed even though S3 failed!
      const r3 = await isoAuditService.record({
        action: 'ISO_STEP_3_DURING_OUTAGE',
        entity: 'Test',
        entityId: '3',
        payload: { n: 3 },
      });
      expect(r3.id).toBeDefined();
      expect(r3.seq).toBe(3);

      // verifyChain() reports INDETERMINATE (ANCHOR_UNAVAILABLE when S3 is down)
      const whileDown = await isoAuditService.verifyChain();
      expect(whileDown.valid).toBeNull();
      expect(whileDown.status).toBe('INDETERMINATE');
      expect(whileDown.reason).toBe('ANCHOR_UNAVAILABLE');

      // Restore S3 send, EXCEPT keep r3 PENDING with future nextAttemptAt so r4 anchors ahead of r3 (mid-chain gap!)
      jest.restoreAllMocks();
      await isoPrisma.auditAnchorOutbox.update({
        where: { seq: BigInt(3) },
        data: { nextAttemptAt: new Date(Date.now() + 60_000) },
      });

      const r4 = await isoAuditService.record({
        action: 'ISO_STEP_4_ANCHORED',
        entity: 'Test',
        entityId: '4',
        payload: { n: 4 },
      });
      expect(r4.seq).toBe(4);

      // r3 is PENDING (gap between anchored seq 2 and 4) -> must return INDETERMINATE, NOT tampered
      const pendingGapRes = await isoAuditService.verifyChain();
      expect(pendingGapRes.valid).toBeNull();
      expect(pendingGapRes.status).toBe('INDETERMINATE');
      expect(pendingGapRes.reason).toBe('ANCHOR_PENDING');
      expect(pendingGapRes.pendingCount).toBe(1);

      // Real mismatch (tampering r1 payload) MUST still report TAMPERED even while r3 is PENDING!
      const origR1Payload = r1.payload;
      await isoSuperuserPrisma.$executeRawUnsafe(
        `UPDATE audit_logs SET payload = '{"tampered":true}'::jsonb WHERE id = $1::uuid`,
        r1.id,
      );
      const mismatchWhilePending = await isoAuditService.verifyChain();
      expect(mismatchWhilePending.valid).toBe(false);
      expect(mismatchWhilePending.status).toBe('TAMPERED');
      expect(mismatchWhilePending.reason).toBe('HASH_MISMATCH');

      // Restore r1 payload
      await isoSuperuserPrisma.$executeRawUnsafe(
        `UPDATE audit_logs SET payload = $1::jsonb WHERE id = $2::uuid`,
        JSON.stringify(origR1Payload),
        r1.id,
      );

      // Exhaust maxAttempts on r3 to trigger FAILED_PERMANENT + alert
      const errSpy = jest.spyOn((isoAnchorService as any).logger, 'error');
      jest.spyOn(s3Client as any, 'send').mockRejectedValue(new Error('Persistent MinIO error'));
      await isoPrisma.auditAnchorOutbox.update({
        where: { seq: BigInt(3) },
        data: { attempts: 2, nextAttemptAt: new Date(0) },
      });
      await isoAnchorService.flushPendingBestEffort();
      jest.restoreAllMocks();

      const stuckOutbox = await isoPrisma.auditAnchorOutbox.findUnique({
        where: { seq: BigInt(3) },
      });
      expect(stuckOutbox?.status).toBe(AuditAnchorStatus.FAILED_PERMANENT);
      expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('[AUDIT_ANCHOR_ALERT]'));

      const failedGapRes = await isoAuditService.verifyChain();
      expect(failedGapRes.valid).toBeNull();
      expect(failedGapRes.status).toBe('INDETERMINATE');
      expect(failedGapRes.reason).toBe('ANCHOR_FAILED_PERMANENT');
      expect(failedGapRes.failedCount).toBe(1);

      // Safe requeue recovers r3 -> VERIFIED
      const requeueRes = await isoAuditService.requeueFailedAnchors('test-auditor');
      expect(requeueRes).toEqual({ requeuedCount: 1, conflictCount: 0 });
      const recovered = await isoAuditService.verifyChain();
      expect(recovered.valid).toBe(true);
      expect(recovered.status).toBe('VERIFIED');
      expect(r2.seq).toBe(2);
    });

    it('2) detects S3 DeleteMarker, multiple object versions for one seq, and missing ANCHORED object as TAMPERED', async () => {
      // Currently seq 1..4 are verified in isoDbName + isoBucket
      expect((await isoAuditService.verifyChain()).valid).toBe(true);

      // 2a. Place a DeleteMarker on seq 2 (plain DeleteObject without VersionId)
      const key2 = AuditAnchorService.keyForSeq(2);
      const dmRes = await isoS3.send(
        new DeleteObjectCommand({ Bucket: isoBucket, Key: key2 }),
      );
      expect(dmRes.DeleteMarker).toBe(true);

      const verifyWithDm = await isoAuditService.verifyChain();
      expect(verifyWithDm.valid).toBe(false);
      expect(verifyWithDm.status).toBe('TAMPERED');
      expect(verifyWithDm.reason).toBe('ANCHOR_DELETE_MARKER_DETECTED');

      // Clean up the delete marker
      await isoS3.send(
        new DeleteObjectCommand({
          Bucket: isoBucket,
          Key: key2,
          VersionId: dmRes.VersionId,
        }),
      );
      expect((await isoAuditService.verifyChain()).valid).toBe(true);

      // 2b. Put a second conflicting version on seq 2 (without IfNoneMatch)
      const v2Res = await isoS3.send(
        new PutObjectCommand({
          Bucket: isoBucket,
          Key: key2,
          Body: JSON.stringify({ seq: 2, recordId: 'fake', hash: 'fake', prevHash: 'fake' }),
          ContentType: 'application/json',
        }),
      );
      const verifyMultiVer = await isoAuditService.verifyChain();
      expect(verifyMultiVer.valid).toBe(false);
      expect(verifyMultiVer.status).toBe('TAMPERED');
      expect(verifyMultiVer.reason).toBe('ANCHOR_CONFLICTING_VERSIONS');

      // Remove extra unlocked version v2Res
      await isoS3.send(
        new DeleteObjectCommand({
          Bucket: isoBucket,
          Key: key2,
          VersionId: v2Res.VersionId,
        }),
      );
      expect((await isoAuditService.verifyChain()).valid).toBe(true);

      // 2c. Remove an ANCHORED object from S3 (using GOVERNANCE bypass) -> verifyChain flags ANCHORED_OBJECT_MISSING
      const key4 = AuditAnchorService.keyForSeq(4);
      const listKey4 = await isoS3.send(
        new ListObjectVersionsCommand({ Bucket: isoBucket, Prefix: key4 }),
      );
      for (const v of listKey4.Versions || []) {
        await isoS3.send(
          new DeleteObjectCommand({
            Bucket: isoBucket,
            Key: key4,
            VersionId: v.VersionId,
            BypassGovernanceRetention: true,
          }),
        );
      }
      const verifyMissingAnchored = await isoAuditService.verifyChain();
      expect(verifyMissingAnchored.valid).toBe(false);
      expect(verifyMissingAnchored.status).toBe('TAMPERED');
      expect(verifyMissingAnchored.reason).toBe('ANCHORED_OBJECT_MISSING');
    });

    it('3) detects tail truncation & DBA full-chain rewrite even after new rows are added', async () => {
      // Reset outbox/DB cleanly in isolated DB by checking current records: re-anchor key4 first so 1..4 are clean
      const r4 = await isoPrisma.auditLog.findUnique({ where: { seq: BigInt(4) } });
      await isoS3.send(
        new PutObjectCommand({
          Bucket: isoBucket,
          Key: AuditAnchorService.keyForSeq(4),
          Body: JSON.stringify({
            seq: 4,
            recordId: r4!.id,
            hash: r4!.hash,
            prevHash: r4!.prevHash,
            createdAt: r4!.createdAt.toISOString(),
          }),
          ContentType: 'application/json',
          ObjectLockMode: 'GOVERNANCE',
          ObjectLockRetainUntilDate: new Date(Date.now() + 86400 * 1000),
        }),
      );
      expect((await isoAuditService.verifyChain()).valid).toBe(true);

      // 3-pre. Middle row deletion check (save r2, delete via superuser, verify tampered, then restore r2)
      const r2 = await isoPrisma.auditLog.findUnique({ where: { seq: BigInt(2) } });
      const o2 = await isoPrisma.auditAnchorOutbox.findUnique({ where: { seq: BigInt(2) } });
      await isoSuperuserPrisma.$executeRawUnsafe(`DELETE FROM audit_anchor_outbox WHERE seq = 2;`);
      await isoSuperuserPrisma.$executeRawUnsafe(`DELETE FROM audit_logs WHERE seq = 2;`);
      const midDeletedVerify = await isoAuditService.verifyChain();
      expect(midDeletedVerify.valid).toBe(false);
      expect(midDeletedVerify.status).toBe('TAMPERED');
      expect(['PREV_HASH_MISMATCH', 'ANCHOR_RECORD_MISSING']).toContain(midDeletedVerify.reason);
      // Restore r2 + o2
      await isoSuperuserPrisma.auditLog.create({ data: r2! });
      await isoSuperuserPrisma.auditAnchorOutbox.create({ data: o2! });
      expect((await isoAuditService.verifyChain()).valid).toBe(true);

      // 3a. Tail truncation: DBA deletes newest row (seq 4) from BOTH audit_anchor_outbox and audit_logs
      await isoSuperuserPrisma.$executeRawUnsafe(
        `DELETE FROM audit_anchor_outbox WHERE seq = 4;`,
      );
      await isoSuperuserPrisma.$executeRawUnsafe(
        `DELETE FROM audit_logs WHERE seq = 4;`,
      );

      const truncatedVerify = await isoAuditService.verifyChain();
      expect(truncatedVerify.valid).toBe(false);
      expect(truncatedVerify.status).toBe('TAMPERED');
      expect(truncatedVerify.reason).toBe('TAIL_TRUNCATED');

      // 3b. Even if new rows (seq 4 replacement + seq 5) are later added, locked anchor 4 catches the rewrite!
      const replacement4 = await isoAuditService.record({
        action: 'NEW_ROW_AFTER_TRUNCATION',
        entity: 'Test',
        entityId: '4-NEW',
        payload: { replacement: true },
      });
      await isoAuditService.record({
        action: 'NEW_ROW_5',
        entity: 'Test',
        entityId: '5',
        payload: { seq: 5 },
      });
      // Notice: outbox row for replacement4 should have hit 412 CONFLICT against MinIO's locked seq 4 anchor!
      const conflictVerify = await isoAuditService.verifyChain();
      expect(conflictVerify.valid).toBe(false);
      expect(conflictVerify.status).toBe('TAMPERED');
      expect(['ANCHOR_CONFLICT', 'ANCHOR_HASH_MISMATCH']).toContain(conflictVerify.reason);

      // 3c. DBA rewrites row 1 payload and recomputes ALL subsequent hashes in DB (rows 1..5)
      await isoSuperuserPrisma.$executeRawUnsafe(
        `UPDATE audit_anchor_outbox SET status = 'ANCHORED' WHERE status = 'CONFLICT';`,
      );
      const allDbRows = await isoSuperuserPrisma.auditLog.findMany({
        orderBy: { seq: 'asc' },
      });
      let prev = 'GENESIS';
      for (let i = 0; i < allDbRows.length; i++) {
        const row = allDbRows[i];
        const newPayload = i === 0 ? { dbaForgedRoot: true } : (row.payload as any);
        const dataToHash = `${prev}|${row.actorId || 'SYSTEM'}|${row.action}|${row.entity}|${row.entityId}|${canonicalJsonStringify(newPayload)}|${row.createdAt.toISOString()}`;
        const recomputedHash = crypto.createHash('sha256').update(dataToHash).digest('hex');
        await isoSuperuserPrisma.$executeRawUnsafe(
          `UPDATE audit_logs SET payload = $1::jsonb, prev_hash = $2, hash = $3 WHERE id = $4::uuid`,
          JSON.stringify(newPayload),
          prev,
          recomputedHash,
          row.id,
        );
        await isoSuperuserPrisma.$executeRawUnsafe(
          `UPDATE audit_anchor_outbox SET prev_hash = $1, hash = $2 WHERE audit_log_id = $3::uuid`,
          prev,
          recomputedHash,
          row.id,
        );
        prev = recomputedHash;
      }

      const dbaRewriteVerify = await isoAuditService.verifyChain();
      expect(dbaRewriteVerify.valid).toBe(false);
      expect(dbaRewriteVerify.status).toBe('TAMPERED');
      expect(['ANCHOR_HASH_MISMATCH', 'HASH_MISMATCH']).toContain(dbaRewriteVerify.reason);
      expect(replacement4.seq).toBe(4);
    });

    it('4) enforces Object Lock retention on anchored version and backfills seq in chain order without altering existing hashes', async () => {
      // 4a. Direct VersionId deletion without BypassGovernanceRetention is rejected by MinIO Object Lock
      const key1 = AuditAnchorService.keyForSeq(1);
      const vers1 = await isoS3.send(
        new ListObjectVersionsCommand({ Bucket: isoBucket, Prefix: key1 }),
      );
      expect((vers1.Versions || []).length).toBeGreaterThanOrEqual(1);
      await expect(
        isoS3.send(
          new DeleteObjectCommand({
            Bucket: isoBucket,
            Key: key1,
            VersionId: vers1.Versions![0].VersionId,
          }),
        ),
      ).rejects.toThrow(/WORM protected|retained|access denied|object.*lock|invalid/i);

      // 4b. Test migration backfill SQL (created_at ASC, id ASC) on historical rows in a fresh disposable DB
      const backfillDb = `startexel_backfill_${Date.now()}`;
      const directBfUrl = buildDbUrl(backfillDb, true);
      let bfPrisma: PrismaClient | null = null;
      try {
        execSync(
          `docker exec ${getTestPostgresContainer()} psql -U ${getPostgresOwner()} -d postgres -c "CREATE DATABASE ${backfillDb};"`,
          { stdio: 'pipe' },
        );
        execSync(
          `docker exec ${getTestPostgresContainer()} psql -U ${getPostgresOwner()} -d postgres -c "GRANT CONNECT ON DATABASE ${backfillDb} TO startexel_app;"`,
          { stdio: 'pipe' },
        );

        // Apply only the first two pre-seq migrations
        const m1 = path.join(apiRoot, 'prisma', 'migrations', '20261121092237_init', 'migration.sql');
        const m2 = path.join(apiRoot, 'prisma', 'migrations', '20261122170000_revoke_audit_logs_mutation', 'migration.sql');
        const m3 = path.join(apiRoot, 'prisma', 'migrations', '20261204220500_audit_seq_and_outbox', 'migration.sql');

        execSync(
          `docker exec -i ${getTestPostgresContainer()} psql -v ON_ERROR_STOP=1 -U ${getPostgresOwner()} -d ${backfillDb}`,
          { input: require('fs').readFileSync(m1, 'utf-8'), stdio: ['pipe', 'pipe', 'pipe'] },
        );
        execSync(
          `docker exec -i ${getTestPostgresContainer()} psql -v ON_ERROR_STOP=1 -U ${getPostgresOwner()} -d ${backfillDb}`,
          { input: require('fs').readFileSync(m2, 'utf-8'), stdio: ['pipe', 'pipe', 'pipe'] },
        );

        // Insert 3 pre-existing chained rows before seq column exists
        const t1 = new Date('2026-01-01T00:00:00.000Z');
        const t2 = new Date('2026-01-02T00:00:00.000Z');
        const t3 = new Date('2026-01-03T00:00:00.000Z');
        const id1 = 'ffffffff-0000-4000-8000-000000000001';
        const id2 = '00000000-0000-4000-8000-000000000002';
        const id3 = 'aaaaaaaa-0000-4000-8000-000000000003';
        const p = canonicalJsonStringify({ bf: true });
        const h1 = crypto.createHash('sha256').update(`GENESIS|SYSTEM|ACT1|E|1|${p}|${t1.toISOString()}`).digest('hex');
        const h2 = crypto.createHash('sha256').update(`${h1}|SYSTEM|ACT2|E|2|${p}|${t2.toISOString()}`).digest('hex');
        const h3 = crypto.createHash('sha256').update(`${h2}|SYSTEM|ACT3|E|3|${p}|${t3.toISOString()}`).digest('hex');

        const insertSql = `
          INSERT INTO audit_logs (id, action, entity, entity_id, payload, prev_hash, hash, created_at) VALUES
          ('${id2}', 'ACT2', 'E', '2', '${p}'::jsonb, '${h1}', '${h2}', '${t2.toISOString()}'),
          ('${id1}', 'ACT1', 'E', '1', '${p}'::jsonb, 'GENESIS', '${h1}', '${t1.toISOString()}'),
          ('${id3}', 'ACT3', 'E', '3', '${p}'::jsonb, '${h2}', '${h3}', '${t3.toISOString()}');
        `;
        execSync(
          `docker exec -i ${getTestPostgresContainer()} psql -v ON_ERROR_STOP=1 -U ${getPostgresOwner()} -d ${backfillDb}`,
          { input: insertSql, stdio: ['pipe', 'pipe', 'pipe'] },
        );

        // Apply the seq & outbox migration
        execSync(
          `docker exec -i ${getTestPostgresContainer()} psql -v ON_ERROR_STOP=1 -U ${getPostgresOwner()} -d ${backfillDb}`,
          { input: require('fs').readFileSync(m3, 'utf-8'), stdio: ['pipe', 'pipe', 'pipe'] },
        );

        bfPrisma = new PrismaClient({ datasources: { db: { url: directBfUrl } } });
        await bfPrisma.$connect();
        const rows = await bfPrisma.auditLog.findMany({ orderBy: { seq: 'asc' } });
        expect(rows.map((r) => ({ id: r.id, seq: Number(r.seq), hash: r.hash }))).toEqual([
          { id: id1, seq: 1, hash: h1 },
          { id: id2, seq: 2, hash: h2 },
          { id: id3, seq: 3, hash: h3 },
        ]);
        const outbox = await bfPrisma.auditAnchorOutbox.findMany({ orderBy: { seq: 'asc' } });
        expect(outbox.map((o) => ({ seq: Number(o.seq), status: o.status }))).toEqual([
          { seq: 1, status: 'PENDING' },
          { seq: 2, status: 'PENDING' },
          { seq: 3, status: 'PENDING' },
        ]);
      } finally {
        if (bfPrisma) await bfPrisma.$disconnect();
        try {
          execSync(
            `docker exec ${getTestPostgresContainer()} psql -U ${getPostgresOwner()} -d postgres -c "DROP DATABASE IF EXISTS ${backfillDb} WITH (FORCE);"`,
            { stdio: 'pipe' },
          );
        } catch {}
      }
    });
  });
});
