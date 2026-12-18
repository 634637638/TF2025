'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { TABLES, migrate, parseArguments } = require('../scripts/migrate-unused-tables')

function fixture() {
  const tables = new Map(TABLES.map(name => [name, [{ id: 1, value: '保留原值', options: { preserved: true } }]]))
  tables.set('settings', [{ id: 2, value: '当前业务配置' }])
  tables.set('price_sync_encryption_backup', [{ id: 3, value: '不可退役' }])
  tables.set('price_sync_key_rotation_backup', [{ id: 4, value: '轮换恢复凭据' }])
  const writes = []
  let foreignKeys = [], objects = [], identity = { name: 'isolated', server: 'fixture' }, drift = false, snapshots = 0
  const schema = name => `CREATE TABLE \`${name}\` (\`id\` int, \`value\` text, \`options\` json) ENGINE=InnoDB`
  const db = {
    async query(sql, params) {
      if (sql.startsWith('SELECT TABLE_NAME AS name')) return [[...tables.keys()].sort().map(name => ({ name, engine: 'InnoDB' }))]
      if (sql.includes('information_schema.KEY_COLUMN_USAGE')) return [foreignKeys]
      if (sql.startsWith('SELECT VIEW_DEFINITION')) return [objects]
      if (sql.startsWith('SELECT DATABASE()')) return [[identity]]
      if (sql.startsWith('SHOW CREATE TABLE')) return [[{ 'Create Table': schema(sql.match(/`([^`]+)`/)[1]) }]]
      if (sql.startsWith('SELECT COLUMN_NAME')) return [[{ name: 'id', type: 'int' }, { name: 'value', type: 'text' }, { name: 'options', type: 'json' }]]
      if (sql.startsWith('SELECT * FROM')) {
        const name = sql.match(/`([^`]+)`/)[1]
        snapshots++
        if (drift && snapshots > TABLES.length) tables.get(name)[0].value = '并发变化'
        return [structuredClone(tables.get(name))]
      }
      writes.push(sql)
      if (/^(LOCK TABLES|UNLOCK TABLES)/.test(sql)) return [{}]
      if (sql.startsWith('DROP TABLE')) {
        for (const [, name] of sql.matchAll(/`([^`]+)`/g)) tables.delete(name)
      } else if (sql.startsWith('CREATE TABLE')) {
        tables.set(sql.match(/`([^`]+)`/)[1], [])
      } else if (sql.startsWith('INSERT INTO')) {
        tables.get(sql.match(/`([^`]+)`/)[1]).push({ id: params[0], value: params[1], options: JSON.parse(params[2]) })
      } else throw new Error(`未预期的测试SQL ${sql}`)
      return [{}]
    },
    async beginTransaction() { writes.push('BEGIN') },
    async commit() { writes.push('COMMIT') },
    async rollback() { writes.push('ROLLBACK') }
  }
  return { db, tables, writes, foreignKey() { foreignKeys = [{ source: 'settings', target: TABLES[0] }] },
    dependency(value) { objects = [value] }, otherDatabase() { identity = { name: 'other', server: 'fixture' } },
    drift() { drift = true } }
}

async function backupPath(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'tf-unused-tables-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  return path.join(directory, 'backup.json')
}

test('默认预览零写入，固定两张退役表，不接受任意表名参数', async () => {
  const f = fixture()
  assert.deepEqual(await migrate(f.db), { status: 'dry_run', writes: false, tables: [...TABLES] })
  assert.deepEqual(f.writes, [])
  assert.throws(() => parseArguments(['--table=settings']), /仅支持/)
  assert.throws(() => parseArguments(['--backup-file=a', '--backup-file=b']), /仅支持/)
})

test('删除前保存完整结构与数据，备份私有且独占创建，只删除白名单并可重复执行', async t => {
  const filename = await backupPath(t), f = fixture()
  await assert.rejects(migrate(f.db, { apply: true }), /备份文件/)
  const result = await migrate(f.db, { apply: true, backupFile: filename })
  assert.equal(result.status, 'retired_and_verified')
  assert.equal(result.remainingTables, 3)
  const saved = JSON.parse(await fs.readFile(filename, 'utf8'))
  assert.deepEqual(saved.tables.map(table => table.name), [...TABLES])
  assert.equal(saved.tables[0].rows[0].value, '保留原值')
  assert.match(saved.tables[0].schema, /^CREATE TABLE/)
  assert.equal((await fs.stat(filename)).mode & 0o777, 0o600)
  assert.deepEqual([...f.tables.keys()], ['settings', 'price_sync_encryption_backup', 'price_sync_key_rotation_backup'])
  assert.equal(f.writes.filter(sql => sql.startsWith('DROP TABLE')).length, 1)
  assert.equal(f.writes.at(-1), 'UNLOCK TABLES')
  assert.deepEqual(await migrate(f.db, { apply: true, backupFile: filename }), { status: 'already_ready', writes: false })
})

test('既有备份文件不覆盖，备份失败不删除且释放表锁', async t => {
  const filename = await backupPath(t), f = fixture()
  await fs.writeFile(filename, '原备份')
  await assert.rejects(migrate(f.db, { apply: true, backupFile: filename }), { code: 'EEXIST' })
  assert.equal(await fs.readFile(filename, 'utf8'), '原备份')
  assert.equal(f.tables.size, 5)
  assert.equal(f.writes.at(-1), 'UNLOCK TABLES')
  assert.equal(f.writes.some(sql => sql.startsWith('DROP TABLE')), false)
})

test('外键关联拒绝执行，不锁表、不备份、不删除', async t => {
  const filename = await backupPath(t), f = fixture()
  f.foreignKey()
  await assert.rejects(migrate(f.db, { apply: true, backupFile: filename }), /外键关联/)
  assert.deepEqual(f.writes, [])
  await assert.rejects(fs.stat(filename), { code: 'ENOENT' })
})

test('视图、触发器、过程或事件引用以及不可见定义均拒绝退役', async () => {
  for (const object of [{ definition: 'SELECT * FROM system_settings', subject: null },
    { definition: 'SET NEW.id = 1', subject: 'data_migration_history' }, { definition: null, subject: null }]) {
    const f = fixture()
    f.dependency(object)
    await assert.rejects(migrate(f.db), /数据库对象/)
    assert.deepEqual(f.writes, [])
  }
})

test('备份后数据变化拒绝DROP，保留备份并释放锁', async t => {
  const filename = await backupPath(t), f = fixture()
  f.drift()
  await assert.rejects(migrate(f.db, { apply: true, backupFile: filename }), /数据变化/)
  assert.equal(f.tables.size, 5)
  assert.equal(f.writes.some(sql => sql.startsWith('DROP TABLE')), false)
  assert.equal(f.writes.at(-1), 'UNLOCK TABLES')
})

test('恢复默认预览零写入，执行恢复原结构及JSON数据，不覆盖其他表', async t => {
  const filename = await backupPath(t), f = fixture()
  await migrate(f.db, { apply: true, backupFile: filename })
  const previousWrites = f.writes.length
  assert.equal((await migrate(f.db, { rollback: true, backupFile: filename })).status, 'dry_run')
  assert.equal(f.writes.length, previousWrites)
  const result = await migrate(f.db, { apply: true, rollback: true, backupFile: filename })
  assert.equal(result.status, 'restored_and_verified')
  assert.deepEqual(f.tables.get(TABLES[0]), [{ id: 1, value: '保留原值', options: { preserved: true } }])
  assert.equal(f.tables.get('settings')[0].value, '当前业务配置')
  await assert.rejects(migrate(f.db, { apply: true, rollback: true, backupFile: filename }), /已存在/)
})

test('备份损坏或数据库身份不符时拒绝恢复，不执行DDL', async t => {
  const filename = await backupPath(t), f = fixture()
  await migrate(f.db, { apply: true, backupFile: filename })
  const original = await fs.readFile(filename, 'utf8'), saved = JSON.parse(original)
  saved.tables[0].rows[0].value = '被修改'
  await fs.writeFile(filename, JSON.stringify(saved))
  const previousWrites = f.writes.length
  await assert.rejects(migrate(f.db, { apply: true, rollback: true, backupFile: filename }), /核验失败/)
  await fs.writeFile(filename, original)
  f.otherDatabase()
  await assert.rejects(migrate(f.db, { apply: true, rollback: true, backupFile: filename }), /核验失败/)
  assert.equal(f.writes.length, previousWrites)
})
