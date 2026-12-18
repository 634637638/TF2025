'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const Module = require('node:module')
const { DatabaseSync } = require('node:sqlite')
const bcrypt = require('bcryptjs')
const RealShopPublicService = require('../src/services/shop-public.service')

const backendRoot = path.resolve(__dirname, '..')

function loadShopPublicRouter(database, shopService) {
  const routes = []
  const router = Object.fromEntries(['get', 'post', 'put', 'delete'].map(method => [
    method,
    (routePath, ...handlers) => routes.push({ method: method.toUpperCase(), path: routePath, handlers })
  ]))
  const responseApi = Object.fromEntries([
    ['success', 200], ['created', 201], ['badRequest', 400], ['unauthorized', 401],
    ['notFound', 404], ['error', 500], ['serverError', 500]
  ].map(([method, defaultStatus]) => [method, (...args) => {
    const res = args[0]
    const status = method === 'error' && typeof args[2] === 'number' ? args[2] : defaultStatus
    res.statusCode = status
    res.body = { method, args: args.slice(1) }
    return res
  }]))

  class MockShopPublicService {
    constructor() {
      this.delegate = shopService || new RealShopPublicService({
        database,
        generateMemberNumberFn: async () => 'TF000001'
      })
    }

    registerCustomer(...args) {
      return this.delegate.registerCustomer(...args)
    }

    loginCustomer(...args) {
      return this.delegate.loginCustomer(...args)
    }

    cancelCustomerOrder(...args) {
      return this.delegate.cancelCustomerOrder(...args)
    }

    createOrder(...args) {
      return this.delegate.createOrder(...args)
    }
  }
  class MockSystemSettingsService {}
  const pass = (_req, _res, next) => next?.()
  const originalLoad = Module._load
  Module._load = function mockedLoad(request, parent, isMain) {
    if (request === 'express') return { Router: () => router }
    if (request === '../utils/response') return responseApi
    if (request === '../services/shop-public.service') return MockShopPublicService
    if (request === '../config/database') return database
    if (request === '../utils/member-number') return { generateMemberNumber: async () => 'TF000001' }
    if (request === '../middleware/unified-auth') return { unifiedAuth: pass, requirePermission: () => pass }
    if (request === '../middleware/rate-limit') {
      return Object.fromEntries([
        'publicAuthRateLimit', 'publicOrderRateLimit', 'publicLookupRateLimit',
        'publicOrderPhoneLookupRateLimit', 'publicMarketingRateLimit'
      ].map(name => [name, pass]))
    }
    if (request === '../utils/order-access') {
      return { createOrderAccessToken: () => 'order-token', verifyOrderAccessToken: token => token === 'valid-order-token' }
    }
    if (request === '../utils/log') return { error: () => {}, warn: () => {}, info: () => {} }
    if (request === '../services/system-settings.service') return MockSystemSettingsService
    if (request === '../utils/security-enhanced') return { isValidIdCard: () => true }
    return originalLoad.call(this, request, parent, isMain)
  }

  const routeFile = require.resolve('../src/routes/shop-public')
  delete require.cache[routeFile]
  try {
    require(routeFile)
  } finally {
    Module._load = originalLoad
    delete require.cache[routeFile]
  }
  return routes
}

function createTransactionalDatabase({ order, customers = [], failTokenInsert = false } = {}) {
  const state = {
    order: order ? { ...order } : null,
    customers: customers.map(customer => ({ ...customer })),
    tokens: [],
    nextCustomerId: 1
  }
  let queue = Promise.resolve()

  const getConnection = () => {
    let unlock
    let transaction = null
    let released = false
    return {
      async beginTransaction() {
        const previous = queue
        queue = new Promise(resolve => { unlock = resolve })
        await previous
        transaction = { customers: [], tokens: [], order: state.order && { ...state.order } }
      },
      async query(sql, params = []) {
        if (/SELECT id, name, phone, password FROM customers WHERE phone = \?/.test(sql)) {
          return [state.customers.filter(customer => customer.phone === params[0]).map(customer => ({ ...customer })), []]
        }
        if (/SELECT id, order_number, customer_phone, status, expires_at FROM H5_orders/.test(sql)) {
          return [transaction?.order?.id === Number(params[0]) ? [{ ...transaction.order }] : [], []]
        }
        if (/UPDATE H5_orders/.test(sql)) {
          if (transaction?.order && transaction.order.id === Number(params[1]) && transaction.order.status === 'pending') {
            transaction.order.status = 'cancelled'
            return [{ affectedRows: 1 }, []]
          }
          return [{ affectedRows: 0 }, []]
        }
        if (/SELECT id FROM customers WHERE phone = \? FOR UPDATE/.test(sql)) {
          const customers = [...state.customers, ...(transaction?.customers || [])]
          return [customers.filter(customer => customer.phone === params[0]).map(({ id }) => ({ id })), []]
        }
        if (/INSERT INTO customers/.test(sql)) {
          const customer = { id: state.nextCustomerId++, name: params[0], phone: params[1], password: params[2], member_number: params[3] }
          transaction.customers.push(customer)
          return [{ insertId: customer.id, affectedRows: 1 }, []]
        }
        if (/INSERT INTO customer_tokens/.test(sql)) {
          if (failTokenInsert) throw new Error('token insert failed')
          transaction.tokens.push({ customer_id: params[0], token: params[1], expires_at: params[2] })
          return [{ affectedRows: 1 }, []]
        }
        if (/DELETE FROM customer_tokens WHERE customer_id = \? OR expires_at <= NOW\(\)/.test(sql)) {
          return [{ affectedRows: 0 }, []]
        }
        if (/SELECT id, name, phone, avatar, member_number FROM customers WHERE id = \?/.test(sql)) {
          const customer = [...state.customers, ...(transaction?.customers || [])].find(item => item.id === Number(params[0]))
          return [customer ? [{ id: customer.id, name: customer.name, phone: customer.phone, avatar: null, member_number: customer.member_number }] : [], []]
        }
        throw new Error(`未覆盖的 SQL: ${sql}`)
      },
      async commit() {
        if (transaction) {
          if (state.order && transaction.order) state.order.status = transaction.order.status
          state.customers.push(...transaction.customers)
          state.tokens.push(...transaction.tokens)
          transaction = null
        }
        unlock?.()
        unlock = null
      },
      async rollback() {
        transaction = null
        unlock?.()
        unlock = null
      },
      release() {
        if (!released) {
          released = true
          unlock?.()
          unlock = null
        }
      }
    }
  }

  return {
    state,
    database: { getDatabase: () => ({ getConnection, query: (...args) => getConnection().query(...args) }) }
  }
}

async function invoke(routes, method, routePath, req) {
  const route = routes.find(item => item.method === method && item.path === routePath)
  assert.ok(route, `未找到路由 ${method} ${routePath}`)
  const res = { statusCode: 0, body: null }
  await route.handlers.at(-1)(req, res)
  return res
}

function createCheckoutDatabase(t, { beforeCommit } = {}) {
  const sqlite = new DatabaseSync(':memory:')
  t.after(() => sqlite.close())
  let now = '2026-12-03 12:00:00'
  sqlite.function('NOW', () => now)
  sqlite.function('JSON_UNQUOTE', value => value)
  sqlite.exec(`
    CREATE TABLE phones (id INTEGER PRIMARY KEY, status, is_preordered, brand_id, model_id, color_id, memory_id, is_new);
    CREATE TABLE H5_product (phone_id, is_published, sale_price);
    CREATE TABLE H5_images (id INTEGER PRIMARY KEY, phone_id, image_url, is_primary, image_type DEFAULT 'other');
    CREATE TABLE H5_newimages (id INTEGER PRIMARY KEY, template_id, image_url, is_primary, sort_order, image_type);
    CREATE TABLE H5_newtemplates (id INTEGER PRIMARY KEY, brand_id, model_id, color_id);
    CREATE TABLE brands (id, name);
    CREATE TABLE models (id, name);
    CREATE TABLE colors (id, name);
    CREATE TABLE memories (id, size);
    CREATE TABLE price_list (brand_id, model_id, color_id, memory_id, wholesale_price);
    CREATE TABLE H5_orders (id INTEGER PRIMARY KEY, order_number UNIQUE, customer_name, customer_phone,
      customer_address, total_amount, payment_method, remarks, status, expires_at, updated_at, cancelled_at, cancel_reason, created_at);
    CREATE TABLE H5_order_items (id INTEGER PRIMARY KEY, order_id, phone_id, phone_info, sale_price, quantity, subtotal, created_at);
    CREATE TABLE H5_cart (cart_id, phone_id);
    CREATE TABLE invoice_sequences (sequence_date, type_suffix, current_sequence, PRIMARY KEY (sequence_date, type_suffix));
    INSERT INTO phones VALUES (7, 'in_stock', 0, 1, 1, 1, 1, 0), (8, 'in_stock', 0, 1, 1, 1, 1, 0);
    INSERT INTO H5_product VALUES (7, 1, 1200), (8, 1, 1000);
  `)
  let queue = Promise.resolve()
  let waiting = 0

  const query = async (sql, params = []) => {
    const statement = sqlite.prepare(sql
      .replace(/\s+FOR UPDATE$/, '')
      .replace('INSERT IGNORE', 'INSERT OR IGNORE')
      .replace('AS UNSIGNED', 'AS INTEGER')
      .replace('DATE_ADD(NOW(), INTERVAL 24 HOUR)', "datetime(NOW(), '+1 day')")
      .replace(/"(pending|paid|cancelled)"/g, "'$1'"))
    if (/^SELECT/i.test(sql.trim())) return [statement.all(...params.flat().map(value => value ?? null))]
    const result = statement.run(...params)
    return [{ affectedRows: result.changes, insertId: result.lastInsertRowid }]
  }
  const getConnection = () => {
    let releaseTransaction
    return {
      async beginTransaction() {},
      async execute(sql, params) {
        if (sql.includes('CREATE TABLE IF NOT EXISTS invoice_sequences')) return [{}]
        return query(sql, params)
      },
      async query(sql, params) {
        // 本地 SQL 替身在锁定读处排队，并在提交时释放。
        if (sql.endsWith(' FOR UPDATE') && !releaseTransaction) {
          const previous = queue
          queue = new Promise(resolve => { releaseTransaction = resolve })
          waiting += 1
          await previous
          waiting -= 1
          sqlite.exec('BEGIN')
        }
        assert.ok(releaseTransaction, '先锁定记录，再读取或写入订单数据')
        return query(sql, params)
      },
      async commit() {
        await beforeCommit?.()
        sqlite.exec('COMMIT')
        releaseTransaction()
        releaseTransaction = null
      },
      async rollback() {
        if (!releaseTransaction) return
        sqlite.exec('ROLLBACK')
        releaseTransaction()
        releaseTransaction = null
      },
      release() { assert.equal(Boolean(releaseTransaction), false) }
    }
  }
  const database = { getDatabase: () => ({ getConnection, query }) }
  const service = new RealShopPublicService({ database, now: () => new Date(now.replace(' ', 'T')) })
  service.getPublicConfig = async () => ({})
  const routes = loadShopPublicRouter(database, service)
  const place = (phoneIds, buyer = 'A') => invoke(routes, 'POST', '/orders/create', {
    body: {
      customerName: buyer === 'A' ? '测试买家甲' : '测试买家乙',
      customerPhone: buyer === 'A' ? '13800000000' : '13900000000',
      customerAddress: '',
      cartId: `cart_${buyer.toLowerCase().repeat(32)}`,
      items: phoneIds.map(phoneId => ({ phoneId, quantity: 1 }))
    }
  })
  return { sqlite, service, routes, place, setNow: value => { now = value }, waiting: () => waiting }
}

test('二手机卖给其他买家后原订单仍显示原主图，删除设备后列表与详情显示已下架', async t => {
  const previousKey = process.env.ORDER_ACCESS_SIGNING_KEY
  process.env.ORDER_ACCESS_SIGNING_KEY = require('node:crypto').randomBytes(32).toString('hex')
  t.after(() => {
    if (previousKey === undefined) delete process.env.ORDER_ACCESS_SIGNING_KEY
    else process.env.ORDER_ACCESS_SIGNING_KEY = previousKey
  })
  const { sqlite, service, place } = createCheckoutDatabase(t)
  sqlite.exec("INSERT INTO H5_images VALUES (1, 7, '/uploads/phones/test.jpg', 1, 'other')")
  assert.equal((await place([7])).statusCode, 201)
  const order = sqlite.prepare('SELECT order_number, customer_phone FROM H5_orders').get()
  const read = () => service.getOrderByNumber(order.order_number)
  assert.equal((await read()).items[0].phone_info.image_url, '/uploads/phones/test.jpg')
  sqlite.exec(`UPDATE H5_orders SET status='cancelled';
    UPDATE H5_images SET is_primary=0;
    INSERT INTO H5_images VALUES (2, 7, '/uploads/phones/later.jpg', 1, 'other')`)
  assert.equal((await place([7], 'B')).statusCode, 201)
  sqlite.exec("UPDATE phones SET status='sold' WHERE id=7")
  assert.equal((await read()).items[0].image_url, '/uploads/phones/test.jpg')
  sqlite.exec('DELETE FROM H5_images WHERE id=1')
  assert.equal((await read()).items[0].image_url, '/uploads/phones/later.jpg')
  sqlite.exec("UPDATE H5_images SET image_type='video'")
  assert.equal((await read()).items[0].thumbnail_status, 'missing')
  sqlite.exec('DELETE FROM H5_images; DELETE FROM phones')
  const item = (await read()).items[0]
  assert.equal(item.image_url, null)
  assert.equal(item.thumbnail_status, 'removed')
  assert.equal(item.phone_info.image_url, undefined)
  const list = await service.getOrdersByPhone(order.customer_phone, { page: 1, page_size: 10 })
  assert.deepEqual(list.data[0].items[0], item)
  sqlite.exec("UPDATE H5_order_items SET phone_info = '{}'; INSERT INTO H5_images VALUES (3, 7, '/uploads/phones/legacy.jpg', 1, 'other')")
  assert.equal((await read()).items[0].thumbnail_status, 'removed')
})

test('新机无库存记录后按下单规格找模板，不取不同颜色或视频', async t => {
  const { sqlite, service, place } = createCheckoutDatabase(t)
  sqlite.exec(`UPDATE phones SET is_new=1 WHERE id=7;
    INSERT INTO H5_newtemplates VALUES (1,1,1,1), (2,1,1,2);
    INSERT INTO H5_newimages VALUES (1,1,'/main.jpg',1,1,'main'), (2,2,'/other.jpg',1,1,'main'),
      (3,1,'/video.mp4',1,0,'video')`)
  service.applyH5TemplatePricing = async ([product]) => { product.min_price = 1200 }
  assert.equal((await place([7])).statusCode, 201)
  const { order_number } = sqlite.prepare('SELECT order_number FROM H5_orders').get()
  const read = async () => (await service.getOrderByNumber(order_number)).items[0]
  assert.equal((await read()).image_url, '/main.jpg')
  sqlite.exec("DELETE FROM phones; UPDATE H5_newimages SET image_url='/replacement.jpg' WHERE id=1")
  assert.equal((await read()).image_url, '/replacement.jpg')
  sqlite.exec('DELETE FROM H5_newimages WHERE id=1')
  assert.equal((await read()).thumbnail_status, 'missing')
})

test('两位买家结算同一台设备只创建一张订单，后提交方保留购物车', async t => {
  const commitStarted = Promise.withResolvers()
  const allowCommit = Promise.withResolvers()
  const fixture = createCheckoutDatabase(t, { beforeCommit: async () => {
    commitStarted.resolve()
    await allowCommit.promise
  } })
  fixture.sqlite.exec(`
    INSERT INTO H5_cart VALUES ('cart_${'a'.repeat(32)}', 7), ('cart_${'b'.repeat(32)}', 7), ('cart_${'b'.repeat(32)}', 8);
  `)

  const first = fixture.place([7])
  await Promise.race([commitStarted.promise, first.then(() => assert.fail('首单必须进入提交阶段'))])
  const second = fixture.place([8, 7], 'B')
  try {
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(fixture.waiting(), 1)
  } finally {
    allowCommit.resolve()
  }
  const [success, conflict] = await Promise.all([first, second])
  assert.equal(success.statusCode, 201)
  assert.equal(conflict.statusCode, 409)
  assert.equal(conflict.body.args[2], 'SHOP_ORDER_ITEM_UNAVAILABLE')
  assert.equal(fixture.sqlite.prepare('SELECT COUNT(*) AS total FROM H5_orders').get().total, 1)
  assert.deepEqual(fixture.sqlite.prepare('SELECT phone_id FROM H5_order_items').all().map(row => row.phone_id), [7])
  assert.deepEqual(fixture.sqlite.prepare('SELECT cart_id, phone_id FROM H5_cart ORDER BY phone_id').all()
    .map(row => [row.cart_id, row.phone_id]), [[`cart_${'b'.repeat(32)}`, 7], [`cart_${'b'.repeat(32)}`, 8]])
  assert.equal((await fixture.place([8], 'B')).statusCode, 201)
})

test('不同设备取得独立订单，编号接续历史最高序号', async t => {
  const fixture = createCheckoutDatabase(t)
  fixture.sqlite.exec("INSERT INTO H5_orders (order_number, status) VALUES ('H5202612030021', 'cancelled')")
  const results = await Promise.all([fixture.place([7]), fixture.place([8], 'B')])
  assert.deepEqual(results.map(result => result.statusCode), [201, 201])
  assert.deepEqual(fixture.sqlite.prepare('SELECT order_number FROM H5_orders ORDER BY order_number').all()
    .map(row => row.order_number), ['H5202612030021', 'H5202612030022', 'H5202612030023'])
})

test('待支付在期限内占用，取消后释放且管理员不能重新激活已取消订单', async t => {
  const fixture = createCheckoutDatabase(t)
  assert.equal((await fixture.place([7])).statusCode, 201)
  assert.equal((await fixture.place([7], 'B')).statusCode, 409)
  const cancelled = await invoke(fixture.routes, 'PUT', '/orders/:id/cancel', {
    params: { id: '1' },
    body: { access_token: 'valid-order-token' }
  })
  assert.equal(cancelled.statusCode, 200)
  assert.equal((await fixture.place([7], 'B')).statusCode, 201)
  await assert.rejects(fixture.service.updateOrderStatus(1, 'paid'), { code: 'SHOP_ORDER_STATE_CONFLICT' })
})

test('待审核订单在原付款期限后仍占用，超时未付款订单可重新下单', async t => {
  const fixture = createCheckoutDatabase(t)
  assert.equal((await fixture.place([7])).statusCode, 201)
  assert.equal((await fixture.place([8])).statusCode, 201)
  const [paid, unpaid] = fixture.sqlite.prepare('SELECT order_number FROM H5_orders ORDER BY id').all()
  assert.equal((await fixture.service.confirmUserPayment(paid.order_number)).status, 'paid')

  fixture.setNow('2026-12-04 12:00:00')
  assert.equal((await fixture.place([7], 'B')).statusCode, 409)
  assert.equal((await fixture.place([8], 'B')).statusCode, 201)
  await assert.rejects(fixture.service.confirmUserPayment(unpaid.order_number), { code: 'SHOP_ORDER_STATE_CONFLICT' })
})

test('并发取消同一待支付订单只允许一次状态转换', async () => {
  const fixture = createTransactionalDatabase({
    order: { id: 7, order_number: 'H5-7', customer_phone: '13800000000', status: 'pending', expires_at: null }
  })
  const routes = loadShopPublicRouter(fixture.database)
  const request = () => invoke(routes, 'PUT', '/orders/:id/cancel', {
    params: { id: '7' },
    body: { access_token: 'valid-order-token' }
  })

  const results = await Promise.all([request(), request()])
  assert.deepEqual(results.map(result => result.statusCode).sort(), [200, 400])
  assert.equal(fixture.state.order.status, 'cancelled')
})

test('注册写入 Token 失败时回滚客户记录并释放事务', async () => {
  const fixture = createTransactionalDatabase({ failTokenInsert: true })
  const routes = loadShopPublicRouter(fixture.database)
  const result = await invoke(routes, 'POST', '/auth/register', {
    body: { name: '测试客户', phone: '13800000000', password: 'test-password' }
  })

  assert.equal(result.statusCode, 500)
  assert.deepEqual(fixture.state.customers, [])
  assert.deepEqual(fixture.state.tokens, [])
})

test('客户注册由 controller 委托 service 并在事务提交后返回用户与 Token', async () => {
  const fixture = createTransactionalDatabase()
  const routes = loadShopPublicRouter(fixture.database)
  const result = await invoke(routes, 'POST', '/auth/register', {
    body: { name: '测试客户', phone: '13800000000', password: 'test-password' }
  })

  assert.equal(result.statusCode, 200)
  assert.equal(result.body.method, 'success')
  assert.equal(result.body.args[1], '注册成功')
  assert.equal(result.body.args[0].user.phone, '13800000000')
  assert.equal(result.body.args[0].user.member_number, 'TF000001')
  assert.equal(typeof result.body.args[0].token, 'string')
  assert.equal(fixture.state.customers.length, 1)
  assert.equal(fixture.state.tokens.length, 1)
})

test('客户登录委托 controller/service，成功时轮换 Token 并返回用户资料', async () => {
  const passwordHash = await bcrypt.hash('test-password', 4)
  const fixture = createTransactionalDatabase({ customers: [
    { id: 9, name: '登录客户', phone: '13800000000', password: passwordHash, avatar: null, member_number: 'TF000009' }
  ] })
  const routes = loadShopPublicRouter(fixture.database)
  const result = await invoke(routes, 'POST', '/auth/login', {
    body: { phone: ' 13800000000 ', password: 'test-password' }
  })

  assert.equal(result.statusCode, 200)
  assert.equal(result.body.args[1], '登录成功')
  assert.equal(result.body.args[0].user.phone, '13800000000')
  assert.equal(typeof result.body.args[0].token, 'string')
  assert.equal(fixture.state.tokens.length, 1)
})

test('客户登录保留不存在用户、未设密码和密码错误的响应状态', async () => {
  const passwordHash = await bcrypt.hash('test-password', 4)
  const fixture = createTransactionalDatabase({ customers: [
    { id: 9, name: '登录客户', phone: '13800000000', password: passwordHash },
    { id: 10, name: '无密码客户', phone: '13900000000', password: null }
  ] })
  const routes = loadShopPublicRouter(fixture.database)
  const missing = await invoke(routes, 'POST', '/auth/login', { body: { phone: '13700000000', password: 'test-password' } })
  const unset = await invoke(routes, 'POST', '/auth/login', { body: { phone: '13900000000', password: 'test-password' } })
  const invalid = await invoke(routes, 'POST', '/auth/login', { body: { phone: '13800000000', password: 'wrong-password' } })

  assert.equal(missing.statusCode, 404)
  assert.equal(unset.statusCode, 403)
  assert.equal(invalid.statusCode, 401)
  assert.equal(fixture.state.tokens.length, 0)
})

test('客户登录写入 Token 失败时回滚并返回 500', async () => {
  const passwordHash = await bcrypt.hash('test-password', 4)
  const fixture = createTransactionalDatabase({
    customers: [{ id: 9, name: '登录客户', phone: '13800000000', password: passwordHash }],
    failTokenInsert: true
  })
  const routes = loadShopPublicRouter(fixture.database)
  const result = await invoke(routes, 'POST', '/auth/login', {
    body: { phone: '13800000000', password: 'test-password' }
  })

  assert.equal(result.statusCode, 500)
  assert.deepEqual(fixture.state.tokens, [])
})

test('价格支付确认与后台取消均锁定订单并带状态条件更新', () => {
  const source = fs.readFileSync(path.join(backendRoot, 'src/services/shop-public.service.js'), 'utf8')
  const payStart = source.indexOf('async confirmUserPayment(orderNumber)')
  const cancelStart = source.indexOf('async cancelH5Order(orderId, _adminId, reason)')
  const payHandler = source.slice(payStart, cancelStart)
  const cancelEnd = source.indexOf('async getH5OrderStatistics', cancelStart)
  const cancelHandler = source.slice(cancelStart, cancelEnd)

  assert.match(payHandler, /status = "pending" FOR UPDATE/)
  assert.match(payHandler, /WHERE id = \? AND status = "pending"/)
  assert.match(payHandler, /affectedRows !== 1/)
  assert.match(cancelHandler, /WHERE id = \? FOR UPDATE/)
  assert.match(cancelHandler, /WHERE id = \? AND status = \?'/)
  assert.match(cancelHandler, /affectedRows !== 1/)
})

test('客户手机号唯一约束迁移覆盖全体客户并可回滚到 H5 约束', () => {
  const source = fs.readFileSync(path.join(backendRoot, 'scripts/migrate-customer-phone-uniqueness.js'), 'utf8')

  assert.match(source, /GENERATED_COLUMN = 'normalized_phone'/)
  assert.match(source, /UNIQUE_INDEX = 'uk_customers_normalized_phone'/)
  assert.match(source, /GENERATED ALWAYS AS \(NULLIF\(TRIM\(phone\), ''\)\) STORED/)
  assert.match(source, /GROUP BY TRIM\(phone\)[\s\S]*HAVING COUNT\(\*\) > 1/)
  assert.match(source, /process\.argv\.includes\('--apply'\)/)
  assert.match(source, /process\.argv\.includes\('--rollback'\)/)
  assert.match(source, /DROP INDEX \$\{UNIQUE_INDEX\}/)
  assert.match(source, /DROP COLUMN \$\{GENERATED_COLUMN\}/)
  assert.match(source, /LEGACY_UNIQUE_INDEX/)
  assert.match(source, /LEGACY_GENERATED_COLUMN/)
})

test('H5 登录后的订单和销售历史使用最大 50 条的统一分页契约', () => {
  const route = fs.readFileSync(path.join(backendRoot, 'src/routes/shop-public.js'), 'utf8')
  const controller = fs.readFileSync(path.join(backendRoot, 'src/controllers/shop-public-auth.controller.js'), 'utf8')
  const service = fs.readFileSync(path.join(backendRoot, 'src/services/shop-public.service.js'), 'utf8')
  const authApi = fs.readFileSync(path.join(backendRoot, '../frontend/src/api/auth.ts'), 'utf8')
  const orderQuery = fs.readFileSync(path.join(backendRoot, '../frontend/src/views/H5-mobile/page/OrderQuery.vue'), 'utf8')
  const myCenter = fs.readFileSync(path.join(backendRoot, '../frontend/src/views/H5-mobile/page/MyCenter.vue'), 'utf8')
  const ordersStart = route.indexOf("router.get('/auth/orders'")
  const salesStart = route.indexOf("router.get('/auth/sales'")
  const profileStart = route.indexOf("router.get('/auth/profile'")
  const ordersHandler = route.slice(ordersStart, salesStart)
  const salesHandler = route.slice(salesStart, profileStart)
  const orderServiceStart = service.indexOf('async getOrdersByPhone')
  const salesServiceStart = service.indexOf('async getSalesByCustomerId')
  const statusServiceStart = service.indexOf('async updateOrderStatus', salesServiceStart)
  const orderMethod = service.slice(orderServiceStart, salesServiceStart)
  const salesMethod = service.slice(salesServiceStart, statusServiceStart)

  assert.match(controller, /Math\.min\(50, Math\.max\(1,/)
  assert.match(ordersHandler, /shopPublicAuthController\.getOrders\.bind\(shopPublicAuthController\)/)
  assert.match(controller, /getOrders\(req, res\)[\s\S]*normalizeHistoryPagination\(req\.query\)[\s\S]*this\.sendPaginated\(res, result, '获取订单成功'\)/)
  assert.match(salesHandler, /shopPublicAuthController\.getSales\.bind\(shopPublicAuthController\)/)
  assert.match(controller, /getSales\(req, res\)[\s\S]*normalizeHistoryPagination\(req\.query\)[\s\S]*this\.sendPaginated\(res, result, '获取销售记录成功'\)/)
  assert.match(orderMethod, /LIMIT \? OFFSET \?/)
  assert.match(orderMethod, /customer_name = \?/)
  assert.match(salesMethod, /SELECT COUNT\(\*\) as total FROM sales WHERE customer_id = \?/)
  assert.match(salesMethod, /LIMIT \? OFFSET \?/)
  assert.doesNotMatch(ordersHandler, /SELECT \* FROM H5_orders/)
  assert.match(authApi, /extractPaginatedData/)
  assert.match(authApi, /getUserOrders\(params\?: \{ page\?: number; page_size\?: number \}\)/)
  assert.match(authApi, /getUserSales\(params\?: \{ page\?: number; page_size\?: number \}(?:, signal\?: AbortSignal)?\)/)
  assert.match(orderQuery, /getUserOrders\(\{ page: current_page\.value, page_size \}\)/)
  assert.match(myCenter, /loadMorePurchaseRecords/)
  assert.match(myCenter, /purchaseRecords\.value\.push\(\.\.\.result\.data\)/)
})

test('H5 订单历史复合索引迁移支持预览、执行和回滚', () => {
  const source = fs.readFileSync(path.join(backendRoot, 'scripts/migrate-h5-order-history-index.js'), 'utf8')

  assert.match(source, /INDEX_NAME = 'idx_h5_orders_phone_created'/)
  assert.match(source, /customer_phone, created_at DESC, id DESC/)
  assert.match(source, /process\.argv\.includes\('--apply'\)/)
  assert.match(source, /process\.argv\.includes\('--rollback'\)/)
  assert.match(source, /ALTER TABLE H5_orders DROP INDEX \$\{INDEX_NAME\}/)
  assert.match(source, /COLLATION/)
})

test('缓存和高负载限流使用模块级单例定时器及限流器', () => {
  const cache = fs.readFileSync(path.join(backendRoot, 'src/middleware/cache.js'), 'utf8')
  const rateLimit = fs.readFileSync(path.join(backendRoot, 'src/middleware/rate-limit.js'), 'utf8')
  const cacheFactoryStart = cache.indexOf('function cacheMiddleware')
  const cacheFactoryEnd = cache.indexOf('// 清除特定缓存', cacheFactoryStart)
  const cacheFactory = cache.slice(cacheFactoryStart, cacheFactoryEnd)
  const adaptiveStart = rateLimit.indexOf('const adaptiveRateLimit')
  const adaptiveEnd = rateLimit.indexOf('// 限流日志记录', adaptiveStart)
  const adaptiveHandler = rateLimit.slice(adaptiveStart, adaptiveEnd)

  assert.match(cache, /const cleanupTimer = setInterval\(cleanupExpiredCache, 60000\)/)
  assert.match(cache, /cleanupTimer\.unref\?\.\(\)/)
  assert.doesNotMatch(cacheFactory, /setInterval/)
  assert.match(rateLimit, /const storeCleanupTimer = setInterval\(store\.cleanup, 5 \* 60 \* 1000\)/)
  assert.match(rateLimit, /storeCleanupTimer\.unref\?\.\(\)/)
  assert.match(rateLimit, /const highLoadRateLimit = rateLimit\(\{/)
  assert.match(adaptiveHandler, /return highLoadRateLimit\(req, res, next\)/)
  assert.doesNotMatch(adaptiveHandler, /rateLimit\(\{/)
})
