import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditAnchorStatus, Prisma } from '@prisma/client';
import * as crypto from 'crypto';
import { AuditAnchorService } from './audit-anchor.service';

export interface CreateAuditLogInput {
  actorId?: string | null;
  action: string;
  entity: string;
  entityId: string;
  payload: Record<string, unknown> | any;
  createdAt?: Date;
}

export type VerificationStatus = 'VERIFIED' | 'TAMPERED' | 'INDETERMINATE';

export interface VerificationResult {
  valid: boolean | null;
  status: VerificationStatus;
  totalRecords: number;
  message: string;
  genesisHash?: string;
  latestHash?: string;
  anchoredCount?: number;
  pendingCount?: number;
  failedCount?: number;
  conflictCount?: number;
  retentionDays?: number;
  lockMode?: string;
  brokenAtIndex?: number;
  brokenRecordId?: string;
  brokenSeq?: number;
  reason?:
    | 'PREV_HASH_MISMATCH'
    | 'HASH_MISMATCH'
    | 'SEQ_GAP_DETECTED'
    | 'TAIL_TRUNCATED'
    | 'ANCHOR_RECORD_MISSING'
    | 'ANCHOR_HASH_MISMATCH'
    | 'ANCHOR_CONFLICTING_VERSIONS'
    | 'ANCHOR_DELETE_MARKER_DETECTED'
    | 'ANCHOR_MALFORMED'
    | 'ANCHOR_CONFLICT'
    | 'ANCHORED_OBJECT_MISSING'
    | 'UNANCHORED_ORPHAN_ROWS'
    | 'OUTBOX_HASH_MISMATCH'
    | 'ANCHOR_PENDING'
    | 'ANCHOR_FAILED_PERMANENT'
    | 'ANCHOR_UNAVAILABLE';
  expectedPrevHash?: string;
  actualPrevHash?: string;
  expectedHash?: string;
  actualHash?: string;
  tamperedRecord?: {
    id: string;
    seq?: number;
    action: string;
    entity: string;
    entityId: string;
    createdAt: Date;
  };
}

export function canonicalJsonStringify(obj: any): string {
  if (obj === null || typeof obj !== 'object') {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return (
      '[' +
      obj
        .map((item) => (item === undefined ? 'null' : canonicalJsonStringify(item)))
        .join(',') +
      ']'
    );
  }
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return (
    '{' +
    keys
      .map((k) => JSON.stringify(k) + ':' + canonicalJsonStringify(obj[k]))
      .join(',') +
    '}'
  );
}

function serializeAuditRecord<T extends { seq?: bigint | number }>(record: T): T {
  if (!record || typeof record.seq !== 'bigint') {
    return record;
  }
  return {
    ...record,
    seq: Number(record.seq),
  };
}

/**
 * Cryptographic Hash-Chained Audit Service with External S3/MinIO Anchoring.
 *
 * Security & Limitation Notes:
 * - Object Lock Retention: Anchor objects in MinIO/S3 are written with `IfNoneMatch: '*'` and
 *   Object Lock retention (`AUDIT_ANCHOR_RETENTION_DAYS`, default 365 days; `COMPLIANCE` mode
 *   in production, `GOVERNANCE` mode in dev/test).
 * - Unanchored-Window Limitation: Because business transactions use a transactional outbox
 *   (`audit_anchor_outbox`) and never fail a committed action when MinIO is unavailable, there
 *   is a short post-commit window before the outbox worker anchors new rows externally. During
 *   that window, `startexel_app` is still blocked by DB privileges (`REVOKE UPDATE, DELETE`)
 *   and Prisma middleware, and missing outbox rows are flagged as `UNANCHORED_ORPHAN_ROWS`,
 *   but a `postgres` DBA who alters both an unanchored tail row and its matching outbox row
 *   before anchoring completes cannot be detected by the not-yet-written external anchor.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly anchorService?: AuditAnchorService,
  ) {}

  /**
   * Writes a hash-chained record and a PENDING transactional outbox entry inside a DB
   * transaction serialized by `pg_advisory_xact_lock(hashtext('audit_logs'))`.
   *
   * - Assigns monotonic `seq` under the advisory lock.
   * - Keeps the existing SHA-256 hash formula unchanged so historical hashes stay valid.
   * - When AuditService owns the transaction (`!txClient`), runs a best-effort post-commit
   *   anchor flush without ever failing the committed business action.
   */
  async log(input: CreateAuditLogInput, txClient?: Prisma.TransactionClient) {
    const execute = async (tx: Prisma.TransactionClient) => {
      let prevHash = 'GENESIS';
      let nextSeq = BigInt(1);

      // 1. Acquire transaction-level advisory lock at the start of the transaction
      if (typeof tx.$executeRawUnsafe === 'function') {
        await tx.$executeRawUnsafe(
          `SELECT pg_advisory_xact_lock(hashtext('audit_logs'))`,
        );
      }

      // 2. Query the latest record ordered by seq DESC to obtain prevHash and next seq
      if (typeof tx.$queryRawUnsafe === 'function') {
        const latestRows = await tx.$queryRawUnsafe<
          Array<{ id: string; hash: string; seq: bigint | number | string }>
        >(`SELECT id, hash, seq FROM audit_logs ORDER BY seq DESC LIMIT 1`);
        if (latestRows && latestRows.length > 0) {
          prevHash = latestRows[0].hash;
          nextSeq = BigInt(latestRows[0].seq) + BigInt(1);
        }
      } else if (tx.auditLog && typeof tx.auditLog.findFirst === 'function') {
        const latestRow = await tx.auditLog.findFirst({
          orderBy: { seq: 'desc' },
        });
        if (latestRow) {
          prevHash = latestRow.hash;
          nextSeq = BigInt(latestRow.seq) + BigInt(1);
        }
      }

      const createdAt = input.createdAt || new Date();

      // 3. Compute SHA-256 hash using canonical JSON representation (existing formula preserved)
      const normalizedPayload = JSON.parse(
        JSON.stringify(input.payload),
      );

      const canonicalPayload = canonicalJsonStringify(normalizedPayload);
      const dataToHash = `${prevHash}|${input.actorId || 'SYSTEM'}|${input.action}|${input.entity}|${input.entityId}|${canonicalPayload}|${createdAt.toISOString()}`;
      const hash = crypto.createHash('sha256').update(dataToHash).digest('hex');

      // 4. Insert append-only audit_logs row + PENDING outbox row atomically
      if (tx.auditLog && typeof tx.auditLog.create === 'function') {
        const record = await tx.auditLog.create({
          data: {
            seq: nextSeq,
            actorId: input.actorId || null,
            action: input.action,
            entity: input.entity,
            entityId: input.entityId,
            payload: normalizedPayload,
            prevHash,
            hash,
            createdAt,
          },
        });

        if (
          tx.auditAnchorOutbox &&
          typeof tx.auditAnchorOutbox.create === 'function'
        ) {
          await tx.auditAnchorOutbox.create({
            data: {
              auditLogId: record.id,
              seq: nextSeq,
              hash,
              prevHash,
              status: AuditAnchorStatus.PENDING,
              createdAt,
            },
          });
        }

        return serializeAuditRecord(record);
      }

      return {
        id: crypto.randomUUID(),
        seq: Number(nextSeq),
        actorId: input.actorId || null,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId,
        payload: normalizedPayload,
        prevHash,
        hash,
        createdAt,
      };
    };

    if (txClient) {
      // Caller owns the outer transaction; outbox commits/rolls back atomically with it.
      return execute(txClient);
    }

    const committedRecord =
      typeof this.prisma.$transaction === 'function'
        ? await this.prisma.$transaction(execute)
        : await execute(this.prisma as any);

    // Best-effort post-commit anchor write; errors are captured in outbox retries, never thrown.
    if (this.anchorService) {
      await this.anchorService.flushPendingBestEffort();
    }

    return committedRecord;
  }

  /**
   * Alias for log() to record an audit entry.
   */
  async record(input: CreateAuditLogInput, txClient?: Prisma.TransactionClient) {
    return this.log(input, txClient);
  }

  /**
   * Records an entity state transition inside a DB transaction.
   */
  async logStateTransition(
    params: {
      actorId?: string | null;
      entity: string;
      entityId: string;
      fromState: string;
      toState: string;
      action?: string;
      metadata?: Record<string, unknown>;
    },
    tx?: Prisma.TransactionClient,
  ) {
    const action =
      params.action || `${params.entity.toUpperCase()}_STATUS_TRANSITION`;
    return this.log(
      {
        actorId: params.actorId || null,
        action,
        entity: params.entity,
        entityId: params.entityId,
        payload: {
          from: params.fromState,
          to: params.toState,
          ...(params.metadata || {}),
        },
      },
      tx,
    );
  }

  /**
   * Atomically executes any entity status transition and appends the hash-chained
   * audit log + PENDING outbox row within a single DB transaction protected by the advisory lock.
   */
  async transitionState<T>(
    params: {
      entity: string;
      entityId: string;
      fromState: string;
      toState: string;
      actorId?: string | null;
      action?: string;
      metadata?: Record<string, unknown>;
      updateFn: (tx: Prisma.TransactionClient) => Promise<T>;
    },
    existingTx?: Prisma.TransactionClient,
  ): Promise<{ entity: T; auditRecord: any }> {
    const runInTx = async (tx: Prisma.TransactionClient) => {
      const entity = await params.updateFn(tx);
      const auditRecord = await this.logStateTransition(
        {
          actorId: params.actorId,
          entity: params.entity,
          entityId: params.entityId,
          fromState: params.fromState,
          toState: params.toState,
          action: params.action,
          metadata: params.metadata,
        },
        tx,
      );
      return { entity, auditRecord };
    };

    if (existingTx) {
      return runInTx(existingTx);
    }

    const result =
      typeof this.prisma.$transaction === 'function'
        ? await this.prisma.$transaction(runInTx)
        : await runInTx(this.prisma as any);

    if (this.anchorService) {
      await this.anchorService.flushPendingBestEffort();
    }

    return result;
  }

  /**
   * Exposes a manual post-commit flush for callers that supply their own outer transaction.
   */
  async flushPendingAnchors(): Promise<void> {
    if (this.anchorService) {
      await this.anchorService.flushPendingBestEffort();
    }
  }

  /**
   * Safely requeues FAILED_PERMANENT outbox entries (never touching CONFLICT rows).
   * Verifies each entry's hash/prevHash/seq still match its audit_logs row before resetting to PENDING.
   */
  async requeueFailedAnchors(actorId?: string) {
    const summary = await this.prisma.$transaction(async (tx) => {
      const failedRows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          audit_log_id: string;
          seq: bigint;
          hash: string;
          prev_hash: string;
        }>
      >(
        `SELECT id, audit_log_id, seq, hash, prev_hash
         FROM audit_anchor_outbox
         WHERE status = 'FAILED_PERMANENT'
         ORDER BY seq ASC
         FOR UPDATE`,
      );

      let requeuedCount = 0;
      let conflictCount = 0;

      for (const outbox of failedRows) {
        const log = await tx.auditLog.findUnique({
          where: { id: outbox.audit_log_id },
        });

        if (
          !log ||
          log.seq !== BigInt(outbox.seq) ||
          log.hash !== outbox.hash ||
          log.prevHash !== outbox.prev_hash
        ) {
          await tx.auditAnchorOutbox.update({
            where: { id: outbox.id },
            data: {
              status: AuditAnchorStatus.CONFLICT,
              lastError:
                'Requeue aborted: outbox entry no longer matches underlying audit_logs row.',
            },
          });
          conflictCount += 1;
          continue;
        }

        await tx.auditAnchorOutbox.update({
          where: { id: outbox.id },
          data: {
            status: AuditAnchorStatus.PENDING,
            attempts: 0,
            nextAttemptAt: new Date(),
            lastError: null,
          },
        });
        requeuedCount += 1;
      }

      return { requeuedCount, conflictCount };
    });

    if (summary.requeuedCount > 0 && this.anchorService) {
      await this.anchorService.flushPendingBestEffort();
    }

    this.logger.log(
      `Audit anchor requeue by actor=${actorId || 'SYSTEM'}: requeued=${summary.requeuedCount}, conflicts=${summary.conflictCount}`,
    );

    return summary;
  }

  /**
   * Verifies both internal DB SHA-256 linkage (ordered by seq ASC) and external MinIO/S3 anchors.
   *
   * Concurrency safety:
   * - Lists all S3 anchor object versions & delete markers BEFORE taking a REPEATABLE READ DB snapshot.
   * - Never mistakes pending/failed outbox gaps for tampering, while still checking all real mismatches first.
   */
  async verifyChain(): Promise<VerificationResult> {
    const retentionCfg = this.anchorService?.getRetentionConfig();

    // 1. List external anchors BEFORE opening the DB snapshot to prevent concurrent write races.
    const anchorSnapshot = this.anchorService
      ? await this.anchorService.listAllAnchors()
      : null;

    // 2. Take a consistent REPEATABLE READ snapshot of audit_logs + audit_anchor_outbox
    const { logs, outboxRows } =
      typeof this.prisma.$transaction === 'function'
        ? await this.prisma.$transaction(
            async (tx) => {
              const dbLogs = await tx.auditLog.findMany({
                orderBy: { seq: 'asc' },
              });
              const dbOutbox =
                tx.auditAnchorOutbox &&
                typeof tx.auditAnchorOutbox.findMany === 'function'
                  ? await tx.auditAnchorOutbox.findMany({
                      orderBy: { seq: 'asc' },
                    })
                  : [];
              return { logs: dbLogs, outboxRows: dbOutbox };
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
          )
        : {
            logs: await this.prisma.auditLog.findMany({
              orderBy: { seq: 'asc' },
            }),
            outboxRows: await this.prisma.auditAnchorOutbox.findMany({
              orderBy: { seq: 'asc' },
            }),
          };

    // 3. Verify internal DB chain ordered strictly by seq ASC (takes precedence as TAMPERED)
    let expectedPrevHash = 'GENESIS';
    const logsBySeq = new Map<number, (typeof logs)[number]>();

    for (let i = 0; i < logs.length; i++) {
      const record = logs[i];
      const seqNum = Number(record.seq);
      logsBySeq.set(seqNum, record);

      if (record.prevHash !== expectedPrevHash) {
        this.logger.warn(
          `Audit chain broken at index ${i} (seq=${seqNum}, ID: ${record.id}): prev_hash mismatch.`,
        );
        return {
          valid: false,
          status: 'TAMPERED',
          totalRecords: logs.length,
          brokenAtIndex: i,
          brokenRecordId: record.id,
          brokenSeq: seqNum,
          reason: 'PREV_HASH_MISMATCH',
          expectedPrevHash,
          actualPrevHash: record.prevHash,
          message: `Audit chain broken at index ${i} (seq ${seqNum}): prev_hash does not match previous record's hash.`,
          tamperedRecord: {
            id: record.id,
            seq: seqNum,
            action: record.action,
            entity: record.entity,
            entityId: record.entityId,
            createdAt: record.createdAt,
          },
          retentionDays: retentionCfg?.retentionDays,
          lockMode: retentionCfg?.lockMode,
        };
      }

      const canonicalPayload = canonicalJsonStringify(record.payload);
      const dataToHash = `${record.prevHash}|${record.actorId || 'SYSTEM'}|${record.action}|${record.entity}|${record.entityId}|${canonicalPayload}|${record.createdAt.toISOString()}`;
      const computedHash = crypto
        .createHash('sha256')
        .update(dataToHash)
        .digest('hex');

      if (record.hash !== computedHash) {
        this.logger.warn(
          `Audit chain broken at index ${i} (seq=${seqNum}, ID: ${record.id}): hash mismatch.`,
        );
        return {
          valid: false,
          status: 'TAMPERED',
          totalRecords: logs.length,
          brokenAtIndex: i,
          brokenRecordId: record.id,
          brokenSeq: seqNum,
          reason: 'HASH_MISMATCH',
          expectedHash: computedHash,
          actualHash: record.hash,
          message: `Audit chain broken at index ${i} (seq ${seqNum}): stored hash does not match recomputed SHA-256 digest. Record integrity cannot be established.`,
          tamperedRecord: {
            id: record.id,
            seq: seqNum,
            action: record.action,
            entity: record.entity,
            entityId: record.entityId,
            createdAt: record.createdAt,
          },
          retentionDays: retentionCfg?.retentionDays,
          lockMode: retentionCfg?.lockMode,
        };
      }

      if (seqNum !== i + 1) {
        return {
          valid: false,
          status: 'TAMPERED',
          totalRecords: logs.length,
          brokenAtIndex: i,
          brokenRecordId: record.id,
          brokenSeq: seqNum,
          reason: 'SEQ_GAP_DETECTED',
          message: `Audit chain sequence gap detected at index ${i}: expected seq ${i + 1}, found seq ${seqNum}.`,
          tamperedRecord: {
            id: record.id,
            seq: seqNum,
            action: record.action,
            entity: record.entity,
            entityId: record.entityId,
            createdAt: record.createdAt,
          },
          retentionDays: retentionCfg?.retentionDays,
          lockMode: retentionCfg?.lockMode,
        };
      }

      expectedPrevHash = record.hash;
    }

    // Check outbox conflicts even before S3 availability checks
    const outboxBySeq = new Map<number, (typeof outboxRows)[number]>();
    let conflictCount = 0;
    let firstConflict: (typeof outboxRows)[number] | null = null;
    for (const row of outboxRows) {
      const seqNum = Number(row.seq);
      outboxBySeq.set(seqNum, row);
      if (row.status === AuditAnchorStatus.CONFLICT) {
        conflictCount += 1;
        if (!firstConflict) firstConflict = row;
      }
    }

    if (firstConflict) {
      return {
        valid: false,
        status: 'TAMPERED',
        totalRecords: logs.length,
        conflictCount,
        brokenRecordId: firstConflict.auditLogId,
        brokenSeq: Number(firstConflict.seq),
        reason: 'ANCHOR_CONFLICT',
        message: `Conflicting external anchor detected for seq ${Number(firstConflict.seq)}: ${firstConflict.lastError || 'hash conflict'}`,
        retentionDays: retentionCfg?.retentionDays,
        lockMode: retentionCfg?.lockMode,
      };
    }

    if (!anchorSnapshot) {
      return {
        valid: true,
        status: 'VERIFIED',
        totalRecords: logs.length,
        message: 'Audit log internal chain verified (no external anchor service configured).',
        genesisHash: 'GENESIS',
        latestHash: expectedPrevHash,
      };
    }

    // 4. Empty chain + missing/empty bucket
    if (
      logs.length === 0 &&
      outboxRows.length === 0 &&
      anchorSnapshot.anchorsBySeq.size === 0 &&
      anchorSnapshot.deleteMarkers.length === 0 &&
      anchorSnapshot.conflictingKeys.length === 0 &&
      anchorSnapshot.malformedKeys.length === 0 &&
      (anchorSnapshot.bucketMissing || !anchorSnapshot.error)
    ) {
      return {
        valid: true,
        status: 'VERIFIED',
        totalRecords: 0,
        anchoredCount: 0,
        pendingCount: 0,
        failedCount: 0,
        message: 'Audit log is empty and intact.',
        genesisHash: 'GENESIS',
        latestHash: 'GENESIS',
        retentionDays: retentionCfg?.retentionDays,
        lockMode: retentionCfg?.lockMode,
      };
    }

    // 5. External store error (unreachable/timeout/5xx). Note: if bucketMissing is true,
    // proceed to Step 8 so any ANCHORED rows flag ANCHORED_OBJECT_MISSING (TAMPERED) while
    // purely PENDING / FAILED_PERMANENT rows report ANCHOR_PENDING / ANCHOR_FAILED_PERMANENT.
    if (anchorSnapshot.error && !anchorSnapshot.bucketMissing) {
      return {
        valid: null,
        status: 'INDETERMINATE',
        totalRecords: logs.length,
        reason: 'ANCHOR_UNAVAILABLE',
        message: `Couldn't verify: external anchor store unavailable (${anchorSnapshot.error})`,
        retentionDays: retentionCfg?.retentionDays,
        lockMode: retentionCfg?.lockMode,
      };
    }

    // 6. Delete markers or multiple versions in MinIO = definite tampering
    if (anchorSnapshot.deleteMarkers.length > 0) {
      const firstDm = anchorSnapshot.deleteMarkers[0];
      const dmSeq = AuditAnchorService.parseSeqFromKey(firstDm.key) ?? undefined;
      return {
        valid: false,
        status: 'TAMPERED',
        totalRecords: logs.length,
        brokenSeq: dmSeq,
        reason: 'ANCHOR_DELETE_MARKER_DETECTED',
        message: `Tampering detected: S3 delete marker found on anchor object '${firstDm.key}'.`,
        retentionDays: retentionCfg?.retentionDays,
        lockMode: retentionCfg?.lockMode,
      };
    }

    if (anchorSnapshot.conflictingKeys.length > 0) {
      const firstConflictKey = anchorSnapshot.conflictingKeys[0];
      const cSeq =
        AuditAnchorService.parseSeqFromKey(firstConflictKey.key) ?? undefined;
      return {
        valid: false,
        status: 'TAMPERED',
        totalRecords: logs.length,
        brokenSeq: cSeq,
        reason: 'ANCHOR_CONFLICTING_VERSIONS',
        message: `Tampering detected: ${firstConflictKey.versionCount} object versions found for anchor '${firstConflictKey.key}'.`,
        retentionDays: retentionCfg?.retentionDays,
        lockMode: retentionCfg?.lockMode,
      };
    }

    if (anchorSnapshot.malformedKeys.length > 0) {
      const firstBad = anchorSnapshot.malformedKeys[0];
      const bSeq = AuditAnchorService.parseSeqFromKey(firstBad.key) ?? undefined;
      return {
        valid: false,
        status: 'TAMPERED',
        totalRecords: logs.length,
        brokenSeq: bSeq,
        reason: 'ANCHOR_MALFORMED',
        message: `Tampering detected: malformed anchor object '${firstBad.key}' (${firstBad.reason}).`,
        retentionDays: retentionCfg?.retentionDays,
        lockMode: retentionCfg?.lockMode,
      };
    }

    // 7. Verify EVERY earlier and latest anchor in MinIO against DB snapshot
    const maxDbSeq = logs.length > 0 ? Number(logs[logs.length - 1].seq) : 0;
    const sortedAnchorSeqs = Array.from(anchorSnapshot.anchorsBySeq.keys()).sort(
      (a, b) => a - b,
    );

    for (const seq of sortedAnchorSeqs) {
      const anchor = anchorSnapshot.anchorsBySeq.get(seq)!;
      const dbRow = logsBySeq.get(seq);

      if (!dbRow) {
        const isTail = seq > maxDbSeq;
        return {
          valid: false,
          status: 'TAMPERED',
          totalRecords: logs.length,
          brokenRecordId: anchor.recordId,
          brokenSeq: seq,
          reason: isTail ? 'TAIL_TRUNCATED' : 'ANCHOR_RECORD_MISSING',
          expectedHash: anchor.hash,
          message: isTail
            ? `Tail truncation detected: external anchor exists for seq ${seq} (${anchor.recordId}), which is missing from audit_logs.`
            : `Missing record detected: external anchor exists for seq ${seq} (${anchor.recordId}), which is missing from audit_logs.`,
          retentionDays: retentionCfg?.retentionDays,
          lockMode: retentionCfg?.lockMode,
        };
      }

      if (
        dbRow.id !== anchor.recordId ||
        dbRow.hash !== anchor.hash ||
        dbRow.prevHash !== anchor.prevHash
      ) {
        return {
          valid: false,
          status: 'TAMPERED',
          totalRecords: logs.length,
          brokenAtIndex: seq - 1,
          brokenRecordId: dbRow.id,
          brokenSeq: seq,
          reason: 'ANCHOR_HASH_MISMATCH',
          expectedHash: anchor.hash,
          actualHash: dbRow.hash,
          expectedPrevHash: anchor.prevHash,
          actualPrevHash: dbRow.prevHash,
          message: `External anchor mismatch at seq ${seq}: DB record does not match locked S3/MinIO anchor.`,
          tamperedRecord: {
            id: dbRow.id,
            seq,
            action: dbRow.action,
            entity: dbRow.entity,
            entityId: dbRow.entityId,
            createdAt: dbRow.createdAt,
          },
          retentionDays: retentionCfg?.retentionDays,
          lockMode: retentionCfg?.lockMode,
        };
      }
    }

    // 8. Reconcile every DB row with its outbox state & S3 anchor presence
    let anchoredCount = 0;
    let pendingCount = 0;
    let failedCount = 0;

    for (let i = 0; i < logs.length; i++) {
      const dbRow = logs[i];
      const seq = Number(dbRow.seq);
      const outbox = outboxBySeq.get(seq);
      const s3Anchor = anchorSnapshot.anchorsBySeq.get(seq);

      if (!outbox) {
        if (s3Anchor) {
          anchoredCount += 1;
          continue;
        }
        return {
          valid: false,
          status: 'TAMPERED',
          totalRecords: logs.length,
          brokenAtIndex: i,
          brokenRecordId: dbRow.id,
          brokenSeq: seq,
          reason: 'UNANCHORED_ORPHAN_ROWS',
          message: `Orphan audit_logs record at seq ${seq}: missing both outbox entry and external anchor.`,
          tamperedRecord: {
            id: dbRow.id,
            seq,
            action: dbRow.action,
            entity: dbRow.entity,
            entityId: dbRow.entityId,
            createdAt: dbRow.createdAt,
          },
          retentionDays: retentionCfg?.retentionDays,
          lockMode: retentionCfg?.lockMode,
        };
      }

      if (
        outbox.auditLogId !== dbRow.id ||
        outbox.hash !== dbRow.hash ||
        outbox.prevHash !== dbRow.prevHash
      ) {
        return {
          valid: false,
          status: 'TAMPERED',
          totalRecords: logs.length,
          brokenAtIndex: i,
          brokenRecordId: dbRow.id,
          brokenSeq: seq,
          reason: 'OUTBOX_HASH_MISMATCH',
          expectedHash: dbRow.hash,
          actualHash: outbox.hash,
          message: `Outbox integrity mismatch at seq ${seq}: outbox entry does not match audit_logs row.`,
          tamperedRecord: {
            id: dbRow.id,
            seq,
            action: dbRow.action,
            entity: dbRow.entity,
            entityId: dbRow.entityId,
            createdAt: dbRow.createdAt,
          },
          retentionDays: retentionCfg?.retentionDays,
          lockMode: retentionCfg?.lockMode,
        };
      }

      if (outbox.status === AuditAnchorStatus.ANCHORED) {
        if (!s3Anchor) {
          // Targeted re-check for concurrent write that finished anchoring between step 1 and step 2
          const targeted = await this.anchorService.checkSingleAnchor(seq);
          if (targeted.conflict) {
            return {
              valid: false,
              status: 'TAMPERED',
              totalRecords: logs.length,
              brokenAtIndex: i,
              brokenRecordId: dbRow.id,
              brokenSeq: seq,
              reason: targeted.conflict,
              message: `Tampering detected on anchor for seq ${seq}: ${targeted.conflict}.`,
              retentionDays: retentionCfg?.retentionDays,
              lockMode: retentionCfg?.lockMode,
            };
          }
          if (!targeted.found || !targeted.anchor) {
            return {
              valid: false,
              status: 'TAMPERED',
              totalRecords: logs.length,
              brokenAtIndex: i,
              brokenRecordId: dbRow.id,
              brokenSeq: seq,
              reason: 'ANCHORED_OBJECT_MISSING',
              message: `Outbox row for seq ${seq} is marked ANCHORED, but its S3/MinIO anchor object is missing.`,
              tamperedRecord: {
                id: dbRow.id,
                seq,
                action: dbRow.action,
                entity: dbRow.entity,
                entityId: dbRow.entityId,
                createdAt: dbRow.createdAt,
              },
              retentionDays: retentionCfg?.retentionDays,
              lockMode: retentionCfg?.lockMode,
            };
          }
          if (
            targeted.anchor.recordId !== dbRow.id ||
            targeted.anchor.hash !== dbRow.hash ||
            targeted.anchor.prevHash !== dbRow.prevHash
          ) {
            return {
              valid: false,
              status: 'TAMPERED',
              totalRecords: logs.length,
              brokenAtIndex: i,
              brokenRecordId: dbRow.id,
              brokenSeq: seq,
              reason: 'ANCHOR_HASH_MISMATCH',
              expectedHash: targeted.anchor.hash,
              actualHash: dbRow.hash,
              message: `External anchor mismatch at seq ${seq}: DB record does not match locked S3/MinIO anchor.`,
              retentionDays: retentionCfg?.retentionDays,
              lockMode: retentionCfg?.lockMode,
            };
          }
        }
        anchoredCount += 1;
      } else if (outbox.status === AuditAnchorStatus.PENDING) {
        pendingCount += 1;
      } else if (outbox.status === AuditAnchorStatus.FAILED_PERMANENT) {
        failedCount += 1;
      }
    }

    // 8b. Check for any outbox rows whose audit_logs record is missing (e.g., deleted unanchored tail row)
    for (const outbox of outboxRows) {
      const oSeq = Number(outbox.seq);
      if (!logsBySeq.has(oSeq)) {
        const isTail = oSeq > maxDbSeq;
        return {
          valid: false,
          status: 'TAMPERED',
          totalRecords: logs.length,
          brokenRecordId: outbox.auditLogId,
          brokenSeq: oSeq,
          reason: isTail ? 'TAIL_TRUNCATED' : 'ANCHOR_RECORD_MISSING',
          expectedHash: outbox.hash,
          message: isTail
            ? `Tail truncation detected: outbox entry exists for seq ${oSeq} (${outbox.auditLogId}), which is missing from audit_logs.`
            : `Missing record detected: outbox entry exists for seq ${oSeq} (${outbox.auditLogId}), which is missing from audit_logs.`,
          retentionDays: retentionCfg?.retentionDays,
          lockMode: retentionCfg?.lockMode,
        };
      }
    }

    // 9. Any PENDING or FAILED_PERMANENT entries (including gaps they cause) -> INDETERMINATE
    if (pendingCount > 0 || failedCount > 0) {
      return {
        valid: null,
        status: 'INDETERMINATE',
        reason: failedCount > 0 ? 'ANCHOR_FAILED_PERMANENT' : 'ANCHOR_PENDING',
        totalRecords: logs.length,
        anchoredCount,
        pendingCount,
        failedCount,
        conflictCount: 0,
        genesisHash: 'GENESIS',
        retentionDays: retentionCfg?.retentionDays,
        lockMode: retentionCfg?.lockMode,
        message:
          failedCount > 0
            ? `Couldn't verify: ${failedCount} audit record(s) failed external anchoring permanently and need requeuing${pendingCount > 0 ? ` (${pendingCount} pending)` : ''}.`
            : `Couldn't verify: ${pendingCount} audit record(s) are still pending external anchoring.`,
      };
    }

    return {
      valid: true,
      status: 'VERIFIED',
      totalRecords: logs.length,
      anchoredCount,
      pendingCount: 0,
      failedCount: 0,
      conflictCount: 0,
      genesisHash: 'GENESIS',
      latestHash: expectedPrevHash,
      retentionDays: retentionCfg?.retentionDays,
      lockMode: retentionCfg?.lockMode,
      message:
        'Audit log cryptographic chain is intact and fully verified against external anchors.',
    };
  }

  /**
   * Fetch recent audit logs ordered by seq DESC for consistent chronological inspection.
   */
  async getRecentLogs(limit = 50) {
    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 200) : 50;
    const rows = await this.prisma.auditLog.findMany({
      take: safeLimit,
      orderBy: { seq: 'desc' },
      include: {
        actor: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
          },
        },
        anchorOutbox: {
          select: {
            status: true,
            attempts: true,
            anchoredAt: true,
            lastError: true,
          },
        },
      },
    });

    return rows.map((r) => serializeAuditRecord(r));
  }
}
