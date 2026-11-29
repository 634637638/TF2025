'use strict'

const scopedActor = { id: 8, store_id: 1, store_ids: [1, 2, 3, 4, 5, 6, 7, 8, 9] }

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const Controller = require('../src/controllers/subsidy-update.controller')
const Service = require('../src/services/subsidy-update.service')

const routeSource = fs.readFileSync(path.join(__dirname, '../src/routes/subsidy.js'), 'utf8')

test('subsidy update route preserves authorization order and delegates to controller', () => {
  assert.match(routeSource, /router\.put\(\s*'\/:id',\s*unifiedAuth,\s*requirePermission\('subsidy:edit'\),\s*requireSubsidyApprovalWhenChangingApplyTime,\s*requireSubsidyArrivalWhenChangingArrivalTime,\s*rejectHiddenSubsidyWriteFields,\s*subsidyUpdateController\.update\.bind\(subsidyUpdateController\)\s*\)/)
  assert.doesNotMatch(routeSource, /syncSubsidyPhotoDirectory|UPDATE national_subsidies/)
})

test('subsidy update service returns 404 and rejects invalid price before updating the subsidy record', async () => {
  const updates = []
  const service = new Service({
    repository: {
      async withTransaction(operation) { return operation(this) },
      async findExisting(id) { return id === 'missing' ? null : { customer_id: 8, subsidy_photos: '[]' } },
      async updateCustomerIdCard(...args) { updates.push(['idcard', ...args]) },
      async updateSubsidy(...args) { updates.push(['subsidy', ...args]) }
    },
    logger: { warn() {} }
  })

  assert.deepEqual(await service.update('missing', {}, scopedActor), {
    status: 404,
    body: { success: false, message: '国补记录不存在' }
  })
  assert.deepEqual(await service.update('9', { customer_idcard: ' 123 ', sale_price: '' }, scopedActor), {
    status: 400,
    body: { success: false, message: '销售价格不能为空' }
  })
  assert.deepEqual(await service.update('9', { serial_number: '   ' }, scopedActor), {
    status: 400,
    body: { success: false, message: '请输入序列号' }
  })
  assert.deepEqual(updates, [])
})

test('subsidy update service persists canonical fields, mirrors sale date and invalidates cache', async () => {
  const events = []
  const service = new Service({
    repository: {
      async withTransaction(operation) { return operation(this) },
      async findExisting() { return { store_id: 1, customer_id: 8, subsidy_photos: '[]' } },
      async updateCustomer(...args) { events.push(['customer', ...args]) },
      async getStoreName(id) { return id === 3 ? '直营店' : null },
      async updateSubsidy(id, fields, values) { events.push(['subsidy', id, fields, values]) },
      async getPhotoDirectoryNamingInput() { return null },
      async getPhoneId() { return 12 },
      async updatePhoneSaleTime(...args) { events.push(['phone-sale-time', ...args]) }
    },
    invalidateCache(route) { events.push(['cache', route]) },
    logger: { warn() {} }
  })

  assert.deepEqual(await service.update('9', {
    customer_name: '李四',
    customer_phone: '13800000000',
    imei2: '',
    sale_time: '2026-11-07 15:35:45',
    sale_price: '1200',
    store_id: 3,
    apply_time: '2026-11-01T12:00:00',
    has_different_handler: false
  }, scopedActor), { status: 200, body: { success: true, message: '更新成功' } })

  const [, , fields, values] = events.find(event => event[0] === 'subsidy')
  assert.ok(fields.includes('sale_price = ?'))
  assert.ok(fields.includes('apply_time = ?'))
  assert.ok(fields.includes('store_id = ?'))
  assert.ok(fields.includes('imei2 = ?'))
  assert.ok(fields.includes('handler_name = NULL'))
  assert.ok(!fields.includes('updated_at = NOW()'))
  assert.ok(values.includes('1200.00'))
  assert.equal(values[fields.indexOf('imei2 = ?')], null)
  assert.ok(values.includes('2026-11-01 00:00:00'))
  assert.equal(values[fields.indexOf('sale_time = ?')], '2026-11-07 15:35:45')
  assert.deepEqual(events.find(event => event[0] === 'phone-sale-time'), ['phone-sale-time', 12, '2026-11-07 15:35:45'])
  assert.deepEqual(events.at(-1), ['cache', '/subsidy'])
})

test('国补同一天的编辑保留原销售时分秒，也不改写关联手机', async () => {
  const service = new Service({
    repository: {
      async withTransaction(operation) { return operation(this) },
      async findExisting() { return { store_id: 1, sale_time: '2026-11-07 15:35:45' } },
      async updateSubsidy(id, fields, values) {
        assert.deepEqual([id, fields, values], ['9', ['remarks = ?'], ['更新备注']])
      },
      async getPhotoDirectoryNamingInput() { return null }
    },
    invalidateCache() {}
  })
  const result = await service.update('9', { sale_time: '2026-11-07', remarks: '更新备注' }, scopedActor)
  assert.equal(result.status, 200)
})

test('国补编辑非法资料或店铺不产生客户、国补、文件和缓存副作用', async () => {
  for (const patch of [
    { customer_name: '\n张三' }, { customer_name: {} }, { customer_name: '123' },
    { customer_phone: '138中00000000' }, { handler_phone: true },
    { handler_name: '张'.repeat(51) }, { customer_idcard: ['card'] },
    { sale_price: '0x10' }, { sale_price: '1e3' }, { sale_price: '1.234' },
    { sale_price: '12元' }, { subsidy_amount: false }, { store_id: 9 }
  ]) {
    const events = []
    const mutation = async () => { events.push('write') }
    const service = new Service({
      repository: {
      async withTransaction(operation) { return operation(this) },
        async findExisting() { return { store_id: 1, customer_id: 8, subsidy_photos: '["subsidy/old/a.jpg"]' } },
        async getStoreName() { return null },
        updateCustomer: mutation, updateCustomerIdCard: mutation, updateSubsidy: mutation,
        async getPhotoDirectoryNamingInput() { events.push('files'); return null }
      },
      invalidateCache() { events.push('cache') },
      fileSystem: { renameSync() { events.push('move') } }
    })
    const result = await service.update('9', { customer_idcard: 'ID-CARD', customer_name: '张三', ...patch }, scopedActor)
    assert.equal(result.status, 400, JSON.stringify(patch))
    assert.deepEqual(events, [])
  }
})

test('subsidy update controller maps service results and keeps the existing error response', async () => {
  const response = () => ({
    status(code) { this.statusCode = code; return this },
    json(body) { this.body = body; return this }
  })
  const controller = new Controller({
    service: { async update(id, body) { assert.deepEqual([id, body], ['4', { sale_price: 1 }]); return { status: 400, body: { success: false, message: 'invalid' } } } },
    logger: { error() {} }
  })
  const invalid = response()
  await controller.update({ params: { id: '4' }, body: { sale_price: 1 } }, invalid)
  assert.equal(invalid.statusCode, 400)
  assert.deepEqual(invalid.body, { success: false, message: 'invalid' })

  controller.service.update = async () => { throw new Error('database unavailable') }
  const failed = response()
  await controller.update({ params: { id: '4' }, body: {} }, failed)
  assert.equal(failed.statusCode, 500)
  assert.deepEqual(failed.body, { success: false, message: '更新失败', error: 'database unavailable' })
})
