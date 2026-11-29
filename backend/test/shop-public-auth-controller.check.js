'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ShopPublicAuthController = require('../src/controllers/shop-public-auth.controller')
const ShopPublicService = require('../src/services/shop-public.service')
const { hashCustomerToken } = require('../src/utils/customer-token')

const response = () => ({
  status(code) { this.statusCode = code; return this },
  json(body) { this.body = body; return this }
})

test('customer logout keeps its rate limit and delegates to the auth controller', () => {
  const route = fs.readFileSync(path.join(__dirname, '../src/routes/shop-public.js'), 'utf8')
  assert.match(route, /router\.post\('\/auth\/register', publicAuthRateLimit, shopPublicAuthController\.register\.bind\(shopPublicAuthController\)\)/)
  assert.match(route, /router\.post\('\/auth\/login', publicAuthRateLimit, shopPublicAuthController\.login\.bind\(shopPublicAuthController\)\)/)
  assert.match(route, /router\.post\('\/auth\/logout', publicAuthRateLimit, shopPublicAuthController\.logout\.bind\(shopPublicAuthController\)\)/)
  assert.match(route, /router\.get\('\/auth\/orders', shopPublicAuthController\.getOrders\.bind\(shopPublicAuthController\)\)/)
  assert.match(route, /router\.get\('\/auth\/sales', shopPublicAuthController\.getSales\.bind\(shopPublicAuthController\)\)/)
  assert.match(route, /router\.get\('\/auth\/me', shopPublicAuthController\.getMe\.bind\(shopPublicAuthController\)\)/)
  assert.match(route, /router\.get\('\/auth\/profile', shopPublicAuthController\.getProfile\.bind\(shopPublicAuthController\)\)/)
  assert.match(route, /router\.put\('\/auth\/profile', publicAuthRateLimit, shopPublicAuthController\.updateProfile\.bind\(shopPublicAuthController\)\)/)
})

test('customer logout hashes bearer tokens before service revocation and preserves the response', async () => {
  const calls = []
  const controller = new ShopPublicAuthController({
    service: { async logoutCustomer(tokenHash) { calls.push(tokenHash) } }
  })
  const res = response()

  await controller.logout({ headers: { authorization: 'Bearer customer-token' } }, res)

  assert.deepEqual(calls, [hashCustomerToken('customer-token')])
  assert.equal(res.statusCode, 200)
  assert.equal(res.body.success, true)
  assert.equal(res.body.message, '登出成功')
  assert.equal(Object.hasOwn(res.body, 'data'), false)
  assert.ok(Number.isFinite(Date.parse(res.body.timestamp)))
})

test('customer logout without a bearer token skips database work and still succeeds', async () => {
  let calls = 0
  const controller = new ShopPublicAuthController({
    service: { async logoutCustomer() { calls += 1 } }
  })
  const res = response()

  await controller.logout({ headers: {} }, res)

  assert.equal(calls, 0)
  assert.equal(res.body.success, true)
  assert.equal(res.body.message, '登出成功')
})

test('customer logout service binds the token hash to the token revocation query', async () => {
  const calls = []
  const service = new ShopPublicService({
    database: { getDatabase: () => ({ query: async (...args) => calls.push(args) }) }
  })

  await service.logoutCustomer('token-hash')

  assert.deepEqual(calls, [[
    'DELETE FROM customer_tokens WHERE token_hash = ?',
    ['token-hash']
  ]])
})

test('customer logout maps service failures to the established error response', async () => {
  const errors = []
  const controller = new ShopPublicAuthController({
    service: { async logoutCustomer() { throw new Error('database unavailable') } },
    logger: { error(...args) { errors.push(args) } }
  })
  const res = response()

  await controller.logout({ headers: { authorization: 'Bearer customer-token' } }, res)

  assert.equal(res.statusCode, 500)
  assert.equal(res.body.message, '服务器内部错误，请稍后重试')
  assert.equal(errors.length, 1)
})

test('customer registration validates fields and maps duplicate and successful service outcomes', async () => {
  const calls = []
  const user = { id: 7, name: '测试客户', phone: '13800000000', member_number: 'TF000007' }
  const controller = new ShopPublicAuthController({
    service: {
      async registerCustomer(input) {
        calls.push(input)
        return { conflict: false, token: 'customer-token', user }
      }
    }
  })
  const invalid = response()
  await controller.register({ body: { name: 'A', phone: '13800000000', password: 'test-password' } }, invalid)
  assert.equal(invalid.statusCode, 400)
  assert.equal(invalid.body.message, '请填写完整信息')
  assert.equal(calls.length, 0)

  const success = response()
  await controller.register({ body: { name: ' 测试客户 ', phone: '13800000000', password: 'test-password' } }, success)
  assert.deepEqual(calls, [{ name: '测试客户', phone: '13800000000', password: 'test-password' }])
  assert.equal(success.statusCode, 200)
  assert.equal(success.body.message, '注册成功')
  assert.deepEqual(success.body.data, { token: 'customer-token', user })

  controller.service.registerCustomer = async () => ({ conflict: true })
  const duplicate = response()
  await controller.register({ body: { name: '测试客户', phone: '13800000000', password: 'test-password' } }, duplicate)
  assert.equal(duplicate.statusCode, 409)
  assert.equal(duplicate.body.message, '该手机号已注册')
})

test('customer history endpoints require a valid bearer session and preserve pagination', async () => {
  const calls = []
  const result = {
    data: [{ id: 1 }], page: 2, page_size: 50, total: 101,
    total_pages: 3, has_next: true, has_prev: true
  }
  const controller = new ShopPublicAuthController({
    service: {
      async getCustomerSession(tokenHash) {
        calls.push(['session', tokenHash])
        return { customer_id: 7, phone: '13800000000' }
      },
      async getOrdersByPhone(phone, pagination) { calls.push(['orders', phone, pagination]); return result },
      async getSalesByCustomerId(customerId, pagination) { calls.push(['sales', customerId, pagination]); return result }
    }
  })
  const orders = response()
  const sales = response()

  await controller.getOrders({ headers: { authorization: 'Bearer customer-token' }, query: { page: '2', page_size: '99' } }, orders)
  await controller.getSales({ headers: { authorization: 'Bearer customer-token' }, query: { page: '2', page_size: '99' } }, sales)

  assert.deepEqual(calls, [
    ['session', hashCustomerToken('customer-token')],
    ['orders', '13800000000', { page: 2, page_size: 50 }],
    ['session', hashCustomerToken('customer-token')],
    ['sales', 7, { page: 2, page_size: 50 }]
  ])
  for (const [res, message] of [[orders, '获取订单成功'], [sales, '获取销售记录成功']]) {
    assert.equal(res.statusCode, 200)
    assert.equal(res.body.success, true)
    assert.equal(res.body.message, message)
    assert.deepEqual(res.body.data, result.data)
    assert.deepEqual(res.body.pagination, {
      page: 2, page_size: 50, total: 101, total_pages: 3, has_next: true, has_prev: true
    })
    assert.ok(Number.isFinite(Date.parse(res.body.timestamp)))
  }
})

test('customer sales history assembles product names from separate columns and preserves pagination', async () => {
  const rows = [
    { id: 9, brand_name: '苹果', model_name: 'iPhone 15', color_name: '蓝色', sale_price: '2999.00' },
    { id: 8, brand_name: '苹果', model_name: null, color_name: '黑色' },
    { id: 7, brand_name: null, model_name: ' ', color_name: null }
  ]
  const calls = []
  const service = new ShopPublicService({
    database: { getDatabase: () => ({
      async query(sql, params) {
        calls.push(params)
        return [sql.includes('COUNT(*)') ? [{ total: 6 }] : rows]
      }
    }) }
  })

  const { data, ...pagination } = await service.getSalesByCustomerId(7, { page: 2, page_size: 3 })

  assert.deepEqual(calls, [[7], [7, 3, 3]])
  assert.deepEqual(data.map(record => record.product_name), ['苹果 iPhone 15 蓝色', '苹果 黑色', null])
  assert.equal(data[0].sale_price, 2999)
  assert.equal(data[1].sale_price, null)
  assert.deepEqual(pagination, { page: 2, page_size: 3, total: 6, total_pages: 2, has_next: false, has_prev: true })
})

test('customer history endpoints reject missing and expired customer sessions before reading records', async () => {
  const calls = []
  const controller = new ShopPublicAuthController({
    service: {
      async getCustomerSession(tokenHash) { calls.push(tokenHash); return null },
      async getOrdersByPhone() { assert.fail('orders must not be queried') },
      async getSalesByCustomerId() { assert.fail('sales must not be queried') }
    }
  })
  const missing = response()
  const expired = response()

  await controller.getOrders({ headers: {}, query: {} }, missing)
  await controller.getSales({ headers: { authorization: 'Bearer stale-token' }, query: {} }, expired)

  assert.equal(missing.statusCode, 401)
  assert.equal(missing.body.message, '请先登录')
  assert.equal(expired.statusCode, 401)
  assert.equal(expired.body.message, 'Token无效或已过期')
  assert.deepEqual(calls, [hashCustomerToken('stale-token')])
})

test('customer session service looks up only an unexpired token hash', async () => {
  const calls = []
  const customer = { customer_id: 7, phone: '13800000000' }
  const service = new ShopPublicService({
    database: { getDatabase: () => ({
      query: async (...args) => {
        calls.push(args)
        return [[customer], []]
      }
    }) }
  })

  const result = await service.getCustomerSession('token-hash')

  assert.deepEqual(result, customer)
  assert.equal(calls.length, 1)
  assert.match(calls[0][0], /WHERE ct\.token_hash = \? AND ct\.expires_at > NOW\(\)/)
  assert.deepEqual(calls[0][1], ['token-hash'])
})

test('customer identity endpoints return only their established summary and profile fields', async () => {
  const calls = []
  const summary = { id: 7, name: '客户', phone: '13800000000', avatar: null, member_number: 'TF000007' }
  const profile = {
    id: 7, name: '客户', phone: '13800000000', gender: 'unknown',
    id_card: null, apple_id: null, address: null
  }
  const controller = new ShopPublicAuthController({
    service: {
      async getCustomerSession(tokenHash) {
        calls.push(['session', tokenHash])
        return { customer_id: 7 }
      },
      async getCustomerSummary(customerId) { calls.push(['summary', customerId]); return summary },
      async getCustomerProfile(customerId) { calls.push(['profile', customerId]); return profile }
    }
  })
  const me = response()
  const fullProfile = response()

  await controller.getMe({ headers: { authorization: 'Bearer customer-token' } }, me)
  await controller.getProfile({ headers: { authorization: 'Bearer customer-token' } }, fullProfile)

  assert.deepEqual(calls, [
    ['session', hashCustomerToken('customer-token')], ['summary', 7],
    ['session', hashCustomerToken('customer-token')], ['profile', 7]
  ])
  assert.equal(me.body.message, '获取用户信息成功')
  assert.deepEqual(me.body.data, summary)
  assert.equal(fullProfile.body.message, '获取用户资料成功')
  assert.deepEqual(fullProfile.body.data, profile)
})

test('customer identity endpoints preserve unauthorized and not-found responses', async () => {
  const controller = new ShopPublicAuthController({
    service: {
      async getCustomerSession() { return { customer_id: 7 } },
      async getCustomerSummary() { return null },
      async getCustomerProfile() { return null }
    }
  })
  const unauthorized = response()
  const missingSummary = response()
  const missingProfile = response()

  await controller.getMe({ headers: {} }, unauthorized)
  await controller.getMe({ headers: { authorization: 'Bearer customer-token' } }, missingSummary)
  await controller.getProfile({ headers: { authorization: 'Bearer customer-token' } }, missingProfile)

  assert.equal(unauthorized.statusCode, 401)
  assert.equal(unauthorized.body.message, '请先登录')
  assert.equal(missingSummary.statusCode, 404)
  assert.equal(missingSummary.body.message, '用户不存在')
  assert.equal(missingProfile.statusCode, 404)
  assert.equal(missingProfile.body.message, '用户不存在')
})

test('customer profile reads explicit fields and excludes the internal legacy address', async () => {
  const calls = []
  const service = new ShopPublicService({
    customerAddresses: { capabilities: async () => ({ ready: true }) },
    database: { getDatabase: () => ({
      query: async (...args) => {
        calls.push(args)
        return [[{ id: 7, village: '村委会', legacy_address: '内部旧地址' }], []]
      }
    }) }
  })

  const profile = await service.getCustomerProfile(7)

  assert.deepEqual(profile, { id: 7, village: '村委会', address_levels_ready: true })
  assert.deepEqual(calls[0][1], [7])
  assert.match(calls[0][0], /SELECT id, phone, avatar, member_number,[\s\S]*wechat, qq,[\s\S]*district, town, village, region_version, legacy_address FROM customers WHERE id = \?/)
})

test('profile update validates and normalizes fields before service delegation', async () => {
  const calls = []
  const updatedProfile = { id: 7, name: '新名字', gender: null, id_card: null, apple_id: '13800000000', address: null }
  const controller = new ShopPublicAuthController({
    service: {
      async getCustomerSession(tokenHash) {
        calls.push(['session', tokenHash])
        return { customer_id: 7 }
      },
      async updateCustomerProfile(customerId, profile) {
        calls.push(['update', customerId, profile])
        return updatedProfile
      }
    }
  })
  const res = response()

  await controller.updateProfile({
    headers: { authorization: 'Bearer customer-token' },
    body: { name: ' 新名字 ', gender: 'female', idCard: '', appleId: '13800000000', address: '', wechat: ' sample_wx ', qq: '0012345', province: '36', customer_id: 9, phone: '13900000000' }
  }, res)

  assert.deepEqual(calls, [
    ['session', hashCustomerToken('customer-token')],
    ['update', 7, { name: '新名字', gender: 'female', id_card: null, apple_id: '13800000000', address: null, wechat: 'sample_wx', qq: '0012345', province: '36' }]
  ])
  assert.equal(res.body.success, true)
  assert.equal(res.body.message, '更新资料成功')
  assert.deepEqual(res.body.data, updatedProfile)
})

test('profile update rejects invalid and empty updates without writing', async () => {
  const controller = new ShopPublicAuthController({
    service: {
      async getCustomerSession() { return { customer_id: 7 } },
      async updateCustomerProfile() { assert.fail('invalid profile data must not be written') }
    }
  })
  const cases = [
    [{}, '没有要更新的字段'],
    [{ name: 'A' }, '姓名长度应为2至50个字符'],
    [{ gender: 'other' }, '性别参数不正确'],
    [{ idCard: 'invalid' }, '身份证号格式不正确'],
    [{ appleId: 'not-an-apple-id' }, 'Apple ID格式不正确'],
    [{ address: 'x'.repeat(201) }, '详细地址不能超过200个字符'],
    [{ wechat: {} }, '微信号必须是50字以内的单行文本'],
    [{ qq: 'x'.repeat(16) }, 'QQ号必须是15字以内的单行文本'],
    [{ province: ['36'] }, '地区必须是100字以内的单行文本'],
    [{ phone: '13900000000' }, '没有要更新的字段']
  ]

  for (const [body, message] of cases) {
    const res = response()
    await controller.updateProfile({ headers: { authorization: 'Bearer customer-token' }, body }, res)
    assert.equal(res.statusCode, 400)
    assert.equal(res.body.message, message)
  }
})

test('profile update validates regions under the customer row lock and commits only approved columns', async () => {
  const statements = []
  const oldProfile = { id: 7, address: '旧地址', province: '36' }
  const newProfile = { id: 7, name: '新名字', province: '44', address: '地址', legacy_address: '旧地址' }
  const connection = {
    async beginTransaction() { statements.push('begin') },
    async commit() { statements.push('commit') },
    async rollback() { statements.push('rollback') },
    release() { statements.push('release') },
    async query(sql, params) {
      if (sql.endsWith('FOR UPDATE')) {
        assert.deepEqual(params, [7])
        statements.push('lock')
        return [[oldProfile]]
      }
      if (sql.startsWith('UPDATE')) {
        assert.equal(sql, 'UPDATE customers SET name = ?, province = ?, address = ?, legacy_address = ? WHERE id = ?')
        assert.deepEqual(params, ['新名字', '44', '地址', '旧地址', 7])
        statements.push('update')
        return [{ affectedRows: 1 }]
      }
      statements.push('read')
      return [[newProfile]]
    }
  }
  const addresses = {
    capabilities: async () => ({ ready: true }),
    async prepare(location, previous, options) {
      assert.deepEqual(location, { province: '44' })
      assert.deepEqual(previous, oldProfile)
      assert.deepEqual(options, { structured: true, ready: true })
      statements.push('validate')
      return { province: '44', legacy_address: '旧地址' }
    }
  }
  const service = new ShopPublicService({
    customerAddresses: addresses,
    database: { getDatabase: () => ({ getConnection: async () => connection }) }
  })

  const payload = { name: '新名字', address: '地址', province: '44', phone: '13900000000', points: 500 }
  const result = await service.updateCustomerProfile(7, payload)

  assert.deepEqual(result, { id: 7, name: '新名字', province: '44', address: '地址', address_levels_ready: true })
  assert.deepEqual(statements, ['begin', 'lock', 'validate', 'update', 'read', 'commit', 'release'])

  statements.length = 0
  addresses.prepare = async () => { throw new Error('父级不匹配') }
  await assert.rejects(service.updateCustomerProfile(7, payload), /父级不匹配/)
  assert.deepEqual(statements, ['begin', 'lock', 'rollback', 'release'])
})

test('shop region options require a customer session before delegating to the existing region controller', async () => {
  const calls = []
  const controller = new ShopPublicAuthController({
    service: { async getCustomerSession() { return { customer_id: 7 } } },
    regionController: { async children(req, res) { calls.push(req.query); res.status(200).json({ success: true }) } }
  })
  const anonymous = response()
  const authenticated = response()

  await controller.getProfileRegions({ headers: {}, query: {} }, anonymous)
  await controller.getProfileRegions({ headers: { authorization: 'Bearer customer-token' }, query: { parent: '36' } }, authenticated)

  assert.equal(anonymous.statusCode, 401)
  assert.equal(authenticated.statusCode, 200)
  assert.deepEqual(calls, [{ parent: '36' }])
})
