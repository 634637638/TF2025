'use strict'

const { createHash } = require('node:crypto')
const { mkdir, readFile, writeFile } = require('node:fs/promises')
const path = require('node:path')
const mysql = require('mysql2/promise')

async function readColumn(db) {
  const [[column]] = await db.query(`
    SELECT DATA_TYPE, DATETIME_PRECISION, IS_NULLABLE, COLUMN_DEFAULT, EXTRA
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'national_subsidies' AND COLUMN_NAME = 'created_at'
  `)
  if (column && (column.DATA_TYPE !== 'datetime' || Number(column.DATETIME_PRECISION) !== 0 ||
    column.IS_NULLABLE !== 'YES' || column.COLUMN_DEFAULT !== null || column.EXTRA)) {
    throw new Error('国补创建时间字段与预期结构不一致')
  }
  return column
}

const digest = rows => createHash('sha256').update(JSON.stringify(rows)).digest('hex')

async function migrate(db, { apply, backupFile } = {}) {
  const [[schema]] = await db.query('SHOW CREATE TABLE national_subsidies')
  if (await readColumn(db)) return { status: 'already_ready' }
  if (!apply) return { status: 'dry_run', pending: 'national_subsidies.created_at' }
  if (!backupFile) throw new Error('执行迁移需要 --backup-file 指定新备份文件')

  const rowsQuery = 'SELECT * FROM national_subsidies ORDER BY id'
  const [before] = await db.query(rowsQuery)
  const beforeDigest = digest(before)
  await mkdir(path.dirname(backupFile), { recursive: true, mode: 0o700 })
  await writeFile(backupFile, JSON.stringify({ table: 'national_subsidies', schema, rows: before, digest: beforeDigest }), {
    flag: 'wx', mode: 0o600
  })
  const saved = JSON.parse(await readFile(backupFile, 'utf8'))
  const [preflight] = await db.query(rowsQuery)
  if (digest(saved.rows) !== beforeDigest || digest(preflight) !== beforeDigest) throw new Error('备份或现有数据核对失败')

  await db.query('ALTER TABLE national_subsidies ADD COLUMN created_at DATETIME NULL DEFAULT NULL')
  if (!await readColumn(db)) throw new Error('未回读到国补创建时间字段')
  const [after] = await db.query(rowsQuery)
  if (after.some(row => row.created_at !== null) || digest(after.map(({ created_at, ...record }) => record)) !== beforeDigest) {
    throw new Error('迁移已执行，回读发现数据变化，请核对备份和并发写入')
  }
  return { status: 'migrated_and_verified', preservedRows: after.length }
}

if (require.main === module) {
  const { db: config } = require('../src/config')
  const { host, port, user, password, database } = config
  const apply = process.argv.includes('--apply')
  const backupFile = process.argv.find(argument => argument.startsWith('--backup-file='))?.slice('--backup-file='.length)
  mysql.createConnection({ host, port, user, password, database, timezone: 'Z', dateStrings: true })
    .then(async connection => {
      try {
        console.log(JSON.stringify(await migrate(connection, { apply, backupFile })))
      } finally {
        await connection.end()
      }
    })
    .catch(error => {
      console.error(error.code || error.message)
      process.exitCode = 1
    })
}

module.exports = { migrate }
