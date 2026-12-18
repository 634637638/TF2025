'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { migrate } = require('../scripts/migrate-menu-permissions')

function fixture() {
  const row = { id: 1, role_id: 2, module_key: 'sales', module_id: null, permission_type: 'view', created_at: null, menu_visible: 1 }
  const state = {
    hasColumn: true, statements: [],
    permissions: [row, { ...row, id: 2, permission_type: 'menu_view', menu_visible: 0 }],
    menus: [{ id: 3, role_id: 2, module_key: 'sales', visible: 0 }]
  }
  const db = { async query(sql, params) {
    state.statements.push(sql)
    if (sql.startsWith('SELECT DATABASE()')) return [[{ name: 'example', server: 'test' }]]
    if (sql.includes('information_schema')) return [[]]
    if (sql.startsWith('SHOW CREATE')) {
      const column = state.hasColumn ? "`menu_visible` tinyint(1) DEFAULT '1' COMMENT '菜单是否可见: 1=可见, 0=隐藏'" : ''
      return [[{ 'Create Table': sql.includes('role_permissions') ? column : 'role_menu_visibility' }]]
    }
    if (sql.startsWith('SELECT *')) return [structuredClone(sql.includes('role_permissions') ? state.permissions : state.menus)]
    if (sql.startsWith('LOCK') || sql.startsWith('UNLOCK')) return []
    if (sql.startsWith('DELETE FROM role_permissions')) {
      assert.match(sql, /WHERE BINARY permission_type = 'menu_view'/)
      state.permissions = state.permissions.filter(item => item.permission_type !== 'menu_view')
      return [{ affectedRows: 1 }]
    }
    if (sql.includes('DROP COLUMN menu_visible')) {
      if (state.failDrop) throw new Error('ddl failed')
      state.hasColumn = false
      state.permissions.forEach(item => { delete item.menu_visible })
    } else if (sql.includes('ADD COLUMN')) {
      state.hasColumn = true
      state.permissions.forEach(item => { item.menu_visible = 1 })
    } else if (sql.startsWith('INSERT INTO role_permissions')) {
      for (const values of params[0]) {
        state.permissions.push(Object.fromEntries(Object.keys(row).map((name, i) => [name, values[i]])))
      }
    } else assert.fail(sql)
    return []
  } }
  return { state, db }
}

async function backupOptions(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'menu-permissions-'))
  t.after(() => fs.rm(directory, { recursive: true, force: true }))
  return { apply: true, backupFile: path.join(directory, 'snapshot.json') }
}

test('预览无写入，菜单缺失、值冲突、业务权限有独立开关均拒绝清理', async () => {
  const { db, state } = fixture()
  assert.deepEqual(await migrate(db), { status: 'dry_run', actions: 1, menus: 1, duplicateRows: 1 })
  await assert.rejects(migrate(db, { apply: true }), /backup-file/)
  state.permissions[0].menu_visible = 0
  await assert.rejects(migrate(db), /动作可见性/)
  state.permissions[0].menu_visible = 1
  state.menus[0].visible = 1
  await assert.rejects(migrate(db), /菜单显示值/)
  state.menus = []
  await assert.rejects(migrate(db), /缺少独立配置/)
  assert.ok(state.statements.every(sql => /^(SELECT|SHOW)/.test(sql)))
})

test('私有独占备份、清理、重复执行和恢复均保留业务权限与隐藏值', async t => {
  const { db, state } = fixture()
  const options = await backupOptions(t)
  const initial = structuredClone(state.permissions)
  assert.equal((await migrate(db, options)).status, 'migrated_and_verified')
  assert.equal((await fs.stat(options.backupFile)).mode & 0o777, 0o600)
  assert.equal(state.permissions.length, 1)
  assert.equal(state.hasColumn, false)
  assert.equal((await migrate(db, options)).status, 'already_ready')
  assert.equal((await migrate(db, { ...options, rollback: true, apply: false })).restoreRows, 1)
  assert.equal((await migrate(db, { ...options, rollback: true })).status, 'restored_and_verified')
  assert.deepEqual(state.permissions, initial)
  await assert.rejects(migrate(db, options), { code: 'EEXIST' })
  assert.equal(state.statements.at(-1), 'UNLOCK TABLES')
})

test('恢复前核对权限和备份完整性，禁止覆盖新授权', async t => {
  const { db, state } = fixture()
  const options = await backupOptions(t)
  await migrate(db, options)
  state.menus[0].visible = 1
  await assert.rejects(migrate(db, { ...options, rollback: true }), /拒绝覆盖/)
  state.menus[0].visible = 0
  const file = JSON.parse(await fs.readFile(options.backupFile, 'utf8'))
  file.state.permissions.pop()
  await fs.writeFile(options.backupFile, JSON.stringify(file))
  await assert.rejects(migrate(db, { ...options, rollback: true }), /不匹配/)
  assert.equal(state.hasColumn, false)
})

test('删列异常后能从原备份恢复已删行', async t => {
  const { db, state } = fixture()
  const options = await backupOptions(t)
  state.failDrop = true
  await assert.rejects(migrate(db, options), /ddl failed/)
  assert.equal(state.statements.at(-1), 'UNLOCK TABLES')
  assert.equal((await migrate(db, { ...options, rollback: true })).restored, 1)
  assert.equal(state.permissions[1].menu_visible, 0)
})
