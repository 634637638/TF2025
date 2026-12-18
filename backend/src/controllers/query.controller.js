const QueryService = require('../services/query.service')
const ApiResponse = require('../utils/response')
const { clearCache } = require('../middleware/cache')
const dataMaskingService = require('../services/data-masking.service')
const FieldAccessService = require('../services/field-access.service')
const createFieldAccessMiddleware = require('../middleware/field-access')
const { PAGINATION } = require('../config/constants')
const {
  isStoreScopeError,
  resolveStoreScope
} = require('../utils/store-scope')
const log = require('../utils/log')

const RETURN_GOODS_RESPONSE_KEYS = {
  'record.product_info': ['phone_id', 'imei', 'serial_number', 'brand', 'model', 'color', 'memory'],
  'record.customer': ['original_customer_id', 'customer_name', 'customer_phone'],
  'record.operator': ['operator_id', 'operator_name'],
  'record.sale_info': ['original_sale_id', 'original_sale_type', 'original_sale_operator_id', 'original_sale_operator_name'],
  'record.reversal_date': ['reversal_date'],
  'record.return_reason': ['return_reason'],
  'record.return_type': ['return_type'],
  'record.handle_method': ['handle_method'],
  'record.refund_amount': ['refund_amount', 'collection_amount'],
  'record.refund_method': ['refund_method', 'refund_channel'],
  'record.created_at': ['created_at'],
  'record.remarks': ['remarks']
}
const RETURN_GOODS_WRITE_FIELDS = Object.fromEntries(
  Object.entries(RETURN_GOODS_RESPONSE_KEYS).flatMap(([fieldId, keys]) => keys.filter(key => key !== 'collection_amount').map(key => [key, fieldId]))
)

const validateRequestedStoreScope = (req, res) => {
  try {
    return resolveStoreScope(req.user, req.query.store_id)
  } catch (error) {
    if (isStoreScopeError(error)) {
      ApiResponse.error(res, error.message, error.statusCode)
      return null
    }
    throw error
  }
}

class QueryController {
  constructor({ service = new QueryService(), masking = dataMaskingService } = {}) {
    this.queryService = service
    this.queryFields = new FieldAccessService({ moduleKey: 'query_queryview', masking, responseKeys: {
      'stats.total_phones': ['total_phones'],
      'stats.in_stock_count': ['in_stock_count', 'in_stock_new_count', 'in_stock_used_count'],
      'stats.sold_count': ['sold_count'],
      'stats.transfer_counts': ['peer_transfer_count', 'supplier_proxy_count'],
      'stats.new_count': ['new_count'],
      'stats.used_count': ['used_count'],
      'basic_info.purchase_cost': ['total_purchase_cost', 'total_profit', 'avg_profit', 'profit_margin'],
      'basic_info.sale_price': ['total_sales_revenue', 'total_profit', 'avg_profit', 'profit_margin', 'wholesale_price', 'retail_price', 'sales_record_price'],
      'basic_info.status': ['status_code', 'is_preordered', 'sale_type', 'statuses'],
      'basic_info.is_new': ['conditions'],
      'basic_info.brand': ['brands'], 'basic_info.model': ['models'],
      'basic_info.color': ['colors'], 'basic_info.memory': ['memories'],
      'supplier_info.supplier_name': ['supplier_contact', 'supplier_phone', 'suppliers'],
      'store_info.store_name': ['store_address', 'stores'],
      'operator_info.sale_operator': ['operator_id', 'sale_operator_id', 'sale_operator_name'],
      'operator_info.inventory_operator': ['inventory_operator_id', 'purchase_operator_name', 'inventory_operator_name'],
      'customer_info.customer_name': ['customer_id'],
      'other_info.remarks': ['sale_remarks']
    } })
    this.returnGoodsAccess = new FieldAccessService({
      moduleKey: 'system_returngoods', responseKeys: RETURN_GOODS_RESPONSE_KEYS, masking
    })
    this.returnGoodsFieldMiddleware = createFieldAccessMiddleware(this.returnGoodsAccess)
  }

  rejectHiddenReturnGoodsWrites() {
    return this.returnGoodsFieldMiddleware.rejectHiddenWrites(RETURN_GOODS_WRITE_FIELDS)
  }

  async maskPhones(data, user) {
    const permissions = await this.queryFields.getPermissions(user.id || user.userId)
    return this.queryFields.maskPayload(data, permissions)
  }

  /**
   * 综合查询手机数据
   */
  async getComprehensiveQuery(req, res) {
    try {
      const storeScope = validateRequestedStoreScope(req, res)
      if (!storeScope) return

      // 验证查询参数
      await this.queryService.validateQueryFilters(req.query)

      // 获取用户关联的门店ID（用于数据权限过滤）
      const userStoreId = storeScope.requestedStoreId || null
      const userStoreIds = storeScope.allStores ? [] : storeScope.storeIds

      const result = await this.queryService.getComprehensiveQuery(
        req.query,
        userStoreId,
        userStoreIds,
        storeScope.allStores
      )

      result.data = await this.maskPhones(result.data, req.user)

      return ApiResponse.paginated(
        res,
        result.message,
        result.data,
        result.pagination
      )
    } catch (error) {
      log.error('QueryController: 综合查询失败:', error)
      return ApiResponse.serverError(res, '综合查询失败', error)
    }
  }

  /**
   * 获取统计信息
   */
  async getStatistics(req, res) {
    try {
      const storeScope = validateRequestedStoreScope(req, res)
      if (!storeScope) return

      // 获取用户关联的门店ID（用于数据权限过滤）
      const userStoreId = storeScope.requestedStoreId || null
      const userStoreIds = storeScope.allStores ? [] : storeScope.storeIds

      const permissions = await this.queryFields.getPermissions(req.user.id)
      const result = await this.queryService.getStatistics(
        req.query,
        userStoreId,
        userStoreIds,
        storeScope.allStores
      )

      return ApiResponse.success(res, result.message, this.queryFields.maskPayload(result.data, permissions))
    } catch (error) {
      log.error('QueryController: 统计查询失败:', error)
      return ApiResponse.serverError(res, '统计查询失败', error)
    }
  }

  /**
   * 获取退库记录
   */
  async getReturnGoodsRecords(req, res) {
    try {
      const storeScope = resolveStoreScope(req.user, req.query.store_id)
      const result = await this.queryService.getReturnGoodsRecords(req.query, storeScope)
      const permissions = await this.returnGoodsAccess.getPermissions(req.user.id)
      const data = this.returnGoodsAccess.maskPayload(result.data, permissions)
      const stats = (permissions.hiddenFields || []).includes('stats.summary') ? {} : result.stats

      return ApiResponse.success(res, result.message, data, 200, {
        pagination: { ...result.pagination, stats }
      })
    } catch (error) {
      if (isStoreScopeError(error)) {
        return ApiResponse.error(res, error.message, error.statusCode)
      }
      if (error.statusCode === 409) return ApiResponse.error(res, error.message, 409, error.code)
      log.error('QueryController: 退库记录查询失败:', error)
      return ApiResponse.serverError(res, '退库记录查询失败', error)
    }
  }

  async updateReturnGoodsRecord(req, res) {
    try {
      const { id } = req.params
      const storeScope = resolveStoreScope(req.user, req.body?.store_id)
      const result = await this.queryService.updateReturnGoodsRecord(id, req.body, storeScope)
      return ApiResponse.success(res, result.message, result.data)
    } catch (error) {
      if (isStoreScopeError(error)) {
        return ApiResponse.error(res, error.message, error.statusCode)
      }
      log.error('QueryController: 退库记录更新失败:', error)
      if (error.statusCode === 403) return ApiResponse.forbidden(res, error.message)
      if (error.statusCode === 400) return ApiResponse.error(res, error.message, 400, error.code)
      return ApiResponse.serverError(res, '退库记录更新失败', error)
    }
  }

  async deleteReturnGoodsRecord(req, res) {
    try {
      const { id } = req.params
      const storeScope = resolveStoreScope(req.user, req.query.store_id)
      const result = await this.queryService.deleteReturnGoodsRecord(id, storeScope)
      return ApiResponse.success(res, result.message, result.data)
    } catch (error) {
      if (isStoreScopeError(error)) {
        return ApiResponse.error(res, error.message, error.statusCode)
      }
      if (error.statusCode === 403) return ApiResponse.forbidden(res, error.message)
      if (error.statusCode === 400) return ApiResponse.error(res, error.message, 400, error.code)
      log.error('QueryController: 退库记录删除失败:', error)
      return ApiResponse.serverError(res, '退库记录删除失败', error)
    }
  }

  
  /**
   * 退库操作 - 删除购买信息，恢复库存状态
   */
  async returnToStock(req, res) {
    try {
      const { id } = req.params
      const operatorId = req.user.id // 从JWT token中获取操作员ID
      const returnInfo = req.body // 获取退库信息
      const storeScope = resolveStoreScope(req.user, returnInfo?.store_id)

      if (!id) {
        return ApiResponse.error(res, '手机ID不能为空', 400)
      }

      const result = await this.queryService.returnToStock(id, operatorId, returnInfo, storeScope)

      clearCache('/api/query/comprehensive')
      clearCache('/api/query/statistics')

      return ApiResponse.success(res, result.message, result.data)
    } catch (error) {
      if (isStoreScopeError(error)) {
        return ApiResponse.error(res, error.message, error.statusCode)
      }
      log.error('QueryController: 退库操作失败:', error)
      if (error.statusCode === 403) return ApiResponse.forbidden(res, error.message)
      if (error.statusCode === 400) return ApiResponse.error(res, error.message, 400, error.code)
      return ApiResponse.serverError(res, '退库操作失败', error)
    }
  }

  /**
   * 删除手机记录
   */
  async deletePhoneRecord(req, res) {
    try {
      const { id } = req.params
      const storeScope = resolveStoreScope(req.user, req.query.store_id)

      if (!id) {
        return ApiResponse.error(res, '手机ID不能为空', 400)
      }

      const result = await this.queryService.deletePhoneRecord(id, storeScope, req.user)

      return ApiResponse.success(res, result.message, result.data)
    } catch (error) {
      if (error.statusCode === 409) return ApiResponse.error(res, error.message, 409, error.code)
      if (isStoreScopeError(error)) {
        return ApiResponse.error(res, error.message, error.statusCode)
      }
      log.error('QueryController: 删除手机记录失败:', error)
      if (error.statusCode === 403) return ApiResponse.forbidden(res, error.message)
      if (error.statusCode === 400) return ApiResponse.error(res, error.message, 400, error.code)
      return ApiResponse.serverError(res, '删除手机记录失败', error)
    }
  }

  /**
   * 导出Excel
   */
  async exportToExcel(req, res) {
    try {
      const storeScope = validateRequestedStoreScope(req, res)
      if (!storeScope) return

      // 验证查询参数
      await this.queryService.validateQueryFilters(req.query)

      const userStoreId = storeScope.requestedStoreId || null
      const userStoreIds = storeScope.allStores ? [] : storeScope.storeIds
      const result = await this.queryService.getComprehensiveQuery(
        { ...req.query, page: PAGINATION.DEFAULT_PAGE, page_size: PAGINATION.DEFAULT_LIMIT },
        userStoreId,
        userStoreIds,
        storeScope.allStores
      )

      const exportData = await this.maskPhones(result.data || [], req.user)
      const exportFile = this.queryService.buildExcelExport(exportData)

      res.setHeader('Content-Type', exportFile.mimeType)
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(exportFile.filename)}`
      )
      res.setHeader('X-Export-Total', String(exportFile.total))

      return res.send(exportFile.buffer)
    } catch (error) {
      log.error('QueryController: 导出Excel失败:', error)
      return ApiResponse.serverError(res, '导出Excel失败', error)
    }
  }

  /**
   * 获取查询选项数据（供应商、店铺、品牌、型号等）
   */
  async getQueryOptions(req, res) {
    try {
      // 从数据库获取各种选项数据
      const storeScope = resolveStoreScope(req.user, null)
      const optionsData = await this.queryService.getQueryOptions({
        storeIds: storeScope.storeIds,
        allStores: storeScope.allStores
      })

      const options = {
        suppliers: optionsData.suppliers || [], // 从suppliers表获取
        stores: optionsData.stores || [],    // 从stores表获取
        brands: optionsData.brands || [],    // 从phones表获取distinct品牌
        models: optionsData.models || [],    // 从phones表获取distinct型号
        colors: optionsData.colors || [],    // 从phones表获取distinct颜色
        memories: optionsData.memories || [],  // 从phones表获取distinct内存
        statuses: [
          { value: 'in_stock', label: '可售' },
          { value: 'sold', label: '已售' },
          { value: 'peer_transfer', label: '调货' },
          { value: 'supplier_proxy', label: '划拨' },
          { value: 'reserved', label: '预定' },
          { value: 'repair', label: '维修' },
          { value: 'rented', label: '租赁' },
          { value: 'lost', label: '丢失' },
          { value: 'returned', label: '退货' },
          { value: 'damaged', label: '损坏' }
        ],
        conditions: [
          { value: 'true', label: '全新' },
          { value: 'false', label: '二手' }
        ],
        sort_fields: [
          { value: 'created_at', label: '创建时间' },
          { value: 'inventory_time', label: '入库时间' },
          { value: 'sale_time', label: '销售时间' },
          { value: 'brand', label: '品牌' },
          { value: 'model', label: '型号' },
          { value: 'sale_price', label: '销售价格' },
          { value: 'purchase_cost', label: '入库价格' }
        ]
      }

      const visibleOptions = await this.maskPhones(options, req.user)
      return ApiResponse.success(res, '获取查询选项成功', visibleOptions)
    } catch (error) {
      log.error('QueryController: 获取查询选项失败:', error)
      return ApiResponse.serverError(res, '获取查询选项失败', error)
    }
  }

  /**
   * 批量操作
   */
  async batchOperations(req, res) {
    try {
      const { operation, phone_ids } = req.body
      const storeScope = resolveStoreScope(req.user, req.body?.store_id)

      if (!operation || !phone_ids || !Array.isArray(phone_ids)) {
        return ApiResponse.error(res, '操作类型和手机ID列表不能为空', 400)
      }

      const results = []

      switch (operation) {
      case 'delete':
        for (const phoneId of phone_ids) {
          try {
            const result = await this.queryService.deletePhoneRecord(phoneId, storeScope, req.user)
            results.push({ phone_id: phoneId, success: true, message: result.message })
          } catch (error) {
            results.push({ phone_id: phoneId, success: false, message: '操作失败' })
          }
        }
        break

      default:
        return ApiResponse.error(res, '不支持的操作类型', 400)
      }

      const successCount = results.filter(r => r.success).length
      const totalCount = results.length

      return ApiResponse.success(res, `批量操作完成，成功 ${successCount}/${totalCount} 项`, {
        results,
        summary: {
          total: totalCount,
          success: successCount,
          failed: totalCount - successCount
        }
      })
    } catch (error) {
      if (isStoreScopeError(error)) {
        return ApiResponse.error(res, error.message, error.statusCode)
      }
      log.error('QueryController: 批量操作失败:', error)
      return ApiResponse.serverError(res, '批量操作失败', error)
    }
  }

  /**
   * 根据ID获取手机详情
   */
  async getPhoneDetail(req, res) {
    try {
      const { id } = req.params

      if (!id) {
        return ApiResponse.error(res, '手机ID不能为空', 400)
      }

      // 使用综合查询获取单个手机详情
      const storeScope = validateRequestedStoreScope(req, res)
      if (!storeScope) return
      const userStoreId = storeScope.requestedStoreId || null
      const userStoreIds = storeScope.allStores ? [] : storeScope.storeIds
      const result = await this.queryService.getComprehensiveQuery({
        phone_id: id,
        page_size: 1
      }, userStoreId, userStoreIds, storeScope.allStores)

      if (result.data.length === 0) {
        return ApiResponse.error(res, '手机记录不存在', 404)
      }

      const data = await this.maskPhones(result.data[0], req.user)
      return ApiResponse.success(res, '获取手机详情成功', data)
    } catch (error) {
      log.error('QueryController: 获取手机详情失败:', error)
      return ApiResponse.serverError(res, '获取手机详情失败', error)
    }
  }

  clearQueryCache(req, res) {
    try {
      clearCache('comprehensive')
      return res.json({ success: true, message: '查询缓存已清除' })
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: '清除缓存失败',
        error: error.message
      })
    }
  }
}

module.exports = QueryController
