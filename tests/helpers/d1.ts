import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/d1';
import * as schema from '~/db/schema';
import type { Db } from '~/server/kitchen';

/** Cloudflare D1's interface over a real in-memory SQLite, with the app's own migrations. */
export function testDb() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  for (const dir of readdirSync('drizzle').sort())
    for (const sql of readFileSync(`drizzle/${dir}/migration.sql`, 'utf8').split('--> statement-breakpoint')) if (sql.trim()) sqlite.exec(sql);

  class Statement {
    constructor(readonly sql: string, readonly params: SQLInputValue[] = []) {}
    bind(...params: unknown[]) {
      if (params.length > 100) throw new Error('D1 allows 100 bound values');
      return new Statement(this.sql, params.map((p) => (typeof p === 'boolean' ? Number(p) : p)) as SQLInputValue[]);
    }
    run_() {
      const st = sqlite.prepare(this.sql);
      return /^\s*(select|with)|returning/i.test(this.sql) ? st.all(...this.params) : (st.run(...this.params), []);
    }
    async all() {
      return { success: true, results: this.run_(), meta: {} };
    }
    async run() {
      return this.all();
    }
    async raw() {
      const st = sqlite.prepare(this.sql);
      st.setReturnArrays(true);
      return st.all(...this.params);
    }
    async first() {
      return this.run_()[0] ?? null;
    }
  }
  const d1 = {
    prepare: (sql: string) => new Statement(sql),
    async batch(list: Statement[]) {
      sqlite.exec('BEGIN');
      try {
        const out = list.map((s) => ({ success: true, results: s.run_(), meta: {} }));
        sqlite.exec('COMMIT');
        return out;
      } catch (e) {
        sqlite.exec('ROLLBACK');
        throw e;
      }
    }
  };
  const db = drizzle(d1 as never) as Db;
  const addUser = async (name: string) => {
    const user = { id: `u-${name.toLowerCase()}`, name };
    await db.insert(schema.user).values({ ...user, email: `${name.toLowerCase()}@example.com` });
    return user;
  };
  return { db, addUser };
}
