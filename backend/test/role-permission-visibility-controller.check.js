'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const Controller = require('../src/controllers/role-permission-visibility.controller')
const Service = require('../src/services/permission-menu-update.service')
const { getUserMenuVisibility, getRoleMenuVisibility } = require('../src/services/access-control.service')

const response = () => ({
  status(code) { this.statusCode = code; return this },
  json(body) { this.body = body; return this }
})

test('role permission visibility route keeps admin permission and delegates to controller', () => {
  const route = fs.readFileSync(path.join(__dirname, '../src/routes/permission-management.js'), 'utf8')
  assert.match(route, /router\.get\('\/visibility\/:role_id', requirePermission\('permissions:admin'\), rolePermissionVisibilityController\.getVisibility\.bind\(rolePermissionVisibilityController\)\)/)
  assert.match(route, /router\.put\('\/toggle-visibility', requirePermission\('permissions:admin'\), rolePermissionVisibilityController\.toggleVisibility\.bind\(rolePermissionVisibilityController\)\)/)
})

test('旧接口只切换菜单，隐藏不存在的新增权限不能生成授权', async () => {
  const calls = []
  const controller = new Controller({ writer: { async update(...args) { calls.push(args) } } })
  const body = { role_id: '5', module_key: 'sales', permission_type: 'menu_view', visible: false }
  for (const input of [{ ...body, permission_type: 'create' }, { ...body, visible: 0 }, {}]) {
    const res = response()
    await controller.toggleVisibility({ body: input }, res)
    assert.equal(res.statusCode, 400)
  }
  const req = { body }
  const res = response()
  await controller.toggleVisibility(req, res)
  assert.deepEqual(res.body.data, body)
  assert.deepEqual(calls, [['5', [{ module_key: 'sales', menu_visible: false }], req, { single: true }]])
})

test('可见性查询复用角色菜单读取，保持响应格式并隐藏内部异常', async () => {
  const controller = new Controller({ reader: { async getByRole(id) {
    assert.equal(id, '5')
    return [{ module_key: 'sales', menu_visible: 0 }]
  } }, logger: { error() {} } })
  const req = { params: { role_id: '5' } }
  const res = response()
  await controller.getVisibility(req, res)
  assert.deepEqual(res.body.data, { role_id: '5', permissions: [{ module_key: 'sales', permission_type: 'menu_view', visible: false }] })
  controller.reader.getByRole = async () => { throw new Error('internal') }
  await controller.getVisibility(req, res)
  assert.equal(res.statusCode, 500)
  assert.doesNotMatch(res.body.message, /internal/)
})

test('角色与用户菜单保留业务兜底，显式隐藏优先，缺表不放开', async () => {
  const db = { async execute(sql) {
    if (sql.includes('information_schema')) return [[{ present: 1 }]]
    if (sql.includes('FROM role_permissions')) {
      assert.match(sql, /permission_type != 'menu_view'/)
      return [[{ module_key: 'sales', visible: 1 }, { module_key: 'other', visible: 1 }]]
    }
    assert.match(sql, /FROM role_menu_visibility/)
    if (sql.includes('user_roles')) {
      for (const rule of ['MAX(', 'ur.status', 'r.is_active', 'ur.expires_at']) assert.ok(sql.includes(rule))
    }
    return [[{ module_key: 'sales', visible: 0 }, { module_key: 'test', visible: 1 }]]
  } }
  for (const reader of [getUserMenuVisibility, getRoleMenuVisibility]) {
    assert.deepEqual(await reader(5, db), { sales: false, other: true, test: true })
    await assert.rejects(reader(5, { async execute(sql) {
      if (sql.includes('role_menu_visibility')) throw new Error('missing table')
      return db.execute(sql)
    } }), /missing table/)
  }
})

test('角色动作与批量分配在删除原授权前拒绝菜单标记及别名', async () => {
  const Batch = require('../src/services/permission-batch.service')
  const Roles = require('../src/services/role-permissions.service')
  const deps = { databaseProvider() { assert.fail('不得访问数据库') } }
  for (const type of ['menu_view', '菜单显示', 'menu_view_permission', 'MENU_VIEW']) {
    const rows = [{ module_key: 'sales', permission_type: type }]
    await assert.rejects(new Batch(deps).assign(1, rows), { code: 'MENU_IN_ACTIONS' })
    await assert.rejects(new Roles(deps).updateActionPermissions(1, rows), { code: 'MENU_IN_ACTIONS' })
  }
})

test('菜单单项更新找不到角色返回404', async () => {
  const writer = new Service({ databaseProvider: () => ({}), repository: {
    async withConnection(db, operation) { return operation({ async query() {} }) },
    async findRole() { return null }
  } })
  const res = response()
  await new Controller({ writer }).toggleVisibility({ body: {
    role_id: 77, module_key: 'sales', permission_type: 'menu_view', visible: true
  } }, res)
  assert.equal(res.statusCode, 404)
})
