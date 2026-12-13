const appUrl = process.env.TEST_DATABASE_URL;
const ownerUrl = process.env.TEST_DIRECT_URL;

if (!appUrl || !ownerUrl) {
  throw new Error(
    'Refusing to run tests: isolated database URLs are required.',
  );
}

const app = new URL(appUrl);
const owner = new URL(ownerUrl);

for (const url of [app, owner]) {
  if (
    url.protocol !== 'postgresql:' ||
    url.hostname !== '127.0.0.1' ||
    url.port !== '15432' ||
    url.pathname !== '/startexel_test'
  ) {
    throw new Error(
      'Refusing to run tests outside the isolated PostgreSQL instance.',
    );
  }
}

if (
  app.username !== 'startexel_app' ||
  owner.username !== 'startexel_test_owner'
) {
  throw new Error('Invalid isolated database roles.');
}

process.env.NODE_ENV = 'test';

process.env.DATABASE_URL = appUrl;
process.env.DIRECT_URL = ownerUrl;

process.env.TEST_POSTGRES_CONTAINER =
  'startexel-test-postgres-1';

process.env.AUDIT_ANCHOR_ENDPOINT =
  'http://127.0.0.1:19000';

process.env.AUDIT_ANCHOR_ACCESS_KEY =
  'startexeltest';

process.env.AUDIT_ANCHOR_SECRET_KEY =
  'local_test_minio_password';

process.env.AUDIT_ANCHOR_BUCKET =
  'startexel-audit-anchors-test';

process.env.AUDIT_ANCHOR_LOCK_MODE = 'GOVERNANCE';
process.env.AUDIT_ANCHOR_RETENTION_DAYS = '1';

process.env.MINIO_ENDPOINT =
  process.env.AUDIT_ANCHOR_ENDPOINT;

process.env.MINIO_ROOT_USER =
  process.env.AUDIT_ANCHOR_ACCESS_KEY;

process.env.MINIO_ROOT_PASSWORD =
  process.env.AUDIT_ANCHOR_SECRET_KEY;

// Prevent external alert delivery during automated tests.
process.env.AUDIT_ALERT_WEBHOOK_URL = '';
process.env.JWT_SECRET = 'local-isolated-test-secret-not-for-production';
process.env.APP_DB_PASSWORD = '';
