'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const PhoneUpdateController = require('../src/controllers/phone-update.controller')
const PhoneUpdateService = require('../src/services/phone-update.service')

const createResponse = () => ({
  status(code) {
    this.statusCode = code
    return this
  },
  json(body) {
    this.body = body
    return this
  }
})

const responseHelper = {
  success: (res, data, message) => { res.body = { success: true, data, message }; return res },
  badRequest: (res, message) => { res.status(400).json({ success: false, message }); return res },
  notFound: (res, message) => { res.status(404).json({ success: false, message }); return res },
  serverError: (res, message) => { res.status(500).json({ success: false, message }); return res }
}

test('phone update controller preserves success and business error response mapping', async () => {
  const controller = new PhoneUpdateController({
    service: { async update() { return { id: 9 } } },
    response: responseHelper
  })
  const success = createResponse()
  await controller.update({ params: { id: '9' } }, success)
  assert.deepEqual(success.body, { success: true, data: { id: 9 }, message: '手机更新成功' })

  controller.service.update = async () => { throw Object.assign(new Error('手机不存在'), { status: 404 }) }
  const missing = createResponse()
  await controller.update({}, missing)
  assert.equal(missing.statusCode, 404)
  assert.equal(missing.body.message, '手机不存在')

  controller.service.update = async () => { throw Object.assign(new Error('缺少权限'), { status: 403, code: 'INSUFFICIENT_PERMISSIONS' }) }
  const forbidden = createResponse()
  await controller.update({}, forbidden)
  assert.equal(forbidden.statusCode, 403)
  assert.equal(forbidden.body.code, 'INSUFFICIENT_PERMISSIONS')
})

test('phone update controller maps validation and database errors separately', async () => {
  const controller = new PhoneUpdateController({
    service: { async update() { throw new Error('缺少IMEI号') } },
    response: responseHelper,
    logger: { error() {} }
  })
  const invalid = createResponse()
  await controller.update({}, invalid)
  assert.equal(invalid.statusCode, 400)
  assert.equal(invalid.body.message, '缺少IMEI号')

  controller.service.update = async () => { throw Object.assign(new Error('database unavailable'), { code: 'ECONNRESET' }) }
  const failed = createResponse()
  await controller.update({}, failed)
  assert.equal(failed.statusCode, 500)
})

test('库存编辑使用库存字段与动作，不能借综合查询授权改写只读字段；无效模块在读取前拒绝', async () => {
  const PhoneMutationAccess = require('../src/services/phone-mutation-access.service')
  const FieldAccess = require('../src/services/field-access.service')
  let reads = 0
  const afterAuthorization = new Error('已通过鉴权，停在写入前')
  const phone = { id: 11, status: 'in_stock', brand_id: 1, model_id: 2, color_id: 3, memory_id: 4,
    store_id: 5, imei: 'TESTSERIAL', serial_number: 'TESTSERIAL', is_new: 1, purchase_cost: 10 }
  const fieldSource = moduleKey => new FieldAccess({ moduleKey, masking: {
    async getUserFieldPermissions() { return { hiddenFields: [], readonlyFields: moduleKey === 'inventory_inventoryview' ? ['price_info.purchase_cost'] : [] } }
  } })
  const access = new PhoneMutationAccess({ permissionCheck: async (user, permission) => user.permissions.includes(permission), fields: fieldSource })
  const service = new PhoneUpdateService({ access, repository: {
    withConnection: run => run({}), async getPhoneForUpdate() { reads++; return phone },
    async findDuplicateImei() { throw afterAuthorization }
  } })
  const user = { id: 7, store_ids: [5], permissions: ['query:edit', 'inventory:edit'] }
  for (const value of [0, null, 20]) {
    await assert.rejects(service.update({ params: { id: '11' }, query: { field_module: 'inventory_inventoryview' },
      body: { purchase_cost: value }, user }), { statusCode: 403, code: 'FIELD_PERMISSION_DENIED' })
  }
  await assert.rejects(service.update({ params: { id: '11' }, query: { field_module: 'inventory_inventoryview' },
    body: { remarks: '允许编辑' }, user }), error => error === afterAuthorization)
  await assert.rejects(service.update({ params: { id: '11' }, query: { field_module: 'inventory_inventoryview' },
    body: { remarks: '不能用字段授权代替动作' }, user: { ...user, permissions: ['query:edit'] } }), { statusCode: 403 })
  const previous = reads
  await assert.rejects(service.update({ params: { id: '11' }, query: { field_module: 'unknown' }, body: {}, user }), { status: 400 })
  assert.equal(reads, previous)
})

test('旧编辑请求回写客户占位符时只保存设备和现存销售记录', async () => {
  for (const sale of [null, { id: 17, customer_id: null, invoice_number: '202611290001XS' }]) {
    const events = []
    const connection = {
      async beginTransaction() { events.push('开始') },
      async rollback() { events.push('回滚') },
      async commit() { events.push('提交') },
      async execute(sql) {
        if (sql.includes('information_schema.COLUMNS')) return [[{ '1': 1 }]]
        if (sql.includes('FROM sales') && sql.includes('FOR UPDATE')) return [[sale]]
        if (sql.includes('UPDATE sales') || sql.includes('CREATE TABLE IF NOT EXISTS invoice_sequences')) return [[]]
        assert.fail(`未预期的 SQL ${sql}`)
      }
    }
    const service = new PhoneUpdateService({
      access: { async authorize() {} },
      customerAccess: { async require() { assert.fail('空客户资料不触发档案写入权限') } },
      repository: {
        withConnection: run => run(connection),
        async getPhoneForUpdate() { return { id: 11, status: 'sold', brand_id: 1, model_id: 2, color_id: 3, memory_id: 4,
          store_id: 5, imei: 'TESTSERIAL', serial_number: 'TESTSERIAL', is_new: 1 } },
        async findDuplicateImei() { return [] },
        async lockPhoneStatus() { return { status: 'sold' } },
        async updatePhone(_connection, fields, values) {
          assert.equal(values[fields.indexOf('remarks = ?')], '已核对设备')
          events.push('保存设备')
        },
        async findLatestSaleByPhone() { return sale },
        async createCustomer() { assert.fail('不能给空资料创建客户') },
        async createSale() { assert.fail('不能为占位符创建销售记录') },
        async updateSale(_connection, fields, values, saleId) {
          assert.equal(saleId, sale.id)
          assert.ok(!fields.includes('customer_id = ?'))
          assert.equal(values[fields.indexOf('remarks = ?')], '已核对设备')
          events.push('保存销售')
          return { affectedRows: 1 }
        },
        async linkPhoneSale() {},
        async getUpdatedPhone() { return { id: 11 } }
      }
    })
    const result = await service.update({ params: { id: 11 }, body: {
      customer_id: null, customer_name: '-', customer_phone: '-', apple_id: '-', remarks: '已核对设备'
    } })
    assert.equal(result.id, 11)
    assert.deepEqual(events, sale ? ['开始', '保存设备', '保存销售', '提交'] : ['开始', '保存设备', '提交'])
  }
})

test('共同单按字段更正设备资料和备注，校验权限并原子保存设备与销售备注', async () => {
  const events = []
  const phone = { id: 11, status: 'sold', checkout_order_id: 71, current_sale_id: 33, is_new: 1, store_id: 5, remarks: '原备注' }
  const sale = { id: 33 }
  const connection = {
    async beginTransaction() { events.push('开始') },
    async commit() { events.push('提交') },
    async rollback() { events.push('回滚') }
  }
  const user = { id: 7 }
  let deny = false
  let failWrite = false
  let orderId = 71
  const service = new PhoneUpdateService({
    correction: {
      async lock() { return { header: { customer_id: 9 }, target: { sale_id: 33, phone_sale_type: 'retail' } } },
      async correct(_connection, _order, _phone, changes) {
        if (changes.sale_price !== undefined) throw Object.assign(new Error('收款记录不匹配'), { status: 409 })
      }
    },
    access: { async authorize(actor, current, action, changes) {
      assert.equal(actor, user)
      assert.equal(action, 'edit')
      assert.equal(current.store_id, 5)
      if (deny && Object.hasOwn(changes, 'remarks')) throw Object.assign(new Error('备注只读'), { status: 403 })
    } },
    repository: {
      withConnection: run => run(connection),
      async getPhoneForUpdate() { return phone },
      async lockPhoneStatus() { return { status: phone.status, checkout_order_id: orderId } },
      async findLatestSaleByPhone() { return sale },
      async updateSale(_connection, fields, values, id) {
        events.push(['销售', fields, values, id])
      },
      async updatePhone(_connection, fields, values, id) {
        if (failWrite) throw new Error('模拟设备写入失败')
        events.push(['设备', fields, values, id])
      }
    }
  })
  const save = body => service.update({ params: { id: 11 }, user, body })
  assert.deepEqual(await save({ remarks: '已核对贴膜', color_id: 4 }), { id: 11 })
  assert.deepEqual(events.splice(0), [
    '开始', ['销售', ['remarks = ?', 'updated_at = NOW()'], ['已核对贴膜'], sale.id],
    ['设备', ['color_id = ?', 'remarks = ?'], [4, '已核对贴膜'], phone.id], '提交'
  ])
  await assert.rejects(save({ remarks: '改备注', sale_price: 5 }), /收款记录不匹配/)
  assert.deepEqual(events.splice(0), ['开始', ['销售', ['remarks = ?', 'updated_at = NOW()'], ['改备注'], sale.id],
    ['设备', ['remarks = ?'], ['改备注'], phone.id], '回滚'])
  for (const key of ['inventory_operator_id', 'purchase_operator_id']) await assert.rejects(save({ [key]: 8 }), { status: 403 })
  await assert.rejects(service.update({ params: { id: 11 }, query: { sale_id: 32 }, user, body: { sale_price: 10 } }), { status: 409 })
  deny = true
  await assert.rejects(save({ remarks: '' }), { status: 403 })
  assert.deepEqual(events.splice(0), [])
  deny = false
  orderId = 75
  await assert.rejects(save({ remarks: '' }), { status: 409 })
  assert.deepEqual(events.splice(0), ['开始', '回滚'])
  orderId = 71
  failWrite = true
  await assert.rejects(save({ remarks: '' }), /模拟设备写入失败/)
  assert.deepEqual(events, ['开始', ['销售', ['remarks = ?', 'updated_at = NOW()'], [''], sale.id], '回滚'])
})
