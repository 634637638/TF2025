'use strict'

const { hash, save, load, backupPath } = require('./migration-backup')
const tables = ['role_permissions', 'menus']
const original = 'utf8mb4_0900_ai_ci'
const target = 'utf8mb4_unicode_ci'

function planStores({ rows, stores }) {
  const active = new Map(stores.map(store => [store.id, store.status === 1]))
  const primary = new Map()
  for (const row of rows) {
    if (![0, 1].includes(row.is_primary)) throw new Error('主店标记异常')
    if (active.get(row.store_id) && row.is_primary) {
      primary.set(row.user_id, Math.min(primary.get(row.user_id) ?? Infinity, row.store_id))
    }
  }
  const retained = rows.filter(row => active.has(row.store_id))
  return retained.map(row => ({ ...row, is_primary: Number(primary.get(row.user_id) === row.store_id) }))
}

async function snapshot(db, scope, lock) {
  const query = async sql => (await db.query(sql))[0]
  const schema = async table => (await query('SHOW CREATE TABLE ' + table))[0]['Create Table']
  if (scope === 'stores') {
    const suffix = lock ? ' FOR UPDATE' : ''
    const stores = await query('SELECT id,status FROM stores ORDER BY id' + suffix)
    const rows = await query('SELECT * FROM user_stores ORDER BY id' + suffix)
    return { stores, rows, schema: await schema('user_stores') }
  }
  const state = {}
  for (const table of tables) {
    const ddl = await schema(table)
    const rows = await query('SELECT * FROM ' + table + ' ORDER BY id')
    const [column] = await query(`SELECT CHARACTER_MAXIMUM_LENGTH AS len, COLLATION_NAME AS collation_name
      FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = '${table}' AND COLUMN_NAME = 'module_key'`)
    const ready = column.collation_name === target
    const length = table === 'menus' || ready ? 100 : 50
    if ((!ready && column.collation_name !== original) || Number(column.len) !== length ||
        !ddl.includes('`module_key` varchar(' + length + ')') ||
        !ddl.includes(table === 'menus' ? "DEFAULT NULL COMMENT '关联的模块key'" : "NOT NULL COMMENT '模块键名'")) {
      throw new Error('模块列结构与预期不符')
    }
    state[table] = { ddl, rows, ready }
  }
  const conflicts = await query(`SELECT 1 FROM role_permissions
    GROUP BY role_id, module_key COLLATE utf8mb4_unicode_ci, permission_type HAVING COUNT(*) > 1 LIMIT 1`)
  if (conflicts.length) throw new Error('目标排序规则存在唯一键冲突')
  return state
}

async function changeStores(db, current, saved, apply, backup) {
  const before = saved || current
  const rows = planStores(before)
  if (saved && hash(current) !== hash({ ...saved, rows })) throw new Error('门店或绑定发生变化，拒绝覆盖')
  const desired = saved ? saved.rows : rows
  const byId = list => new Map(list.map(row => [row.id, row]))
  const previous = byId(current.rows)
  const next = byId(desired)
  const remove = current.rows.filter(row => !next.has(row.id))
  const insert = desired.filter(row => !previous.has(row.id))
  const update = desired.filter(row => previous.has(row.id) && row.is_primary !== previous.get(row.id).is_primary)
  const counts = { remove: remove.length, insert: insert.length, update: update.length, retained: desired.length }
  if (!apply || !(remove.length + insert.length + update.length)) return counts
  if (!saved) await backup()
  for (const row of remove) await db.execute('DELETE FROM user_stores WHERE id = ?', [row.id])
  for (const row of update) {
    await db.execute('UPDATE user_stores SET is_primary = ?, updated_at = updated_at WHERE id = ?', [row.is_primary, row.id])
  }
  for (const row of insert) await db.query('INSERT INTO user_stores SET ?', [row])
  const after = await snapshot(db, 'stores', true)
  if (hash(after) !== hash({ ...current, rows: desired })) throw new Error('绑定回读失败')
  return counts
}

async function changeColumns(db, current, saved, apply, backup) {
  const changes = tables.filter(table => current[table].ready !== (saved?.[table].ready ?? true))
  if (saved && tables.some(table => hash(current[table].rows) !== hash(saved[table].rows))) {
    throw new Error('权限或菜单数据发生变化，拒绝覆盖')
  }
  if (!apply || !changes.length) return { changes }
  if (!saved) await backup()
  // MySQL DDL 隐式提交，恢复时只改已完成的列。
  for (const table of changes) {
    const length = saved && table === 'role_permissions' ? 50 : 100
    const attributes = table === 'menus' ? "DEFAULT NULL COMMENT '关联的模块key'" : "NOT NULL COMMENT '模块键名'"
    await db.query(`ALTER TABLE ${table} MODIFY COLUMN module_key VARCHAR(${length})
      CHARACTER SET utf8mb4 COLLATE ${saved ? original : target} ${attributes}`)
  }
  const after = await snapshot(db, 'columns', false)
  for (const table of tables) {
    if (after[table].ready !== (saved?.[table].ready ?? true) || hash(after[table].rows) !== hash(current[table].rows)) {
      throw new Error('模块字段回读失败，请核对专项备份')
    }
  }
  return { changes }
}

async function migrate(db, scope, { apply = false, rollback = false, name } = {}) {
  if (!['stores', 'columns'].includes(scope) || ((apply || rollback) && !/^[a-zA-Z0-9_-]+\.json$/.test(name || ''))) {
    throw new Error('需要 stores 或 columns，写入或恢复还需 --backup=文件名.json')
  }
  const file = name ? backupPath(name) : null
  const [[server]] = await db.query('SELECT DATABASE() AS db, @@server_uuid AS uuid')
  const identity = hash(['access-v1', server, scope])
  const saved = rollback ? await load(file, identity) : null
  const transaction = scope === 'stores'
  if (apply) {
    await db.query('SET SESSION lock_wait_timeout = 5, innodb_lock_wait_timeout = 5')
    const affected = transaction ? ['user_stores'] : tables
    const [deps] = await db.query(`SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
      WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IN (?)
      UNION ALL SELECT 1 FROM information_schema.TRIGGERS
      WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (?)`, [affected, affected])
    if (deps.length) throw new Error('发现依赖或触发器')
    if (transaction) await db.beginTransaction()
    else await db.query('LOCK TABLES role_permissions WRITE, menus WRITE')
  }
  try {
    const current = await snapshot(db, scope, apply)
    const change = transaction ? changeStores : changeColumns
    const result = await change(db, current, saved, apply, () => save(file, identity, current))
    if (transaction && apply) await db.commit()
    return { scope, apply, rollback, ...result }
  } catch (error) {
    if (transaction && apply) await db.rollback()
    throw error
  } finally {
    if (!transaction && apply) await db.query('UNLOCK TABLES')
  }
}

async function main() {
  const [scope, ...args] = process.argv.slice(2)
  const files = args.filter(arg => arg.startsWith('--backup='))
  if (files.length > 1 || args.some(arg => !['--apply', '--rollback', ...files].includes(arg))) throw new Error('参数无效')
  const db = await require('mysql2/promise').createConnection({
    ...require('../src/config').db, dateStrings: true, multipleStatements: false
  })
  try {
    console.log(await migrate(db, scope, { apply: args.includes('--apply'), rollback: args.includes('--rollback'),
      name: files[0]?.slice('--backup='.length) }))
  } finally { await db.end() }
}

if (require.main === module) main().catch(error => {
  console.error(error.code || (error instanceof SyntaxError ? '备份解析失败' : error.message))
  process.exitCode = 1
})

module.exports = { planStores, changeStores, changeColumns, migrate }
