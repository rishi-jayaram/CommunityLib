const fs = require('fs');
const path = require('path');

const DATABASE_URL = process.env.DATABASE_URL ? process.env.DATABASE_URL.trim() : '';
const isPostgres = Boolean(DATABASE_URL);

function toPgParamsSql(sql) {
  let index = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      index += 1;
      out += `$${index}`;
    } else {
      out += ch;
    }
  }
  return out;
}

let db;
let initDb;

if (isPostgres) {
  const { Pool } = require('pg');
  const SCHEMA_PG_PATH = path.join(__dirname, 'schema.pg.sql');
  const needsSsl = !/localhost|127\.0\.0\.1/i.test(DATABASE_URL);

  const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: needsSsl ? { rejectUnauthorized: false } : false
  });

  function makeExecutor(client) {
    return {
      async get(sql, params = []) {
        const res = await client.query(toPgParamsSql(sql), params);
        return res.rows[0];
      },
      async all(sql, params = []) {
        const res = await client.query(toPgParamsSql(sql), params);
        return res.rows;
      },
      async run(sql, params = []) {
        let pgSql = toPgParamsSql(sql).trim();
        if (/^INSERT\s+/i.test(pgSql) && !/\bRETURNING\b/i.test(pgSql)) {
          pgSql = `${pgSql} RETURNING id`;
        }
        const res = await client.query(pgSql, params);
        return {
          lastInsertRowid: res.rows?.[0]?.id ?? null,
          changes: res.rowCount
        };
      }
    };
  }

  const poolExecutor = makeExecutor(pool);

  db = {
    isPostgres: true,
    ...poolExecutor,
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(makeExecutor(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    }
  };

  initDb = async function initPgDb() {
    const schemaSql = fs.readFileSync(SCHEMA_PG_PATH, 'utf8');
    await pool.query(schemaSql);
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_photo_url TEXT');
  };
} else {
  const Database = require('better-sqlite3');
  const DB_PATH = path.join(__dirname, '..', 'library.db');
  const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

  const sqlite = new Database(DB_PATH);
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('journal_mode = WAL');

  const sqliteExecutor = {
    async get(sql, params = []) {
      return sqlite.prepare(sql).get(...params);
    },
    async all(sql, params = []) {
      return sqlite.prepare(sql).all(...params);
    },
    async run(sql, params = []) {
      const info = sqlite.prepare(sql).run(...params);
      return {
        lastInsertRowid: Number(info.lastInsertRowid),
        changes: info.changes
      };
    }
  };

  let txLock = Promise.resolve();

  db = {
    isPostgres: false,
    ...sqliteExecutor,
    async transaction(fn) {
      const previous = txLock;
      let release;
      txLock = new Promise((resolve) => {
        release = resolve;
      });
      await previous;
      try {
        sqlite.exec('BEGIN IMMEDIATE');
        const result = await fn(sqliteExecutor);
        sqlite.exec('COMMIT');
        return result;
      } catch (err) {
        if (sqlite.inTransaction) {
          sqlite.exec('ROLLBACK');
        }
        throw err;
      } finally {
        release();
      }
    },
    async close() {
      sqlite.close();
    }
  };

  initDb = async function initSqliteDb() {
    const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
    sqlite.exec(schemaSql);
    const userColumns = new Set(sqlite.prepare('PRAGMA table_info(users)').all().map((column) => column.name));
    if (!userColumns.has('bio')) sqlite.exec('ALTER TABLE users ADD COLUMN bio TEXT');
    if (!userColumns.has('profile_photo_url')) sqlite.exec('ALTER TABLE users ADD COLUMN profile_photo_url TEXT');
  };
}

module.exports = { db, initDb, isPostgres };
