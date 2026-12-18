'use strict'

const { getDatabase } = require('../config/database')

const heldOrderSql = `(held_order.status = 'paid' OR (held_order.status = 'pending'
  AND (held_order.expires_at IS NULL OR held_order.expires_at > NOW())))`

// 订单优先使用下单时的机型和规格。旧单在删除设备前补齐这些信息。
function orderImageSql(history = false) {
  const field = key => history ? `COALESCE(JSON_EXTRACT(oi.phone_info, '$.${key}'), p.${key})` : `p.${key}`
  const original = history ? `(SELECT image_url FROM H5_images WHERE phone_id = p.id
      AND image_type <> 'video' AND image_url = JSON_UNQUOTE(JSON_EXTRACT(oi.phone_info, '$.image_url')) LIMIT 1),` : ''
  return `CASE WHEN ${field('is_new')} = 1 THEN (
      SELECT ni.image_url FROM H5_newimages ni
      JOIN H5_newtemplates nt ON ni.template_id = nt.id
      WHERE nt.brand_id = ${field('brand_id')} AND nt.model_id = ${field('model_id')}
        AND nt.color_id = ${field('color_id')} AND ni.image_type <> 'video'
      ORDER BY ni.is_primary DESC, ni.sort_order, nt.id, ni.id LIMIT 1
    ) ELSE COALESCE(${original} (
      SELECT image_url FROM H5_images WHERE phone_id = p.id AND image_type <> 'video'
      ORDER BY is_primary DESC, id LIMIT 1
    ), NULL) END AS image_url`
}

const activeOrderSql = `(${heldOrderSql} OR held_order.status IN ('confirmed', 'shipped'))`

class PhoneProductRepository {
  // 所有入口先锁定设备。有效订单占用时，不能动设备、销售、积分或媒体。
  static async assertRemovable(connection, phoneId) {
    const [held] = await connection.execute(`
      SELECT held_item.id FROM H5_order_items held_item
      JOIN H5_orders held_order ON held_order.id = held_item.order_id
      WHERE held_item.phone_id = ? AND ${activeOrderSql}
      LIMIT 1 FOR UPDATE`, [phoneId])
    if (held.length) throw Object.assign(new Error('该设备有进行中的商城订单，请先处理订单后再删除商品或图片、视频'), {
      statusCode: 409, code: 'SHOP_ORDER_IN_PROGRESS'
    })
  }

  static async detachForRemoval(connection, phoneId) {
    await this.assertRemovable(connection, phoneId)
    const [items] = await connection.execute(`
      SELECT oi.id, oi.phone_info, p.is_new, p.brand_id, p.model_id, p.color_id
      FROM H5_order_items oi JOIN phones p ON p.id = oi.phone_id
      WHERE oi.phone_id = ? FOR UPDATE`, [phoneId])
    for (const item of items) {
      const info = typeof item.phone_info === 'string' ? JSON.parse(item.phone_info) : item.phone_info
      if (info != null && (typeof info !== 'object' || Array.isArray(info))) {
        throw new Error('商城订单商品快照格式异常，请先核对订单')
      }
      const snapshot = { ...info, is_new: info?.is_new ?? Number(item.is_new) }
      if (Number(snapshot.is_new) === 1) {
        for (const key of ['brand_id', 'model_id', 'color_id']) snapshot[key] ??= item[key]
      }
      delete snapshot.image_url
      await connection.execute(
        'UPDATE H5_order_items SET phone_info = ? WHERE id = ? AND phone_id = ?',
        [JSON.stringify(snapshot), item.id, phoneId]
      )
    }
    await connection.execute('DELETE FROM H5_product WHERE phone_id = ?', [phoneId])
    return this.detachMedia(connection, phoneId)
  }

  static async detachMedia(connection, phoneId, imageId = null) {
    const condition = imageId === null ? 'phone_id = ?' : 'phone_id = ? AND id = ?'
    const values = imageId === null ? [phoneId] : [phoneId, imageId]
    const [media] = await connection.execute(
      `SELECT id, image_url FROM H5_images WHERE ${condition} ORDER BY id FOR UPDATE`, values
    )
    if (!media.length) return []
    await connection.execute(`DELETE FROM H5_images WHERE ${condition}`, values)
    return this.unreferencedMedia(connection, media)
  }

  static async unreferencedMedia(connection, media) {
    const urls = [...new Set(media.map(row => row.image_url))]
    if (!urls.length) return []
    const placeholders = urls.map(() => '?').join(', ')
    const [shared] = await connection.execute(`
      SELECT image_url FROM H5_images WHERE image_url IN (${placeholders})
      UNION ALL SELECT image_url FROM H5_newimages WHERE image_url IN (${placeholders})
      UNION ALL SELECT JSON_UNQUOTE(JSON_EXTRACT(oi.phone_info, '$.image_url')) AS image_url
        FROM H5_order_items oi JOIN H5_orders held_order ON held_order.id = oi.order_id
        WHERE ${activeOrderSql}
          AND JSON_UNQUOTE(JSON_EXTRACT(oi.phone_info, '$.image_url')) IN (${placeholders})`,
    [...urls, ...urls, ...urls])
    const protectedUrls = new Set(shared.map(row => row.image_url))
    return media.filter(row => !protectedUrls.has(row.image_url))
  }

  constructor(database = getDatabase) {
    this.database = database
  }

  async getResource(phoneId, imageId = null) {
    const [rows] = await this.database().query(
      `SELECT p.id, p.store_id FROM phones p WHERE p.id = ?
       ${imageId === null ? '' : 'AND EXISTS (SELECT 1 FROM H5_images i WHERE i.id = ? AND i.phone_id = p.id)'}`,
      imageId === null ? [phoneId] : [phoneId, imageId]
    )
    return rows[0] || null
  }

  async getConfiguration(phoneId) {
    const [phones] = await this.database().query(
      `SELECT p.is_new, p.brand_id, p.model_id, p.color_id, h5.*
       FROM phones p LEFT JOIN H5_product h5 ON h5.phone_id = p.id
       WHERE p.id = ?`,
      [phoneId]
    )
    return phones[0] || null
  }

  async getTemplatePreview(phone) {
    // 与商城价格入口一致：同品牌/型号/颜色的首个启用模板；内存由模板统一维护。
    const [templates] = await this.database().query(
      `SELECT id, template_name, description, is_published
       FROM H5_newtemplates
       WHERE brand_id = ? AND model_id = ? AND color_id = ? AND is_active = TRUE
       ORDER BY id ASC LIMIT 1`,
      [phone.brand_id, phone.model_id, phone.color_id]
    )
    if (!templates[0]) return null

    const [images] = await this.database().query(
      `SELECT id, image_url, image_type, is_primary, sort_order
       FROM h5_newimages WHERE template_id = ? ORDER BY is_primary DESC, sort_order ASC, id ASC`,
      [templates[0].id]
    )
    return { ...templates[0], images }
  }
}

module.exports = PhoneProductRepository
module.exports.orderImageSql = orderImageSql
module.exports.heldOrderSql = heldOrderSql
