'use strict'

const { resolveStoreScope, assertStoreInScope } = require('../utils/store-scope')

const log = require('../utils/log')
const { validateSubsidyInput } = require('../utils/subsidy-input')
const { normalizeDateTime, isBeijingDateTime, getBeijingTimeString } = require('../utils/time')
const { clearCache } = require('../middleware/cache')
const SubsidyApplyRepository = require('../repositories/subsidy-apply.repository')
const {
  normalizeSubsidyPhotoStorageUrls,
  validateSubmittedSubsidyPhotos
} = require('../utils/subsidy-photo-submission')

class SubsidyApplyService {
  constructor({
    repository = new SubsidyApplyRepository(),
    invalidateCache = clearCache,
    logger = log,
    now = getBeijingTimeString
  } = {}) {
    this.repository = repository
    this.invalidateCache = invalidateCache
    this.logger = logger
    this.now = now
  }

  async create(input, userId, actor) {
    const checked = validateSubsidyInput(input)
    if (checked.error) return { status: 400, body: { success: false, message: checked.error } }
    input = checked.input
    if (!input.serial_number) return { status: 400, body: { success: false, message: '请输入序列号' } }
    if (!input.phone_id || !input.customer_id || input.sale_price === undefined || input.sale_price === null || input.sale_price === '') {
      return { status: 400, body: { success: false, message: '设备、客户或销售价格信息不完整' } }
    }

    const storedPhotos = normalizeSubsidyPhotoStorageUrls(input.subsidy_photos || [])
    const result = await this.repository.withConnection(async connection => {
      let transactionStarted = false
      try {
        await connection.beginTransaction()
        transactionStarted = true

        const scope = resolveStoreScope(actor)
        assertStoreInScope(scope, input.store_id)
        const sale = await this.repository.findSaleForUpdate(connection, input.phone_id)
        if (!sale) throw Object.assign(new Error('仅已销售设备可申请国补'), { statusCode: 400 })
        assertStoreInScope(scope, sale.store_id)
        if (Number(input.sale_id) !== Number(sale.id) || Number(input.customer_id) !== Number(sale.customer_id)) {
          throw Object.assign(new Error('销售单或客户关联不一致'), { statusCode: 400 })
        }
        const saleTime = normalizeDateTime(sale.sale_time, false)
        if (!isBeijingDateTime(saleTime)) {
          throw Object.assign(new Error('原销售记录缺少有效销售时间'), { statusCode: 400 })
        }
        const existing = await this.repository.findByPhoneForUpdate(connection, input.phone_id)
        if (existing) {
          await connection.rollback()
          transactionStarted = false
          return {
            status: 400,
            body: {
              success: false,
              message: '该设备已存在国补申请记录',
              data: { existing_id: existing.id, apply_status: existing.apply_status }
            }
          }
        }

        if (input.customer_idcard && input.customer_idcard.trim() !== '') {
          await this.repository.updateCustomerIdCard(connection, input.customer_id, input.customer_idcard.trim())
        }

        await validateSubmittedSubsidyPhotos({
          submittedPhotos: input.subsidy_photos || [],
          storedPhotos,
          userId,
          hasReference: relativePath => this.repository.hasPhotoReference(connection, relativePath)
        })

        const data = {
          ...input,
          subsidy_photos: storedPhotos,
          subsidy_amount: input.subsidy_amount || 0,
          subsidy_rate: input.subsidy_rate || 15,
          sale_time: saleTime,
          created_at: this.now(),
          handler_name: input.has_different_handler && input.handler_info ? input.handler_info.handler_name : null,
          handler_phone: input.has_different_handler && input.handler_info ? input.handler_info.handler_phone : null,
          handler_idcard: input.has_different_handler && input.handler_info ? input.handler_info.handler_idcard : null
        }
        const id = await this.repository.create(connection, data)
        await connection.commit()
        transactionStarted = false
        return {
          status: 200,
          body: {
            success: true,
            message: '国补记录创建成功',
            data: { id, created_at: data.created_at, apply_time: null, apply_status: 'pending' }
          }
        }
      } catch (error) {
        if (transactionStarted) {
          await connection.rollback().catch(rollbackError => {
            this.logger.error('创建国补申请事务回滚失败:', rollbackError)
          })
        }
        throw error
      }
    })

    if (result.status === 200) this.invalidateCache('/subsidy')
    return result
  }
}

module.exports = SubsidyApplyService
