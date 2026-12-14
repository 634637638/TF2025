'use strict'

const QueryGoodsRepository = require('../repositories/query-goods.repository')
const SalesCheckoutRepository = require('../repositories/sales-checkout.repository')
const CustomerPointsLedgerService = require('./customer-points-ledger.service')
const { readCheckoutOrder } = require('../utils/checkout-order-facts')
const { createGoodsCommission } = require('../utils/goods-commission')
const { assertStoreInScope, resolveStoreScope } = require('../utils/store-scope')
const { moneyCents, validId } = require('../utils/sale-input')
const { normalizeBusinessDateTime, formatLocalDate } = require('../utils/time')
const { validateSalePayment } = require('../utils/sale-payment')
const { generateInvoiceNumber } = require('../utils/invoice-number')
const { reconcileCustomerPointsForSale } = require('./customer-points.service')

const conflict = message => { throw Object.assign(new Error(message), { status: 409, statusCode: 409 }) }
const json = value => typeof value === 'string' ? JSON.parse(value) : value
const same = (a, b) => Number(a) === Number(b)
const cents = amount => {
  const value = moneyCents(amount)
  if (value === null) conflict('原单金额或成本无效，请核对结算记录')
  return value
}

/** 在手机编辑的同一事务中更正当前销售和整单，不重做库存出库。 */
class CheckoutPhoneCorrectionService {
  constructor({ repository, checkout = new SalesCheckoutRepository(), orders = new QueryGoodsRepository(),
    ledger = new CustomerPointsLedgerService(), reconcile = reconcileCustomerPointsForSale, invoice = generateInvoiceNumber }) {
    Object.assign(this, { repository, checkout, orders, ledger, reconcile, invoice })
  }

  async lock(connection, phone, actor) {
    if (!validId(phone.current_sale_id)) conflict('当前销售记录已变化，请重新打开编辑')
    const scope = resolveStoreScope(actor)
    const order = await this.orders.originalOrder(scope, phone.current_sale_id, 'phone', connection, { lock: true })
    if (!order || !same(order.header.id, phone.checkout_order_id)) conflict('原单已变化或不在授权门店范围内')
    const { header, items } = order
    const original = readCheckoutOrder(header, items)
    if (header.payment_status !== 'paid' || original.paid_amount !== original.final_amount) conflict('原单未全额结清，请核对收款')
    const target = items.find(row => row.item_type === 'phone' && same(row.sale_id, phone.current_sale_id))
    if (!target || !same(target.phone_id, phone.id) || target.phone_transaction_status === 'cancelled') conflict('原单手机关联已变化')
    for (const row of items) row.snapshot = json(row.snapshot)
    return { header, items, target, original, scope }
  }

  async correct(connection, order, phone, changes, saleType, customerId) {
    const { header, items, target, scope, original } = order
    const repo = this.repository
    const previousCustomer = Number(header.customer_id)
    const customerChanged = customerId !== previousCustomer
    const customerEdited = customerChanged || changes.customer_name !== undefined || changes.customer_phone !== undefined
    const nextStore = changes.store_id === undefined ? header.store_id : assertStoreInScope(scope, changes.store_id)
    const storeChanged = !same(nextStore, header.store_id)
    const operatorChanged = changes.sale_operator_id !== undefined && !same(changes.sale_operator_id, header.operator_id)
    if (changes.sale_time !== undefined && !changes.sale_time) throw new Error('销售时间不能清空')
    const time = changes.sale_time === undefined ? null : normalizeBusinessDateTime(changes.sale_time, undefined, header.sale_time)
    if (changes.sale_time !== undefined && !time) throw new Error('请选择有效销售日期')
    const paymentChanged = changes.payment_method !== undefined || changes.payment_channel !== undefined
    const shared = customerEdited || storeChanged || operatorChanged || time || paymentChanged
    const typeChanged = target.phone_sale_type !== saleType
    if (saleType === 'supplier_proxy' && changes.sale_price !== undefined && moneyCents(changes.sale_price) !== 0) {
      throw new Error('供应商划拨的交易金额必须为零')
    }
    const price = saleType === 'supplier_proxy' ? 0 : changes.sale_price === undefined ? cents(target.total_amount) : moneyCents(changes.sale_price)
    if (price === null || (!price && saleType !== 'supplier_proxy')) throw new Error('销售或批发价格须大于零且最多两位小数')
    const priceChanged = price !== cents(target.total_amount)
    const phones = items.filter(row => row.item_type === 'phone')
    const goods = items.filter(row => row.item_type === 'accessory')
    if (shared && await repo.hasAftersale(connection, header.id)) conflict('本单已有售后记录，不能改动整单归属、日期或收款方式')
    if (storeChanged && !await this.checkout.validStore(connection, nextStore)) throw new Error('销售店铺不存在或已停用')
    if (customerChanged && original.points_used) conflict('该订单已使用原客户积分抵扣，请先办理售后再更换客户')
    const seller = operatorChanged && await this.checkout.seller(connection, changes.sale_operator_id)
    if (operatorChanged && !seller) throw new Error('请选择有效的销售员')
    if (seller) header.operator_id = seller.id
    if (customerEdited) {
      const customer = await this.checkout.lockCustomer(connection, customerId)
      if (!customer) throw new Error('请选择有效客户')
      Object.assign(header, { customer_id: customerId, customer_name: customer.name, customer_phone: customer.phone })
    }
    if (paymentChanged || typeChanged && saleType !== 'supplier_proxy') {
      Object.assign(header, validateSalePayment(changes.payment_method === undefined ? header.payment_method : changes.payment_method,
        changes.payment_channel === undefined ? header.payment_channel : changes.payment_channel))
    }
    const payments = priceChanged || paymentChanged || customerChanged || time
      ? await repo.lockPayments(connection, header.id) : null
    if (payments) {
      const bySale = new Map(phones.map(row => [Number(row.sale_id), cents(row.total_amount)]))
      const goodsAmount = cents(header.paid_amount) - [...bySale.values()].reduce((a, b) => a + b, 0)
      if (goodsAmount) bySale.set(null, goodsAmount)
      for (const payment of payments) {
        const key = payment.order_id === null ? null : Number(payment.order_id)
        if (payment.payment_status !== 'success' || !same(payment.customer_id, previousCustomer) ||
          bySale.get(key) !== cents(payment.amount)) conflict('共同订单逐笔收款不匹配，请核对原收款')
        bySale.delete(key)
      }
      if (bySale.size) conflict('共同订单缺少对应收款，不能推算实收')
    }

    const affected = shared ? phones : [target]
    const devices = await this.checkout.phoneSnapshots(connection, affected.map(row => row.phone_id))
    const deviceById = new Map(devices.map(row => [Number(row.id), row]))
    for (const row of affected) {
      const current = row === target
      const device = deviceById.get(Number(row.phone_id))
      if (!device || !same(row.sale_points, row.points_awarded) || moneyCents(row.sale_cost) !== moneyCents(row.purchase_cost)) {
        conflict('手机成本、积分或设备关联与原单不一致')
      }
      assertStoreInScope(scope, device.store_id)
      if (!current) {
        const state = await repo.getPhoneForUpdate(connection, row.phone_id, { lock: true })
        if (!state || !same(state.current_sale_id, row.sale_id)) conflict('同单其他手机已退货或重新销售，请刷新原单')
      }
      if (customerChanged || current && changes.imei !== undefined) {
        const duplicates = await repo.findDuplicateImei(connection, device.imei, row.phone_id)
        if (duplicates.some(other => same(other.customer_id, customerId))) throw new Error('该客户已存在相同IMEI的手机')
      }
      if (current) {
        row.phone_sale_type = saleType
        row.phone_sale_price = row.unit_price = row.total_amount = price / 100
        if (saleType === 'supplier_proxy') row.purchase_cost = 0
        else if (changes.purchase_cost !== undefined || typeChanged) row.purchase_cost = changes.purchase_cost ?? phone.purchase_cost
        for (const key of ['brand', 'model', 'color', 'memory']) {
          if (changes[key + '_id'] === undefined) continue
          row.snapshot[key + '_id'] = device[key + '_id']
          row.snapshot[key + '_name'] = device[key + '_name']
        }
        for (const key of ['imei', 'serial_number', 'supplier_id']) {
          if (changes[key] !== undefined) row.snapshot[key] = device[key]
        }
        if (changes.condition !== undefined) row.snapshot.is_new = device.is_new
        if (changes.remarks !== undefined) row.snapshot.remarks = changes.remarks
      }
      if (current && typeChanged || time && formatLocalDate(time) !== formatLocalDate(row.phone_sale_time)) {
        row.phone_sale_no = await this.invoice(row.phone_sale_type, connection, time || row.phone_sale_time)
        row.snapshot.invoice_number = row.phone_sale_no
      }
      if (customerChanged || current && (priceChanged || typeChanged || changes.condition !== undefined && !same(device.is_new, phone.is_new))) {
        if (!header.points_config_snapshot) conflict('原单缺少积分规则，无法重新计算积分')
        const points = await this.reconcile({ executor: connection, saleId: row.sale_id, customerId,
          saleType: row.phone_sale_type, salePrice: row.total_amount, isNew: device.is_new,
          config: json(header.points_config_snapshot), initialize: current && typeChanged })
        row.points_awarded = points.points
      }
      const saleTime = time || row.phone_sale_time
      const wholesale = row.phone_sale_type === 'wholesale'
      const status = current ? changes.status || phone.status : undefined
      await repo.updatePhone(connection, ['sale_operator_id = ?', 'sale_time = ?', 'sale_price = ?', 'wholesale_date = ?',
        'wholesale_price = ?', ...(status ? ['status = ?'] : [])],
      [header.operator_id, saleTime, row.total_amount, wholesale ? saleTime : null, wholesale ? row.total_amount : 0,
        ...(status ? [status] : [])], row.phone_id)
      Object.assign(row, { sale_customer_id: header.customer_id, sale_operator_id: header.operator_id, sale_store_id: nextStore })
      await repo.updateSale(connection, ['sale_type = ?', 'invoice_number = ?', 'customer_id = ?', 'store_id = ?',
        'operator_id = ?', 'sale_time = ?', 'sale_price = ?', 'purchase_cost = ?', 'payment_method = ?', 'payment_channel = ?', 'updated_at = NOW()'],
      [row.phone_sale_type, row.phone_sale_no, header.customer_id, nextStore, header.operator_id, saleTime,
        row.total_amount, row.purchase_cost, header.payment_method, header.payment_channel], row.sale_id)
      await repo.correctItem(connection, row, time)
      if (customerChanged || operatorChanged || time || current && (priceChanged || typeChanged)) {
        await repo.correctPreorder(connection, row, row.total_amount, time, header.operator_id)
      }
    }
    for (const row of goods) {
      if (!(customerEdited || storeChanged || seller || time)) continue
      if (storeChanged) row.snapshot.stock_store_id ??= Number(header.store_id)
      if (customerChanged && Number(row.points_awarded)) {
        for (const [id, sign] of [[previousCustomer, -1], [customerId, 1]]) {
          if (!await this.ledger.applyDelta(connection, { customerId: id, delta: sign * Number(row.points_awarded),
            sourceType: 'checkout_item', sourceId: Number(row.id) })) conflict('商品积分来源未就绪，无法转移客户积分')
        }
      }
      if (row.snapshot.commission && (seller || time || storeChanged || customerChanged)) {
        if (await repo.hasSettledCommission(connection, row.id)) conflict('配件提成已发放，不能改写已核销的销售归属或日期')
        if (seller) row.snapshot.commission = createGoodsCommission({ employeeId: seller.id, salaryTemplateId: seller.salary_template_id,
          rule: seller.goods_commission_rule, quantity: Number(row.quantity), saleType: row.goods_sale_type, paidCents: cents(row.total_amount),
          purchaseCostCents: row.purchase_cost === null ? null : cents(row.purchase_cost), pointsUsed: row.snapshot.points_used || 0 })
      }
      Object.assign(row, { sale_customer_id: header.customer_id, sale_operator_id: header.operator_id, sale_store_id: nextStore })
      await repo.correctGoods(connection, row, { ...header, store_id: nextStore }, seller, time)
      await repo.correctItem(connection, row, time)
    }
    header.store_id = nextStore
    if (goods.length && (shared || changes.model_id)) await repo.correctFilms(connection, header, time,
      changes.model_id ? deviceById.get(Number(phone.id)) : null)

    const net = items.reduce((sum, row) => sum + cents(row.total_amount), 0)
    const cost = items.some(row => row.purchase_cost === null) ? null : items.reduce((sum, row) => sum + cents(row.purchase_cost), 0)
    const gross = net + cents(original.deduction_amount)
    const points = items.reduce((sum, row) => sum + Number(row.points_awarded), 0)
    if (gross >= 1e10 || cost >= 1e10 || points > 2147483647) throw new Error('整单金额、成本或积分超出范围')
    Object.assign(header, { total_amount: gross / 100, final_amount: net / 100, paid_amount: net / 100, points_awarded: points,
      total_cost: cost === null ? null : cost / 100, total_profit: cost === null ? null : (net - cost) / 100 })
    readCheckoutOrder(header, items)
    for (const payment of payments || []) {
      if (!paymentChanged && !customerChanged && !time && !same(payment.order_id, target.sale_id)) continue
      await repo.correctPayment(connection, payment.id, { ...header, time,
        amount: same(payment.order_id, target.sale_id) ? price / 100 : payment.amount })
    }
    const result = json(header.checkout_result)
    if (!result || typeof result !== 'object' || Array.isArray(result)) conflict('结算回执损坏，请核对原单')
    header.checkout_result = { ...result, total_amount: header.total_amount, paid_amount: header.paid_amount,
      ...(Object.hasOwn(result, 'points_earned') ? { points_earned: points } : {}) }
    await repo.correctOrder(connection, header, time)
  }
}

module.exports = CheckoutPhoneCorrectionService
