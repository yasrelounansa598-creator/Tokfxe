import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool, closePool } from './pool.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

export async function runMigrations(): Promise<string[]> {
  const pool = getPool();
  const client = await pool.connect();
  const appliedNow: string[] = [];

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        filename VARCHAR(255) PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const entries = await fs.readdir(MIGRATIONS_DIR);
    const sqlFiles = entries.filter((f) => f.endsWith('.sql')).sort();

    const existingRes = await client.query<{ filename: string }>(
      'SELECT filename FROM schema_migrations'
    );
    const appliedSet = new Set(existingRes.rows.map((r) => r.filename));

    for (const file of sqlFiles) {
      if (appliedSet.has(file)) {
        continue;
      }

      const fullPath = path.join(MIGRATIONS_DIR, file);
      const sql = await fs.readFile(fullPath, 'utf-8');

      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
        appliedNow.push(file);
        logger.info('Applied database migration', { filename: file });
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    return appliedNow;
  } finally {
    client.release();
  }
}

const isCliRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isCliRun) {
  runMigrations()
    .then((applied) => {
      logger.info('Migration command completed', {
        appliedCount: applied.length,
        appliedFiles: applied,
      });
      return closePool();
    })
    .then(() => {
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('Migration command failed', { error: err });
      await closePool();
      process.exit(1);
    });
}
