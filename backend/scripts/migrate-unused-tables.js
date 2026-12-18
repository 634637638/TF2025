'use strict'

const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash } = require('node:crypto')

// 仅退役已核对的两张历史表，不接受任意表名，也不挂到应用启动流程。
const TABLES = Object.freeze(['data_migration_history', 'system_settings'])
const FORMAT = 'tf2025-unused-tables-v1'
const identifier = value => {
  if (!/^[a-z][a-z0-9_]*$/.test(value)) throw new Error('备份标识符无效')
  return `\`${value}\``
}
const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object'
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value
const digest = value => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')

async function inspect(db) {
  const [tables] = await db.query(`SELECT TABLE_NAME AS name, ENGINE AS engine
    FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`)
  const present = TABLES.filter(name => tables.some(table => table.name === name))
  const [keys] = await db.query(`SELECT TABLE_NAME AS source, REFERENCED_TABLE_NAME AS target
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE REFERENCED_TABLE_NAME IS NOT NULL AND
      ((TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?, ?)) OR
       (REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IN (?, ?)))`, [...TABLES, ...TABLES])
  if (keys.length) throw new Error('历史表存在外键关联，拒绝退役或恢复')

  const [objects] = await db.query(`SELECT VIEW_DEFINITION AS definition, NULL AS subject
    FROM information_schema.VIEWS WHERE TABLE_SCHEMA = DATABASE()
    UNION ALL SELECT ACTION_STATEMENT, EVENT_OBJECT_TABLE FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE()
    UNION ALL SELECT ROUTINE_DEFINITION, NULL FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = DATABASE()
    UNION ALL SELECT EVENT_DEFINITION, NULL FROM information_schema.EVENTS WHERE EVENT_SCHEMA = DATABASE()`)
  const references = new RegExp(`\\b(?:${TABLES.join('|')})\\b`, 'i')
  if (objects.some(object => object.definition === null || TABLES.includes(object.subject) || references.test(object.definition))) {
    throw new Error('数据库对象可能依赖历史表，拒绝退役或恢复')
  }
  if (tables.some(table => present.includes(table.name) && table.engine !== 'InnoDB')) {
    throw new Error('历史表存储引擎不符合已核对结构')
  }
  return { present, allTables: tables.map(table => table.name) }
}

async function databaseIdentity(db) {
  const [[identity]] = await db.query('SELECT DATABASE() AS name, @@hostname AS server')
  return digest(identity)
}

async function snapshot(db, name) {
  const [[schema]] = await db.query(`SHOW CREATE TABLE ${identifier(name)}`)
  const [columns] = await db.query(`SELECT COLUMN_NAME AS name, DATA_TYPE AS type
    FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`, [name])
  if (!columns.some(column => column.name === 'id') || columns.some(column =>
    !['int', 'bigint', 'tinyint', 'varchar', 'char', 'text', 'mediumtext', 'longtext', 'enum', 'datetime', 'timestamp', 'json'].includes(column.type))) {
    throw new Error('历史表字段发生变化，拒绝使用旧备份契约')
  }
  const [rows] = await db.query(`SELECT * FROM ${identifier(name)} ORDER BY id`)
  return { name, schema: schema['Create Table'], columns, rows }
}

async function readBackup(filename, identity) {
  const backup = JSON.parse(await fs.readFile(filename, 'utf8'))
  const { checksum, ...payload } = backup
  if (payload.format !== FORMAT || payload.identity !== identity || digest(payload) !== checksum ||
    !Array.isArray(payload.tables) || !payload.tables.length || payload.tables.length > TABLES.length ||
    new Set(payload.tables.map(table => table.name)).size !== payload.tables.length) {
    throw new Error('备份内容或目标数据库核验失败')
  }
  for (const table of payload.tables) {
    if (!TABLES.includes(table.name) || !Array.isArray(table.rows) || !Array.isArray(table.columns) ||
      !table.columns.length || !table.schema?.startsWith(`CREATE TABLE ${identifier(table.name)} (`)) {
      throw new Error('备份表结构无效')
    }
    table.columns.forEach(column => identifier(column.name))
    const names = table.columns.map(column => column.name).sort()
    if (table.rows.some(row => !row || digest(Object.keys(row).sort()) !== digest(names))) {
      throw new Error('备份字段与记录不一致')
    }
  }
  return payload
}

async function restore(db, state, backupFile, apply) {
  if (!backupFile) throw new Error('恢复需要 --backup-file 指向原备份')
  const backup = await readBackup(backupFile, await databaseIdentity(db))
  if (backup.tables.some(table => state.present.includes(table.name))) {
    throw new Error('待恢复表已存在，拒绝覆盖已有数据')
  }
  if (!apply) return { status: 'dry_run', writes: false, rollback: true, tables: backup.tables.map(table => table.name) }

  // CREATE/DROP 属于 DDL，不能靠事务回滚。恢复失败保留备份及已恢复结构供人工核对。
  for (const table of backup.tables) await db.query(table.schema)
  await db.beginTransaction()
  try {
    for (const table of backup.tables) {
      const columns = table.columns.map(column => identifier(column.name)).join(', ')
      for (const row of table.rows) {
        const values = table.columns.map(column => column.type === 'json' && row[column.name] !== null
          ? JSON.stringify(row[column.name]) : row[column.name])
        await db.query(`INSERT INTO ${identifier(table.name)} (${columns}) VALUES (${values.map(() => '?').join(', ')})`, values)
      }
    }
    await db.commit()
  } catch (error) { await db.rollback(); throw error }
  for (const table of backup.tables) {
    if (digest(await snapshot(db, table.name)) !== digest(table)) throw new Error('恢复后结构或数据回读不一致，请保留原备份')
  }
  return { status: 'restored_and_verified', writes: true, tables: backup.tables.map(table => ({ name: table.name, rows: table.rows.length })) }
}

async function migrate(db, { apply = false, rollback = false, backupFile } = {}) {
  const state = await inspect(db)
  if (rollback) return restore(db, state, backupFile, apply)
  if (!state.present.length) return { status: 'already_ready', writes: false }
  if (!apply) return { status: 'dry_run', writes: false, tables: state.present }
  if (!backupFile) throw new Error('退役需要 --backup-file 指定新的私有备份文件')

  const identity = await databaseIdentity(db)
  // 同一连接锁定目标表，防止备份完成到DROP之间出现未备份的并发写入。
  await db.query(`LOCK TABLES ${state.present.map(name => `${identifier(name)} WRITE`).join(', ')}`)
  try {
    const tables = []
    for (const name of state.present) tables.push(await snapshot(db, name))
    const payload = { format: FORMAT, identity, createdAt: new Date().toISOString(), tables }
    const filename = path.resolve(backupFile)
    await fs.mkdir(path.dirname(filename), { recursive: true, mode: 0o700 })
    await fs.writeFile(filename, JSON.stringify({ ...payload, checksum: digest(payload) }), { flag: 'wx', mode: 0o600 })
    const saved = await readBackup(filename, identity)
    if (digest(saved) !== digest(payload)) throw new Error('备份回读失败，未执行删表')
    await inspect(db)
    for (const table of tables) {
      if (digest(await snapshot(db, table.name)) !== digest(table)) throw new Error('待退役数据变化，未执行删表')
    }
    // 单条DDL仅包含固定白名单。保持外键检查开启，不使用CASCADE。
    await db.query(`DROP TABLE ${state.present.map(identifier).join(', ')}`)
  } finally { await db.query('UNLOCK TABLES') }

  const after = await inspect(db)
  if (after.present.length || digest(after.allTables) !== digest(state.allTables.filter(name => !TABLES.includes(name)))) {
    throw new Error('退役后表清单核验失败，请保留备份并检查')
  }
  return { status: 'retired_and_verified', writes: true, tables: state.present, remainingTables: after.allTables.length }
}

function parseArguments(args) {
  if (args.some(argument => !['--apply', '--rollback'].includes(argument) && !argument.startsWith('--backup-file=')) ||
    args.filter(argument => argument.startsWith('--backup-file=')).length > 1) {
    throw new Error('仅支持 --apply、--rollback 和一个 --backup-file 参数')
  }
  return { apply: args.includes('--apply'), rollback: args.includes('--rollback'),
    backupFile: args.find(argument => argument.startsWith('--backup-file='))?.slice('--backup-file='.length) }
}

async function main() {
  const options = parseArguments(process.argv.slice(2))
  const { db: config } = require('../src/config')
  const db = await require('mysql2/promise').createConnection({ ...config, timezone: 'Z', dateStrings: true,
    supportBigNumbers: true, bigNumberStrings: true, multipleStatements: false, connectTimeout: 15000 })
  try { console.log(JSON.stringify(await migrate(db, options))) }
  finally { await db.end() }
}

if (require.main === module) main().catch(error => {
  console.error(JSON.stringify({ status: 'failed', code: error.code || 'UNUSED_TABLES_MIGRATION_ERROR',
    message: error.code ? '数据库或备份操作失败，未输出原始错误或数据' : error.message }))
  process.exitCode = 1
})

module.exports = { TABLES, migrate, parseArguments }
