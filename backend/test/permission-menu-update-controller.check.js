'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const Controller = require('../src/controllers/permission-menu-update.controller')
const Service = require('../src/services/permission-menu-update.service')
const Repository = require('../src/repositories/permission-menu-update.repository')

const response = () => ({
  status(code) { this.statusCode = code; return this },
  json(body) { this.body = body; return this }
})

test('role menu update route preserves administrator authorization and delegates to controller', () => {
  const route = fs.readFileSync(path.join(__dirname, '../src/routes/permission-management.js'), 'utf8')
  assert.match(route, /router\.put\('\/menu\/:role_id', requirePermission\('permissions:admin'\), permissionMenuUpdateController\.update\.bind\(permissionMenuUpdateController\)\)/)
})

test('role menu update controller preserves invalid, success and error responses', async () => {
  const controller = new Controller({ service: { async update(roleId, permissions, req) {
    assert.deepEqual([roleId, permissions, req.user.id], ['7', [{ module_key: 'sales' }], 2])
    return { receivedCount: 1 }
  } }, logger: { error() {} } })
  const invalid = response()
  await controller.update({ params: { role_id: '7' }, body: { menu_permissions: null }, user: { id: 2 } }, invalid)
  assert.equal(invalid.statusCode, 400)
  assert.deepEqual(invalid.body, { success: false, message: '菜单权限格式错误' })

  const success = response()
  await controller.update({ params: { role_id: '7' }, body: { menu_permissions: [{ module_key: 'sales' }] }, user: { id: 2 } }, success)
  assert.deepEqual(success.body, {
    success: true,
    message: '更新菜单权限成功',
    data: { role_id: 7, received_count: 1 }
  })

  controller.service.update = async () => { throw new Error('role missing') }
  const failure = response()
  await controller.update({ params: { role_id: '7' }, body: { menu_permissions: [] }, user: { id: 2 } }, failure)
  assert.equal(failure.statusCode, 500)
  assert.deepEqual(failure.body, { success: false, message: '更新菜单权限失败' })
})

function fixture({ failWrite = false, missing = false } = {}) {
  const events = []
  const connection = {
    async query(sql) { events.push(sql) },
    async execute(sql, params) {
      events.push([sql, params])
      if (sql.includes('FROM roles')) return [missing ? [] : [{ id: 7, name: '店员' }]]
      if (sql.includes('FROM user_roles')) return [[{ user_id: 9 }]]
      if (failWrite && sql.includes('INSERT')) throw new Error('write failed')
      return [{ affectedRows: 1 }]
    },
    release() { events.push('release') }
  }
  const snapshots = [{ sales: true, other: true }, { sales: false, other: true }]
  const service = new Service({
    repository: new Repository(),
    databaseProvider: () => ({ async getConnection() { return connection } }),
    visibilityReader: async () => snapshots.shift(),
    permissionCacheService: { async deleteUserPermissions(id) { events.push(['invalidate', id]) } },
    auditService: { async build(_connection, previous, next, type) {
      events.push(['audit', previous, next, type])
      return { added_count: 0, removed_count: 1 }
    } },
    permissionLogs: { async logPermissionModification(_request, id, name) { events.push(['log', id, name]) } }
  })
  return { service, events }
}

test('菜单全量替换仅写专用表，按有效结果审计并在提交后刷新角色用户', async () => {
  const { service, events } = fixture()
  const result = await service.update('7', [{ module_key: 'sales', menu_visible: false }], {})
  assert.deepEqual(result, { receivedCount: 1 })
  assert.equal(events[0], 'START TRANSACTION')
  assert.match(events[1][0], /FOR UPDATE/)
  assert.deepEqual(events[1][1], ['7'])
  assert.match(events[2][0], /DELETE FROM role_menu_visibility WHERE role_id = \?/)
  assert.deepEqual(events[2][1], ['7'])
  assert.match(events[3][0], /INSERT INTO role_menu_visibility/)
  assert.deepEqual(events[3][1], ['7', 'sales', 0])
  const other = { module_key: 'other', permission_type: 'menu_view' }
  assert.deepEqual(events[4], ['audit', [{ module_key: 'sales', permission_type: 'menu_view' }, other], [other], 'role_menu_permissions'])
  assert.deepEqual(events.slice(-4), ['COMMIT', 'release', ['invalidate', 9], ['log', '7', '店员']])
  assert.doesNotMatch(JSON.stringify(events), /role_permissions/)
})

test('单个菜单修改不删除其他菜单，重复修改保留隐藏值', async () => {
  const { service, events } = fixture()
  await service.update(7, [{ module_key: 'inventory', menu_visible: 0 }], {}, { single: true })
  assert.match(events[2][0], /INSERT INTO role_menu_visibility[\s\S]+ON DUPLICATE KEY UPDATE visible/)
  assert.deepEqual(events[2][1], [7, 'inventory_inventoryview', 0, 0])
  assert.doesNotMatch(JSON.stringify(events), /DELETE|role_permissions/)
})

test('写入失败或角色不存在回滚且不失效缓存，不记录成功日志', async () => {
  for (const missing of [true, false]) {
    const { service, events } = fixture({ failWrite: true, missing })
    await assert.rejects(service.update(7, [{ module_key: 'sales', menu_visible: 1 }], {}), missing ? /角色不存在/ : /write failed/)
    assert.deepEqual(events.slice(-2), ['ROLLBACK', 'release'])
    assert.doesNotMatch(JSON.stringify(events), /invalidate|log|COMMIT/)
  }
})

test('无效或重复菜单在替换前拒绝，禁止意外清空或打开菜单', async () => {
  const { service, events } = fixture()
  const row = { module_key: 'sales', menu_visible: 1 }
  for (const rows of [[null], [row, row], [{ ...row, menu_visible: '0' }], [{ module_key: 'sales' }]]) {
    await assert.rejects(service.update(7, rows, {}), { status: 400 })
  }
  assert.deepEqual(events, [])
})

test('模块重扫仅为管理员补充菜单，业务动作中不再包含菜单', async () => {
  const ModuleScanner = require('../src/services/module-scanner.service')
  const writes = []
  await new ModuleScanner().createModulePermissions('example', { async execute(sql, args) {
    if (sql.includes('FROM roles')) return [[{ id: 1, role_type: 'admin' }, { id: 2, role_type: 'staff' }]]
    if (sql.startsWith('SELECT')) return [[]]
    writes.push([sql, args])
    return [{ affectedRows: 1 }]
  } })
  assert.match(writes[0][0], /INSERT IGNORE INTO role_menu_visibility/)
  assert.deepEqual(writes[0][1], [1, 'example'])
  assert.ok(writes.some(([sql]) => sql.includes('INTO role_permissions')))
  assert.ok(writes.every(([, args]) => args[0] === 1 && !args.includes('menu_view')))
})
