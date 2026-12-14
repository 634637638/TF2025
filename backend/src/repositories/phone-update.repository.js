'use strict'

const { getLatestActiveSaleIdSql } = require('../utils/sale-status')

const { getDatabase } = require('../config/database')
const { withConnection } = require('../core/db/connection')
const SalesCheckoutRepository = require('./sales-checkout.repository')
const checkoutRepository = new SalesCheckoutRepository()

class PhoneUpdateRepository {
  constructor({ database = getDatabase } = {}) {
    this.database = database
  }

  withConnection(operation) {
    return withConnection(this.database, operation)
  }

  async getPhoneForUpdate(connection, id, { lock = false } = {}) {
    const [rows] = await connection.execute(`
      SELECT id, status, brand_id, model_id, color_id, memory_id, store_id,
             imei, serial_number, purchase_cost, sale_price, is_new,
             supplier_id, inventory_operator_id, sale_operator_id,
             inventory_time, sale_time, remarks, payment_status,
             (${getLatestActiveSaleIdSql('p', 'current_sale')}) AS current_sale_id,
             (SELECT i.order_id FROM sales_order_items i
               WHERE i.sale_id = (${getLatestActiveSaleIdSql('p', 'current_sale')})
               ORDER BY i.id DESC LIMIT 1) AS checkout_order_id
      FROM phones p WHERE id = ?${lock ? ' FOR UPDATE' : ''}
    `, [id])
    return rows[0] || null
  }

  async lockPayments(connection, orderId, saleId, customerId) {
    const [rows] = orderId
      ? await connection.execute(`SELECT id, order_id, customer_id, amount, payment_status FROM payment_records
          WHERE sales_order_id = ? ORDER BY id FOR UPDATE`, [orderId])
      : await connection.execute(`SELECT id, order_id, customer_id, amount, payment_status FROM payment_records
          WHERE sales_order_id IS NULL AND order_id = ? AND customer_id = ? FOR UPDATE`, [saleId, customerId])
    return rows
  }

  async correctPayment(connection, id, { customer_id, payment_method, payment_channel, amount, time }) {
    await connection.execute(`UPDATE payment_records SET customer_id = ?, payment_method = ?, payment_channel = ?,
      amount = ?, payment_time = COALESCE(?, payment_time) WHERE id = ?`,
    [customer_id, payment_method, payment_channel, amount, time, id])
  }

  async hasAftersale(connection, orderId) {
    const [rows] = await connection.execute('SELECT id FROM sales_aftersales WHERE order_id = ? LIMIT 1 FOR UPDATE', [orderId])
    return rows.length > 0
  }

  async hasSettledCommission(connection, itemId) {
    const [rows] = await connection.execute('SELECT id FROM salary_goods_settlements WHERE source_key = ? FOR UPDATE', [`goods_sale:${itemId}`])
    return rows.length > 0
  }

  async correctItem(connection, row, time) {
    await connection.execute(`UPDATE sales_order_items SET unit_price = ?, total_amount = ?, purchase_cost = ?,
      points_awarded = ?, snapshot = ?, created_at = COALESCE(?, created_at) WHERE id = ? AND order_id = ?`,
    [row.unit_price, row.total_amount, row.purchase_cost, row.points_awarded, JSON.stringify(row.snapshot), time, row.id, row.order_id])
  }

  async correctGoods(connection, row, header, seller, time) {
    await connection.execute(`UPDATE accessory_sales SET store_id = ?, customer_id = ?, customer_name = ?, customer_phone = ?,
      operator_id = ?, operator_name = COALESCE(?, operator_name), sale_time = COALESCE(?, sale_time) WHERE id = ?`,
    [header.store_id, header.customer_id, header.customer_name, header.customer_phone, header.operator_id,
      seller ? seller.name || seller.username : null, time, row.accessory_sale_id])
  }

  async correctFilms(connection, header, time, phone) {
    await connection.execute(`UPDATE customer_film_services SET customer_id = ?, store_id = ?, operator_id = ?,
      business_time = COALESCE(?, business_time) WHERE order_id = ?`,
    [header.customer_id, header.store_id, header.operator_id, time, header.id])
    if (phone) await connection.execute(`UPDATE customer_film_services SET model_id = ?,
      phone_snapshot = JSON_SET(phone_snapshot, '$.model_name', ?) WHERE order_id = ? AND phone_id = ?`,
    [phone.model_id, phone.model_name, header.id, phone.id])
  }

  async correctPreorder(connection, sale, price, time, operatorId) {
    const [rows] = await connection.execute(`SELECT id, customer_id FROM preorders
      WHERE sale_id = ? AND status = 'completed' FOR UPDATE`, [sale.sale_id])
    for (const row of rows) {
      if (Number(row.customer_id) !== Number(sale.sale_customer_id) || sale.phone_sale_type !== 'retail') {
        throw Object.assign(new Error('预定交付的客户或交易类型与预定单不符，请先核对预定单'), { statusCode: 409 })
      }
      await connection.execute(`UPDATE preorders SET actual_price = ?, remaining_amount = GREATEST(0, ? - COALESCE(deposit_amount, 0)),
        delivered_time = COALESCE(?, delivered_time), operator_id = ?, updated_at = NOW() WHERE id = ?`,
      [price, price, time, operatorId, row.id])
    }
  }

  async correctOrder(connection, order, time) {
    await connection.execute(`UPDATE sales_orders SET customer_id = ?, customer_name = ?, customer_phone = ?, operator_id = ?,
      store_id = ?, order_date = COALESCE(?, order_date), completed_date = COALESCE(?, completed_date),
      payment_method = ?, payment_channel = ?, total_amount = ?, final_amount = ?, paid_amount = ?,
      total_cost = ?, total_profit = ?, points_awarded = ?, checkout_result = ?, updated_at = NOW() WHERE id = ?`,
    [order.customer_id, order.customer_name, order.customer_phone, order.operator_id, order.store_id, time, time,
      order.payment_method, order.payment_channel, order.total_amount, order.final_amount, order.paid_amount,
      order.total_cost, order.total_profit, order.points_awarded, JSON.stringify(order.checkout_result), order.id])
  }

  async findDuplicateImei(connection, imei, phoneId) {
    const [rows] = await connection.execute(`
      SELECT p.id, s.customer_id
      FROM phones p
      LEFT JOIN sales s ON s.id = (${getLatestActiveSaleIdSql()})
      WHERE p.imei = ? AND p.id != ?
    `, [imei, phoneId])
    return rows
  }

  async lockPhoneStatus(connection, phoneId) {
    const [rows] = await connection.execute(
      'SELECT status FROM phones WHERE id = ? FOR UPDATE',
      [phoneId]
    )
    if (!rows[0]) return null
    return { status: rows[0].status, checkout_order_id: await checkoutRepository.currentPhoneOrder(connection, phoneId) }
  }

  async updatePhone(connection, fields, values, phoneId) {
    await connection.execute(`UPDATE phones SET ${fields.join(', ')} WHERE id = ?`, [...values, phoneId])
  }

  async findCustomerById(connection, customerId) {
    const [rows] = await connection.execute('SELECT id, name, phone, apple_id FROM customers WHERE id = ? FOR UPDATE', [customerId])
    return rows[0] || null
  }

  async findCustomerByPhone(connection, phone) {
    const [rows] = await connection.execute(
      'SELECT id, name, phone, apple_id FROM customers WHERE phone = ? ORDER BY id DESC LIMIT 1 FOR UPDATE',
      [phone]
    )
    return rows[0] || null
  }

  async updateCustomer(connection, fields, values, customerId) {
    await connection.execute(
      `UPDATE customers SET ${fields.join(', ')}, updated_at = NOW() WHERE id = ?`,
      [...values, customerId]
    )
  }

  async createCustomer(connection, { name, phone, memberNumber }) {
    const [result] = await connection.execute(
      'INSERT INTO customers (name, phone, member_number, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
      [name, phone, memberNumber]
    )
    return result.insertId
  }

  async updateCustomerAppleId(connection, appleId, customerId) {
    await connection.execute(
      'UPDATE customers SET apple_id = ?, updated_at = NOW() WHERE id = ?',
      [appleId, customerId]
    )
  }

  async findLatestSaleByPhone(connection, phoneId) {
    const [rows] = await connection.execute(
      `SELECT s.id, s.customer_id, s.operator_id, s.sale_time, s.store_id, s.remarks,
              s.invoice_number, s.sale_price, s.purchase_cost, s.sale_type,
              s.payment_method, s.payment_channel
       FROM phones p JOIN sales s ON s.id = (${getLatestActiveSaleIdSql('p', 'current_sale')})
       WHERE p.id = ? FOR UPDATE`,
      [phoneId]
    )
    return rows[0] || null
  }

  async createSale(connection, values) {
    const [result] = await connection.execute(`
      INSERT INTO sales (
        phone_id, customer_id, sale_type, operator_id, store_id,
        sale_price, purchase_cost, payment_method, payment_channel,
        sale_time, invoice_number, remarks, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
    `, [values.phoneId, values.customerId, values.saleType, values.operatorId,
      values.storeId, values.salePrice, values.purchaseCost, values.paymentMethod,
      values.paymentChannel, values.saleTime,
      values.invoiceNumber, values.remarks])
    return result.insertId
  }

  async updateSale(connection, fields, values, saleId) {
    const [result] = await connection.execute(
      `UPDATE sales SET ${fields.join(', ')} WHERE id = ?`,
      [...values, saleId]
    )
    return result
  }

  async linkPhoneSale(connection, { saleId, operatorId, phoneId }) {
    await connection.execute(
      'UPDATE phones SET sale_id = ?, sale_operator_id = ? WHERE id = ?',
      [saleId, operatorId, phoneId]
    )
  }

  async getUpdatedPhone(connection, phoneId) {
    const [rows] = await connection.execute(`
      SELECT p.id, p.imei, p.serial_number, p.brand_id, p.model_id, p.color_id, p.memory_id,
             p.sale_price, p.purchase_cost, p.is_new, p.status, p.quality_grade, p.remarks,
             p.purchase_number, p.inventory_operator_id, p.sale_operator_id, p.supplier_id,
             p.store_id, p.inventory_time, p.sale_time, s.name AS supplier_name,
             st.name AS store_name, su.name AS sale_operator_name,
             inv_u.name AS inventory_operator_name, latest_sale.customer_id,
             c.name AS customer_name, c.phone AS customer_phone, c.apple_id AS customer_apple_id
      FROM phones p
      LEFT JOIN suppliers s ON p.supplier_id = s.id
      LEFT JOIN stores st ON p.store_id = st.id
      LEFT JOIN users su ON p.sale_operator_id = su.id
      LEFT JOIN users inv_u ON p.inventory_operator_id = inv_u.id
      LEFT JOIN (
        SELECT s.customer_id, s.phone_id,
               ROW_NUMBER() OVER (PARTITION BY s.phone_id ORDER BY s.created_at DESC) AS rn
        FROM sales s
      ) latest_sale ON p.id = latest_sale.phone_id AND latest_sale.rn = 1
      LEFT JOIN customers c ON latest_sale.customer_id = c.id
      WHERE p.id = ?
    `, [phoneId])
    return rows[0] || null
  }

  async findOldestMatchingPreorder(connection, { brandId, modelId, colorId, memoryId, isNew }) {
    const [rows] = await connection.execute(`
      SELECT p.id, p.preorder_number, p.customer_id, c.name AS customer_name,
             c.phone AS customer_phone, p.brand_id, p.model_id, p.color_id,
             p.memory_id, p.total_price, p.deposit_amount
      FROM preorders p
      LEFT JOIN customers c ON c.id = p.customer_id
      WHERE p.status = 'pending' AND p.brand_id = ? AND p.model_id = ?
        AND p.color_id = ? AND p.memory_id = ? AND p.is_new = ?
      ORDER BY p.created_at ASC LIMIT 1
    `, [brandId, modelId, colorId, memoryId, isNew])
    return rows[0] || null
  }

  async matchPreorderToPhone(connection, { phoneId, imei, brandId, modelId, preorderId }) {
    await connection.execute(`
      UPDATE preorders SET
        status = 'arrived', matched_phone_id = ?, imei = ?,
        actual_model = (SELECT CONCAT(b.name, ' ', m.name) FROM brands b, models m WHERE b.id = ? AND m.id = ?),
        matched_time = NOW(), updated_at = NOW()
      WHERE id = ?
    `, [phoneId, imei, brandId, modelId, preorderId])
  }

  async markPhonePreordered(connection, phoneId) {
    await connection.execute('UPDATE phones SET is_preordered = 1, updated_at = NOW() WHERE id = ?', [phoneId])
  }

  async getManagedMedia(connection, phoneId) {
    const [rows] = await connection.query(`
      SELECT id, image_url FROM H5_images
      WHERE phone_id = ?
        AND (image_url LIKE '%/uploads/phones/%' OR image_url LIKE '%/uploads/videos/%')
    `, [phoneId])
    return rows
  }

  async updateMediaUrl(connection, { url, imageId, phoneId }) {
    await connection.query(
      'UPDATE H5_images SET image_url = ? WHERE id = ? AND phone_id = ?',
      [url, imageId, phoneId]
    )
  }
}

module.exports = PhoneUpdateRepository
