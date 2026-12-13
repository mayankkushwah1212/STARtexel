import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectVersionsCommand,
  ObjectLockMode,
  PutObjectCommand,
  S3Client,
  type DeleteMarkerEntry,
  type ObjectVersion,
} from '@aws-sdk/client-s3';
import { AuditAnchorStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface ExternalAnchorRecord {
  seq: number;
  recordId: string;
  hash: string;
  prevHash: string;
  createdAt: string;
  anchoredAt?: string;
}

export interface AnchorListSnapshot {
  anchorsBySeq: Map<number, ExternalAnchorRecord>;
  conflictingKeys: Array<{ key: string; versionCount: number }>;
  deleteMarkers: Array<{ key: string; versionId?: string }>;
  malformedKeys: Array<{ key: string; reason: string }>;
  bucketMissing: boolean;
  error: string | null;
}

export interface TargetedAnchorCheck {
  found: boolean;
  conflict?: 'ANCHOR_CONFLICTING_VERSIONS' | 'ANCHOR_DELETE_MARKER_DETECTED' | 'ANCHOR_MALFORMED';
  anchor?: ExternalAnchorRecord;
  error?: string;
}

@Injectable()
export class AuditAnchorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuditAnchorService.name);
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly lockMode: ObjectLockMode;
  private readonly retentionDays: number;
  private readonly maxAttempts: number;
  private readonly pollIntervalMs: number;
  private readonly timeoutMs: number;
  private readonly alertWebhookUrl?: string;

  private bucketReady = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private activeFlush: Promise<void> | null = null;
  private flushRequested = false;

  constructor(private readonly prisma: PrismaService) {
    const endpoint =
      process.env.AUDIT_ANCHOR_ENDPOINT ||
      process.env.MINIO_ENDPOINT ||
      'http://localhost:9000';
    const accessKeyId =
      process.env.AUDIT_ANCHOR_ACCESS_KEY ||
      process.env.MINIO_ROOT_USER ||
      'minioadmin';
    const secretAccessKey =
      process.env.AUDIT_ANCHOR_SECRET_KEY ||
      process.env.MINIO_ROOT_PASSWORD ||
      'minioadmin';

    this.bucket =
      process.env.AUDIT_ANCHOR_BUCKET || 'startexel-audit-anchors';
    this.lockMode =
      (process.env.AUDIT_ANCHOR_LOCK_MODE as ObjectLockMode) ||
      (process.env.NODE_ENV === 'production'
        ? ObjectLockMode.COMPLIANCE
        : ObjectLockMode.GOVERNANCE);
    this.retentionDays = Math.max(
      1,
      Number(process.env.AUDIT_ANCHOR_RETENTION_DAYS || 365),
    );
    this.maxAttempts = Math.max(
      1,
      Number(process.env.AUDIT_ANCHOR_MAX_ATTEMPTS || 10),
    );
    this.pollIntervalMs = Number(
      process.env.AUDIT_ANCHOR_POLL_MS ?? 2000,
    );
    this.timeoutMs = Math.max(
      500,
      Number(process.env.AUDIT_ANCHOR_TIMEOUT_MS || 5000),
    );
    this.alertWebhookUrl = process.env.AUDIT_ALERT_WEBHOOK_URL;

    this.s3 = new S3Client({
      endpoint,
      region: process.env.AUDIT_ANCHOR_REGION || 'us-east-1',
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: true,
      requestHandler: undefined,
    });
  }

  onModuleInit() {
    if (this.pollIntervalMs > 0) {
      this.pollTimer = setInterval(() => {
        void this.flushPendingBestEffort();
      }, this.pollIntervalMs);
      // Do not keep Node event loop alive solely for polling
      if (typeof this.pollTimer.unref === 'function') {
        this.pollTimer.unref();
      }
    }
  }

  async onModuleDestroy() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.activeFlush) {
      try {
        await this.activeFlush;
      } catch {
        // Ignore shutdown errors
      }
    }
    this.s3.destroy();
  }

  getRetentionConfig() {
    return {
      bucket: this.bucket,
      lockMode: this.lockMode,
      retentionDays: this.retentionDays,
      maxAttempts: this.maxAttempts,
    };
  }

  static keyForSeq(seq: number | bigint): string {
    return `anchors/${seq.toString().padStart(12, '0')}.json`;
  }

  static parseSeqFromKey(key: string): number | null {
    const match = /^anchors\/(\d{12,})\.json$/.exec(key);
    if (!match) return null;
    const n = Number(match[1]);
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }

  private withTimeoutSignal(): { signal: AbortSignal; cleanup: () => void } {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    return {
      signal: controller.signal,
      cleanup: () => clearTimeout(timer),
    };
  }

  async ensureBucket(): Promise<void> {
    if (this.bucketReady) return;
    const { signal, cleanup } = this.withTimeoutSignal();
    try {
      await this.s3.send(
        new HeadBucketCommand({ Bucket: this.bucket }),
        { abortSignal: signal },
      );
      this.bucketReady = true;
    } catch (err: any) {
      const status = err?.$metadata?.httpStatusCode;
      if (status === 404 || err?.name === 'NotFound' || err?.name === 'NoSuchBucket') {
        const { signal: createSig, cleanup: createCleanup } = this.withTimeoutSignal();
        try {
          await this.s3.send(
            new CreateBucketCommand({
              Bucket: this.bucket,
              ObjectLockEnabledForBucket: true,
            }),
            { abortSignal: createSig },
          );
          this.bucketReady = true;
        } catch (createErr: any) {
          if (
            createErr?.name === 'BucketAlreadyOwnedByYou' ||
            createErr?.$metadata?.httpStatusCode === 409
          ) {
            this.bucketReady = true;
          } else {
            throw createErr;
          }
        } finally {
          createCleanup();
        }
      } else {
        throw err;
      }
    } finally {
      cleanup();
    }
  }

  /**
   * Lists ALL object versions and delete markers under anchors/ BEFORE verifyChain()
   * opens its consistent REPEATABLE READ DB snapshot.
   */
  async listAllAnchors(): Promise<AnchorListSnapshot> {
    const anchorsBySeq = new Map<number, ExternalAnchorRecord>();
    const conflictingKeys: Array<{ key: string; versionCount: number }> = [];
    const deleteMarkers: Array<{ key: string; versionId?: string }> = [];
    const malformedKeys: Array<{ key: string; reason: string }> = [];

    try {
      const versionsByKey = new Map<string, ObjectVersion[]>();
      const allDeleteMarkers: DeleteMarkerEntry[] = [];

      let keyMarker: string | undefined;
      let versionIdMarker: string | undefined;

      while (true) {
        const { signal, cleanup } = this.withTimeoutSignal();
        let page;
        try {
          page = await this.s3.send(
            new ListObjectVersionsCommand({
              Bucket: this.bucket,
              Prefix: 'anchors/',
              KeyMarker: keyMarker,
              VersionIdMarker: versionIdMarker,
            }),
            { abortSignal: signal },
          );
        } finally {
          cleanup();
        }

        for (const v of page.Versions || []) {
          if (!v.Key) continue;
          const list = versionsByKey.get(v.Key) || [];
          list.push(v);
          versionsByKey.set(v.Key, list);
        }
        for (const dm of page.DeleteMarkers || []) {
          allDeleteMarkers.push(dm);
        }

        if (!page.IsTruncated) break;
        keyMarker = page.NextKeyMarker;
        versionIdMarker = page.NextVersionIdMarker;
      }

      for (const dm of allDeleteMarkers) {
        if (dm.Key) {
          deleteMarkers.push({ key: dm.Key, versionId: dm.VersionId });
        }
      }

      for (const [key, versions] of versionsByKey.entries()) {
        if (versions.length > 1) {
          conflictingKeys.push({ key, versionCount: versions.length });
          continue;
        }

        const seqFromKey = AuditAnchorService.parseSeqFromKey(key);
        if (seqFromKey === null) {
          malformedKeys.push({ key, reason: 'Unexpected anchor object key format' });
          continue;
        }

        const ver = versions[0];
        const anchor = await this.readAnchorVersion(key, ver.VersionId);
        if (!anchor) {
          malformedKeys.push({ key, reason: 'Invalid or unreadable anchor JSON payload' });
          continue;
        }

        if (anchor.seq !== seqFromKey) {
          malformedKeys.push({
            key,
            reason: `Anchor payload seq (${anchor.seq}) does not match key seq (${seqFromKey})`,
          });
          continue;
        }

        anchorsBySeq.set(seqFromKey, anchor);
      }

      return {
        anchorsBySeq,
        conflictingKeys,
        deleteMarkers,
        malformedKeys,
        bucketMissing: false,
        error: null,
      };
    } catch (err: any) {
      const status = err?.$metadata?.httpStatusCode;
      if (status === 404 || err?.name === 'NoSuchBucket' || err?.name === 'NotFound') {
        return {
          anchorsBySeq,
          conflictingKeys,
          deleteMarkers,
          malformedKeys,
          bucketMissing: true,
          error: `Audit anchor bucket '${this.bucket}' does not exist.`,
        };
      }
      return {
        anchorsBySeq,
        conflictingKeys,
        deleteMarkers,
        malformedKeys,
        bucketMissing: false,
        error: err?.message || 'Unable to connect to external audit anchor store.',
      };
    }
  }

  /**
   * Targeted single-key S3 check used only if an outbox row is ANCHORED in the DB snapshot
   * but was not yet visible in the pre-snapshot ListObjectVersions pass.
   */
  async checkSingleAnchor(seq: number): Promise<TargetedAnchorCheck> {
    const key = AuditAnchorService.keyForSeq(seq);
    const { signal, cleanup } = this.withTimeoutSignal();
    try {
      const page = await this.s3.send(
        new ListObjectVersionsCommand({
          Bucket: this.bucket,
          Prefix: key,
        }),
        { abortSignal: signal },
      );

      const deleteMarkers = (page.DeleteMarkers || []).filter((dm) => dm.Key === key);
      if (deleteMarkers.length > 0) {
        return { found: true, conflict: 'ANCHOR_DELETE_MARKER_DETECTED' };
      }

      const versions = (page.Versions || []).filter((v) => v.Key === key);
      if (versions.length === 0) {
        return { found: false };
      }
      if (versions.length > 1) {
        return { found: true, conflict: 'ANCHOR_CONFLICTING_VERSIONS' };
      }

      const anchor = await this.readAnchorVersion(key, versions[0].VersionId);
      if (!anchor || anchor.seq !== seq) {
        return { found: true, conflict: 'ANCHOR_MALFORMED' };
      }

      return { found: true, anchor };
    } catch (err: any) {
      return { found: false, error: err?.message || 'Failed targeted anchor lookup' };
    } finally {
      cleanup();
    }
  }

  private async readAnchorVersion(
    key: string,
    versionId?: string,
  ): Promise<ExternalAnchorRecord | null> {
    const { signal, cleanup } = this.withTimeoutSignal();
    try {
      const res = await this.s3.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          VersionId: versionId,
        }),
        { abortSignal: signal },
      );
      const raw = await res.Body?.transformToString('utf-8');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        typeof parsed?.seq !== 'number' ||
        typeof parsed?.recordId !== 'string' ||
        typeof parsed?.hash !== 'string' ||
        typeof parsed?.prevHash !== 'string'
      ) {
        return null;
      }
      return parsed as ExternalAnchorRecord;
    } catch {
      return null;
    } finally {
      cleanup();
    }
  }

  /**
   * Non-throwing post-commit flush of due PENDING outbox entries.
   * Safe to call after any transaction commits; errors never propagate to business callers.
   */
  async flushPendingBestEffort(): Promise<void> {
    this.flushRequested = true;

    if (this.activeFlush) {
      return this.activeFlush;
    }

    this.activeFlush = (async () => {
      try {
        while (this.flushRequested) {
          this.flushRequested = false;
          try {
            await this.runFlushLoop();
          } catch (err: any) {
            this.logger.warn(
              `Outbox anchor flush interrupted: ${err?.message || err}`,
            );
          }
        }
      } finally {
        this.activeFlush = null;
      }
    })();

    return this.activeFlush;
  }

  private async runFlushLoop(): Promise<void> {
    if (!this.prisma.auditAnchorOutbox || typeof this.prisma.auditAnchorOutbox.findMany !== 'function') {
      return;
    }

    while (true) {
      const dueRows = await this.prisma.auditAnchorOutbox.findMany({
        where: {
          status: AuditAnchorStatus.PENDING,
          nextAttemptAt: { lte: new Date() },
        },
        orderBy: { seq: 'asc' },
        take: 50,
      });

      if (dueRows.length === 0) {
        break;
      }

      for (const row of dueRows) {
        await this.anchorOutboxRow(row);
      }

      if (dueRows.length < 50) {
        break;
      }
    }
  }

  private async anchorOutboxRow(row: {
    id: string;
    auditLogId: string;
    seq: bigint;
    hash: string;
    prevHash: string;
    attempts: number;
    createdAt: Date;
  }): Promise<void> {
    const seqNum = Number(row.seq);
    const key = AuditAnchorService.keyForSeq(row.seq);
    const now = new Date();
    const retainUntil = new Date(
      now.getTime() + this.retentionDays * 24 * 60 * 60 * 1000,
    );

    const payload: ExternalAnchorRecord = {
      seq: seqNum,
      recordId: row.auditLogId,
      hash: row.hash,
      prevHash: row.prevHash,
      createdAt: row.createdAt.toISOString(),
      anchoredAt: now.toISOString(),
    };

    try {
      await this.ensureBucket();
      const { signal, cleanup } = this.withTimeoutSignal();
      try {
        await this.s3.send(
          new PutObjectCommand({
            Bucket: this.bucket,
            Key: key,
            Body: JSON.stringify(payload),
            ContentType: 'application/json',
            IfNoneMatch: '*',
            ObjectLockMode: this.lockMode,
            ObjectLockRetainUntilDate: retainUntil,
          }),
          { abortSignal: signal },
        );
      } finally {
        cleanup();
      }

      await this.prisma.auditAnchorOutbox.update({
        where: { id: row.id },
        data: {
          status: AuditAnchorStatus.ANCHORED,
          anchoredAt: now,
          lastError: null,
        },
      });
    } catch (err: any) {
      const status = err?.$metadata?.httpStatusCode;
      if (status === 412 || err?.name === 'PreconditionFailed') {
        const check = await this.checkSingleAnchor(seqNum);
        if (
          check.found &&
          !check.conflict &&
          check.anchor &&
          check.anchor.hash === row.hash &&
          check.anchor.prevHash === row.prevHash &&
          check.anchor.recordId === row.auditLogId
        ) {
          // Idempotent retry: identical anchor already stored
          await this.prisma.auditAnchorOutbox.update({
            where: { id: row.id },
            data: {
              status: AuditAnchorStatus.ANCHORED,
              anchoredAt: new Date(check.anchor.anchoredAt || now.toISOString()),
              lastError: null,
            },
          });
          return;
        }

        const conflictMsg = check.conflict
          ? `Conflicting S3 anchor state (${check.conflict}) for seq ${seqNum}.`
          : `Conflicting anchor already exists in S3 at seq ${seqNum} (hash/recordId mismatch).`;

        await this.prisma.auditAnchorOutbox.update({
          where: { id: row.id },
          data: {
            status: AuditAnchorStatus.CONFLICT,
            attempts: row.attempts + 1,
            lastError: conflictMsg,
          },
        });
        await this.raiseAnchorAlert('CONFLICT', seqNum, row.auditLogId, row.attempts + 1, conflictMsg);
        return;
      }

      const nextAttempts = row.attempts + 1;
      const errMsg = err?.message || 'Failed to anchor audit record to MinIO/S3.';

      if (nextAttempts >= this.maxAttempts) {
        await this.prisma.auditAnchorOutbox.update({
          where: { id: row.id },
          data: {
            status: AuditAnchorStatus.FAILED_PERMANENT,
            attempts: nextAttempts,
            lastError: errMsg,
          },
        });
        await this.raiseAnchorAlert(
          'FAILED_PERMANENT',
          seqNum,
          row.auditLogId,
          nextAttempts,
          errMsg,
        );
      } else {
        const backoffMs = Math.min(300_000, 1000 * Math.pow(2, nextAttempts - 1));
        const nextAttemptAt = new Date(Date.now() + backoffMs);
        await this.prisma.auditAnchorOutbox.update({
          where: { id: row.id },
          data: {
            attempts: nextAttempts,
            nextAttemptAt,
            lastError: errMsg,
          },
        });
      }
    }
  }

  private async raiseAnchorAlert(
    kind: 'FAILED_PERMANENT' | 'CONFLICT',
    seq: number,
    auditLogId: string,
    attempts: number,
    error: string,
  ): Promise<void> {
    this.logger.error(
      `[AUDIT_ANCHOR_ALERT] status=${kind} seq=${seq} auditLogId=${auditLogId} attempts=${attempts} error="${error}"`,
    );

    if (this.alertWebhookUrl) {
      try {
        await fetch(this.alertWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'AUDIT_ANCHOR_ALERT',
            status: kind,
            seq,
            auditLogId,
            attempts,
            error,
            timestamp: new Date().toISOString(),
          }),
        });
      } catch (webhookErr: any) {
        this.logger.warn(`Failed to deliver anchor alert webhook: ${webhookErr?.message}`);
      }
    }
  }
}
