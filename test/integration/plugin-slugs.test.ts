// Migration 009 (plugin slugs) against a real Postgres: TEST_DATABASE_URL, database commando_slug_test.
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SERVER = process.env.TEST_DATABASE_URL || 'postgres://postgres:postgres@127.0.0.1:5432/postgres';
const NAME = 'commando_slug_test';
let sql: postgres.Sql;

async function apply(filter: (file: string) => boolean) {
  const dir = path.join(__dirname, '../../migrations');
  for (const file of (await readdir(dir)).filter((f) => f.endsWith('.sql') && filter(f)).sort()) {
    await sql.begin((tx) => tx.unsafe(readFileSync(path.join(dir, file), 'utf8')));
  }
}

beforeAll(async () => {
  const admin = postgres(SERVER, { max: 1, onnotice: () => {} });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${NAME}`);
  await admin.end();
  const url = new URL(SERVER);
  url.pathname = `/${NAME}`;
  sql = postgres(url.toString(), { max: 1, onnotice: () => {} });
  await apply((f) => f < '009');
});

afterAll(async () => {
  await sql?.end();
});

describe('migration 009: installations under the plugin slug', () => {
  it('renames, maps the old WordPress names and merges a site reported under two spellings', async () => {
    const [{ id: client }] = await sql`INSERT INTO clients (name) VALUES ('Hotel Alpenblick') RETURNING id`;
    const add = async (site: string, plugin: string, lastSeen: string, extra: Record<string, unknown> = {}) => {
      const [{ id }] = await sql`
        INSERT INTO installations (site_url, plugin, plugin_version, system, last_event, first_seen, last_seen, report_count, client_id, notes)
        VALUES (${site}, ${plugin}, '1.0.0', 'X', 'installed', ${lastSeen}, ${lastSeen}, 2,
                ${(extra.client as number) ?? null}, ${(extra.notes as string) ?? ''})
        RETURNING id`;
      await sql`INSERT INTO reports (installation_id, event, plugin_version) VALUES (${id}, 'installed', '1.0.0'), (${id}, 'upgraded', '1.0.0')`;
      return id as number;
    };
    await add('https://a.ch', 'CraftCms-Supertext-Translation', '2026-11-01');
    await add('https://b.ch', 'supertext-wordpress-wpml', '2026-11-01');
    const old = await add('https://c.ch', 'Neos-Supertext-Translation', '2026-10-01', { client, notes: 'Agency: Muster' });
    const current = await add('https://c.ch', 'neos-supertext-translation', '2026-12-01');

    await apply((f) => f.startsWith('009'));

    const rows = await sql`SELECT id, site_url, plugin, client_id, notes, report_count, first_seen FROM installations ORDER BY site_url`;
    expect(rows.map((r) => [r.site_url, r.plugin])).toEqual([
      ['https://a.ch', 'craftcms-supertext-translation'],
      ['https://b.ch', 'wordpress-wpml-supertext-translation'],
      ['https://c.ch', 'neos-supertext-translation'],
    ]);
    const merged = rows[2]!;
    expect(merged.id).toBe(current);
    expect(merged.client_id).toBe(client);
    expect(merged.notes).toBe('Agency: Muster');
    expect(merged.report_count).toBe(4);
    expect(new Date(merged.first_seen).toISOString()).toBe(new Date('2026-10-01').toISOString());
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM reports WHERE installation_id = ${current}`;
    expect(n).toBe(4);
    const [{ gone }] = await sql`SELECT count(*)::int AS gone FROM installations WHERE id = ${old}`;
    expect(gone).toBe(0);
  });
});
