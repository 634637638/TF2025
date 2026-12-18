'use strict'

const { hash, save, load, backupPath } = require('./migration-backup')
const { isDeepStrictEqual: equal } = require('node:util')
const catalogTables = ['h5_product', 'h5_images', 'h5_order_items']
const indexes = [
  ['phones', 'idx_phones_status_type', 'idx_status', 'status'],
  ['preorders', 'idx_customer', 'idx_customer_id', 'customer_id']
]
const structures = [...indexes.map(([table]) => table), 'role_permissions']

async function schema(db, tables) {
  const ddl = {}
  for (const table of tables) {
    const [[row]] = await db.query('SHOW CREATE TABLE ' + table)
    ddl[table] = row['Create Table']
    if (!ddl[table].includes('ENGINE=InnoDB')) throw new Error('需要事务表')
  }
  return ddl
}

async function catalog(db, lock) {
  const state = { ddl: await schema(db, catalogTables) }
  for (const table of catalogTables) {
    const [rows] = await db.query(`SELECT * FROM ${table} WHERE phone_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM phones WHERE phones.id = ${table}.phone_id${lock ? ' FOR SHARE' : ''})
      ORDER BY id${lock ? ' FOR UPDATE' : ''}`)
    state[table] = rows
  }
  return state
}

function planCatalog(state) {
  const { h5_product: products, h5_images: images, h5_order_items: items } = state
  if (!products.length && !images.length) return state
  const main = images.filter(image => image.is_primary === 1)
  const item = items[0]
  if (products.length !== 6 || images.length !== 9 || items.length !== 1 || main.length !== 1 ||
      images.some(image => image.phone_id !== item.phone_id) ||
      !products.some(product => product.phone_id === item.phone_id) ||
      !item.phone_info || typeof item.phone_info !== 'object' || Array.isArray(item.phone_info) ||
      Object.hasOwn(item.phone_info, 'image_url')) throw new Error('商城关联与预检范围不一致')
  const url = main[0].image_url
  if (!url?.startsWith('/uploads/') || /\.\.|[?#\\]/.test(url)) throw new Error('主图路径不符合预期')
  return { ddl: state.ddl, h5_product: [], h5_images: [],
    h5_order_items: [{ ...item, phone_info: { ...item.phone_info, image_url: url } }] }
}

async function changeCatalog(db, state, saved, apply, backup) {
  const before = saved || state
  const after = planCatalog(before)
  if (saved && !equal(state, after)) throw new Error('订单、关联或表结构已变化，拒绝恢复')
  const counts = { products: before.h5_product.length, images: before.h5_images.length, snapshots: after === before ? 0 : 1 }
  if (!apply || !counts.snapshots) return counts
  if (!saved) await backup()
  const desired = saved || after
  const [item] = desired.h5_order_items
  const [change] = await db.execute('UPDATE h5_order_items SET phone_info = ? WHERE id = ? AND phone_id = ?',
    [JSON.stringify(item.phone_info), item.id, item.phone_id])
  if (change.affectedRows !== 1) throw new Error('订单快照更新数量异常')
  for (const table of ['h5_product', 'h5_images']) {
    const rows = before[table]
    if (saved) {
      const [existing] = await db.query('SELECT id FROM phones WHERE id IN (?) FOR UPDATE', [rows.map(row => row.phone_id)])
      if (existing.length) throw new Error('手机编号已重新使用，拒绝恢复')
      for (const row of rows) await db.query('INSERT INTO ' + table + ' SET ?', [row])
    } else {
      const [result] = await db.query('DELETE FROM ' + table + ' WHERE id IN (?)', [rows.map(row => row.id)])
      if (result.affectedRows !== rows.length) throw new Error('关联删除数量异常')
    }
  }
  if (!equal(await catalog(db, true), desired)) throw new Error('商城回读不一致')
  return counts
}

function schemaChanges(ddl, saved) {
  const changes = []
  for (const [table, remove, keep, column] of indexes) {
    const exact = name => '  KEY `' + name + '` (`' + column + '`)'
    const lines = ddl[table].split('\n').map(line => line.replace(/,$/, ''))
    const present = lines.includes(exact(remove))
    if (!lines.includes(exact(keep)) || (!present && ddl[table].includes('`' + remove + '`'))) {
      throw new Error('重复索引定义已变化')
    }
    if (saved ? !present && saved.ddl[table].includes(exact(remove)) : present) {
      changes.push([table, saved ? 'ADD ' + exact(remove).trim() : 'DROP INDEX ' + remove])
    }
  }
  const definition = '`module_id` int DEFAULT NULL'
  const hasColumn = ddl.role_permissions.includes('`module_id`')
  if (hasColumn && !ddl.role_permissions.includes('  ' + definition + ',\n')) throw new Error('旧字段定义已变化')
  if (saved ? !hasColumn && saved.ddl.role_permissions.includes(definition) : hasColumn) {
    changes.push(['role_permissions', saved ? 'ADD COLUMN ' + definition + ' AFTER module_key' : 'DROP COLUMN module_id'])
  }
  return changes
}

async function structure(db) {
  const ddl = await schema(db, structures)
  const [permissions] = await db.query('SELECT * FROM role_permissions ORDER BY id')
  if (permissions.some(row => row.module_id != null)) throw new Error('旧列存在业务值')
  return { ddl, permissions }
}

const permissionData = state => state.permissions.map(({ module_id, ...row }) => row)

async function changeSchema(db, state, saved, apply, backup) {
  const changes = schemaChanges(state.ddl, saved)
  if (saved && !equal(permissionData(saved), permissionData(state))) throw new Error('权限数据已变化，拒绝恢复')
  if (apply && changes.length) {
    if (!saved) await backup()
    for (const [table, sql] of changes) await db.query('ALTER TABLE ' + table + ' ' + sql)
    const after = await structure(db)
    if (schemaChanges(after.ddl, saved).length || !equal(permissionData(after), permissionData(state))) {
      throw new Error('结构变更回读失败，请核查备份')
    }
  }
  return { changedTables: changes.map(([table]) => table) }
}

async function migrate(db, scope, { apply, rollback, name, plan }) {
  if (!['catalog', 'schema'].includes(scope)) throw new Error('请选择 catalog 或 schema')
  const file = apply || rollback ? backupPath(name) : null
  const [[server]] = await db.query('SELECT DATABASE() AS db, @@server_uuid AS uuid')
  const identity = hash(['catalog-cleanup-v1', scope, server])
  const saved = rollback ? await load(file, identity) : null
  const data = scope === 'catalog'
  if (apply) {
    await db.query('SET SESSION lock_wait_timeout = 5, innodb_lock_wait_timeout = 5')
    const [dependencies] = await db.query(`SELECT 1 FROM information_schema.TRIGGERS
      WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE IN (?)
      UNION ALL SELECT 1 FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_SCHEMA = DATABASE()
      AND REFERENCED_TABLE_NAME IN ('h5_images','h5_product','role_permissions')`, [data ? catalogTables : structures])
    if (dependencies.length) throw new Error('请先核查新增依赖')
    if (data) await db.beginTransaction()
    else await db.query('LOCK TABLES role_permissions WRITE, phones WRITE, preorders WRITE')
  }
  try {
    const state = data ? await catalog(db, apply) : await structure(db)
    const fingerprint = hash([identity, state, saved]).slice(0, 24)
    if (apply && plan !== fingerprint) throw new Error('请核对预览结果和 --plan 参数')
    const change = data ? changeCatalog : changeSchema
    const result = await change(db, state, saved, apply, () => save(file, identity, state))
    if (apply && data) await db.commit()
    return { scope, apply, rollback, ...result, ...(apply ? {} : { plan: fingerprint }) }
  } catch (error) {
    if (data && apply) await db.rollback()
    throw error
  } finally {
    if (!data && apply) await db.query('UNLOCK TABLES')
  }
}

async function main() {
  const [scope, ...args] = process.argv.slice(2)
  if (args.some(arg => !/^--(apply|rollback|backup=[\w.-]+|plan=[a-f0-9]{24})$/.test(arg))) throw new Error('参数无效')
  const db = await require('mysql2/promise').createConnection({
    ...require('../src/config').db, dateStrings: true, multipleStatements: false
  })
  try {
    console.log(await migrate(db, scope, { apply: args.includes('--apply'), rollback: args.includes('--rollback'),
      name: args.find(arg => arg.startsWith('--backup='))?.slice(9), plan: args.find(arg => arg.startsWith('--plan='))?.slice(7) }))
  } finally { await db.end() }
}

if (require.main === module) main().catch(error => {
  console.error(error.code || (error instanceof SyntaxError ? '备份格式错误' : error.message))
  process.exitCode = 1
})

module.exports = { planCatalog, schemaChanges, changeCatalog, changeSchema }
