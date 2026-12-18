'use strict'

const fs = require('node:fs/promises')
const path = require('node:path')
const { createHash } = require('node:crypto')

const FORMAT = 'tf2025-menu-permissions-v1'
const COLUMN = "`menu_visible` tinyint(1) DEFAULT '1' COMMENT '菜单是否可见: 1=可见, 0=隐藏'"
const columns = ['id', 'role_id', 'module_key', 'module_id', 'permission_type', 'created_at', 'menu_visible']
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const key = row => JSON.stringify([row.role_id, row.module_key])
const isMenu = row => row.permission_type === 'menu_view'

async function snapshot(db) {
  const [[permissionsDDL]] = await db.query('SHOW CREATE TABLE role_permissions')
  const [[menusDDL]] = await db.query('SHOW CREATE TABLE role_menu_visibility')
  const [permissions] = await db.query('SELECT * FROM role_permissions ORDER BY id')
  const [menus] = await db.query('SELECT * FROM role_menu_visibility ORDER BY id')
  return { schema: permissionsDDL['Create Table'], menuSchema: menusDDL['Create Table'], permissions, menus }
}

function inspect(state) {
  const { schema, menus, permissions } = state
  const hasColumn = schema.includes('`menu_visible`')
  if (hasColumn && !schema.includes(COLUMN)) throw new Error('旧列结构不一致')
  const visible = new Map(menus.map(row => [key(row), row.visible]))
  if (visible.size !== menus.length || menus.some(row => ![0, 1].includes(row.visible))) {
    throw new Error('菜单开关重复或取值无效')
  }
  const legacy = permissions.filter(isMenu)
  const actions = permissions.filter(row => !isMenu(row))
  if (legacy.some(row => !hasColumn || !visible.has(key(row)) || visible.get(key(row)) !== row.menu_visible)) {
    throw new Error('菜单显示值不一致或缺少独立配置')
  }
  if (hasColumn && actions.some(row => row.menu_visible !== 1)) throw new Error('存在单独设置的动作可见性')
  if (hasColumn && permissions.some(row => digest(Object.keys(row)) !== digest(columns))) {
    throw new Error('权限字段与恢复契约不一致')
  }
  const preserved = actions.map(row => {
    const copy = { ...row }
    delete copy.menu_visible
    return copy
  })
  return { hasColumn, legacy, actions: actions.length, menus: menus.length, fingerprint: digest([preserved, menus]) }
}

async function readBackup(file, identity) {
  const { checksum, ...payload } = JSON.parse(await fs.readFile(file, 'utf8'))
  if (payload.format !== FORMAT || payload.identity !== identity || checksum !== digest(payload) ||
      !inspect(payload.state).hasColumn) throw new Error('备份内容或目标库不匹配')
  return payload.state
}

async function backup(file, identity, state) {
  const payload = { format: FORMAT, identity, createdAt: new Date().toISOString(), state }
  await fs.mkdir(path.dirname(file), { recursive: true, mode: 0o700 })
  const handle = await fs.open(file, 'wx', 0o600)
  try {
    await handle.writeFile(JSON.stringify({ ...payload, checksum: digest(payload) }))
    await handle.sync()
  } finally { await handle.close() }
  if (digest(await readBackup(file, identity)) !== digest(state)) throw new Error('备份回读失败')
}

async function restore(db, before, saved, apply) {
  const original = inspect(saved)
  if (before.fingerprint !== original.fingerprint || before.legacy.length) {
    throw new Error('权限或菜单已变化，拒绝覆盖')
  }
  if (!apply) return { status: 'rollback_preview', restoreRows: original.legacy.length }
  // DDL 会隐式提交。允许恢复删行成功但删列失败的中间状态。
  if (!before.hasColumn) await db.query(`ALTER TABLE role_permissions ADD COLUMN ${COLUMN}`)
  if (original.legacy.length) {
    const rows = original.legacy.map(row => columns.map(column => row[column]))
    await db.query(`INSERT INTO role_permissions (${columns.join(', ')}) VALUES ?`, [rows])
  }
  const after = await snapshot(db)
  if (digest(after.permissions) !== digest(saved.permissions) || digest(after.menus) !== digest(saved.menus)) {
    throw new Error('恢复回读不一致，请保留原备份')
  }
  return { status: 'restored_and_verified', restored: original.legacy.length }
}

async function migrate(db, { apply = false, rollback = false, backupFile } = {}) {
  if ((apply || rollback) && !backupFile) throw new Error('需要 --backup-file 指定私有备份')
  const [[identity]] = await db.query('SELECT DATABASE() AS name, @@hostname AS server')
  const target = digest(identity)
  const saved = rollback ? await readBackup(backupFile, target) : null
  if (apply) {
    const [dependencies] = await db.query(`SELECT 1 FROM information_schema.KEY_COLUMN_USAGE
      WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'role_permissions'
      UNION ALL SELECT 1 FROM information_schema.TRIGGERS
      WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE = 'role_permissions'`)
    if (dependencies.length) throw new Error('权限表存在外键引用或触发器')
    await db.query('LOCK TABLES role_permissions WRITE, role_menu_visibility READ')
  }
  try {
    const state = await snapshot(db)
    const before = inspect(state)
    if (rollback) return await restore(db, before, saved, apply)
    const counts = { actions: before.actions, menus: before.menus, duplicateRows: before.legacy.length }
    if (!before.hasColumn) return { status: 'already_ready', ...counts }
    if (!apply) return { status: 'dry_run', ...counts }
    await backup(backupFile, target, state)
    if (digest(await snapshot(db)) !== digest(state)) throw new Error('备份后数据发生变化')
    const [result] = await db.query("DELETE FROM role_permissions WHERE BINARY permission_type = 'menu_view'")
    if (result.affectedRows !== before.legacy.length) throw new Error('清理行数异常，请保留原备份')
    await db.query('ALTER TABLE role_permissions DROP COLUMN menu_visible')
    const after = inspect(await snapshot(db))
    if (after.hasColumn || after.fingerprint !== before.fingerprint) throw new Error('清理回读不一致，请保留原备份')
    return { status: 'migrated_and_verified', ...counts }
  } finally {
    if (apply) await db.query('UNLOCK TABLES')
  }
}

async function main() {
  const args = process.argv.slice(2)
  const files = args.filter(arg => arg.startsWith('--backup-file='))
  if (files.length > 1 || args.some(arg => !['--apply', '--rollback', ...files].includes(arg))) {
    throw new Error('仅支持 --apply、--rollback 和 --backup-file')
  }
  const { db: config } = require('../src/config')
  const db = await require('mysql2/promise').createConnection({ ...config, dateStrings: true,
    multipleStatements: false, connectTimeout: 15000 })
  try {
    console.log(JSON.stringify(await migrate(db, {
      apply: args.includes('--apply'), rollback: args.includes('--rollback'),
      backupFile: files[0]?.slice('--backup-file='.length)
    })))
  } finally { await db.end() }
}

if (require.main === module) main().catch(error => {
  console.error(JSON.stringify({ status: 'failed', code: error.code || 'MENU_PERMISSIONS_MIGRATION_ERROR',
    message: error.code || error instanceof SyntaxError ? '数据库或备份操作失败，请核对执行状态和备份' : error.message }))
  process.exitCode = 1
})

module.exports = { migrate, inspect }
