const { withConnection } = require('../core/db/connection')
/**
 * H5商城公开服务 - 用户端（无需认证）
 * 功能：商品展示、购物车、下单
 */

const db = require('../config/database')
const bcrypt = require('bcryptjs')
const { createOrderAccessToken } = require('../utils/order-access')
const { createCustomerToken, hashCustomerToken } = require('../utils/customer-token')
const { generateDailyDocumentNumber, prepareInvoiceNumberTransaction } = require('../utils/invoice-number')
const { formatBeijingDate } = require('../utils/time')
const { generateMemberNumber } = require('../utils/member-number')
const ShopPublicOrderRepository = require('../repositories/shop-public-order.repository')
const CustomerRepository = require('../repositories/customer.repository')
const CustomerAddressService = require('./customer-address.service')
const { LEVELS: CUSTOMER_ADDRESS_LEVELS } = require('../config/customer-address')
const log = require('../utils/log')
const pricingService = require('./pricing.service')
const SystemSettingsService = require('./system-settings.service')
const { parseCartItemInput } = require('../utils/shop-cart')
const fs = require('node:fs/promises')
const path = require('node:path')
const { getUploadSubdir, getUploadPathFromUrl } = require('../utils/upload-paths')
const { validateUploadedFileSignature } = require('../utils/upload-file-validation')

const PUBLIC_SHOP_CONFIG_KEYS = [
  'shop_name', 'shop_logo', 'shop_subtitle', 'shop_phone', 'wechat_id',
  'shop_address', 'shop_hours', 'map_latitude', 'map_longitude',
  'map_provider', 'tencent_map_key', 'amap_map_key', 'baidu_map_key', 'wechat_qrcode', 'alipay_qrcode', 'other_qrcode',
  'bank_info', 'banner_enabled', 'cart_enabled', 'direct_buy_enabled',
  'payment_provider', 'payment_default_method', 'payment_qr_wechat_enabled', 'payment_qr_alipay_enabled',
  'payment_qr_other_enabled', 'payment_qr_other_name', 'payment_bank_enabled', 'payment_merchant_other_enabled',
  'wechat_pay_enabled', 'alipay_pay_enabled'
]

const H5_ORDER_FIELDS = [
  'id', 'order_number', 'customer_name', 'customer_phone', 'customer_address',
  'total_amount', 'status', 'payment_method', 'remarks', 'created_at',
  'updated_at', 'cancelled_at', 'cancel_reason', 'expires_at'
]
const H5_ORDER_ITEM_FIELDS = [
  'id', 'order_id', 'phone_id', 'phone_info', 'sale_price', 'quantity',
  'subtotal', 'created_at'
]
const SHOP_AVAILABLE_PHONE_SQL = `p.status = 'in_stock' AND COALESCE(p.is_preordered, 0) = 0 AND NOT EXISTS (
  SELECT 1 FROM H5_order_items held_item
  JOIN H5_orders held_order ON held_order.id = held_item.order_id
  WHERE held_item.phone_id = p.id
    AND (held_order.status = 'paid' OR (held_order.status = 'pending' AND (held_order.expires_at IS NULL OR held_order.expires_at > NOW())))
)`

const unavailableOrderItem = () => Object.assign(new Error('部分商品已被其他订单占用或已下架，请重新选购'), {
  code: 'SHOP_ORDER_ITEM_UNAVAILABLE',
  statusCode: 409
})
const orderStateConflict = (message = '订单状态已变化，请刷新后重试') => Object.assign(new Error(message), {
  code: 'SHOP_ORDER_STATE_CONFLICT',
  statusCode: 409
})
const selectFields = (fields, alias = '') => fields
  .map(field => `${alias ? `${alias}.` : ''}${field}`)
  .join(', ')
const buildPaginationResult = (data, page, page_size, total) => {
  const normalizedPage = Number.parseInt(String(page), 10)
  const normalizedPageSize = Number.parseInt(String(page_size), 10)
  const normalizedTotal = Number.parseInt(String(total), 10)
  const total_pages = Math.ceil(normalizedTotal / normalizedPageSize)

  return {
    data,
    page: normalizedPage,
    page_size: normalizedPageSize,
    total: normalizedTotal,
    total_pages,
    has_next: normalizedPage < total_pages,
    has_prev: normalizedPage > 1
  }
}

class ShopPublicService {
  constructor({
    database = db,
    orderRepository = new ShopPublicOrderRepository(),
    customerRepository = new CustomerRepository(),
    customerAddresses = new CustomerAddressService({ repository: customerRepository }),
    systemSettingsService = SystemSettingsService,
    generateMemberNumberFn = generateMemberNumber,
    fetcher = (...args) => fetch(...args),
    logger = log,
    now = () => new Date()
  } = {}) {
    this.database = database
    this.orderRepository = orderRepository
    this.customerRepository = customerRepository
    this.customerAddresses = customerAddresses
    this.systemSettingsService = systemSettingsService
    this.generateMemberNumber = generateMemberNumberFn
    this.fetcher = fetcher
    this.logger = logger
    this.now = now
  }

  createEmptyMarketingLexicon() {
    return {
      modeLexicon: {},
      subsidyEnabled: false,
      colorEnabled: false,
      weatherEnabled: false,
      solarTermEnabled: false,
      typeLexicon: {},
      contextLexicon: { holiday: [], solarTerm: [], weather: [], timeSegment: {}, color: {}, subsidy: {} },
      eventLexicon: { solarTerms: {}, traditionalHolidays: {}, historicalDays: {} },
      updatedAt: this.now().toISOString(),
      source: 'empty'
    }
  }

  normalizeMarketingLines(value, limit) {
    return Array.isArray(value) ? value.map(item => String(item).trim()).filter(Boolean).slice(0, limit) : []
  }

  normalizeMarketingContextCategory(value) {
    if (Array.isArray(value)) return { all: this.normalizeMarketingLines(value, 100) }
    if (!value || typeof value !== 'object') return {}
    return Object.fromEntries(Object.entries(value).map(([key, values]) => [
      key,
      this.normalizeMarketingLines(values, 100)
    ]))
  }

  async getMarketingLexicon() {
    const fallback = this.createEmptyMarketingLexicon()
    try {
      const databaseSetting = await this.systemSettingsService.getSettingByKey('marketing_lexicon')
      const databaseLexicon = databaseSetting?.value
      if (databaseLexicon && typeof databaseLexicon === 'object') {
        const typeLexicon = databaseLexicon.typeLexicon && typeof databaseLexicon.typeLexicon === 'object'
          ? Object.fromEntries(Object.entries(databaseLexicon.typeLexicon).map(([key, value]) => [
            key,
            { lines: this.normalizeMarketingLines(value?.lines, 200) }
          ]))
          : undefined
        const contextLexicon = databaseLexicon.contextLexicon && typeof databaseLexicon.contextLexicon === 'object'
          ? {
            holiday: this.normalizeMarketingContextCategory(databaseLexicon.contextLexicon.holiday),
            solarTerm: this.normalizeMarketingContextCategory(databaseLexicon.contextLexicon.solarTerm),
            weather: this.normalizeMarketingContextCategory(databaseLexicon.contextLexicon.weather),
            timeSegment: databaseLexicon.contextLexicon.timeSegment && typeof databaseLexicon.contextLexicon.timeSegment === 'object'
              ? Object.fromEntries(Object.entries(databaseLexicon.contextLexicon.timeSegment).map(([key, values]) => [
                key,
                this.normalizeMarketingLines(values, 100)
              ]))
              : {},
            color: this.normalizeMarketingContextCategory(databaseLexicon.contextLexicon.color),
            subsidy: this.normalizeMarketingContextCategory(databaseLexicon.contextLexicon.subsidy)
          }
          : undefined
        const eventLexicon = databaseLexicon.eventLexicon && typeof databaseLexicon.eventLexicon === 'object'
          ? Object.fromEntries(['solarTerms', 'traditionalHolidays', 'historicalDays'].map(category => [
            category,
            databaseLexicon.eventLexicon[category] && typeof databaseLexicon.eventLexicon[category] === 'object'
              ? Object.fromEntries(Object.entries(databaseLexicon.eventLexicon[category]).map(([key, values]) => [
                key,
                this.normalizeMarketingLines(values, 100)
              ]))
              : {}
          ]))
          : undefined

        return {
          data: {
            subsidyEnabled: databaseLexicon.subsidyEnabled === true,
            colorEnabled: databaseLexicon.colorEnabled === true,
            weatherEnabled: databaseLexicon.weatherEnabled === true,
            solarTermEnabled: databaseLexicon.solarTermEnabled === true,
            modeLexicon: databaseLexicon.modeLexicon && typeof databaseLexicon.modeLexicon === 'object'
              ? Object.fromEntries(Object.entries(databaseLexicon.modeLexicon).map(([mode, value]) => [
                mode,
                {
                  lines: this.normalizeMarketingLines(value?.lines, 200),
                  nightLines: this.normalizeMarketingLines(value?.nightLines, 100),
                  salesTalks: this.normalizeMarketingLines(value?.salesTalks, 200)
                }
              ]))
              : {},
            ...(typeLexicon ? { typeLexicon } : {}),
            ...(contextLexicon ? { contextLexicon } : {}),
            ...(eventLexicon ? { eventLexicon } : {}),
            updatedAt: databaseLexicon.updatedAt || this.now().toISOString(),
            source: 'database'
          },
          message: '获取营销词库成功'
        }
      }

      return { data: fallback, message: '营销词库为空，请先在后台配置' }
    } catch (error) {
      this.logger.warn('营销词库读取失败，返回空词库:', error.message)
      return { data: fallback, message: '获取营销词库成功' }
    }
  }

  async generateMarketingCopy(input = {}) {
    const fallback = { suggestions: [], source: 'local-fallback' }
    try {
      const setting = await this.systemSettingsService.getSettingByKey('marketing_generation_config')
      const config = setting?.value || {}
      const localProvider = ['ollama', 'localai'].includes(String(config.provider || '').toLowerCase())
      if (!config.enabled || !config.endpoint || (!localProvider && !config.apiKey)) {
        return { data: fallback, message: '在线生成未启用' }
      }

      const mode = String(input?.mode || 'opening')
      const count = Math.max(1, Math.min(8, Number(input?.count) || 4))
      const controller = new AbortController()
      const timeoutMs = Math.max(3000, Math.min(20000, Number(config.timeoutMs) || 10000))
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const systemPrompt = String(config.systemPrompt || [
          '你是手机门店朋友圈文案编辑。',
          '必须严格围绕当前模式和文案类型写作。',
          '文案简洁、大气、自然，不堆地点、节气名称、标签或无关参数。',
          '不要把“可爱、高冷、抒情”等类型词生硬贴到商品上，要通过句式和语气体现。',
          '只返回 JSON 数组，每项包含 title、text、tone；不要 Markdown，不要解释。'
        ].join('\n'))
        const userPrompt = JSON.stringify({
          mode,
          condition: input?.condition,
          product: input?.product || {},
          context: input?.context || {},
          types: input?.types || [],
          count
        }, null, 2)
        const response = await this.fetcher(String(config.endpoint), {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
            ...(config.headers && typeof config.headers === 'object' ? config.headers : {})
          },
          body: JSON.stringify({
            model: String(config.model || ''),
            temperature: Number(config.temperature) || 0.8,
            max_tokens: Number(config.maxTokens) || 1200,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt }
            ]
          })
        })

        if (!response.ok) throw new Error(`在线生成接口响应异常: ${response.status}`)

        const payload = await response.json()
        const content = payload?.choices?.[0]?.message?.content
          || payload?.choices?.[0]?.text
          || payload?.output_text
          || payload?.data?.content
          || ''
        let parsed = content
        if (typeof content === 'string') {
          const normalized = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim()
          try {
            parsed = JSON.parse(normalized)
          } catch {
            parsed = normalized.split(/\n+/).map(text => text.replace(/^\s*\d+[.、)]\s*/, '').trim()).filter(Boolean)
          }
        }

        const items = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.suggestions)
            ? parsed.suggestions
            : []
        const suggestions = items
          .map((item, index) => {
            if (typeof item === 'string') {
              return {
                id: `online-${index}`,
                title: '🌐在线灵感',
                tone: '在线生成',
                text: item.trim(),
                tags: ['在线生成']
              }
            }
            return {
              id: `online-${index}`,
              title: String(item?.title || '🌐在线灵感').trim(),
              tone: String(item?.tone || '在线生成').trim(),
              text: String(item?.text || item?.content || '').trim(),
              tags: Array.isArray(item?.tags) ? item.tags.map(tag => String(tag)) : ['在线生成']
            }
          })
          .filter(item => item.text)
          .slice(0, count)

        return {
          data: { suggestions, source: 'online' },
          message: '在线文案生成成功'
        }
      } finally {
        clearTimeout(timer)
      }
    } catch (error) {
      this.logger.warn('在线营销文案生成失败，回退本地生成:', error.message)
      return { data: fallback, message: '在线生成不可用，已使用本地文案' }
    }
  }

  async logoutCustomer(tokenHash) {
    await this.database.getDatabase().query(
      'DELETE FROM customer_tokens WHERE token_hash = ?',
      [tokenHash]
    )
  }

  async registerCustomer({ name, phone, password }) {
    return withConnection(this.database.getDatabase(), async connection => {
      let transactionStarted = false
      try {
        await connection.beginTransaction()
        transactionStarted = true

        const [existingUsers] = await connection.query(
          'SELECT id FROM customers WHERE phone = ? FOR UPDATE',
          [phone]
        )
        if (existingUsers.length > 0) {
          await connection.rollback()
          transactionStarted = false
          return { conflict: true }
        }

        const hashedPassword = await bcrypt.hash(password, 10)
        let memberNumber
        try {
          memberNumber = await this.generateMemberNumber({ connection })
        } catch (error) {
          this.logger.error('生成会员号失败:', error)
          memberNumber = `TF${String(Date.now() % 1000000).padStart(6, '0')}`
        }

        const [result] = await connection.query(
          `INSERT INTO customers (name, phone, password, member_number, source, status, created_at)
           VALUES (?, ?, ?, ?, 'H5用户', 1, NOW())`,
          [name, phone, hashedPassword, memberNumber]
        )
        const token = createCustomerToken()
        const tokenHash = hashCustomerToken(token)
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        await connection.query(
          `INSERT INTO customer_tokens (customer_id, token_hash, expires_at)
           VALUES (?, ?, ?)`,
          [result.insertId, tokenHash, expiresAt]
        )
        const [users] = await connection.query(
          'SELECT id, name, phone, avatar, member_number FROM customers WHERE id = ?',
          [result.insertId]
        )

        await connection.commit()
        transactionStarted = false
        return { conflict: false, token, user: users[0] }
      } catch (error) {
        if (transactionStarted) {
          try {
            await connection.rollback()
          } catch (rollbackError) {
            this.logger.error('注册事务回滚失败:', rollbackError)
          }
        }
        if (error.code === 'ER_DUP_ENTRY') return { conflict: true }
        throw error
      }

    })
  }

  async loginCustomer({ phone, password }) {
    const database = this.database.getDatabase()
    const [users] = await database.query(
      'SELECT id, name, phone, password FROM customers WHERE phone = ?',
      [phone]
    )
    if (!users.length) return { reason: 'not-found' }

    const user = users[0]
    if (!user.password) return { reason: 'password-unset' }
    if (!await bcrypt.compare(password, user.password)) return { reason: 'invalid-password' }

    return withConnection(database, async connection => {
      let transactionStarted = false
      try {
        const token = createCustomerToken()
        const tokenHash = hashCustomerToken(token)
        const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        await connection.beginTransaction()
        transactionStarted = true
        await connection.query(
          'DELETE FROM customer_tokens WHERE customer_id = ? OR expires_at <= NOW()',
          [user.id]
        )
        await connection.query(
          `INSERT INTO customer_tokens (customer_id, token_hash, expires_at)
           VALUES (?, ?, ?)`,
          [user.id, tokenHash, expiresAt]
        )
        const [userInfos] = await connection.query(
          'SELECT id, name, phone, avatar, member_number FROM customers WHERE id = ?',
          [user.id]
        )
        await connection.commit()
        transactionStarted = false
        return { token, user: userInfos[0] }
      } catch (error) {
        if (transactionStarted) {
          try {
            await connection.rollback()
          } catch (rollbackError) {
            this.logger.error('登录 Token 轮换事务回滚失败:', rollbackError)
          }
        }
        throw error
      }

    })
  }

  async getCustomerSession(tokenHash) {
    const [rows] = await this.database.getDatabase().query(
      `SELECT ct.customer_id, c.phone
       FROM customer_tokens ct
       INNER JOIN customers c ON c.id = ct.customer_id
       WHERE ct.token_hash = ? AND ct.expires_at > NOW()
       LIMIT 1`,
      [tokenHash]
    )
    return rows[0] || null
  }

  async getCustomerSummary(customerId) {
    const [rows] = await this.database.getDatabase().query(
      'SELECT id, name, phone, avatar, member_number FROM customers WHERE id = ?',
      [customerId]
    )
    return rows[0] || null
  }

  async getCustomerProfile(customerId) {
    const { ready } = await this.customerAddresses.capabilities()
    const row = await this.customerRepository.getShopProfile(this.database.getDatabase(), customerId, { includeLevels: ready })
    return this.formatCustomerProfile(row, ready)
  }

  formatCustomerProfile(row, ready) {
    if (!row) return null
    const { legacy_address: legacyAddress, ...profile } = row
    return { ...profile, address_levels_ready: ready }
  }

  async updateCustomerProfile(customerId, profile) {
    const { ready } = await this.customerAddresses.capabilities()
    const location = Object.fromEntries(CUSTOMER_ADDRESS_LEVELS.filter(field => Object.hasOwn(profile, field)).map(field => [field, profile[field]]))
    const fields = { ...profile }
    for (const field of CUSTOMER_ADDRESS_LEVELS) delete fields[field]

    return withConnection(this.database.getDatabase(), async connection => {
      await connection.beginTransaction()
      try {
        const options = { includeLevels: ready }
        const previous = await this.customerRepository.getShopProfile(connection, customerId, { ...options, lock: true })
        if (previous) {
          const address = await this.customerAddresses.prepare(location, previous, { structured: true, ready })
          await this.customerRepository.updateShopProfile(connection, customerId, { ...fields, ...address })
        }
        const row = previous && await this.customerRepository.getShopProfile(connection, customerId, options)
        await connection.commit()
        return this.formatCustomerProfile(row, ready)
      } catch (error) {
        await connection.rollback()
        throw error
      }
    })
  }

  /**
   * 批量加载商城模板及其采集基准价。
   * 商城只使用批发采集价作为基准，销售报价字段不得参与商城计算。
   */
  async getH5TemplatePriceMap(products, executor = db.getDatabase()) {
    const specs = [...new Set((Array.isArray(products) ? products : [])
      .filter(product => Number(product?.is_new) === 1)
      .filter(product => product?.brand_id && product?.model_id && product?.color_id)
      .map(product => `${product.brand_id}:${product.model_id}:${product.color_id}`))]

    if (specs.length === 0) return new Map()

    const tuples = specs.map(spec => spec.split(':').map(Number))
    const placeholders = tuples.map(() => '(?,?,?)').join(',')
    const [templates] = await executor.query(
      `SELECT id, brand_id, model_id, color_id, memory_ids, price_markup, price_markup_type
       FROM H5_newtemplates
       WHERE is_active = TRUE
         AND (brand_id, model_id, color_id) IN (${placeholders})
       ORDER BY id ASC`,
      tuples.flat()
    )

    const [prices] = await executor.query(
      `SELECT brand_id, model_id, color_id, memory_id, wholesale_price
       FROM price_list
       WHERE (brand_id, model_id, color_id) IN (${placeholders})
         AND wholesale_price IS NOT NULL
         AND wholesale_price > 0`,
      tuples.flat()
    )

    const templateMap = new Map()
    templates.forEach(template => {
      const key = `${template.brand_id}:${template.model_id}:${template.color_id}`
      if (!templateMap.has(key)) templateMap.set(key, template)
    })

    const priceMap = new Map()
    prices.forEach(price => {
      const key = `${price.brand_id}:${price.model_id}:${price.color_id}`
      const rows = priceMap.get(key) || []
      rows.push(price)
      priceMap.set(key, rows)
    })

    const result = new Map()
    specs.forEach(key => {
      result.set(key, {
        template: templateMap.get(key) || null,
        prices: priceMap.get(key) || []
      })
    })
    return result
  }

  getH5TemplatePriceRows(product, priceMap) {
    const key = `${product?.brand_id}:${product?.model_id}:${product?.color_id}`
    const entry = priceMap.get(key)
    if (!entry?.template) return []

    let memoryIds = null
    if (entry.template.memory_ids) {
      try {
        const parsed = typeof entry.template.memory_ids === 'string'
          ? JSON.parse(entry.template.memory_ids)
          : entry.template.memory_ids
        if (Array.isArray(parsed) && parsed.length > 0) memoryIds = new Set(parsed.map(Number))
      } catch (error) {
        log.warn('[H5价格] 模板内存配置无效:', entry.template.id, error.message)
      }
    }

    return entry.prices
      .filter(price => memoryIds === null || memoryIds.has(Number(price.memory_id)))
      .filter(price => product?.memory_id === undefined || product?.memory_id === null || Number(price.memory_id) === Number(product.memory_id))
      .map(price => ({
        ...price,
        sale_price: pricingService.calculateH5PriceByTemplate(price.wholesale_price, entry.template)
      }))
  }

  async applyH5TemplatePricing(products, executor = db.getDatabase()) {
    if (!Array.isArray(products) || products.length === 0) return products || []

    const priceMap = await this.getH5TemplatePriceMap(products, executor)
    products.forEach(product => {
      if (Number(product?.is_new) !== 1) return
      const rows = this.getH5TemplatePriceRows(product, priceMap)
      product.min_price = rows.length > 0 ? Math.min(...rows.map(row => Number(row.sale_price))) : 0
      product.max_price = rows.length > 0 ? Math.max(...rows.map(row => Number(row.sale_price))) : 0
      if (Object.prototype.hasOwnProperty.call(product, 'sale_price')) {
        product.sale_price = rows.length > 0 ? Number(rows[0].sale_price) : 0
      }
      if (Object.prototype.hasOwnProperty.call(product, 'price_options')) {
        product.price_options = rows.map(row => ({
          memory_id: row.memory_id,
          base_price: Number(row.wholesale_price),
          sale_price: Number(row.sale_price)
        }))
      }
    })
    return products
  }

  // ============================================================================
  // 商城配置（公开）
  // ============================================================================

  /**
   * 获取公开配置（用户端需要的信息）
   */
  async getPublicConfig() {
    const placeholders = PUBLIC_SHOP_CONFIG_KEYS.map(() => '?').join(', ')
    const query = `
      SELECT config_key, config_value, config_type
      FROM H5_config
      WHERE config_key IN (${placeholders})
      ORDER BY config_key
    `
    const [configs] = await db.getDatabase().query(query, PUBLIC_SHOP_CONFIG_KEYS)

    // 转换为键值对对象
    const result = {}
    configs.forEach(config => {
      const value = this.parseConfigValue(config.config_value, config.config_type)
      result[config.config_key] = [
        'wechat_pay_enabled', 'alipay_pay_enabled', 'payment_qr_wechat_enabled',
        'payment_qr_alipay_enabled', 'payment_qr_other_enabled', 'payment_bank_enabled',
        'payment_merchant_other_enabled'
      ].includes(config.config_key)
        ? value === true || value === 1 || value === '1' || value === 'true'
        : value
    })

    // 确保地图坐标字段存在（如果数据库中没有，使用默认值）
    if (!result.map_latitude) result.map_latitude = ''
    if (!result.map_longitude) result.map_longitude = ''
    if (!result.tencent_map_key) result.tencent_map_key = ''
    if (!result.amap_map_key) result.amap_map_key = ''
    if (!result.baidu_map_key) result.baidu_map_key = ''
    if (!result.map_provider) result.map_provider = 'tencent'
    if (!result.payment_provider) result.payment_provider = 'manual'
    if (result.wechat_pay_enabled === undefined) result.wechat_pay_enabled = false
    if (result.alipay_pay_enabled === undefined) result.alipay_pay_enabled = false
    if (result.payment_default_method === undefined) result.payment_default_method = 'pickup'
    if (result.payment_qr_wechat_enabled === undefined) result.payment_qr_wechat_enabled = false
    if (result.payment_qr_alipay_enabled === undefined) result.payment_qr_alipay_enabled = false
    if (result.payment_qr_other_enabled === undefined) result.payment_qr_other_enabled = false
    if (result.payment_qr_other_name === undefined) result.payment_qr_other_name = ''
    if (result.payment_bank_enabled === undefined) result.payment_bank_enabled = false
    if (result.payment_merchant_other_enabled === undefined) result.payment_merchant_other_enabled = false
    if (result.other_qrcode === undefined) result.other_qrcode = ''

    return result
  }

  /**
   * 获取启用的轮播图
   */
  async getActiveBanners() {
    const query = `
      SELECT
        id, title, image_url, link_url, link_type, sort_order, status,
        start_time, end_time, \`interval\`,
        images
      FROM H5_banners
      WHERE status = 'active'
        AND (start_time IS NULL OR start_time <= NOW())
        AND (end_time IS NULL OR end_time >= NOW())
      ORDER BY sort_order ASC
    `
    const [banners] = await db.getDatabase().query(query)

    // 解析 images JSON 字段
    return banners.map(banner => ({
      ...banner,
      interval: banner.interval,
      images: banner.images ? (typeof banner.images === 'string' ? JSON.parse(banner.images) : banner.images) : null
    }))
  }

  async validatePaymentMethod(method) {
    const config = await this.getPublicConfig()
    const enabled = new Set(['pickup'])
    if (config.payment_qr_wechat_enabled && config.wechat_qrcode) enabled.add('qr_wechat')
    if (config.payment_qr_alipay_enabled && config.alipay_qrcode) enabled.add('qr_alipay')
    if (config.payment_qr_other_enabled && config.other_qrcode && config.payment_qr_other_name) enabled.add('qr_other')
    if (config.payment_bank_enabled && config.bank_info) enabled.add('bank')

    if (['merchant_wechat', 'merchant_alipay', 'merchant_other'].includes(method)) {
      throw new Error('该商家支付接口尚未完成下单与回调验签接入，请先使用已配置的收款方式')
    }
    if (!enabled.has(method)) {
      throw new Error('所选支付方式未启用或收款资料不完整，请刷新页面后重试')
    }
  }

  // ============================================================================
  // 商品展示
  // ============================================================================

  /**
   * 获取商品列表
   */
  async getProducts({ page, page_size, brand_id, model_id, color_id, memory_id, is_new, search, sort, order }) {
    const offset = (page - 1) * page_size

    log.debug('[getProducts] 输入参数:', { page, page_size, brand_id, model_id, color_id, memory_id, is_new, search, sort, order })
    log.debug('[getProducts] is_new 值和类型:', is_new, typeof is_new)
    log.debug('[getProducts] is_new === true:', is_new === true)

    // 如果查询全新机，先查询模板，如果没有模板数据则查询 phones 表
    if (is_new === true) {
      log.debug('[getProducts] 调用 getNewProductsFromTemplates')
      const templateResult = await this.getNewProductsFromTemplates({ page, page_size, brand_id, model_id, color_id, search, sort, order })

      // 如果模板查询返回空数据，尝试从 phones 表查询全新机
      if (!templateResult.data || templateResult.data.length === 0) {
        log.debug('[getProducts] 模板无数据，从 phones 表查询全新机')
        // 继续 phones 表查询
      } else {
        return templateResult
      }
    }

    // 二手机直接查询
    // 构建查询条件
    let whereClause = `WHERE ${SHOP_AVAILABLE_PHONE_SQL}`
    const params = []

    // 🔧 修复：明确添加 is_new = 0 的条件
    if (is_new === false) {
      whereClause += ' AND p.is_new = 0'
      // 二手机：过滤已下架商品（只显示上架或没有H5记录的）
      whereClause += ' AND (h5.is_published = 1 OR h5.is_published IS NULL)'
      log.debug('[getProducts] 添加二手机筛选条件: p.is_new = 0, is_published过滤')
    } else if (is_new === true) {
      whereClause += ' AND p.is_new = 1'
      // 全新机：同样过滤已下架商品
      whereClause += ' AND (h5.is_published = 1 OR h5.is_published IS NULL)'
      log.debug('[getProducts] 添加全新机筛选条件: p.is_new = 1, is_published过滤')
    }
    // is_new === null 时不添加条件，查询所有商品

    if (brand_id) {
      whereClause += ' AND p.brand_id = ?'
      params.push(brand_id)
    }

    if (model_id) {
      whereClause += ' AND p.model_id = ?'
      params.push(model_id)
    }

    if (color_id) {
      whereClause += ' AND p.color_id = ?'
      params.push(color_id)
    }

    if (memory_id) {
      whereClause += ' AND p.memory_id = ?'
      params.push(memory_id)
    }

    // is_new 条件已在上面处理

    if (search) {
      whereClause += ' AND (b.name LIKE ? OR m.name LIKE ? OR c.name LIKE ? OR mem.size LIKE ? OR p.imei LIKE ?)'
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`)
    }

    // 排序映射 - 只读取 H5_product.sale_price
    const sortMap = {
      'created_at': 'p.inventory_time',
      'price': 'h5.sale_price',
      'price_asc': 'h5.sale_price',
      'price_desc': 'h5.sale_price'
    }

    const sortField = sortMap[sort] || 'p.inventory_time'
    const normalizedOrder = typeof order === 'string' ? order.trim().toUpperCase() : 'DESC'
    const sortDirection = sort === 'price_asc'
      ? 'ASC'
      : (sort === 'price_desc' ? 'DESC' : (normalizedOrder === 'ASC' ? 'ASC' : 'DESC'))

    // 查询总数
    const countQuery = `
      SELECT COUNT(DISTINCT p.id) as total
      FROM phones p
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN models m ON p.model_id = m.id
      LEFT JOIN colors c ON p.color_id = c.id
      LEFT JOIN memories mem ON p.memory_id = mem.id
      LEFT JOIN H5_product h5 ON p.id = h5.phone_id
      ${whereClause}
    `
    log.debug('[getProducts] 二手机查询SQL:', countQuery)
    log.debug('[getProducts] 二手机查询参数:', params)
    const [countResult] = await db.getDatabase().query(countQuery, params)
    const total = countResult[0].total
    log.debug('[getProducts] 二手机总数:', total)

    // 查询商品数据
    const query = `
      SELECT
        p.id,
        p.imei,
        p.is_new,
        h5.sale_price,
        p.quality_grade,
        p.inventory_time as created_at,
        h5.condition_grade,
        b.id as brand_id,
        b.name as brand_name,
        m.id as model_id,
        m.name as model_name,
        c.id as color_id,
        c.name as color_name,
        mem.id as memory_id,
        mem.size as memory_name,
        s.name as store_name,
        CASE
          WHEN p.is_new = 1 THEN (
            SELECT image_url FROM H5_newimages ni
            INNER JOIN H5_newtemplates nt ON ni.template_id = nt.id
            WHERE nt.brand_id = p.brand_id AND nt.model_id = p.model_id AND nt.color_id = p.color_id
            ORDER BY ni.is_primary DESC, ni.sort_order ASC
            LIMIT 1
          )
          ELSE (
            SELECT image_url
            FROM H5_images
            WHERE phone_id = p.id
            ORDER BY is_primary DESC, sort_order ASC, id ASC
            LIMIT 1
          )
        END as main_image
      FROM phones p
      LEFT JOIN H5_product h5 ON p.id = h5.phone_id
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN models m ON p.model_id = m.id
      LEFT JOIN colors c ON p.color_id = c.id
      LEFT JOIN memories mem ON p.memory_id = mem.id
      LEFT JOIN stores s ON p.store_id = s.id
      LEFT JOIN price_list pl ON pl.brand_id = p.brand_id
        AND pl.model_id = p.model_id
        AND pl.color_id = c.id
        AND pl.memory_id = mem.id
      ${whereClause}
      GROUP BY p.id
      ORDER BY ${sortField} ${sortDirection}
      LIMIT ? OFFSET ?
    `

    const [products] = await db.getDatabase().query(query, [...params, page_size, offset])

    const newProducts = products.filter(product => Number(product.is_new) === 1)
    const usedProducts = products.filter(product => Number(product.is_new) !== 1)
    const templateByProductKey = new Map()
    const imagesByTemplate = new Map()
    const imagesByPhone = new Map()

    if (newProducts.length) {
      const tuples = [...new Set(newProducts.map(product => `${product.brand_id}:${product.model_id}:${product.color_id}`))]
        .map(key => key.split(':').map(Number))
      const tupleSql = tuples.map(() => '(?,?,?)').join(',')
      const [templates] = await db.getDatabase().query(
        `SELECT id,brand_id,model_id,color_id FROM H5_newtemplates
         WHERE (brand_id,model_id,color_id) IN (${tupleSql}) ORDER BY id`,
        tuples.flat()
      )
      templates.forEach(template => {
        const key = `${template.brand_id}:${template.model_id}:${template.color_id}`
        if (!templateByProductKey.has(key)) templateByProductKey.set(key, template.id)
      })

      const templateIds = [...new Set(templateByProductKey.values())]
      if (templateIds.length) {
        const [images] = await db.getDatabase().query(
          `SELECT template_id,image_url FROM H5_newimages
           WHERE template_id IN (${templateIds.map(() => '?').join(',')})
           ORDER BY template_id,is_primary DESC,sort_order ASC`,
          templateIds
        )
        images.forEach(image => {
          const list = imagesByTemplate.get(Number(image.template_id)) || []
          list.push(image)
          imagesByTemplate.set(Number(image.template_id), list)
        })
      }
    }

    if (usedProducts.length) {
      const phoneIds = usedProducts.map(product => Number(product.id))
      const [images] = await db.getDatabase().query(
        `SELECT phone_id,image_url,image_type FROM H5_images
         WHERE phone_id IN (${phoneIds.map(() => '?').join(',')})
         ORDER BY phone_id,is_primary DESC,sort_order,id`,
        phoneIds
      )
      images.forEach(image => {
        const list = imagesByPhone.get(Number(image.phone_id)) || []
        list.push(image)
        imagesByPhone.set(Number(image.phone_id), list)
      })
    }

    products.forEach(product => {
      const key = `${product.brand_id}:${product.model_id}:${product.color_id}`
      const templateId = templateByProductKey.get(key)
      const images = Number(product.is_new) === 1
        ? (imagesByTemplate.get(Number(templateId)) || [])
        : (imagesByPhone.get(Number(product.id)) || [])
      product.images = images.map(image => image.image_url)
      if (!product.main_image && images.length > 0) product.main_image = images[0].image_url
    })

    await this.applyH5TemplatePricing(newProducts)

    return buildPaginationResult(products, page, page_size, total)
  }

  /**
   * 从模板获取全新机商品列表（聚合显示）
   */
  async getNewProductsFromTemplates({ page, page_size, brand_id, model_id, color_id, search, sort, order }) {
    log.debug('[getNewProductsFromTemplates] 调用参数:', { page, page_size, brand_id, model_id, color_id, search, sort, order })
    const offset = (page - 1) * page_size

    // 构建查询条件 - 显示已上架到H5的模板（无论有无库存）
    let whereClause = 'WHERE t.is_active = TRUE AND t.is_published = 1'
    // 不再强制要求有库存，模板上架即可显示
    const params = []

    if (brand_id) {
      whereClause += ' AND t.brand_id = ?'
      params.push(brand_id)
    }

    if (model_id) {
      whereClause += ' AND t.model_id = ?'
      params.push(model_id)
    }

    if (color_id) {
      whereClause += ' AND t.color_id = ?'
      params.push(color_id)
    }

    if (search) {
      whereClause += ' AND (b.name LIKE ? OR m.name LIKE ? OR c.name LIKE ? OR t.template_name LIKE ?)'
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`)
    }

    // 排序映射（对于模板，使用sort_order）
    const sortField = sort === 'price' || sort === 'price_asc' || sort === 'price_desc'
      ? '(SELECT MIN(pl.wholesale_price) FROM price_list pl WHERE pl.brand_id = t.brand_id AND pl.model_id = t.model_id AND pl.color_id = t.color_id AND pl.wholesale_price > 0)'
      : 't.sort_order'
    const sortDirection = sort === 'price_asc' ? 'ASC' : (sort === 'price_desc' ? 'DESC' : 'ASC')

    // 查询总数
    const countQuery = `
      SELECT COUNT(DISTINCT t.id) as total
      FROM H5_newtemplates t
      LEFT JOIN brands b ON t.brand_id = b.id
      LEFT JOIN models m ON t.model_id = m.id
      ${whereClause}
    `
    const [countResult] = await db.getDatabase().query(countQuery, params)
    const total = countResult[0].total

    // 查询模板数据
    const query = `
      SELECT
        t.id,
        t.template_name,
        t.description,
        t.brand_id,
        t.model_id,
        t.color_id,
        t.memory_ids,
        t.sale_price,
        t.price_markup,
        t.price_markup_type,
        b.name as brand_name,
        m.name as model_name,
        c.name as color_name,
        (SELECT image_url FROM H5_newimages WHERE template_id = t.id AND is_primary = 1 LIMIT 1) as main_image,
        (SELECT MIN(pl.wholesale_price)
         FROM price_list pl
         WHERE pl.brand_id = t.brand_id AND pl.model_id = t.model_id AND pl.color_id = t.color_id
           AND (t.memory_ids IS NULL OR JSON_CONTAINS(t.memory_ids, CAST(pl.memory_id AS JSON)))
           AND pl.wholesale_price IS NOT NULL AND pl.wholesale_price > 0
        ) as min_wholesale_price,
        (SELECT COUNT(*) FROM phones p LEFT JOIN H5_product h5 ON p.id = h5.phone_id WHERE p.brand_id = t.brand_id AND p.model_id = t.model_id AND p.color_id = t.color_id AND p.is_new = 1 AND ${SHOP_AVAILABLE_PHONE_SQL} AND (h5.is_published = 1 OR h5.is_published IS NULL)) as stock_count,
        t.sort_order
      FROM H5_newtemplates t
      LEFT JOIN brands b ON t.brand_id = b.id
      LEFT JOIN models m ON t.model_id = m.id
      LEFT JOIN colors c ON t.color_id = c.id
      ${whereClause}
      ORDER BY ${sortField} ${sortDirection}
      LIMIT ? OFFSET ?
    `

    const [products] = await db.getDatabase().query(query, [...params, page_size, offset])

    const templateIds = products.map(product => Number(product.id))
    const imagesByTemplate = new Map()
    if (templateIds.length) {
      const [images] = await db.getDatabase().query(
        `SELECT template_id,image_url FROM H5_newimages
         WHERE template_id IN (${templateIds.map(() => '?').join(',')})
         ORDER BY template_id,is_primary DESC,sort_order ASC`,
        templateIds
      )
      images.forEach(image => {
        const list = imagesByTemplate.get(Number(image.template_id)) || []
        list.push(image)
        imagesByTemplate.set(Number(image.template_id), list)
      })
    }

    const priceRowsByProductKey = new Map()
    if (products.length) {
      const tuples = [...new Set(products.map(product => `${product.brand_id}:${product.model_id}:${product.color_id}`))]
        .map(key => key.split(':').map(Number))
      const [priceRows] = await db.getDatabase().query(
        `SELECT pl.brand_id,pl.model_id,pl.color_id,pl.memory_id,mem.size AS memory_name,
                pl.wholesale_price AS base_price
         FROM price_list pl
         LEFT JOIN memories mem ON pl.memory_id = mem.id
         WHERE (pl.brand_id,pl.model_id,pl.color_id) IN (${tuples.map(() => '(?,?,?)').join(',')})
           AND pl.wholesale_price IS NOT NULL AND pl.wholesale_price > 0
         ORDER BY pl.memory_id`,
        tuples.flat()
      )
      priceRows.forEach(row => {
        const key = `${row.brand_id}:${row.model_id}:${row.color_id}`
        const list = priceRowsByProductKey.get(key) || []
        list.push(row)
        priceRowsByProductKey.set(key, list)
      })
    }

    // 批量结果按模板重新组装，保持原接口结构不变。
    for (const product of products) {
      const images = imagesByTemplate.get(Number(product.id)) || []
      product.images = images.map(image => image.image_url)
      if (!product.main_image && images.length > 0) product.main_image = images[0].image_url

      // 获取该模板所有内存规格的价格详情（用于详情页展示）
      let memoryList = null
      if (product.memory_ids) {
        try {
          // 处理 memory_ids 可能是 JSON 字符串或已经是数组的情况
          if (typeof product.memory_ids === 'string') {
            memoryList = JSON.parse(product.memory_ids)
          } else if (Array.isArray(product.memory_ids)) {
            memoryList = product.memory_ids
          }
        } catch (error) {
          log.error('[H5价格] 解析 memory_ids 失败:', product.memory_ids, error)
          memoryList = null
        }
      }

      const productKey = `${product.brand_id}:${product.model_id}:${product.color_id}`
      const allowedMemoryIds = memoryList?.length ? new Set(memoryList.map(Number)) : null
      const memoryPrices = (priceRowsByProductKey.get(productKey) || [])
        .filter(price => !allowedMemoryIds || allowedMemoryIds.has(Number(price.memory_id)))

      const h5Prices = memoryPrices.map(price => ({
        ...price,
        sale_price: pricingService.calculateH5PriceByTemplate(price.base_price, product)
      }))

      if (h5Prices.length > 0) {
        product.sale_price = Math.min(...h5Prices.map(price => Number(price.sale_price)))
        log.debug('[H5价格] 模板ID:', product.id, '模板独立商城价:', product.sale_price)
      } else {
        product.sale_price = 0
        log.debug('[H5价格] 模板ID:', product.id, '无采集批发价 - 显示电询')
      }

      // 构建价格选项
      product.price_options = h5Prices.map(mp => ({
        memory_id: mp.memory_id,
        memory_name: mp.memory_name,
        base_price: parseFloat(mp.base_price),
        sale_price: parseFloat(mp.sale_price)
      }))

      // 删除临时字段
      delete product.min_wholesale_price
      delete product.price_markup
      delete product.price_markup_type
      delete product.memory_ids

      product.is_new = 1 // 标记为全新机
    }

    return buildPaginationResult(products, page, page_size, total)
  }

  /**
   * 获取商品详情
   */
  async getProductDetail(productId) {
    log.debug('[getProductDetail] 查询商品详情，ID:', productId)

    // 首先检查是否为模板ID（H5_newtemplates表）
    const templateQuery = `
      SELECT
        t.id,
        t.template_name,
        t.description,
        t.brand_id,
        t.model_id,
        t.color_id,
        t.memory_ids,
        t.price_markup,
        t.price_markup_type,
        b.name as brand_name,
        m.name as model_name,
        c.name as color_name,
        (SELECT image_url FROM H5_newimages WHERE template_id = t.id AND is_primary = 1 LIMIT 1) as main_image,
        (SELECT MIN(pl.wholesale_price)
         FROM price_list pl
         WHERE pl.brand_id = t.brand_id AND pl.model_id = t.model_id AND pl.color_id = t.color_id
           AND (t.memory_ids IS NULL OR JSON_CONTAINS(t.memory_ids, CAST(pl.memory_id AS JSON)))
           AND pl.wholesale_price IS NOT NULL AND pl.wholesale_price > 0
        ) as min_wholesale_price,
        (SELECT COUNT(*) FROM phones p LEFT JOIN H5_product h5 ON p.id = h5.phone_id WHERE p.brand_id = t.brand_id AND p.model_id = t.model_id AND p.color_id = t.color_id AND p.is_new = 1 AND ${SHOP_AVAILABLE_PHONE_SQL} AND (h5.is_published = 1 OR h5.is_published IS NULL)) as stock_count
      FROM H5_newtemplates t
      LEFT JOIN brands b ON t.brand_id = b.id
      LEFT JOIN models m ON t.model_id = m.id
      LEFT JOIN colors c ON t.color_id = c.id
      WHERE t.id = ? AND t.is_active = TRUE
    `

    const [templates] = await db.getDatabase().query(templateQuery, [productId])

    if (templates.length > 0) {
      log.debug('[getProductDetail] 找到模板商品:', templates[0].template_name)
      const template = templates[0]

      // 获取模板的所有图片
      const [images] = await db.getDatabase().query(
        'SELECT image_url FROM H5_newimages WHERE template_id = ? ORDER BY is_primary DESC, sort_order ASC',
        [productId]
      )

      // 显式配置的容量即使缺货或缺少报价，也保留在详情中。
      let priceOptions = []
      try {
        const configuredMemories = typeof template.memory_ids === 'string' ? JSON.parse(template.memory_ids) : template.memory_ids
        const memoryIds = Array.isArray(configuredMemories) ? configuredMemories : []
        const memoryFilter = memoryIds.length ? `WHERE mem.id IN (${memoryIds.map(() => '?').join(',')})` : ''
        const [options] = await db.getDatabase().query(`
          SELECT mem.id as memory_id, mem.size as memory_name,
                 (SELECT MIN(pl.wholesale_price)
                  FROM price_list pl
                  WHERE pl.brand_id = t.brand_id AND pl.model_id = t.model_id
                    AND pl.color_id = t.color_id AND pl.memory_id = mem.id
                    AND pl.wholesale_price > 0
                 ) as base_price,
                 (SELECT COUNT(DISTINCT p.id)
                  FROM phones p
                  LEFT JOIN H5_product h5 ON p.id = h5.phone_id
                  WHERE p.brand_id = t.brand_id AND p.model_id = t.model_id
                    AND p.color_id = t.color_id AND p.memory_id = mem.id
                    AND p.is_new = 1 AND ${SHOP_AVAILABLE_PHONE_SQL}
                    AND (h5.is_published = 1 OR h5.is_published IS NULL)
                 ) as stock
          FROM memories mem
          INNER JOIN H5_newtemplates t ON t.id = ?
          ${memoryFilter}
          ORDER BY mem.sort_order, mem.id
        `, [template.id, ...memoryIds])
        priceOptions = options
          .filter(option => memoryIds.length > 0 || option.base_price !== null || Number(option.stock) > 0)
          .map(option => ({
            ...option,
            sale_price: option.base_price === null ? null : pricingService.calculateH5PriceByTemplate(option.base_price, template)
          }))
      } catch (error) {
        log.error('[getProductDetail] 获取价格选项失败:', error)
      }

      const salePrices = priceOptions.map(option => Number(option.sale_price)).filter(price => price > 0)
      return {
        ...template,
        images: images.map((img, index) => ({
          id: index,
          image_url: img.image_url,
          image_type: 'other',
          is_primary: index === 0
        })),
        price_options: priceOptions,
        is_new: 1,
        sale_price: salePrices.length > 0 ? Math.min(...salePrices) : 0
      }
    }

    // 如果不是模板ID，查询普通商品（phones表）
    const query = `
      SELECT
        p.id,
        p.imei,
        p.serial_number,
        p.is_new,
        p.quality_grade,
        h5.sale_price as actual_sale_price,
        p.purchase_cost,
        p.inventory_time as created_at,
        p.remarks,
        b.id as brand_id,
        b.name as brand_name,
        m.id as model_id,
        m.name as model_name,
        c.id as color_id,
        c.name as color_name,
        mem.id as memory_id,
        mem.size as memory_name,
        s.id as store_id,
        s.name as store_name,
        s.location as store_address,
        s.phone as store_phone,
        pl.wholesale_price as base_price,
        pl.wholesale_price
      FROM phones p
      LEFT JOIN H5_product h5 ON p.id = h5.phone_id
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN models m ON p.model_id = m.id
      LEFT JOIN colors c ON p.color_id = c.id
      LEFT JOIN memories mem ON p.memory_id = mem.id
      LEFT JOIN stores s ON p.store_id = s.id
      LEFT JOIN price_list pl ON pl.brand_id = p.brand_id
        AND pl.model_id = p.model_id
        AND pl.color_id = c.id
        AND pl.memory_id = mem.id
      WHERE p.id = ? AND ${SHOP_AVAILABLE_PHONE_SQL}
        AND (h5.is_published = 1 OR h5.is_published IS NULL)
    `

    const [products] = await db.getDatabase().query(query, [productId])

    if (products.length === 0) {
      log.debug('[getProductDetail] 商品不存在')
      return null
    }

    const product = products[0]
    log.debug('[getProductDetail] 商品基本信息:', { id: product.id, is_new: product.is_new, brand_id: product.brand_id, model_id: product.model_id, color_id: product.color_id })

    // 价格显示逻辑：全新机使用模板商城价，二手机使用独立的 H5_product 售价。
    // 二手机：使用 H5_product.sale_price（上架时手动设置）
    if (Number(product.is_new) === 1) {
      await this.applyH5TemplatePricing([product])
      product.sale_price = Number(product.min_price || 0)
      product.show_contact = product.sale_price <= 0
      log.debug('[getProductDetail] 全新机使用模板商城价:', product.sale_price)
    } else {
      // 二手机：稍后从 H5_product 获取价格
      log.debug('[getProductDetail] 二手机，等待从 H5_product 获取价格')
      product.sale_price = 0
      product.show_contact = true
    }

    // 获取商品图片
    let images
    if (Number(product.is_new) === 1) {
      log.debug('[getProductDetail] 全新机商品，查询模板图片')
      // 全新机：查询模板图片
      // 首先获取对应的模板
      const [templates] = await db.getDatabase().query(
        'SELECT id FROM H5_newtemplates WHERE brand_id = ? AND model_id = ? AND color_id = ?',
        [product.brand_id, product.model_id, product.color_id]
      )
      log.debug('[getProductDetail] 查询到的模板:', templates)

      if (templates.length > 0) {
        const templateId = templates[0].id
        log.debug('[getProductDetail] 使用模板ID:', templateId, '查询图片')
        const [imageRows] = await db.getDatabase().query(
          'SELECT image_url, "other" as image_type FROM H5_newimages WHERE template_id = ? ORDER BY is_primary DESC, sort_order ASC',
          [templateId]
        )
        images = imageRows
        log.debug('[getProductDetail] 查询到的图片数量:', images.length)
        log.debug('[getProductDetail] 图片列表:', images)
      } else {
        log.debug('[getProductDetail] 未找到对应的模板')
        images = []
      }
    } else {
      // 二手机：查询 H5_images 表
      const [imageRows] = await db.getDatabase().query(
        'SELECT * FROM H5_images WHERE phone_id = ? ORDER BY sort_order ASC, is_primary DESC',
        [productId]
      )
      images = imageRows
    }
    product.images = images

    // 获取商品验机信息
    const [inspections] = await db.getDatabase().query(
      'SELECT * FROM H5_product WHERE phone_id = ?',
      [productId]
    )

    if (inspections.length > 0) {
      const inspection = inspections[0]

      // 屏幕状况枚举值转中文
      const screenConditionMap = {
        'original': '全原',
        'replaced_original': '换原屏',
        'domestic': '国产屏幕',
        'replaced_glass': '原换盖板'
      }

      // 将成色添加到商品对象
      product.condition_grade = inspection.condition_grade

      // 🔥 二手机：使用 H5_product.sale_price（上架时设置的价格）
      if (inspection.sale_price !== null && inspection.sale_price !== undefined && inspection.sale_price > 0) {
        product.sale_price = inspection.sale_price
        log.debug('[getProductDetail] 二手机，使用 H5_product 零售价:', product.sale_price)
      } else {
        // 二手机没有设置价格，显示"电询"
        product.sale_price = 0
        product.show_contact = true // 前端用于显示"电询"
        log.debug('[getProductDetail] 二手机没有设置价格，显示电询')
      }

      product.inspection = {
        condition_grade: inspection.condition_grade,
        battery_status: inspection.battery_status,
        screen_condition: inspection.screen_condition,
        screen_condition_text: screenConditionMap[inspection.screen_condition] || inspection.screen_condition,
        system_version: inspection.system_version,
        model_version: inspection.model_version,
        warranty_date: inspection.warranty_date,
        is_warranty_expired: inspection.is_warranty_expired,
        sale_price: inspection.sale_price
      }
    }

    return product
  }

  /**
   * 获取商品图片
   */
  async getProductImages(productId) {
    const query = `
      SELECT * FROM H5_images
      WHERE phone_id = ?
      ORDER BY is_primary DESC, sort_order ASC
    `
    const [images] = await db.getDatabase().query(query, [productId])
    return images
  }

  async getUsedProductImageFile(productId, imageId) {
    const [images] = await this.database.getDatabase().query(`
      SELECT media.image_url, media.image_type
      FROM H5_images media
      INNER JOIN phones p ON p.id = media.phone_id
      LEFT JOIN H5_product h5 ON h5.phone_id = p.id
      WHERE p.id = ? AND media.id = ? AND p.is_new = 0 AND ${SHOP_AVAILABLE_PHONE_SQL}
        AND (h5.is_published = 1 OR h5.is_published IS NULL)
    `, [productId, imageId])
    const image = images[0]
    if (!image || /^video(?:\/|$)/i.test(String(image.image_type || '').trim())) return null

    try {
      const phoneRoot = getUploadSubdir('phones')
      const source = getUploadPathFromUrl(image.image_url)
      if (!source.startsWith(`${phoneRoot}${path.sep}`)) return null
      const [root, filePath] = await Promise.all([fs.realpath(phoneRoot), fs.realpath(source)])
      if (!filePath.startsWith(`${root}${path.sep}`) || !(await fs.stat(filePath)).isFile()) return null
      const extension = path.extname(source).toLowerCase()
      if (!await validateUploadedFileSignature({ path: filePath, originalname: source })) return null
      return { filePath, filename: `product-${productId}-${imageId}${extension}` }
    } catch (error) {
      if (error instanceof URIError || ['ENOENT', 'ENOTDIR'].includes(error.code) ||
          ['无效的上传文件 URL', '文件路径超出上传目录'].includes(error.message)) return null
      throw error
    }
  }

  /**
   * 获取模板下的商品列表（按内存分组）
   */
  async getTemplatePhones(templateId) {
    // 首先获取模板信息
    const [templates] = await db.getDatabase().query(
      'SELECT * FROM H5_newtemplates WHERE id = ? AND is_active = TRUE',
      [templateId]
    )

    if (templates.length === 0) {
      return null
    }

    const template = templates[0]

    // 获取匹配该模板的所有商品（全新机，在库）
    const query = `
      SELECT
        p.id,
        p.imei,
        p.is_new,
        p.sale_price,
        p.quality_grade,
        p.status,
        mem.id as memory_id,
        mem.size as memory_name,
        s.id as store_id,
        s.name as store_name,
        (SELECT image_url FROM H5_newimages WHERE template_id = ? AND is_primary = 1 LIMIT 1) as main_image
      FROM phones p
      LEFT JOIN H5_product h5 ON p.id = h5.phone_id
      LEFT JOIN memories mem ON p.memory_id = mem.id
      LEFT JOIN stores s ON p.store_id = s.id
      WHERE p.brand_id = ? AND p.model_id = ? AND p.color_id = ?
        AND p.is_new = 1 AND ${SHOP_AVAILABLE_PHONE_SQL} AND (h5.is_published = 1 OR h5.is_published IS NULL)
      ORDER BY p.sale_price ASC
    `

    const [phones] = await db.getDatabase().query(query, [
      templateId,
      template.brand_id,
      template.model_id,
      template.color_id
    ])

    return {
      template,
      phones
    }
  }

  /**
   * 搜索商品
   */
  async searchProducts(keyword, { page, page_size }) {
    return this.getProducts({
      page,
      page_size,
      search: keyword,
      sort: 'created_at',
      order: 'DESC'
    })
  }

  // ============================================================================
  // 分类数据
  // ============================================================================

  async getBrands(includeEmpty = false) {
    let query = `
      SELECT b.id, b.name, b.sort_order,
             COUNT(DISTINCT p.id) as product_count
      FROM brands b
      LEFT JOIN phones p ON b.id = p.brand_id AND ${SHOP_AVAILABLE_PHONE_SQL}
      WHERE b.status = 1 AND b.business_scope IN ('phone', 'both')
      GROUP BY b.id, b.name, b.sort_order
    `

    // 默认只返回有在库手机的品牌。
    if (!includeEmpty) {
      query += ' HAVING product_count > 0'
    }

    query += `
      ORDER BY b.sort_order ASC, b.name ASC, b.id ASC
    `
    const [brands] = await this.database.getDatabase().query(query)
    return brands
  }

  async getModels(brandId = null, includeEmpty = false) {
    let query = `
      SELECT m.id, m.name, m.brand_id, m.sort_order,
             COUNT(DISTINCT p.id) as product_count
      FROM models m
      LEFT JOIN phones p ON m.id = p.model_id AND ${SHOP_AVAILABLE_PHONE_SQL}
    `

    const params = []

    if (brandId) {
      query += ' WHERE m.brand_id = ?'
      params.push(brandId)
    }

    query += `
      GROUP BY m.id, m.name, m.brand_id, m.sort_order
    `

    // 只在有商品时过滤
    if (!includeEmpty) {
      query += ' HAVING product_count > 0'
    }

    query += `
      ORDER BY m.sort_order ASC, m.name ASC, m.id ASC
    `

    const [models] = await db.getDatabase().query(query, params)
    return models
  }

  async getColors(includeEmpty = false) {
    let query = `
      SELECT c.id, c.name, c.sort_order,
             COUNT(DISTINCT p.id) as product_count
      FROM colors c
      LEFT JOIN phones p ON c.id = p.color_id AND ${SHOP_AVAILABLE_PHONE_SQL}
      GROUP BY c.id, c.name, c.sort_order
    `

    // 只在有商品时过滤
    if (!includeEmpty) {
      query += ' HAVING product_count > 0'
    }

    query += `
      ORDER BY c.sort_order ASC, c.name ASC, c.id ASC
    `
    const [colors] = await db.getDatabase().query(query)
    return colors
  }

  async getMemories() {
    const query = `
      SELECT m.id, m.size as name, m.sort_order
      FROM memories m
      ORDER BY m.sort_order ASC, m.size ASC, m.id ASC
    `
    const [memories] = await db.getDatabase().query(query)
    return memories
  }

  // ============================================================================
  // 购物车
  // ============================================================================

  /**
   * 获取购物车
   */
  async getCart(cartId) {
    const query = `
      SELECT
        c.id as cart_id,
        1 as quantity,
        p.id,
        p.brand_id,
        p.model_id,
        p.color_id,
        p.memory_id,
        CASE
          WHEN p.is_new = 1 THEN COALESCE(pl.wholesale_price, 0)
          ELSE COALESCE(h5.sale_price, 0)
        END as sale_price,
        p.is_new,
        b.name as brand_name,
        m.name as model_name,
        col.name as color_name,
        mem.size as memory_name,
        CASE
          WHEN p.is_new = 1 THEN (
            SELECT image_url FROM H5_newimages ni
            INNER JOIN H5_newtemplates nt ON ni.template_id = nt.id
            WHERE nt.brand_id = p.brand_id AND nt.model_id = p.model_id AND nt.color_id = p.color_id
            ORDER BY ni.is_primary DESC, ni.sort_order ASC
            LIMIT 1
          )
          ELSE (
            SELECT image_url
            FROM H5_images
            WHERE phone_id = p.id
            ORDER BY is_primary DESC, sort_order ASC, id ASC
            LIMIT 1
          )
        END as image
      FROM H5_cart c
      INNER JOIN phones p ON c.phone_id = p.id AND ${SHOP_AVAILABLE_PHONE_SQL}
      LEFT JOIN H5_product h5 ON h5.phone_id = p.id
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN models m ON p.model_id = m.id
      LEFT JOIN colors col ON p.color_id = col.id
      LEFT JOIN memories mem ON p.memory_id = mem.id
      LEFT JOIN price_list pl ON pl.brand_id = p.brand_id
        AND pl.model_id = p.model_id
        AND pl.color_id = p.color_id
        AND pl.memory_id = p.memory_id
      WHERE c.cart_id = ? AND (h5.is_published = 1 OR h5.is_published IS NULL)
      ORDER BY c.created_at DESC
    `

    const [items] = await db.getDatabase().query(query, [cartId])

    await this.applyH5TemplatePricing(items)

    // 计算总价
    const total = items.reduce((sum, item) => sum + ((parseFloat(item.sale_price) || 0) * item.quantity), 0)

    return {
      items,
      total,
      count: items.length
    }
  }

  /**
   * 添加到购物车
   */
  async addToCart(cartId, phoneId, quantity) {
    ;({ cartId, id: phoneId, quantity } = parseCartItemInput(cartId, phoneId, quantity))
    // 检查商品是否存在且在库
    const [products] = await db.getDatabase().query(`SELECT p.id FROM phones p
       LEFT JOIN H5_product h5 ON h5.phone_id = p.id
       WHERE p.id = ? AND ${SHOP_AVAILABLE_PHONE_SQL}
         AND (h5.is_published = 1 OR h5.is_published IS NULL)`, [phoneId])
    if (products.length === 0) {
      throw new Error('商品不存在或已下架')
    }

    // 检查是否已在购物车中
    const [existing] = await db.getDatabase().query(
      'SELECT id, quantity FROM H5_cart WHERE cart_id = ? AND phone_id = ?',
      [cartId, phoneId]
    )

    if (existing.length > 0) {
      // 手机库存按唯一 IMEI 管理，同一设备在购物车中只能出现一次。
      await db.getDatabase().query(
        'UPDATE H5_cart SET quantity = 1, updated_at = NOW() WHERE id = ?',
        [existing[0].id]
      )
    } else {
      // 新增
      await db.getDatabase().query(
        'INSERT INTO H5_cart (cart_id, phone_id, quantity) VALUES (?, ?, ?)',
        [cartId, phoneId, quantity]
      )
    }
  }

  /**
   * 更新购物车商品数量
   */
  async updateCartItem(cartId, cartItemId, quantity) {
    ;({ cartId, id: cartItemId, quantity } = parseCartItemInput(cartId, cartItemId, quantity))
    const [result] = await db.getDatabase().query(
      'UPDATE H5_cart SET quantity = ?, updated_at = NOW() WHERE id = ? AND cart_id = ?',
      [quantity, cartItemId, cartId]
    )
    if (result.affectedRows === 0) throw new Error('购物车商品不存在')
  }

  /**
   * 从购物车删除
   */
  async removeFromCart(cartId, cartItemId) {
    ;({ cartId, id: cartItemId } = parseCartItemInput(cartId, cartItemId, 1))
    const [result] = await db.getDatabase().query(
      'DELETE FROM H5_cart WHERE id = ? AND cart_id = ?',
      [cartItemId, cartId]
    )
    if (result.affectedRows === 0) throw new Error('购物车商品不存在')
  }

  /**
   * 清空购物车
   */
  async clearCart(cartId) {
    await db.getDatabase().query('DELETE FROM H5_cart WHERE cart_id = ?', [cartId])
  }

  // ============================================================================
  // 订单
  // ============================================================================

  /**
   * 创建订单
   */
  async createOrder(orderData) {
    const { customerName, customerPhone, customerAddress, items, paymentMethod: requestedPaymentMethod, remarks } = orderData
    const phoneIds = items.map(item => Number(item.phoneId)).sort((a, b) => a - b)

    const paymentMethod = String(requestedPaymentMethod || 'pickup')
    await this.validatePaymentMethod(paymentMethod)
    return withConnection(this.database.getDatabase(), async connection => {
      await prepareInvoiceNumberTransaction(connection)
      try {
        await connection.beginTransaction()
        const lockedPhones = await this.orderRepository.lockPhonesForOrder(connection, phoneIds)
        if (lockedPhones.length !== phoneIds.length) throw unavailableOrderItem()

        // 取得全部设备锁后才开始一致性读取，后到的事务能读到先提交的订单。
        let totalAmount = 0
        const orderItems = []

        for (const item of items) {
          const phoneId = Number(item.phoneId)
          const quantity = Number(item.quantity)
          if (!Number.isInteger(phoneId) || phoneId <= 0 || quantity !== 1) {
            throw new Error('商品或购买数量不正确')
          }

          // 获取商品信息
          const [products] = await connection.query(
            `SELECT p.id,
                    p.brand_id, p.model_id, p.color_id, p.memory_id, p.is_new,
                    CASE
                      WHEN p.is_new = 1 THEN COALESCE(pl.wholesale_price, 0)
                      ELSE COALESCE(h5.sale_price, 0)
                    END as sale_price,
                    b.name as brand_name, m.name as model_name,
                    c.name as color_name, mem.size as memory_name
             FROM phones p
             LEFT JOIN H5_product h5 ON h5.phone_id = p.id
             LEFT JOIN brands b ON p.brand_id = b.id
             LEFT JOIN models m ON p.model_id = m.id
             LEFT JOIN colors c ON p.color_id = c.id
             LEFT JOIN memories mem ON p.memory_id = mem.id
             LEFT JOIN price_list pl ON pl.brand_id = p.brand_id
               AND pl.model_id = p.model_id
               AND pl.color_id = p.color_id
               AND pl.memory_id = p.memory_id
             WHERE p.id = ? AND ${SHOP_AVAILABLE_PHONE_SQL}
               AND (h5.is_published = 1 OR h5.is_published IS NULL)`,
            [phoneId]
          )

          if (products.length === 0) throw unavailableOrderItem()

          const product = products[0]

          if (Number(product.is_new) === 1) {
            await this.applyH5TemplatePricing([product], connection)
            product.sale_price = Number(product.min_price || 0)
          }

          // 验证价格
          const salePrice = parseFloat(product.sale_price) || 0
          if (salePrice <= 0) {
            throw new Error(`商品ID ${phoneId} 价格无效，无法下单`)
          }

          const subtotal = salePrice * quantity
          totalAmount += subtotal

          orderItems.push({
            phoneId: product.id,
            phoneInfo: {
              brand: product.brand_name,
              model: product.model_name,
              color: product.color_name,
              memory: product.memory_name
            },
            salePrice,
            quantity,
            subtotal
          })
        }

        // 生成订单号
        const orderNumber = await this.generateOrderNumber(connection)

        // 创建订单（24小时后过期）
        const [orderResult] = await connection.query(
          `INSERT INTO H5_orders (order_number, customer_name, customer_phone, customer_address, total_amount, payment_method, remarks, status, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', DATE_ADD(NOW(), INTERVAL 24 HOUR))`,
          [orderNumber, customerName, customerPhone, customerAddress, totalAmount, paymentMethod, remarks || null]
        )

        const orderId = orderResult.insertId

        // 创建订单商品明细
        for (const item of orderItems) {
          await connection.query(
            `INSERT INTO H5_order_items (order_id, phone_id, phone_info, sale_price, quantity, subtotal)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [orderId, item.phoneId, JSON.stringify(item.phoneInfo), item.salePrice, item.quantity, item.subtotal]
          )
        }

        // 如果是从购物车下单，清空购物车
        if (orderData.cartId) {
          const phoneIds = orderItems.map(item => item.phoneId)
          await connection.query(
            `DELETE FROM H5_cart WHERE cart_id = ? AND phone_id IN (${phoneIds.map(() => '?').join(',')})`,
            [orderData.cartId, ...phoneIds]
          )
        }

        await connection.commit()

        return {
          orderId,
          orderNumber,
          totalAmount,
          status: 'pending'
        }

      } catch (error) {
        await connection.rollback()
        throw error
      }

    })
  }

  /**
   * 根据订单号查询订单
   */
  async getOrderByNumber(orderNumber) {
    const [orders] = await db.getDatabase().query('SELECT * FROM H5_orders WHERE order_number = ?', [orderNumber])

    if (orders.length === 0) {
      return null
    }

    const order = orders[0]

    // 获取订单商品，包含图片信息
    const [items] = await db.getDatabase().query(`
      SELECT
        oi.*,
        CASE
          WHEN p.is_new = 1 THEN (
            SELECT image_url FROM H5_newimages ni
            INNER JOIN H5_newtemplates nt ON ni.template_id = nt.id
            WHERE nt.brand_id = p.brand_id AND nt.model_id = p.model_id AND nt.color_id = p.color_id
            ORDER BY ni.is_primary DESC, ni.sort_order ASC
            LIMIT 1
          )
          ELSE (
            SELECT image_url FROM H5_images WHERE phone_id = oi.phone_id AND is_primary = TRUE LIMIT 1
          )
        END as image_url
      FROM H5_order_items oi
      LEFT JOIN phones p ON oi.phone_id = p.id
      WHERE oi.order_id = ?
    `, [order.id])

    // 解析 phone_info JSON 并添加到每个商品项
    const processedItems = items.map(item => {
      let phoneInfo = {}
      try {
        phoneInfo = typeof item.phone_info === 'string' ? JSON.parse(item.phone_info) : item.phone_info
      } catch (e) {
        log.error('解析 phone_info 失败:', e)
      }

      // 生成商品名称
      const productName = `${phoneInfo.brand || ''} ${phoneInfo.model || ''} ${phoneInfo.color || ''} ${phoneInfo.memory || ''}`.trim()

      return {
        ...item,
        phone_info: phoneInfo,
        product_name: productName,
        specs: `${phoneInfo.color || ''} ${phoneInfo.memory || ''}`.trim()
      }
    })

    return {
      ...order,
      items: processedItems
    }
  }

  /**
   * 根据手机号查询订单列表
   */
  async getOrdersByPhone(customer_phone, { page, page_size, customer_name }) {
    const offset = (page - 1) * page_size
    const normalizedName = String(customer_name || '').trim()
    const whereClause = normalizedName
      ? 'customer_phone = ? AND customer_name = ?'
      : 'customer_phone = ?'
    const filterParams = normalizedName ? [customer_phone, normalizedName] : [customer_phone]

    // 查询总数
    const [countResult] = await db.getDatabase().query(
      `SELECT COUNT(*) as total FROM H5_orders WHERE ${whereClause}`,
      filterParams
    )
    const total = Number(countResult[0].total || 0)

    // 查询数据
    const [orders] = await db.getDatabase().query(
      `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders
       WHERE ${whereClause}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
      [...filterParams, page_size, offset]
    )

    const total_pages = Math.ceil(total / page_size)

    // 如果没有订单，直接返回
    if (orders.length === 0) {
      return {
        data: [],
        page,
        page_size,
        total,
        total_pages,
        has_next: false,
        has_prev: page > 1
      }
    }

    // 提取所有订单ID
    const orderIds = orders.map(o => o.id)

    // 批量获取所有订单的商品信息（一次查询，避免 N+1）
    const [allItems] = await db.getDatabase().query(`
      SELECT
        ${selectFields(H5_ORDER_ITEM_FIELDS, 'oi')},
        CASE
          WHEN p.is_new = 1 THEN (
            SELECT image_url FROM H5_newimages ni
            INNER JOIN H5_newtemplates nt ON ni.template_id = nt.id
            WHERE nt.brand_id = p.brand_id AND nt.model_id = p.model_id AND nt.color_id = p.color_id
            ORDER BY ni.is_primary DESC, ni.sort_order ASC
            LIMIT 1
          )
          ELSE (
            SELECT image_url FROM H5_images WHERE phone_id = oi.phone_id AND is_primary = TRUE LIMIT 1
          )
        END as image_url
      FROM H5_order_items oi
      LEFT JOIN phones p ON oi.phone_id = p.id
      WHERE oi.order_id IN (?)
    `, [orderIds])

    // 在内存中按订单ID分组商品
    const itemsByOrder = {}
    allItems.forEach(item => {
      if (!itemsByOrder[item.order_id]) {
        itemsByOrder[item.order_id] = []
      }
      itemsByOrder[item.order_id].push(item)
    })

    // 组装订单和商品信息
    const ordersWithItems = orders.map(order => {
      const items = itemsByOrder[order.id] || []

      // 解析 phone_info JSON 并添加到每个商品项
      const processedItems = items.map(item => {
        let phoneInfo = {}
        try {
          phoneInfo = typeof item.phone_info === 'string' ? JSON.parse(item.phone_info) : item.phone_info
        } catch (e) {
          log.error('解析 phone_info 失败:', e)
        }

        // 生成商品名称
        const productName = `${phoneInfo.brand || ''} ${phoneInfo.model || ''} ${phoneInfo.color || ''} ${phoneInfo.memory || ''}`.trim()

        return {
          ...item,
          phone_info: phoneInfo,
          product_name: productName,
          specs: `${phoneInfo.color || ''} ${phoneInfo.memory || ''}`.trim()
        }
      })

      return {
        ...order,
        access_token: createOrderAccessToken(order),
        items: processedItems
      }
    })

    return {
      data: ordersWithItems,
      page,
      page_size,
      total,
      total_pages,
      has_next: page < total_pages,
      has_prev: page > 1
    }
  }

  /**
   * 获取 H5 客户的销售历史
   */
  async getSalesByCustomerId(customerId, { page, page_size }) {
    const offset = (page - 1) * page_size
    const database = this.database.getDatabase()
    const [countResult] = await database.query(
      'SELECT COUNT(*) as total FROM sales WHERE customer_id = ?',
      [customerId]
    )
    const total = Number(countResult[0].total || 0)

    const [sales] = await database.query(
      `SELECT
        s.id,
        s.invoice_number,
        s.sale_time as sale_time,
        s.sale_price,
        s.payment_method,
        st.name as store_name,
        u.name as operator_name,
        p.imei,
        p.serial_number,
        b.name as brand_name,
        m.name as model_name,
        c.name as color_name,
        p.is_new
       FROM sales s
       LEFT JOIN stores st ON s.store_id = st.id
       LEFT JOIN users u ON s.operator_id = u.id
       LEFT JOIN phones p ON s.phone_id = p.id
       LEFT JOIN brands b ON p.brand_id = b.id
       LEFT JOIN models m ON p.model_id = m.id
       LEFT JOIN colors c ON p.color_id = c.id
       WHERE s.customer_id = ?
       ORDER BY s.sale_time DESC, s.id DESC
       LIMIT ? OFFSET ?`,
      [customerId, page_size, offset]
    )

    const data = sales.map(sale => ({
      id: sale.id,
      invoice_number: sale.invoice_number ?? null,
      sale_time: sale.sale_time ?? null,
      sale_price: sale.sale_price === null || sale.sale_price === undefined ? null : Number(sale.sale_price),
      payment_method: sale.payment_method ?? null,
      store_name: sale.store_name ?? null,
      operator_name: sale.operator_name ?? null,
      imei: sale.imei ?? null,
      serial_number: sale.serial_number ?? null,
      // 名称列可能使用不同的 MySQL 排序规则，在响应映射时拼接。
      product_name: [sale.brand_name, sale.model_name, sale.color_name]
        .filter(name => typeof name === 'string').join(' ').trim() || null,
      brand_name: sale.brand_name ?? null,
      model_name: sale.model_name ?? null,
      color_name: sale.color_name ?? null,
      is_new: sale.is_new === null || sale.is_new === undefined ? null : Number(sale.is_new)
    }))

    return buildPaginationResult(data, page, page_size, total)
  }

  /**
   * 修改订单状态
   */
  async updateOrderStatus(orderId, status, adminId) {
    const order = await this.getH5OrderDetail(orderId)
    if (!order || order.status === status) return order

    let result
    switch (status) {
    case 'paid':
      result = await this.confirmUserPayment(order.order_number)
      break
    case 'pending':
      result = await this.rejectH5Order(orderId, adminId)
      break
    case 'shipped':
      result = await this.shipH5Order(orderId, { shipped_by: adminId })
      break
    case 'completed':
      result = await this.completeH5Order(orderId, adminId)
      break
    case 'cancelled':
      result = await this.cancelH5Order(orderId, adminId, '管理员取消')
      break
    case 'confirmed':
      result = await this.confirmH5Order(orderId, adminId)
      break
    default:
      throw Object.assign(new Error('无效的状态值'), { statusCode: 400 })
    }
    if (!result) throw orderStateConflict()
    return result
  }

  /**
   * 用户确认付款后保留设备占用，直到审核或取消。
   */
  async confirmUserPayment(orderNumber) {
    const database = this.database.getDatabase()
    return withConnection(database, async connection => {
      try {
        await connection.beginTransaction()
        const [orders] = await connection.query(
          'SELECT * FROM H5_orders WHERE order_number = ? AND status = "pending" FOR UPDATE',
          [orderNumber]
        )
        if (orders.length === 0) {
          await connection.rollback()
          return null
        }

        const order = orders[0]
        const [items] = await connection.query(
          'SELECT phone_id FROM H5_order_items WHERE order_id = ?',
          [order.id]
        )
        const phoneIds = items.map(item => item.phone_id)
        if (phoneIds.length && (await this.orderRepository.lockPhonesForOrder(connection, phoneIds)).length !== phoneIds.length) {
          throw orderStateConflict('订单商品已不可用')
        }

        // 取得设备锁后按数据库时间校验，付款与过期后的重新下单共用设备锁。
        const [updateResult] = await connection.query(
          'UPDATE H5_orders SET status = "paid", updated_at = NOW() WHERE id = ? AND status = "pending" AND (expires_at IS NULL OR expires_at > NOW())',
          [order.id]
        )
        if (updateResult.affectedRows !== 1) {
          throw orderStateConflict('订单已过期，无法确认支付')
        }

        const [updatedOrders] = await connection.query('SELECT * FROM H5_orders WHERE id = ?', [order.id])
        await connection.commit()
        return updatedOrders[0]
      } catch (error) {
        await connection.rollback()
        throw error
      }
    })
  }

  /**
   * 生成订单号
   */
  async generateOrderNumber(connection) {
    const date = formatBeijingDate(this.now())
    const prefix = `H5${date.replaceAll('-', '')}`
    const [[history]] = await connection.query(
      'SELECT MAX(CAST(SUBSTRING(order_number, 11) AS UNSIGNED)) AS sequence FROM H5_orders WHERE order_number LIKE ?',
      [`${prefix}%`]
    )
    return generateDailyDocumentNumber('H5', connection, date, 4, Number(history.sequence || 0))
  }

  // ============================================================================
  // 工具方法
  // ============================================================================

  /**
   * 解析配置值
   */
  /**
   * 获取聚合产品（按品牌+型号+颜色聚合）
   * 正确逻辑：先查询在库商品，然后匹配模板
   */
  async getAggregatedProducts(params = {}) {
    const {
      brand_id,
      model_id,
      is_new,
      color_id,
      memory_id,
      search,
      page = 1,
      page_size = 20,
      sort = 'created_at'
    } = params

    log.debug('[聚合商品] 查询参数:', { is_new, brand_id, model_id, color_id, search, page, page_size, sort })
    const startTime = Date.now()
    const database = this.database.getDatabase()

    // 诊断：检查数据库中全新机的情况
    if (is_new === true || is_new === undefined) {
      const diagnosticQuery = `
        SELECT
          COUNT(*) as total_new,
          COUNT(CASE WHEN p.model_id IS NULL THEN 1 END) as without_model,
          COUNT(CASE WHEN p.model_id IS NOT NULL THEN 1 END) as with_model,
          COUNT(CASE WHEN p.color_id IS NULL THEN 1 END) as without_color,
          COUNT(DISTINCT p.brand_id) as brands_count,
          COUNT(DISTINCT CONCAT(p.brand_id, '-', p.model_id)) as brand_model_count,
          GROUP_CONCAT(DISTINCT CONCAT(b.name, '-', COALESCE(m.name, 'NULL')) ORDER BY b.name, m.name SEPARATOR ', ') as models_list
        FROM phones p
        LEFT JOIN brands b ON p.brand_id = b.id
        LEFT JOIN models m ON p.model_id = m.id
        WHERE ${SHOP_AVAILABLE_PHONE_SQL} AND p.is_new = 1
        LIMIT 1000
      `
      const [diag] = await database.query(diagnosticQuery)
      log.debug('[聚合商品] 全新机诊断信息:', diag[0])

      // 检查具体的 iPhone 17/16 数据
      const iphoneQuery = `
        SELECT
          p.id,
          p.brand_id,
          b.name as brand_name,
          p.model_id,
          m.name as model_name,
          p.color_id,
          c.name as color_name,
          p.is_new,
          p.status
        FROM phones p
        LEFT JOIN brands b ON p.brand_id = b.id
        LEFT JOIN models m ON p.model_id = m.id
        LEFT JOIN colors c ON p.color_id = c.id
        WHERE ${SHOP_AVAILABLE_PHONE_SQL}
          AND p.is_new = 1
          AND (b.name LIKE '%iPhone%' OR m.name LIKE '%16%' OR m.name LIKE '%17%' OR m.name LIKE '%17%')
        ORDER BY b.name, m.name, c.name
        LIMIT 20
      `
      const [iphones] = await database.query(iphoneQuery)
      log.debug('[聚合商品] iPhone 16/17 全新机样例 (前20条):', iphones.map(p => ({
        id: p.id,
        brand: p.brand_name,
        model: p.model_name || '(model_id:' + p.model_id + ')',
        model_id: p.model_id,
        color: p.color_name,
        status: p.status
      })))
    }

    // 构建查询参数数组
    const queryParams = []
    const templateMemoryFilter = `
      AND (
        JSON_CONTAINS(t.memory_ids, ?)
        OR JSON_CONTAINS(t.memory_ids, ?)
        OR (
          COALESCE(JSON_LENGTH(t.memory_ids), 0) = 0
          AND (
            EXISTS (
              SELECT 1 FROM price_list pl
              WHERE pl.brand_id = t.brand_id AND pl.model_id = t.model_id AND pl.color_id = t.color_id
                AND pl.memory_id = ? AND pl.wholesale_price > 0
            )
            OR EXISTS (
              SELECT 1 FROM phones p
              LEFT JOIN H5_product hp ON hp.phone_id = p.id
              WHERE p.brand_id = t.brand_id AND p.model_id = t.model_id AND p.color_id = t.color_id
                AND p.memory_id = ? AND p.is_new = 1 AND ${SHOP_AVAILABLE_PHONE_SQL}
                AND (hp.is_published = 1 OR hp.is_published IS NULL)
            )
          )
        )
      )
    `
    const templateMemoryParams = [String(memory_id), JSON.stringify(String(memory_id)), memory_id, memory_id]
    let query

    // 排序映射
    const sortMap = {
      'created_at': 'CASE WHEN b.name = \'苹果\' THEN 0 ELSE 1 END, b.name, m.name, COALESCE(c.name, \'默认颜色\')',  // 苹果排最前，然后按品牌、型号排序
      'price_asc': 'MIN(COALESCE(h5.sale_price, p.sale_price)) ASC',     // 价格从低到高
      'price_desc': 'MIN(COALESCE(h5.sale_price, p.sale_price)) DESC'     // 价格从高到低
    }

    const orderClause = sortMap[sort] || sortMap['created_at']
    log.debug('[聚合商品] 排序方式:', sort, '->', orderClause)

    if (is_new === true) {
      // 全新机：从 H5_newtemplates 表查询（无论有无库存）
      query = `
        SELECT
          t.id as template_id,
          CONCAT(t.brand_id, '-', t.model_id, '-', t.color_id, '-1') as product_key,
          t.brand_id,
          b.name as brand_name,
          t.model_id,
          m.name as model_name,
          t.color_id,
          c.name as color_name,
          1 as is_new,
          t.is_published,
          (SELECT COUNT(*) FROM phones p
           LEFT JOIN H5_product hp ON p.id = hp.phone_id
           WHERE p.brand_id = t.brand_id
             AND p.model_id = t.model_id
             AND p.color_id = t.color_id
             AND p.is_new = 1
             AND ${SHOP_AVAILABLE_PHONE_SQL}
             AND (hp.is_published = 1 OR hp.is_published IS NULL)
          ) as total_stock,
          (SELECT MIN(pl.wholesale_price)
           FROM price_list pl
           WHERE pl.brand_id = t.brand_id
             AND pl.model_id = t.model_id
             AND pl.color_id = t.color_id
             AND pl.wholesale_price IS NOT NULL
             AND pl.wholesale_price > 0
          ) as min_price,
          (SELECT MAX(pl.wholesale_price)
           FROM price_list pl
           WHERE pl.brand_id = t.brand_id
             AND pl.model_id = t.model_id
             AND pl.color_id = t.color_id
             AND pl.wholesale_price IS NOT NULL
             AND pl.wholesale_price > 0
          ) as max_price,
          (SELECT p.id FROM phones p
           LEFT JOIN H5_product hp ON p.id = hp.phone_id
           WHERE p.brand_id = t.brand_id
             AND p.model_id = t.model_id
             AND p.color_id = t.color_id
             AND p.is_new = 1
             AND ${SHOP_AVAILABLE_PHONE_SQL}
             AND (hp.is_published = 1 OR hp.is_published IS NULL)
           ORDER BY p.id ASC LIMIT 1
          ) as first_phone_id,
          t.memory_ids,
          t.price_markup,
          t.price_markup_type
        FROM H5_newtemplates t
        LEFT JOIN brands b ON t.brand_id = b.id
        LEFT JOIN models m ON t.model_id = m.id
        LEFT JOIN colors c ON t.color_id = c.id
        WHERE t.is_active = TRUE AND t.is_published = 1
      `

      // 添加全新机的筛选条件
      if (brand_id) {
        query += ' AND t.brand_id = ?'
        queryParams.push(brand_id)
      }
      if (model_id) {
        query += ' AND t.model_id = ?'
        queryParams.push(model_id)
      }
      if (color_id) {
        query += ' AND t.color_id = ?'
        queryParams.push(color_id)
      }
      if (memory_id) {
        query += templateMemoryFilter
        queryParams.push(...templateMemoryParams)
      }
      if (search) {
        query += ' AND (b.name LIKE ? OR m.name LIKE ? OR c.name LIKE ? OR t.template_name LIKE ?)'
        const searchPattern = `%${search}%`
        queryParams.push(searchPattern, searchPattern, searchPattern, searchPattern)
      }

      query += ` ORDER BY ${orderClause}`

    } else if (is_new === false) {
      // 二手机：每台手机独立显示，不分组
      const conditions = []
      conditions.push(SHOP_AVAILABLE_PHONE_SQL)
      conditions.push('p.is_new = 0')
      conditions.push('(h5.is_published = 1 OR h5.is_published IS NULL)')

      if (brand_id) {
        conditions.push('p.brand_id = ?')
        queryParams.push(brand_id)
      }
      if (model_id) {
        conditions.push('p.model_id = ?')
        queryParams.push(model_id)
      }
      if (color_id) {
        conditions.push('p.color_id = ?')
        queryParams.push(color_id)
      }
      if (memory_id) {
        conditions.push('p.memory_id = ?')
        queryParams.push(memory_id)
      }
      if (search) {
        conditions.push('(b.name LIKE ? OR m.name LIKE ? OR c.name LIKE ? OR mem.size LIKE ? OR p.imei LIKE ?)')
        const searchPattern = `%${search}%`
        queryParams.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern)
      }

      query = `
        SELECT
          p.id as phone_id,
          CONCAT(p.brand_id, '-', COALESCE(p.model_id, 0), '-', COALESCE(p.color_id, 0), '-', p.id) as product_key,
          p.brand_id,
          b.name as brand_name,
          p.model_id,
          m.name as model_name,
          p.color_id,
          c.name as color_name,
          p.memory_id,
          0 as is_new,
          1 as total_stock,
          COALESCE(h5.sale_price, p.sale_price) as min_price,
          COALESCE(h5.sale_price, p.sale_price) as max_price,
          p.id as first_phone_id,
          NULL as imei,
          NULL as quality_grade,
          NULL as condition_grade,
          NULL as main_image
        FROM phones p
        LEFT JOIN H5_product h5 ON p.id = h5.phone_id
        LEFT JOIN brands b ON p.brand_id = b.id
        LEFT JOIN models m ON p.model_id = m.id
        LEFT JOIN colors c ON p.color_id = c.id
        LEFT JOIN memories mem ON p.memory_id = mem.id
        WHERE ${conditions.join(' AND ')}
        ORDER BY ${orderClause}
      `

    } else {
      // 混合查询（is_new === null）：全新机模板 + 在库二手机
      // 使用 UNION 合并两个查询，列必须完全一致
      let newPhonesQuery = `
        SELECT
          NULL as phone_id,
          t.id as template_id,
          CONCAT(t.brand_id, '-', t.model_id, '-', t.color_id, '-1') as product_key,
          t.brand_id,
          b.name as brand_name,
          t.model_id,
          m.name as model_name,
          t.color_id,
          c.name as color_name,
          NULL as memory_id,
          NULL as memory_name,
          1 as is_new,
          t.is_published,
          (SELECT COUNT(*) FROM phones p
           LEFT JOIN H5_product hp ON p.id = hp.phone_id
           WHERE p.brand_id = t.brand_id
             AND p.model_id = t.model_id
             AND p.color_id = t.color_id
             AND p.is_new = 1
             AND ${SHOP_AVAILABLE_PHONE_SQL}
             AND (hp.is_published = 1 OR hp.is_published IS NULL)
          ) as total_stock,
          (SELECT MIN(pl.wholesale_price)
           FROM price_list pl
           WHERE pl.brand_id = t.brand_id
             AND pl.model_id = t.model_id
             AND pl.color_id = t.color_id
             AND pl.wholesale_price IS NOT NULL
             AND pl.wholesale_price > 0
          ) as min_price,
          (SELECT MAX(pl.wholesale_price)
           FROM price_list pl
           WHERE pl.brand_id = t.brand_id
             AND pl.model_id = t.model_id
             AND pl.color_id = t.color_id
             AND pl.wholesale_price IS NOT NULL
             AND pl.wholesale_price > 0
          ) as max_price,
          (SELECT p.id FROM phones p
           LEFT JOIN H5_product hp ON p.id = hp.phone_id
           WHERE p.brand_id = t.brand_id
             AND p.model_id = t.model_id
             AND p.color_id = t.color_id
             AND p.is_new = 1
             AND ${SHOP_AVAILABLE_PHONE_SQL}
             AND (hp.is_published = 1 OR hp.is_published IS NULL)
           ORDER BY p.id ASC LIMIT 1
          ) as first_phone_id,
          NULL as imei,
          NULL as quality_grade,
          NULL as condition_grade,
          NULL as main_image,
          t.memory_ids,
          t.price_markup,
          t.price_markup_type
        FROM H5_newtemplates t
        LEFT JOIN brands b ON t.brand_id = b.id
        LEFT JOIN models m ON t.model_id = m.id
        LEFT JOIN colors c ON t.color_id = c.id
        WHERE t.is_active = TRUE AND t.is_published = 1
      `

      // 添加全新机的筛选条件
      if (brand_id) newPhonesQuery += ` AND t.brand_id = ${brand_id}`
      if (model_id) newPhonesQuery += ` AND t.model_id = ${model_id}`
      if (color_id) newPhonesQuery += ` AND t.color_id = ${color_id}`
      if (memory_id) {
        newPhonesQuery += templateMemoryFilter
        queryParams.push(...templateMemoryParams)
      }
      if (search) {
        const escapedSearch = database.escape(`%${search}%`)
        newPhonesQuery += ` AND (b.name LIKE ${escapedSearch} OR m.name LIKE ${escapedSearch} OR c.name LIKE ${escapedSearch} OR t.template_name LIKE ${escapedSearch})`
      }

      // 二手机查询（只在库，每台独立显示）
      let usedPhonesQuery = `
        SELECT
          p.id as phone_id,
          NULL as template_id,
          CONCAT(p.brand_id, '-', COALESCE(p.model_id, 0), '-', COALESCE(p.color_id, 0), '-', p.id) as product_key,
          p.brand_id,
          b.name as brand_name,
          p.model_id,
          m.name as model_name,
          p.color_id,
          c.name as color_name,
          p.memory_id,
          NULL as memory_name,
          0 as is_new,
          NULL as is_published,
          1 as total_stock,
          COALESCE(h5.sale_price, p.sale_price) as min_price,
          COALESCE(h5.sale_price, p.sale_price) as max_price,
          p.id as first_phone_id,
          NULL as imei,
          NULL as quality_grade,
          NULL as condition_grade,
          NULL as main_image,
          NULL as memory_ids,
          NULL as price_markup,
          NULL as price_markup_type
        FROM phones p
        LEFT JOIN H5_product h5 ON p.id = h5.phone_id
        LEFT JOIN brands b ON p.brand_id = b.id
        LEFT JOIN models m ON p.model_id = m.id
        LEFT JOIN colors c ON p.color_id = c.id
        LEFT JOIN memories mem ON p.memory_id = mem.id
        WHERE ${SHOP_AVAILABLE_PHONE_SQL} AND p.is_new = 0 AND (h5.is_published = 1 OR h5.is_published IS NULL)
      `

      // 添加二手机的筛选条件
      if (brand_id) usedPhonesQuery += ` AND p.brand_id = ${brand_id}`
      if (model_id) usedPhonesQuery += ` AND p.model_id = ${model_id}`
      if (color_id) usedPhonesQuery += ` AND p.color_id = ${color_id}`
      if (memory_id) {
        usedPhonesQuery += ' AND p.memory_id = ?'
        queryParams.push(memory_id)
      }
      if (search) {
        const escapedSearch = database.escape(`%${search}%`)
        usedPhonesQuery += ` AND (b.name LIKE ${escapedSearch} OR m.name LIKE ${escapedSearch} OR c.name LIKE ${escapedSearch} OR mem.size LIKE ${escapedSearch} OR p.imei LIKE ${escapedSearch})`
      }

      // 组合查询
      query = `
        ${newPhonesQuery}
        UNION ALL
        ${usedPhonesQuery}
        ORDER BY
          CASE WHEN brand_name = '苹果' THEN 0 ELSE 1 END,
          brand_name, model_name, COALESCE(color_name, '默认颜色')
      `
    }

    const queryStartTime = Date.now()
    const [products] = await database.query(query, queryParams)
    log.debug('[聚合商品] 查询到', products.length, '个商品, 耗时:', Date.now() - queryStartTime, 'ms')

    // 输出前几个商品的详细信息用于调试
    if (products.length > 0) {
      log.debug('[聚合商品] 前5个商品分组示例:', products.slice(0, 5).map(p => ({
        brand: p.brand_name,
        model: p.model_name,
        color: p.color_name,
        is_new: p.is_new,
        stock: p.total_stock,
        min_price: p.min_price
      })))
    }

    if (products.length === 0) {
      log.debug('[聚合商品] 没有查询到任何商品，请检查数据库中是否有符合条件的全新机')
      return buildPaginationResult([], page, page_size, 0)
    }

    // 聚合列表中的全新机也必须按颜色模板计算商城价，不能直接返回销售报价字段。
    await this.applyH5TemplatePricing(products.filter(product => Number(product.is_new) === 1), database)

    // 处理全新机：查询模板图片
    const newProducts = products.filter(p => p.is_new === 1 || p.is_new === '1')
    log.debug('[聚合商品] 全新机数量:', newProducts.length)

    if (newProducts.length > 0) {
      // 全新机已经有 template_id，只需要查询图片
      const templateIds = newProducts.map(p => p.template_id).filter(id => id)

      if (templateIds.length > 0) {
        const [images] = await database.query(`
          SELECT image_url, template_id
          FROM H5_newimages
          WHERE template_id IN (${templateIds.map(() => '?').join(',')})
            AND is_primary = 1
        `, templateIds)
        log.debug('[聚合商品] 查询模板图片, 找到', images.length, '张图片')

        const imageMap = new Map()
        images.forEach(img => {
          imageMap.set(img.template_id, img.image_url)
        })

        // 为全新机添加主图
        newProducts.forEach(product => {
          product.main_image = imageMap.get(product.template_id) || null
        })
      }

      // 查询 price_list 价格（如果当前没有价格）
      const needPriceProducts = newProducts.filter(p => !p.min_price || p.min_price === 'null')
      if (needPriceProducts.length > 0) {
        const brandIds = [...new Set(needPriceProducts.map(p => p.brand_id))]
        const modelIds = [...new Set(needPriceProducts.map(p => p.model_id))]
        const colorIds = [...new Set(needPriceProducts.map(p => p.color_id))]

        if (brandIds.length > 0) {
          const [prices] = await database.query(`
            SELECT
              pl.brand_id,
              pl.model_id,
              pl.color_id,
              MIN(pl.wholesale_price) as min_price,
              MAX(pl.wholesale_price) as max_price
            FROM price_list pl
            WHERE pl.brand_id IN (${brandIds.map(() => '?').join(',')})
              AND pl.model_id IN (${modelIds.map(() => '?').join(',')})
              AND pl.color_id IN (${colorIds.map(() => '?').join(',')})
              AND pl.wholesale_price IS NOT NULL AND pl.wholesale_price > 0
            GROUP BY pl.brand_id, pl.model_id, pl.color_id
          `, [...brandIds, ...modelIds, ...colorIds])

          const priceMap = new Map()
          prices.forEach(p => {
            const key = `${p.brand_id}-${p.model_id}-${p.color_id}`
            priceMap.set(key, p)
          })

          needPriceProducts.forEach(product => {
            const key = `${product.brand_id}-${product.model_id}-${product.color_id}`
            const price = priceMap.get(key)
            if (price) {
              product.min_price = price.min_price
              product.max_price = price.max_price
            }
          })
        }
      }
    }

    // 为二手机批量查询图片
    const usedProducts = products.filter(p => p.is_new === 0 || p.is_new === '0')
    log.debug('[聚合商品] 二手机数量:', usedProducts.length)

    if (usedProducts.length > 0) {
      const usedImageStartTime = Date.now()

      // 获取所有二手机的 first_phone_id
      const phoneIds = usedProducts.map(p => p.first_phone_id).filter(id => id)

      if (phoneIds.length > 0) {
        // 批量查询二手机的主图
        const [usedImages] = await database.query(`
          SELECT image_url, phone_id
          FROM h5_images
          WHERE phone_id IN (${phoneIds.map(() => '?').join(',')})
            AND is_primary = 1
        `, phoneIds)

        log.debug('[聚合商品] 查询二手机图片耗时:', Date.now() - usedImageStartTime, 'ms, 找到', usedImages.length, '张主图')

        // 创建图片映射
        const usedImageMap = new Map()
        usedImages.forEach(img => {
          usedImageMap.set(img.phone_id, img.image_url)
        })

        // 为二手机添加主图
        usedProducts.forEach(product => {
          if (product.first_phone_id && usedImageMap.has(product.first_phone_id)) {
            product.main_image = usedImageMap.get(product.first_phone_id)
          }
        })
      }

      // 批量查询内存名称
      const memoryIds = usedProducts.map(p => p.memory_id).filter(id => id)
      if (memoryIds.length > 0) {
        const [memories] = await database.query(`
          SELECT id, size as name
          FROM memories
          WHERE id IN (${memoryIds.map(() => '?').join(',')})
        `, memoryIds)

        const memoryMap = new Map()
        memories.forEach(mem => {
          memoryMap.set(mem.id, mem.name)
        })

        // 为二手机添加内存名称
        usedProducts.forEach(product => {
          if (product.memory_id && memoryMap.has(product.memory_id)) {
            product.memory_name = memoryMap.get(product.memory_id)
          }
        })
      }
    }

    // 分页处理
    const total = products.length
    const offset = (page - 1) * page_size
    const paginatedProducts = products.slice(offset, offset + Number.parseInt(String(page_size), 10))

    log.debug('[聚合商品] 返回结果:', {
      total,
      page,
      page_size,
      count: paginatedProducts.length,
      has_next: (offset + Number.parseInt(String(page_size), 10)) < total,
      totalTime: Date.now() - startTime
    })

    return buildPaginationResult(paginatedProducts, page, page_size, total)
  }

  /**
   * 获取二手机产品（不聚合，每个商品独立显示）
   */
  async getUsedProducts({ brand_id, model_id, color_id, page = 1, page_size = 20 }) {
    const offset = (page - 1) * page_size
    const conditions = [SHOP_AVAILABLE_PHONE_SQL, 'p.is_new = 0']
    const queryParams = []

    if (brand_id) {
      conditions.push('p.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('p.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('p.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`

    // 查询总数
    const countQuery = `
      SELECT COUNT(*) as total
      FROM phones p
      ${whereClause}
    `
    const [countResult] = await db.getDatabase().query(countQuery, queryParams)
    const total = countResult[0].total

    // 查询商品数据
    const query = `
      SELECT
        p.id,
        p.imei,
        p.brand_id,
        b.name as brand_name,
        p.model_id,
        m.name as model_name,
        p.color_id,
        c.name as color_name,
        p.memory_id,
        mem.size as memory_name,
        p.is_new,
        COALESCE(h5.sale_price, p.sale_price) as sale_price,
        p.quality_grade,
        p.status,
        (SELECT image_url FROM H5_images hi
         WHERE hi.phone_id = p.id
         ORDER BY hi.is_primary DESC, hi.sort_order ASC, hi.id ASC
         LIMIT 1) as main_image
      FROM phones p
      LEFT JOIN H5_product h5 ON p.id = h5.phone_id
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN models m ON p.model_id = m.id
      LEFT JOIN colors c ON p.color_id = c.id
      LEFT JOIN memories mem ON p.memory_id = mem.id
      ${whereClause}
      ORDER BY p.inventory_time DESC
      LIMIT ? OFFSET ?
    `

    queryParams.push(Number.parseInt(String(page_size), 10), Number.parseInt(String(offset), 10))
    const [products] = await db.getDatabase().query(query, queryParams)

    return buildPaginationResult(products, page, page_size, total)
  }

  /**
   * 获取二手机总数
   */
  async getUsedProductsCount({ brand_id, model_id, color_id }) {
    const conditions = [SHOP_AVAILABLE_PHONE_SQL, 'p.is_new = 0']
    const queryParams = []

    if (brand_id) {
      conditions.push('p.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('p.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('p.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`

    const query = `
      SELECT COUNT(*) as total
      FROM phones p
      ${whereClause}
    `

    const [result] = await db.getDatabase().query(query, queryParams)
    return result[0].total
  }

  /**
   * 获取聚合的二手机产品（已废弃，二手机不再聚合）
   */
  async getAggregatedUsedProducts({ brand_id, model_id, color_id }) {
    const conditions = [SHOP_AVAILABLE_PHONE_SQL, 'p.is_new = 0']
    const queryParams = []

    if (brand_id) {
      conditions.push('p.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('p.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('p.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`

    const query = `
      SELECT
        CONCAT(p.brand_id, '-', COALESCE(p.model_id, 0), '-', COALESCE(p.color_id, 0), '-', p.is_new) as product_key,
        p.brand_id,
        COALESCE(b.name, '未知品牌') as brand_name,
        '' as brand_icon,
        p.model_id,
        COALESCE(m.name, '未知型号') as model_name,
        p.color_id,
        COALESCE(c.name, '默认颜色') as color_name,
        p.is_new,
        MIN(COALESCE(h5.sale_price, p.sale_price)) as min_price,
        MAX(COALESCE(h5.sale_price, p.sale_price)) as max_price,
        COUNT(*) as total_stock,
        (SELECT image_url FROM H5_images hi
         INNER JOIN phones p2 ON hi.phone_id = p2.id
         WHERE p2.brand_id = p.brand_id AND COALESCE(p2.model_id, 0) = COALESCE(p.model_id, 0) AND COALESCE(p2.color_id, 0) = COALESCE(p.color_id, 0)
         ORDER BY hi.is_primary DESC, hi.sort_order ASC, hi.id ASC
         LIMIT 1) as main_image
      FROM phones p
      LEFT JOIN H5_product h5 ON p.id = h5.phone_id
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN models m ON p.model_id = m.id
      LEFT JOIN colors c ON p.color_id = c.id
      ${whereClause}
      GROUP BY p.brand_id, COALESCE(p.model_id, 0), COALESCE(p.color_id, 0), p.is_new, COALESCE(b.name, '未知品牌'), COALESCE(m.name, '未知型号'), COALESCE(c.name, '默认颜色')
      ORDER BY COALESCE(b.name, '未知品牌'), COALESCE(m.name, '未知型号'), COALESCE(c.name, '默认颜色')
    `

    const [products] = await db.getDatabase().query(query, queryParams)

    // 为每个聚合产品查询可用的内存选项
    const result = await Promise.all(products.map(async (product) => {
      const memoryQuery = `
        SELECT
          p.memory_id,
          COALESCE(mem.size, '标准版') as memory_name,
          COUNT(*) as stock_count,
          MIN(COALESCE(h5.sale_price, p.sale_price)) as price
        FROM phones p
        LEFT JOIN H5_product h5 ON p.id = h5.phone_id
        LEFT JOIN memories mem ON p.memory_id = mem.id
        WHERE p.brand_id = ? AND COALESCE(p.model_id, 0) = COALESCE(?, 0) AND COALESCE(p.color_id, 0) = COALESCE(?, 0)
          AND p.is_new = 0 AND ${SHOP_AVAILABLE_PHONE_SQL}
          AND (h5.is_published = 1 OR h5.is_published IS NULL)
        GROUP BY p.memory_id, COALESCE(mem.size, '标准版')
        ORDER BY COALESCE(mem.sort_order, 999) ASC, COALESCE(mem.size, '标准版') ASC
      `

      const [memories] = await db.getDatabase().query(memoryQuery, [
        product.brand_id,
        product.model_id,
        product.color_id
      ])

      return {
        ...product,
        memories: memories.map(m => ({
          id: m.memory_id,
          name: m.memory_name,
          stock: m.stock_count,
          price: m.price
        }))
      }
    }))

    return result
  }

  /**
   * 获取聚合的全新机产品（从phones表查询，然后匹配H5_newtemplates表获取图文和价格）
   * 优化版本：使用批量查询减少数据库查询次数
   */
  async getAggregatedNewProducts({ brand_id, model_id, color_id }) {
    log.debug('[getAggregatedNewProducts] 查询参数:', { brand_id, model_id, color_id })

    // 第一步：从phones表查询所有在库的全新机（按品牌+型号+颜色分组）
    const conditions = [SHOP_AVAILABLE_PHONE_SQL, 'p.is_new = 1']
    const queryParams = []

    if (brand_id) {
      conditions.push('p.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('p.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('p.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`

    // 查询在库全新机的分组数据（按品牌+型号+颜色聚合）
    const query = `
      SELECT
        CONCAT(p.brand_id, '-', p.model_id, '-', COALESCE(p.color_id, 0), '-1') as product_key,
        p.brand_id,
        b.name as brand_name,
        '' as brand_icon,
        p.model_id,
        m.name as model_name,
        p.color_id,
        COALESCE(c.name, '默认颜色') as color_name,
        1 as is_new,
        COUNT(*) as total_stock,
        MIN(p.id) as first_phone_id
      FROM phones p
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN models m ON p.model_id = m.id
      LEFT JOIN colors c ON p.color_id = c.id
      ${whereClause}
      GROUP BY p.brand_id, p.model_id, p.color_id, b.name, m.name, c.name
      ORDER BY b.name, m.name, COALESCE(c.name, '默认颜色')
      LIMIT 1000
    `

    const [products] = await db.getDatabase().query(query, queryParams)
    log.debug('[getAggregatedNewProducts] 从phones表查询到', products.length, '个商品组合')

    if (products.length === 0) {
      return []
    }

    // 批量查询模板
    const brandIds = [...new Set(products.map(p => p.brand_id))]
    const modelIds = [...new Set(products.map(p => p.model_id))]
    const colorIds = [...new Set(products.map(p => p.color_id))]

    // 批量查询所有匹配的模板
    const _templatePlaceholders = products.map(() => '(?, ?, ?)').join(',')
    const templateParams = products.flatMap(p => [p.brand_id, p.model_id, p.color_id])

    const [templates] = await db.getDatabase().query(`
      SELECT id, brand_id, model_id, color_id, memory_ids
      FROM H5_newtemplates
      WHERE is_active = TRUE
        AND (brand_id, model_id, color_id) IN (
          SELECT brand_id, model_id, color_id
          FROM (SELECT ${products.map(() => '(? AS brand_id, ? AS model_id, ? AS color_id)').join(' UNION ALL ')}) AS temp
        )
    `, templateParams)

    // 创建模板查找映射
    const templateMap = new Map()
    templates.forEach(t => {
      const key = `${t.brand_id}-${t.model_id}-${t.color_id}`
      templateMap.set(key, t)
    })

    // 批量查询价格
    const [prices] = await db.getDatabase().query(`
      SELECT
        pl.brand_id,
        pl.model_id,
        pl.color_id,
        MIN(pl.wholesale_price) as min_price,
        MAX(pl.wholesale_price) as max_price
      FROM price_list pl
      WHERE pl.brand_id IN (${brandIds.map(() => '?').join(',')})
        AND pl.model_id IN (${modelIds.map(() => '?').join(',')})
        AND pl.color_id IN (${colorIds.map(() => '?').join(',')})
        AND pl.wholesale_price IS NOT NULL AND pl.wholesale_price > 0
      GROUP BY pl.brand_id, pl.model_id, pl.color_id
    `, [...brandIds, ...modelIds, ...colorIds])

    // 创建价格查找映射
    const priceMap = new Map()
    prices.forEach(p => {
      const key = `${p.brand_id}-${p.model_id}-${p.color_id}`
      priceMap.set(key, p)
    })

    // 批量查询图片（从模板）
    const templateIds = templates.map(t => t.id)
    const imageMap = new Map()

    if (templateIds.length > 0) {
      const [images] = await db.getDatabase().query(`
        SELECT image_url, template_id
        FROM H5_newimages
        WHERE template_id IN (${templateIds.map(() => '?').join(',')})
          AND is_primary = 1
      `, templateIds)

      images.forEach(img => {
        imageMap.set(img.template_id, img.image_url)
      })
    }

    // 处理每个产品
    const result = products.map(product => {
      const key = `${product.brand_id}-${product.model_id}-${product.color_id}`
      const template = templateMap.get(key)
      const price = priceMap.get(key)

      product.template_id = template ? template.id : null
      product.memory_ids = template ? template.memory_ids : null
      product.min_price = price ? (price.min_price || 0) : 0
      product.max_price = price ? (price.max_price || 0) : 0

      // 查询主图
      if (template && imageMap.has(template.id)) {
        product.main_image = imageMap.get(template.id)
      } else if (product.first_phone_id) {
        // 使用占位符，稍后批量查询
        product.main_image = null
      }

      // 清理临时字段
      delete product.first_phone_id

      return product
    })

    await this.applyH5TemplatePricing(result)

    // 批量查询没有模板的商品的图片（从H5_images）
    const productsWithoutTemplate = result.filter(p => !p.template_id && !p.main_image)
    if (productsWithoutTemplate.length > 0) {
      // 重新查询这些商品的phone_ids
      const _phoneIdPlaceholders = productsWithoutTemplate.map(() => '?').join(',')
      const [phoneImages] = await db.getDatabase().query(`
        SELECT hi.image_url, hi.phone_id,
          p.brand_id, p.model_id, p.color_id
        FROM H5_images hi
        INNER JOIN phones p ON hi.phone_id = p.id
        WHERE hi.phone_id IN (
          SELECT MIN(p.id) as phone_id
          FROM phones p
          WHERE (${productsWithoutTemplate.map(() => 'p.brand_id = ? AND p.model_id = ? AND p.color_id = ?').join(') OR (')})
          GROUP BY p.brand_id, p.model_id, p.color_id
        )
        AND hi.is_primary = 1
      `, productsWithoutTemplate.flatMap(p => [p.brand_id, p.model_id, p.color_id]))

      phoneImages.forEach(img => {
        const _key = `${img.brand_id}-${img.model_id}-${img.color_id}`
        const product = result.find(p =>
          p.brand_id === img.brand_id &&
          p.model_id === img.model_id &&
          p.color_id === img.color_id
        )
        if (product) {
          product.main_image = img.image_url
        }
      })
    }

    log.debug('[getAggregatedNewProducts] 处理完成，返回', result.length, '个商品')
    return result
  }

  /**
   * 从H5_newtemplates表获取全新机（用于聚合查询）
   */
  async getNewTemplatesForAggregation({ brand_id, model_id, color_id }) {
    const conditions = ['t.is_active = TRUE']
    const queryParams = []

    if (brand_id) {
      conditions.push('t.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('t.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('t.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`
    log.debug('[getNewTemplatesForAggregation] SQL条件:', whereClause)
    log.debug('[getNewTemplatesForAggregation] 查询参数:', queryParams)

    const query = `
      SELECT
        CONCAT(t.brand_id, '-', t.model_id, '-', COALESCE(t.color_id, 0), '-1') as product_key,
        t.brand_id,
        b.name as brand_name,
        '' as brand_icon,
        t.model_id,
        m.name as model_name,
        t.color_id,
        COALESCE(c.name, '默认颜色') as color_name,
        1 as is_new,
        (SELECT MIN(pl.wholesale_price)
         FROM price_list pl
         WHERE pl.brand_id = t.brand_id AND pl.model_id = t.model_id AND pl.color_id = t.color_id
           AND (t.memory_ids IS NULL OR JSON_CONTAINS(t.memory_ids, CAST(pl.memory_id AS JSON)))
           AND pl.wholesale_price IS NOT NULL AND pl.wholesale_price > 0
        ) as min_price,
        (SELECT MAX(pl.wholesale_price)
         FROM price_list pl
         WHERE pl.brand_id = t.brand_id AND pl.model_id = t.model_id AND pl.color_id = t.color_id
           AND (t.memory_ids IS NULL OR JSON_CONTAINS(t.memory_ids, CAST(pl.memory_id AS JSON)))
           AND pl.wholesale_price IS NOT NULL AND pl.wholesale_price > 0
        ) as max_price,
        (SELECT COUNT(*) FROM phones p LEFT JOIN H5_product h5 ON p.id = h5.phone_id
         WHERE p.brand_id = t.brand_id AND p.model_id = t.model_id AND p.color_id = t.color_id
           AND p.is_new = 1 AND ${SHOP_AVAILABLE_PHONE_SQL} AND (h5.is_published = 1 OR h5.is_published IS NULL)) as total_stock,
        (SELECT image_url FROM H5_newimages ni
         WHERE ni.template_id = t.id AND ni.is_primary = 1
         LIMIT 1) as main_image,
        t.id as template_id,
        t.memory_ids,
        t.price_markup,
        t.price_markup_type
      FROM H5_newtemplates t
      LEFT JOIN brands b ON t.brand_id = b.id
      LEFT JOIN models m ON t.model_id = m.id
      LEFT JOIN colors c ON t.color_id = c.id
      ${whereClause}
      ORDER BY t.sort_order ASC, m.name, COALESCE(c.name, '默认颜色')
    `

    const [products] = await db.getDatabase().query(query, queryParams)

    log.debug('[getNewTemplatesForAggregation] 查询结果数量:', products.length)
    if (products.length > 0) {
      log.debug('[getNewTemplatesForAggregation] 样本数据:', products.slice(0, 3).map(p => ({
        brand: p.brand_name,
        model: p.model_name,
        color: p.color_name
      })))
    }

    // 为每个模板获取内存选项和图片
    const result = await Promise.all(products.map(async (product) => {
      let memoryList = null
      if (product.memory_ids) {
        try {
          memoryList = typeof product.memory_ids === 'string' ? JSON.parse(product.memory_ids) : product.memory_ids
        } catch (error) {
          log.error('[聚合全新机] 解析 memory_ids 失败:', product.memory_ids, error)
        }
      }

      // 获取该模板的所有图片
      const [images] = await db.getDatabase().query(
        'SELECT image_url FROM H5_newimages WHERE template_id = ? ORDER BY is_primary DESC, sort_order ASC',
        [product.template_id]
      )
      const imageList = images.map(img => img.image_url)

      let whereClause = 'AND pl.brand_id = ? AND pl.model_id = ? AND pl.color_id = ?'
      const queryParams = [product.brand_id, product.model_id, product.color_id]

      if (memoryList && memoryList.length > 0) {
        whereClause += ` AND pl.memory_id IN (${memoryList.map(() => '?').join(',')})`
        queryParams.push(...memoryList)
      }

      const memoryQuery = `
        SELECT pl.memory_id, mem.size as memory_name,
               pl.wholesale_price as base_price,
               (SELECT COUNT(*) FROM phones p LEFT JOIN H5_product h5 ON p.id = h5.phone_id
                WHERE p.brand_id = ? AND p.model_id = ? AND p.color_id = ? AND p.memory_id = pl.memory_id
                  AND p.is_new = 1 AND ${SHOP_AVAILABLE_PHONE_SQL} AND (h5.is_published = 1 OR h5.is_published IS NULL)) as stock_count
        FROM price_list pl
        LEFT JOIN memories mem ON pl.memory_id = mem.id
        WHERE 1=1 ${whereClause}
          AND pl.wholesale_price IS NOT NULL AND pl.wholesale_price > 0
        ORDER BY pl.memory_id
      `

      const [memories] = await db.getDatabase().query(memoryQuery, [
        product.brand_id, product.model_id, product.color_id, ...queryParams
      ])

      const pricedMemories = memories.map(memory => ({
        ...memory,
        price: pricingService.calculateH5PriceByTemplate(memory.base_price, product)
      }))

      return {
        ...product,
        images: imageList,
        memories: pricedMemories.map(m => ({
          id: m.memory_id,
          name: m.memory_name,
          stock: m.stock_count,
          price: m.price
        })),
        min_price: pricedMemories.length > 0 ? Math.min(...pricedMemories.map(m => Number(m.price))) : 0,
        max_price: pricedMemories.length > 0 ? Math.max(...pricedMemories.map(m => Number(m.price))) : 0
      }
    }))

    return result
  }

  /**
   * 获取二手机聚合总数
   */
  async getAggregatedUsedCount({ brand_id, model_id, color_id }) {
    const conditions = [SHOP_AVAILABLE_PHONE_SQL, 'p.is_new = 0']
    const queryParams = []

    if (brand_id) {
      conditions.push('p.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('p.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('p.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`

    const query = `
      SELECT COUNT(DISTINCT CONCAT(p.brand_id, '-', p.model_id, '-', COALESCE(p.color_id, 0))) as total
      FROM phones p
      ${whereClause}
    `

    const [result] = await db.getDatabase().query(query, queryParams)
    return result[0].total
  }

  /**
   * 获取全新机聚合总数（从phones表查询在库全新机的分组数量）
   */
  async getAggregatedNewCount({ brand_id, model_id, color_id }) {
    const conditions = [SHOP_AVAILABLE_PHONE_SQL, 'p.is_new = 1']
    const queryParams = []

    if (brand_id) {
      conditions.push('p.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('p.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('p.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`

    // 查询按品牌+型号+颜色分组的数量
    const query = `
      SELECT COUNT(DISTINCT CONCAT(p.brand_id, '-', p.model_id, '-', COALESCE(p.color_id, 0))) as total
      FROM phones p
      ${whereClause}
    `

    const [result] = await db.getDatabase().query(query, queryParams)
    return result[0].total
  }

  /**
   * 获取模板全新机数量
   */
  async getNewTemplateCount({ brand_id, model_id, color_id }) {
    const conditions = ['t.is_active = TRUE']
    const queryParams = []

    if (brand_id) {
      conditions.push('t.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('t.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('t.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`

    const query = `
      SELECT COUNT(*) as total
      FROM H5_newtemplates t
      ${whereClause}
    `

    const [result] = await db.getDatabase().query(query, queryParams)
    return result[0].total
  }

  /**
   * 获取phones表全新机数量
   */
  async getNewPhoneCount({ brand_id, model_id, color_id }) {
    const conditions = [SHOP_AVAILABLE_PHONE_SQL, 'p.is_new = 1']
    const queryParams = []

    if (brand_id) {
      conditions.push('p.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('p.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('p.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`

    const query = `
      SELECT COUNT(DISTINCT CONCAT(p.brand_id, '-', COALESCE(p.model_id, 0), '-', COALESCE(p.color_id, 0))) as total
      FROM phones p
      ${whereClause}
    `

    const [result] = await db.getDatabase().query(query, queryParams)
    return result[0].total
  }

  /**
   * 从phones表获取全新机聚合数据
   */
  async getNewProductsFromPhones({ brand_id, model_id, color_id }) {
    const conditions = [SHOP_AVAILABLE_PHONE_SQL, 'p.is_new = 1']
    const queryParams = []

    if (brand_id) {
      conditions.push('p.brand_id = ?')
      queryParams.push(brand_id)
    }
    if (model_id) {
      conditions.push('p.model_id = ?')
      queryParams.push(model_id)
    }
    if (color_id) {
      conditions.push('p.color_id = ?')
      queryParams.push(color_id)
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`
    log.debug('[getNewProductsFromPhones] SQL条件:', whereClause)

    const query = `
      SELECT
        CONCAT(p.brand_id, '-', COALESCE(p.model_id, 0), '-', COALESCE(p.color_id, 0), '-1') as product_key,
        p.brand_id,
        COALESCE(b.name, '未知品牌') as brand_name,
        '' as brand_icon,
        COALESCE(p.model_id, 0) as model_id,
        COALESCE(m.name, '未知型号') as model_name,
        COALESCE(p.color_id, 0) as color_id,
        COALESCE(c.name, '默认颜色') as color_name,
        p.is_new,
        MIN(pl.wholesale_price) as min_price,
        MAX(pl.wholesale_price) as max_price,
        COUNT(*) as total_stock,
        (SELECT image_url FROM H5_images hi
         INNER JOIN phones p2 ON hi.phone_id = p2.id
         WHERE p2.brand_id = p.brand_id AND COALESCE(p2.model_id, 0) = COALESCE(p.model_id, 0) AND COALESCE(p2.color_id, 0) = COALESCE(p.color_id, 0)
         ORDER BY hi.is_primary DESC
         LIMIT 1) as main_image
      FROM phones p
      LEFT JOIN H5_product h5 ON p.id = h5.phone_id
      LEFT JOIN brands b ON p.brand_id = b.id
      LEFT JOIN models m ON p.model_id = m.id
      LEFT JOIN colors c ON p.color_id = c.id
      LEFT JOIN price_list pl ON pl.brand_id = p.brand_id
        AND pl.model_id = p.model_id
        AND pl.color_id = p.color_id
        AND pl.memory_id = p.memory_id
      ${whereClause}
      GROUP BY p.brand_id, COALESCE(p.model_id, 0), COALESCE(p.color_id, 0), p.is_new, COALESCE(b.name, '未知品牌'), COALESCE(m.name, '未知型号'), COALESCE(c.name, '默认颜色')
      ORDER BY COALESCE(b.name, '未知品牌'), COALESCE(m.name, '未知型号'), COALESCE(c.name, '默认颜色')
    `

    const [products] = await db.getDatabase().query(query, queryParams)

    const h5PriceMap = await this.getH5TemplatePriceMap(products)
    products.forEach(product => {
      const rows = this.getH5TemplatePriceRows(product, h5PriceMap)
      product.min_price = rows.length > 0 ? Math.min(...rows.map(row => Number(row.sale_price))) : 0
      product.max_price = rows.length > 0 ? Math.max(...rows.map(row => Number(row.sale_price))) : 0
    })

    // 为每个聚合产品查询可用的内存选项
    const result = await Promise.all(products.map(async (product) => {
      const memoryQuery = `
        SELECT
          p.memory_id,
          COALESCE(mem.size, '标准版') as memory_name,
          COUNT(*) as stock_count,
          MIN(pl.wholesale_price) as base_price
        FROM phones p
        LEFT JOIN H5_product h5 ON p.id = h5.phone_id
        LEFT JOIN memories mem ON p.memory_id = mem.id
        LEFT JOIN price_list pl ON pl.brand_id = p.brand_id
          AND pl.model_id = p.model_id
          AND pl.color_id = p.color_id
          AND pl.memory_id = p.memory_id
        WHERE p.brand_id = ? AND COALESCE(p.model_id, 0) = COALESCE(?, 0) AND COALESCE(p.color_id, 0) = COALESCE(?, 0)
          AND p.is_new = 1 AND ${SHOP_AVAILABLE_PHONE_SQL} AND (h5.is_published = 1 OR h5.is_published IS NULL)
        GROUP BY p.memory_id, COALESCE(mem.size, '标准版')
        ORDER BY COALESCE(mem.sort_order, 999) ASC, COALESCE(mem.size, '标准版') ASC
      `

      const [memories] = await db.getDatabase().query(memoryQuery, [
        product.brand_id,
        product.model_id,
        product.color_id
      ])

      return {
        ...product,
        memories: memories.map(m => ({
          id: m.memory_id,
          name: m.memory_name,
          stock: m.stock_count,
          price: pricingService.calculateH5PriceByTemplate(
            m.base_price,
            h5PriceMap.get(`${product.brand_id}:${product.model_id}:${product.color_id}`)?.template
          )
        }))
      }
    }))

    return result
  }

  /**
   * 获取聚合产品的详细库存分布（指定内存）
   * 用于用户选择内存后查看具体店铺库存
   */
  async getProductStockDistribution(brand_id, model_id, color_id, memory_id, is_new) {
    const query = `
      SELECT
        p.id as phone_id,
        p.brand_id,
        p.model_id,
        p.color_id,
        p.memory_id,
        p.is_new,
        p.imei,
        p.store_id,
        s.name as store_name,
        s.location as store_address,
        s.phone as store_phone,
        p.quality_grade,
        CASE
          WHEN p.is_new = 1 THEN COALESCE(pl.wholesale_price, 0)
          ELSE COALESCE(h5.sale_price, p.sale_price)
        END as sale_price,
        h5.condition_grade,
        CASE
          WHEN p.is_new = 1 THEN (
            SELECT image_url FROM H5_newimages ni
            INNER JOIN H5_newtemplates nt ON ni.template_id = nt.id
            WHERE nt.brand_id = p.brand_id AND nt.model_id = p.model_id AND nt.color_id = p.color_id
            ORDER BY ni.is_primary DESC, ni.sort_order ASC
            LIMIT 1
          )
          ELSE (
            SELECT image_url FROM H5_images WHERE phone_id = p.id AND is_primary = 1 LIMIT 1
          )
        END as image_url
      FROM phones p
      LEFT JOIN H5_product h5 ON p.id = h5.phone_id
      LEFT JOIN stores s ON p.store_id = s.id
      LEFT JOIN price_list pl ON pl.brand_id = p.brand_id
        AND pl.model_id = p.model_id
        AND pl.color_id = p.color_id
        AND pl.memory_id = p.memory_id
      WHERE p.brand_id = ?
        AND p.model_id = ?
        AND p.color_id = ?
        AND p.memory_id = ?
        AND p.is_new = ?
        AND ${SHOP_AVAILABLE_PHONE_SQL}
        AND (h5.is_published = 1 OR h5.is_published IS NULL)
      ORDER BY s.name, p.quality_grade DESC
    `

    const [stocks] = await db.getDatabase().query(query, [brand_id, model_id, color_id, memory_id, is_new ? 1 : 0])

    if (is_new) await this.applyH5TemplatePricing(stocks)

    // 按店铺分组库存
    const storeGroups = {}
    stocks.forEach(stock => {
      if (!storeGroups[stock.store_id]) {
        storeGroups[stock.store_id] = {
          store_id: stock.store_id,
          store_name: stock.store_name,
          store_address: stock.store_address,
          store_phone: stock.store_phone,
          stock_count: 0,
          items: []
        }
      }
      storeGroups[stock.store_id].stock_count++
      storeGroups[stock.store_id].items.push({
        phone_id: stock.phone_id,
        imei: stock.imei,
        quality_grade: stock.quality_grade,
        condition_grade: stock.condition_grade,
        sale_price: stock.sale_price,
        image_url: stock.image_url
      })
    })

    return {
      brand_id,
      model_id,
      color_id,
      memory_id,
      is_new,
      total_stock: stocks.length,
      stores: Object.values(storeGroups)
    }
  }

  parseConfigValue(value, type) {
    switch (type) {
    case 'number':
      return parseFloat(value) || 0
    case 'boolean':
      return value === 'true' || value === true
    case 'json':
      try {
        return JSON.parse(value)
      } catch {
        return null
      }
    default:
      return value
    }
  }

  // ============================================================================
  // 销售管理 - H5订单管理
  // ============================================================================

  /**
   * 获取H5订单列表（带筛选和分页）
   */
  async getH5OrdersList({
    page = 1,
    page_size = 20,
    status,
    customer_name,
    customer_phone,
    order_number,
    start_date,
    end_date,
    sort = 'created_at',
    order = 'desc'
  }) {
    const offset = (page - 1) * page_size

    // 构建查询条件
    const conditions = []
    const params = []

    if (status) {
      conditions.push('o.status = ?')
      params.push(status)
    }

    if (customer_name) {
      conditions.push('o.customer_name LIKE ?')
      params.push(`%${customer_name}%`)
    }

    if (customer_phone) {
      conditions.push('o.customer_phone LIKE ?')
      params.push(`%${customer_phone}%`)
    }

    if (order_number) {
      conditions.push('o.order_number LIKE ?')
      params.push(`%${order_number}%`)
    }

    if (start_date) {
      conditions.push('DATE(o.created_at) >= ?')
      params.push(start_date)
    }

    if (end_date) {
      conditions.push('DATE(o.created_at) <= ?')
      params.push(end_date)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

    // 验证排序字段
    const validSortFields = ['created_at', 'updated_at', 'total_amount', 'customer_name']
    const sortField = validSortFields.includes(sort) ? sort : 'created_at'
    const sortDirection = order.toLowerCase() === 'asc' ? 'ASC' : 'DESC'

    // 查询总数
    const countQuery = `
      SELECT COUNT(*) as total
      FROM H5_orders o
      ${whereClause}
    `
    const [countResult] = await db.getDatabase().query(countQuery, params)
    const total = countResult[0].total

    // 查询订单列表
    const query = `
      SELECT
        ${selectFields(H5_ORDER_FIELDS, 'o')},
        COUNT(oi.id) as item_count
      FROM H5_orders o
      LEFT JOIN H5_order_items oi ON o.id = oi.order_id
      ${whereClause}
      GROUP BY o.id
      ORDER BY o.${sortField} ${sortDirection}
      LIMIT ? OFFSET ?
    `

    const [orders] = await db.getDatabase().query(query, [...params, page_size, offset])

    const parsedPage = parseInt(page)
    const parsedPageSize = parseInt(page_size)
    const parsedTotal = parseInt(total)
    const total_pages = Math.ceil(parsedTotal / parsedPageSize)

    return {
      data: orders,
      page: parsedPage,
      page_size: parsedPageSize,
      total: parsedTotal,
      total_pages,
      has_next: parsedPage < total_pages,
      has_prev: parsedPage > 1
    }
  }

  /**
   * 获取H5订单详情
   */
  async getH5OrderDetail(orderId) {
    const [orders] = await this.database.getDatabase().query(
      `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ?`,
      [orderId]
    )

    if (orders.length === 0) {
      return null
    }

    const order = orders[0]

    // 获取订单商品
    const [items] = await this.database.getDatabase().query(
      `SELECT ${selectFields(H5_ORDER_ITEM_FIELDS)} FROM H5_order_items WHERE order_id = ?`,
      [orderId]
    )

    // 解析商品信息JSON
    order.items = items.map(item => ({
      ...item,
      phone_info: typeof item.phone_info === 'string' ? JSON.parse(item.phone_info) : item.phone_info
    }))

    return order
  }

  /**
   * 审核通过订单（支付确认）
   * 将订单状态从 paid 改为 confirmed，并锁定库存
   */
  async confirmH5Order(orderId, _adminId, _remarks) {
    return withConnection(this.database.getDatabase(), async connection => {
      try {
        await connection.beginTransaction()

        // 查询订单信息
        const [orders] = await connection.query(
          `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ? AND status = "paid" FOR UPDATE`,
          [orderId]
        )

        if (orders.length === 0) {
          throw orderStateConflict()
        }

        // 更新订单状态为已确认
        await connection.query(
          'UPDATE H5_orders SET status = "confirmed", updated_at = NOW() WHERE id = ?',
          [orderId]
        )

        // 锁定库存：只允许仍在库的设备被本次订单占用，防止并发审核重复售出。
        const [stockResult] = await connection.query(
          `UPDATE phones p
           INNER JOIN H5_order_items oi ON p.id = oi.phone_id
           SET p.status = 'sold', p.is_preordered = 0
           WHERE oi.order_id = ? AND p.status = 'in_stock' AND COALESCE(p.is_preordered, 0) = 0`,
          [orderId]
        )
        const [itemCountRows] = await connection.query(
          'SELECT COUNT(DISTINCT phone_id) AS total FROM H5_order_items WHERE order_id = ?',
          [orderId]
        )
        const expectedItems = Number(itemCountRows[0]?.total || 0)
        if (expectedItems === 0 || Number(stockResult.affectedRows || 0) !== expectedItems) {
          throw orderStateConflict('订单中有商品已不可用，请刷新后处理')
        }

        await connection.commit()

        // 返回更新后的订单
        const [updatedOrders] = await this.database.getDatabase().query(
          `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ?`,
          [orderId]
        )

        return updatedOrders[0]
      } catch (error) {
        await connection.rollback()
        throw error
      }

    })
  }

  /**
   * 拒绝订单（支付审核不通过）
   * 将订单状态从 paid 改回 pending
   */
  async rejectH5Order(orderId, _adminId, reason) {
    return withConnection(this.database.getDatabase(), async connection => {
      try {
        await connection.beginTransaction()

        // 查询订单信息
        const [orders] = await connection.query(
          `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ? AND status = "paid" FOR UPDATE`,
          [orderId]
        )

        if (orders.length === 0) {
          throw orderStateConflict()
        }

        // 更新订单状态为待支付（可以重新支付）
        await connection.query(
          'UPDATE H5_orders SET status = "pending", remarks = ?, updated_at = NOW() WHERE id = ?',
          [reason || '支付审核未通过', orderId]
        )

        await connection.commit()

        // 返回更新后的订单
        const [updatedOrders] = await this.database.getDatabase().query(
          `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ?`,
          [orderId]
        )

        return updatedOrders[0]
      } catch (error) {
        await connection.rollback()
        throw error
      }

    })
  }

  /**
   * 订单发货
   */
  async shipH5Order(orderId, {
    tracking_number: _trackingNumber,
    shipping_company: _shippingCompany,
    remarks,
    shipped_by: _shippedBy
  }) {
    const [orders] = await this.database.getDatabase().query(
      `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ? AND status = "confirmed"`,
      [orderId]
    )

    if (orders.length === 0) {
      throw orderStateConflict()
    }

    const [result] = await this.database.getDatabase().query(
      'UPDATE H5_orders SET status = "shipped", remarks = ?, updated_at = NOW() WHERE id = ? AND status = "confirmed"',
      [remarks ?? null, orderId]
    )
    if (result.affectedRows !== 1) throw orderStateConflict()

    const [updatedOrders] = await this.database.getDatabase().query(
      `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ?`,
      [orderId]
    )

    return updatedOrders[0]
  }

  /**
   * 订单完成
   */
  async completeH5Order(orderId, _adminId, remarks) {
    const [orders] = await this.database.getDatabase().query(
      `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ? AND status = "shipped"`,
      [orderId]
    )

    if (orders.length === 0) {
      throw orderStateConflict()
    }

    const [result] = await this.database.getDatabase().query(
      'UPDATE H5_orders SET status = "completed", remarks = ?, updated_at = NOW() WHERE id = ? AND status = "shipped"',
      [remarks ?? null, orderId]
    )
    if (result.affectedRows !== 1) throw orderStateConflict()

    const [updatedOrders] = await this.database.getDatabase().query(
      `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ?`,
      [orderId]
    )

    return updatedOrders[0]
  }

  /**
   * 取消订单
   */
  async cancelCustomerOrder({ id, accessToken, reason }, verifyOrderToken) {
    return withConnection(this.database.getDatabase(), async connection => {
      let transactionStarted = false

      try {
        await connection.beginTransaction()
        transactionStarted = true

        const order = await this.orderRepository.getForUpdate(connection, id)
        if (!order) {
          await connection.rollback()
          transactionStarted = false
          return { status: 'not_found' }
        }

        if (!verifyOrderToken(accessToken, order)) {
          await connection.rollback()
          transactionStarted = false
          return { status: 'unauthorized' }
        }

        if (order.status !== 'pending') {
          await connection.rollback()
          transactionStarted = false
          return { status: 'invalid_status', orderStatus: order.status }
        }

        if (order.expires_at && new Date(order.expires_at) < this.now()) {
          await connection.rollback()
          transactionStarted = false
          return { status: 'expired' }
        }

        const affectedRows = await this.orderRepository.cancelPending(
          connection,
          id,
          reason || '用户主动取消'
        )
        if (affectedRows !== 1) {
          await connection.rollback()
          transactionStarted = false
          return { status: 'changed' }
        }

        await connection.commit()
        transactionStarted = false
        return { status: 'cancelled', orderNumber: order.order_number }
      } catch (error) {
        if (transactionStarted) {
          try {
            await connection.rollback()
          } catch (rollbackError) {
            log.error('取消订单事务回滚失败:', rollbackError)
          }
        }
        throw error
      }

    })
  }

  async cancelH5Order(orderId, _adminId, reason) {
    return withConnection(this.database.getDatabase(), async connection => {
      try {
        await connection.beginTransaction()

        // 查询订单信息
        const [orders] = await connection.query(
          `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ? FOR UPDATE`,
          [orderId]
        )

        if (orders.length === 0) {
          await connection.rollback()
          throw new Error('订单不存在')
        }

        const order = orders[0]

        // 只有待支付、已支付（未审核）状态的订单可以取消
        if (!['pending', 'paid'].includes(order.status)) {
          await connection.rollback()
          throw orderStateConflict()
        }

        // 更新订单状态
        const [updateResult] = await connection.query(
          'UPDATE H5_orders SET status = "cancelled", cancel_reason = ?, cancelled_at = NOW(), remarks = ?, updated_at = NOW() WHERE id = ? AND status = ?',
          [reason, reason, orderId, order.status]
        )

        if (updateResult.affectedRows !== 1) {
          await connection.rollback()
          throw orderStateConflict()
        }

        await connection.commit()

        // 返回更新后的订单
        const [updatedOrders] = await this.database.getDatabase().query(
          `SELECT ${selectFields(H5_ORDER_FIELDS)} FROM H5_orders WHERE id = ?`,
          [orderId]
        )

        return updatedOrders[0]
      } catch (error) {
        await connection.rollback()
        throw error
      }

    })
  }

  /**
   * 获取订单统计数据
   */
  async getH5OrderStatistics({
    status,
    customer_name,
    customer_phone,
    order_number,
    start_date,
    end_date
  }) {
    const conditions = []
    const params = []

    if (status) {
      conditions.push('o.status = ?')
      params.push(status)
    }

    if (customer_name) {
      conditions.push('o.customer_name LIKE ?')
      params.push(`%${customer_name}%`)
    }

    if (customer_phone) {
      conditions.push('o.customer_phone LIKE ?')
      params.push(`%${customer_phone}%`)
    }

    if (order_number) {
      conditions.push('o.order_number LIKE ?')
      params.push(`%${order_number}%`)
    }

    if (start_date) {
      conditions.push('DATE(o.created_at) >= ?')
      params.push(start_date)
    }

    if (end_date) {
      conditions.push('DATE(o.created_at) <= ?')
      params.push(end_date)
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''

    // 查询各状态订单数量
    const [statusStats] = await db.getDatabase().query(`
      SELECT
        status,
        COUNT(*) as count,
        SUM(total_amount) as total_amount
      FROM H5_orders o
      ${whereClause}
      GROUP BY o.status
    `, params)

    // 查询总订单数和总金额
    const [totalStats] = await db.getDatabase().query(`
      SELECT
        COUNT(*) as total_orders,
        SUM(total_amount) as total_amount
      FROM H5_orders o
      ${whereClause}
    `, params)

    return {
      by_status: statusStats,
      total: totalStats[0]
    }
  }
}

module.exports = ShopPublicService
