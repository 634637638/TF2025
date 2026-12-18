const QueryMutationService = require('./query-mutation.service')
const { listActiveReferenceOptions } = require('./reference-options.service')
const QueryRepository = require('../repositories/query.repository')
const _ApiResponse = require('../utils/response')
const XLSX = require('xlsx')
const { normalizePhoneStatus } = require('../utils/phone-status')
const { isStoreScopeError } = require('../utils/store-scope')
const { normalizeReturnStockInfo } = require('./return-stock-validation')
const { parseInput } = require('../middleware/validation')
const { validId } = require('../utils/sale-input')

const legacyReturnGoodsId = value => {
  if (typeof value === 'string' && value.startsWith('aftersale:')) {
    throw Object.assign(new Error('联合退货凭据为只读记录，不能编辑或删除'), { statusCode: 400, code: 'RETURN_GOODS_READ_ONLY' })
  }
  if (!validId(value)) throw Object.assign(new Error('退库记录ID无效'), { statusCode: 400, code: 'INVALID_RETURN_GOODS_ID' })
  return Number(value)
}


class QueryService {
  constructor() {
    this.queryRepository = new QueryRepository()
    this.mutationService = new QueryMutationService({ repository: this.queryRepository })
  }

  normalizeReturnGoodsType(value) {
    const raw = String(value || '').trim()
    if (!raw) return null
    return normalizePhoneStatus(raw)
  }

  /**
   * 获取综合查询数据
   */
  async getComprehensiveQuery(filters, userStoreId = null, userStoreIds = [], allStores = false) {
    try {
      // 处理数组参数
      const processArrayParam = (param) => {
        if (Array.isArray(param)) {
          return param.length > 0 ? param[0] : undefined
        }
        return param
      }

      // 参数验证和清理
      const cleanFilters = {
        page: parseInt(processArrayParam(filters.page)) || 1,
        page_size: parseInt(processArrayParam(filters.page_size)) || 20,
        phone_id: processArrayParam(filters.phone_id) ? parseInt(processArrayParam(filters.phone_id)) : undefined,
        supplier_id: processArrayParam(filters.supplier_id) ? parseInt(processArrayParam(filters.supplier_id)) : undefined,
        store_id: processArrayParam(filters.store_id) ? parseInt(processArrayParam(filters.store_id)) : undefined,
        brand: processArrayParam(filters.brand) ? processArrayParam(filters.brand).trim() : undefined,
        model: processArrayParam(filters.model) ? processArrayParam(filters.model).trim() : undefined,
        color: processArrayParam(filters.color) ? processArrayParam(filters.color).trim() : undefined,
        memory: processArrayParam(filters.memory) ? processArrayParam(filters.memory).trim() : undefined,
        status: processArrayParam(filters.status) ? processArrayParam(filters.status).trim() : undefined,
        is_new: filters.is_new !== undefined ? (filters.is_new === 'true' || filters.is_new === true) : undefined,
        sale_operator_id: processArrayParam(filters.sale_operator_id) ? parseInt(processArrayParam(filters.sale_operator_id)) : undefined,
        start_date: processArrayParam(filters.start_date) ? processArrayParam(filters.start_date).trim() : undefined,
        end_date: processArrayParam(filters.end_date) ? processArrayParam(filters.end_date).trim() : undefined,
        search_term: processArrayParam(filters.search_term) ? processArrayParam(filters.search_term).trim() : undefined,
        sort_field: processArrayParam(filters.sort_field) ? processArrayParam(filters.sort_field).trim() : 'sale_time',
        sort_order: processArrayParam(filters.sort_order) ? processArrayParam(filters.sort_order).trim() : 'DESC'
      }

      // 店铺权限控制：
      // 1. 如果用户没有关联任何店铺（store_id和store_ids都为空），则不显示任何数据
      // 2. 如果用户关联了店铺，则只显示关联店铺的数据
      // 3. 如果用户手动选择了店铺筛选（cleanFilters.store_id有值），则使用用户选择的值
      // 4. 优先使用 userStoreIds（多门店），如果没有则使用 userStoreId（单门店）

      if (!cleanFilters.store_id && !allStores) {
        // 用户没有手动选择店铺筛选，应用自动店铺过滤
        if (userStoreIds && userStoreIds.length > 0) {
          // 用户有关联的多个门店，应用多门店过滤
          cleanFilters.store_ids = userStoreIds
        } else if (userStoreId) {
          // 用户有关联的单个门店，应用单门店过滤
          cleanFilters.store_id = userStoreId
        } else {
          // 用户没有关联任何店铺，返回空结果
          return {
            success: true,
            message: '查询成功，但您没有关联任何店铺，无法查看数据',
            data: [],
            pagination: {
              page: cleanFilters.page,
              page_size: cleanFilters.page_size,
              total: 0,
              total_pages: 0,
              has_next: false,
              has_prev: false
            }
          }
        }
      } else {
        // 用户手动选择了店铺筛选
      }

      // 验证排序字段 - 更新为新的字段名
      const allowedSortFields = ['business_time', 'inventory_time', 'sale_time', 'brand', 'model', 'sale_price', 'purchase_cost']
      if (!allowedSortFields.includes(cleanFilters.sort_field)) {
        cleanFilters.sort_field = 'sale_time'
      }

      // 验证排序方向
      const validSortOrders = ['ASC', 'DESC']
      if (!validSortOrders.includes(cleanFilters.sort_order.toUpperCase())) {
        cleanFilters.sort_order = 'DESC'
      }

      const result = await this.queryRepository.getComprehensivePhoneQuery(cleanFilters)

      // 格式化返回数据
      const formattedData = result.data.map(item => {
        // 🔥 型号标准化：确保型号名称一致
        const normalizedModel = this.normalizeModelName(item.model)

        return ({
          basic_info: {
            phone_id: item.phone_id,
            imei: item.imei,
            serial_number: item.serial_number,
            brand_id: item.brand_id || null,
            model_id: item.model_id || null,
            color_id: item.color_id || null,
            memory_id: item.memory_id || null,
            brand: item.brand,
            model: normalizedModel,  // 使用标准化后的型号
            color: item.color,
            memory: item.memory,
            is_new: item.is_new,  // 直接返回数字值：1=全新，0=二手
            is_preordered: item.is_preordered,
            quality_grade: item.quality_grade,
            status: this.getStatusText(item.status),  // 中文状态（用于显示）
            status_code: item.status,  // 英文状态码（用于样式判断）
            remarks: item.remarks
          },
          supplier_info: {
            supplier_id: item.supplier_id || null,
            supplier_name: item.supplier_name || '-',
            supplier_contact: item.supplier_contact || '-',
            supplier_phone: item.supplier_phone || '-'
          },
          store_info: {
            store_id: item.store_id || null,
            store_name: item.store_name || '-',
            store_address: item.store_address || '-'
          },
          price_info: {
            wholesale_price: item.wholesale_price === null ? null : Number(item.wholesale_price),
            retail_price: item.retail_price === null ? null : Number(item.retail_price),
            purchase_cost: item.purchase_cost === null ? null : Number(item.purchase_cost),
            sale_price: item.sale_price === null ? null : Number(item.sale_price),
            sales_record_price: item.sales_record_price === null ? null : Number(item.sales_record_price)
          },
          time_info: {
            inventory_time: item.inventory_time,
            // 销售时间优先使用销售记录，其次使用手机记录，最后使用销售创建时间。
            // 确保不返回空字符串，如果为空则返回 null
            sale_time: item.sales_sale_time || item.sale_time || item.phones_sale_time || item.sale_created_at || null
          },
          customer_info: {
            customer_id: item.customer_id || null,
            customer_name: item.customer_name || '-',
            customer_phone: item.customer_phone || '-',
            apple_id: item.customer_apple_id || '-'
          },
          operator_info: {
            operator_id: item.sale_operator_id || item.phone_sale_operator_id || null,
            sale_operator_id: item.sale_operator_id || item.phone_sale_operator_id || null,
            inventory_operator_id: item.inventory_operator_id || null,
            purchase_operator_name: item.inventory_operator_name || '-',
            inventory_operator_name: item.inventory_operator_name || '-',  // 添加前端需要的字段名
            sale_operator_name: item.sale_operator_name || '-'
          },
          sale_info: {
            sale_id: item.sale_id,
            has_checkout_order: Number(item.has_checkout_order) === 1,
            sale_type: item.sale_type || '-',
            payment_method: item.payment_method || '-',
            payment_channel: item.payment_channel || '-',
            invoice_number: item.invoice_number || '-',
            sale_remarks: item.sale_remarks || '-'
          }
        })
      })

      return {
        success: true,
        message: '查询成功',
        data: formattedData,
        pagination: result.pagination
      }
    } catch (error) {
      throw new Error('综合查询失败: ' + error.message)
    }
  }

  /**
   * 获取统计信息
   */
  async getStatistics(filters, userStoreId = null, userStoreIds = [], allStores = false) {
    try {
      // 清理统计过滤参数
      const cleanFilters = {
        supplier_id: filters.supplier_id ? parseInt(filters.supplier_id) : undefined,
        store_id: filters.store_id ? parseInt(filters.store_id) : undefined,
        brand: filters.brand ? filters.brand.trim() : undefined,
        model: filters.model ? filters.model.trim() : undefined,
        color: filters.color ? filters.color.trim() : undefined,
        memory: filters.memory ? filters.memory.trim() : undefined,
        status: filters.status ? filters.status.trim() : undefined,
        is_new: filters.is_new !== undefined ? (filters.is_new === 'true' || filters.is_new === true) : undefined,
        sale_operator_id: filters.sale_operator_id ? parseInt(filters.sale_operator_id) : undefined,
        start_date: filters.start_date ? filters.start_date.trim() : undefined,
        end_date: filters.end_date ? filters.end_date.trim() : undefined,
        search_term: filters.search_term ? filters.search_term.trim() : undefined
      }

      // 店铺权限控制（与查询方法保持一致）
      if (!cleanFilters.store_id && !allStores) {
        // 用户没有手动选择店铺筛选，应用自动店铺过滤
        if (userStoreIds && userStoreIds.length > 0) {
          // 用户有关联的多个门店，应用多门店过滤
          cleanFilters.store_ids = userStoreIds
        } else if (userStoreId) {
          // 用户有关联的单个门店，应用单门店过滤
          cleanFilters.store_id = userStoreId
        } else {
          // 用户没有关联任何店铺，返回空统计
          return {
            success: true,
            message: '统计查询成功，但您没有关联任何店铺',
            data: {
              total_phones: 0,
              in_stock_count: 0,
              in_stock_new_count: 0,
              in_stock_used_count: 0,
              sold_count: 0,
              peer_transfer_count: 0,
              supplier_proxy_count: 0,
              new_count: 0,
              used_count: 0,
              total_purchase_cost: 0,
              total_sales_revenue: 0
            }
          }
        }
      } else {
        // 用户手动选择了店铺筛选进行统计
      }

      const stats = await this.queryRepository.getQueryStatistics(cleanFilters)

      return {
        success: true,
        message: '统计查询成功',
        data: {
          total_phones: parseInt(stats.total_phones) || 0,
          in_stock_count: parseInt(stats.in_stock_count) || 0,
          in_stock_new_count: Number(stats.in_stock_new_count),
          in_stock_used_count: Number(stats.in_stock_used_count),
          sold_count: parseInt(stats.sold_count) || 0,
          peer_transfer_count: Number(stats.peer_transfer_count),
          supplier_proxy_count: Number(stats.supplier_proxy_count),
          new_count: parseInt(stats.new_count) || 0,
          used_count: parseInt(stats.used_count) || 0,
          total_purchase_cost: parseFloat(stats.total_purchase_cost) || 0,
          total_sales_revenue: parseFloat(stats.total_sales_revenue) || 0
        }
      }
    } catch (error) {
      throw new Error('统计查询失败: ' + error.message)
    }
  }

  /**
   * 获取退库记录
   */
  async getReturnGoodsRecords(filters = {}, storeScope = {}) {
    try {
      const cleanFilters = {
        page: parseInt(filters.page, 10) || 1,
        page_size: parseInt(filters.page_size, 10) || 20,
        keyword: filters.keyword ? String(filters.keyword).trim() : '',
        start_date: filters.start_date ? String(filters.start_date).trim() : '',
        end_date: filters.end_date ? String(filters.end_date).trim() : ''
      }

      const result = await this.queryRepository.getReturnGoodsRecords(cleanFilters, storeScope)

      return {
        success: true,
        message: '退库记录查询成功',
        data: result.data,
        pagination: result.pagination,
        stats: result.stats
      }
    } catch (error) {
      if (isStoreScopeError(error) || [400, 409].includes(error.statusCode)) throw error
      throw new Error('退库记录查询失败: ' + error.message)
    }
  }

  async updateReturnGoodsRecord(recordId, payload = {}, storeScope = {}) {
    try {
      recordId = legacyReturnGoodsId(recordId)

      const details = normalizeReturnStockInfo(payload, { partial: true })
      const fields = { ...details }
      if (Object.prototype.hasOwnProperty.call(payload, 'original_sale_type')) {
        fields.original_sale_type = this.normalizeReturnGoodsType(payload.original_sale_type)
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'original_sale_operator_id')) {
        fields.original_sale_operator_id = parseInput({ id: payload.original_sale_operator_id }, {
          id: { type: 'id', label: '原销售员ID' }
        }).id
      }
      if (Object.prototype.hasOwnProperty.call(payload, 'original_sale_operator_name')) {
        fields.original_sale_operator_name = parseInput({ name: payload.original_sale_operator_name }, {
          name: { type: 'personName', maxLength: 50, label: '原销售员姓名' }
        }).name?.trim() || null
      }
      await this.queryRepository.updateReturnGoodsRecord(recordId, fields, storeScope)

      return {
        success: true,
        message: '退库记录更新成功'
      }
    } catch (error) {
      if (isStoreScopeError(error) || error.statusCode === 400) throw error
      throw new Error('退库记录更新失败: ' + error.message)
    }
  }

  async deleteReturnGoodsRecord(recordId, storeScope = {}) {
    try {
      recordId = legacyReturnGoodsId(recordId)

      await this.queryRepository.deleteReturnGoodsRecord(recordId, storeScope)

      return {
        success: true,
        message: '退库记录删除成功'
      }
    } catch (error) {
      if (isStoreScopeError(error) || [400, 409].includes(error.statusCode)) throw error
      throw new Error('退库记录删除失败: ' + error.message)
    }
  }

  
  /**
   * 执行退库操作 - 删除购买信息，恢复库存状态
   */
  async returnToStock(phoneId, operatorId, returnInfo = {}, storeScope = {}) {
    try {
      if (!phoneId || !operatorId) {
        throw new Error('手机ID和操作员ID不能为空')
      }

      const result = await this.mutationService.returnToStock(phoneId, operatorId, returnInfo, storeScope)

      return {
        success: true,
        message: result.message,
        data: result
      }
    } catch (error) {
      if (isStoreScopeError(error) || error.statusCode === 400) throw error
      throw new Error('退库操作失败: ' + error.message)
    }
  }

  /**
   * 删除手机记录
   */
  async deletePhoneRecord(phoneId, storeScope = {}, actor) {
    try {
      if (!phoneId) {
        throw new Error('手机ID不能为空')
      }

      const result = await this.mutationService.deletePhoneRecord(phoneId, storeScope, actor)

      return {
        success: true,
        message: result.message,
        data: result
      }
    } catch (error) {
      if (isStoreScopeError(error) || error.statusCode === 403 || error.statusCode === 409) throw error
      throw new Error('删除手机记录失败: ' + error.message)
    }
  }

  /**
   * 获取状态文本
   */
  getStatusText(status) {
    const statusMap = {
      'in_stock': '可售',
      'sold': '已售',
      'reserved': '预订',
      'repair': '维修',
      'rented': '租赁',
      'lost': '丢失',
      'peer_transfer': '调货',
      'supplier_proxy': '划拨',
      'returned': '退货'
    }
    return statusMap[status] || status
  }

  /**
   * 标准化型号名称
   * 确保型号名称格式一致，避免出现 iPad11 和 iPad 11 这样的重复
   */
  normalizeModelName(model) {
    if (!model) return model

    let normalized = model.trim()

    // iPad 系列标准化
    // iPad11 -> iPad 11
    // iPadPro11 -> iPad Pro 11
    // iPadAir -> iPad Air
    normalized = normalized.replace(/iPad(\d)/i, 'iPad $1')
    normalized = normalized.replace(/iPadPro(\d)/i, 'iPad Pro $1')
    normalized = normalized.replace(/iPadAir/i, 'iPad Air')
    normalized = normalized.replace(/iPadMini/i, 'iPad Mini')

    // iPhone 系列标准化
    // iphone17 -> iPhone 17
    // iphone17pro -> iPhone 17 Pro
    // iphone17promax -> iPhone 17 Pro Max
    normalized = normalized.replace(/iphone(\d+)pro/i, 'iPhone $1 Pro')
    normalized = normalized.replace(/iphone(\d+)promax/i, 'iPhone $1 Pro Max')
    normalized = normalized.replace(/iphone(\d+)/i, 'iPhone $1')
    normalized = normalized.replace(/iPhone(\d+)Pro/i, 'iPhone $1 Pro')
    normalized = normalized.replace(/iPhone(\d+)ProMax/i, 'iPhone $1 Pro Max')

    // 确保单词间只有一个空格
    normalized = normalized.replace(/\s+/g, ' ').trim()

    return normalized
  }

  /**
   * 验证查询参数
   */
  validateQueryFilters(filters) {
    const errors = []

    // 验证页码
    if (filters.page && (isNaN(filters.page) || parseInt(filters.page) < 1)) {
      errors.push('页码必须是大于0的数字')
    }

    // 验证每页数量
    const pageSize = filters.page_size
    if (pageSize && (isNaN(pageSize) || parseInt(pageSize) < 1 || parseInt(pageSize) > 500)) {
      errors.push('每页数量必须是1-500之间的数字')
    }

    // 验证日期格式
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/

    // 处理数组形式的日期参数
    const start_date = Array.isArray(filters.start_date) ? filters.start_date[0] : filters.start_date
    const end_date = Array.isArray(filters.end_date) ? filters.end_date[0] : filters.end_date

    if (start_date && !dateRegex.test(start_date)) {
      errors.push('开始日期格式不正确，应为YYYY-MM-DD')
    }

    if (end_date && !dateRegex.test(end_date)) {
      errors.push('结束日期格式不正确，应为YYYY-MM-DD')
    }

    if (start_date && end_date && start_date > end_date) {
      errors.push('开始日期不能晚于结束日期')
    }

    // 验证状态参数 - 使用数据库中实际的状态值
    const validStatuses = ['in_stock', 'sold', 'peer_transfer', 'supplier_proxy', 'reserved', 'repair', 'rented', 'lost', 'damaged', 'returned']
    const normalizedStatus = normalizePhoneStatus(filters.status)
    if (filters.status && !validStatuses.includes(normalizedStatus)) {
      errors.push(`状态参数无效，有效值为: ${validStatuses.join(', ')}`)
    }

    if (errors.length > 0) {
      throw new Error('参数验证失败: ' + errors.join(', '))
    }

    return true
  }

  /**
   * 将综合查询结果转换为 Excel 行数据
   */
  buildExcelRows(items = []) {
    return items.map(item => ({
      手机ID: item?.basic_info?.phone_id || '',
      IMEI: item?.basic_info?.imei || '',
      序列号: item?.basic_info?.serial_number || '',
      品牌: item?.basic_info?.brand || '',
      型号: item?.basic_info?.model || '',
      颜色: item?.basic_info?.color || '',
      内存: item?.basic_info?.memory || '',
      新旧: item?.basic_info?.is_new === 1 ? '全新' : item?.basic_info?.is_new === 0 ? '二手' : '',
      成色: item?.basic_info?.quality_grade || '',
      状态: item?.basic_info?.status || '',
      备注: item?.basic_info?.remarks || '',
      供应商: item?.supplier_info?.supplier_name || '',
      供应商联系人: item?.supplier_info?.supplier_contact || '',
      供应商电话: item?.supplier_info?.supplier_phone || '',
      店铺: item?.store_info?.store_name || '',
      店铺地址: item?.store_info?.store_address || '',
      入库成本价: item?.price_info?.purchase_cost ?? '',
      批发价: item?.price_info?.wholesale_price ?? '',
      零售价: item?.price_info?.retail_price ?? '',
      实际销售价: item?.price_info?.sale_price ?? '',
      销售记录价: item?.price_info?.sales_record_price ?? '',
      入库时间: item?.time_info?.inventory_time || '',
      销售时间: item?.time_info?.sale_time || '',
      客户姓名: item?.customer_info?.customer_name || '',
      客户电话: item?.customer_info?.customer_phone || '',
      AppleID: item?.customer_info?.apple_id || '',
      销售员: item?.operator_info?.sale_operator_name || '',
      入库员: item?.operator_info?.inventory_operator_name || '',
      销售类型: item?.sale_info?.sale_type || '',
      支付方式: item?.sale_info?.payment_method || '',
      支付渠道: item?.sale_info?.payment_channel || '',
      发票号: item?.sale_info?.invoice_number || '',
      销售备注: item?.sale_info?.sale_remarks || ''
    }))
  }

  /**
   * 构建综合查询 Excel 导出文件
   */
  buildExcelExport(items = []) {
    const rows = this.buildExcelRows(items)
    const worksheet = XLSX.utils.json_to_sheet(rows)
    const workbook = XLSX.utils.book_new()
    const beijingDate = new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date()).replace(/\//g, '-')

    XLSX.utils.book_append_sheet(workbook, worksheet, '综合查询')

    return {
      filename: `综合查询_${beijingDate}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }),
      total: rows.length
    }
  }

  /**
   * 获取查询选项数据
   */
  async getQueryOptions(scope = {}) {
    try {
      const [options, brands, colors, memories] = await Promise.all([
        this.queryRepository.getQueryOptionsData(scope),
        listActiveReferenceOptions('brands', { includeNullStatus: true }),
        listActiveReferenceOptions('colors', { includeNullStatus: true }),
        listActiveReferenceOptions('memories', { includeNullStatus: true })
      ])
      return {
        ...options,
        brands: brands || [],
        models: [],
        colors: colors || [],
        memories: (memories || []).map(memory => ({ id: memory.id, name: memory.size, sort_order: memory.sort_order }))
      }
    } catch (error) {
      throw new Error('获取查询选项失败: ' + error.message)
    }
  }

}

module.exports = QueryService
