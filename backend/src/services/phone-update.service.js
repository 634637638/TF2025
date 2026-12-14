'use strict'

const CustomerMutationAccessService = require('./customer-mutation-access.service')
const PhoneMutationAccessService = require('./phone-mutation-access.service')
const { clearCache } = require('../middleware/cache')
const { generateMemberNumber } = require('../utils/member-number')
const { reconcileCustomerPointsForSale } = require('./customer-points.service')
const { validateImei } = require('../utils/imei')
const { prepareInvoiceNumberTransaction, generateInvoiceNumber } = require('../utils/invoice-number')
const { formatLocalDate, normalizeBusinessDateTime } = require('../utils/time')
const log = require('../utils/log')
const { hasUnifiedPermission } = require('../middleware/unified-auth')
const { normalizePhoneStatus, isPhoneStatusAlias, COMPLETED_TRANSACTION_STATUSES } = require('../utils/phone-status')
const SalesCheckoutRepository = require('../repositories/sales-checkout.repository')
const SalesPhoneRepository = require('../repositories/sales-phone.repository')
const PhoneUpdateRepository = require('../repositories/phone-update.repository')
const syncPhoneMediaDirectory = require('./phone-media-directory.service')
const { validateSalePayment } = require('../utils/sale-payment')
const CheckoutPhoneCorrectionService = require('./checkout-phone-correction.service')
const { assertStoreInScope, resolveStoreScope } = require('../utils/store-scope')
const { validId, moneyCents } = require('../utils/sale-input')
const { isCustomerName, isEmptyInput, isMobilePhone, normalizePhone } = require('../utils/input-values')

const isMissingCustomerValue = value => isEmptyInput(value) || value === '-'
const checkoutDeviceIds = ['brand_id', 'model_id', 'color_id', 'memory_id', 'supplier_id']
const transactionTypeByStatus = { sold: 'retail', peer_transfer: 'wholesale', supplier_proxy: 'supplier_proxy' }
const clearPhoneCaches = () => {
  for (const path of ['/api/query/', '/api/sales/', '/api/customers', '/api/dashboard', '/api/analytics', '/api/inventory', '/api/supplier-payments']) clearCache(path)
}
const editConflict = message => Object.assign(new Error(message), { status: 409, statusCode: 409 })

class PhoneUpdateService {
  constructor({
    sales = new SalesPhoneRepository(), repository = new PhoneUpdateRepository(),
    checkout = new SalesCheckoutRepository(), correction = new CheckoutPhoneCorrectionService({ repository, checkout }),
    permissionCheck = hasUnifiedPermission, logger = log,
    customerAccess = new CustomerMutationAccessService(), access = new PhoneMutationAccessService()
  } = {}) {
    this.checkout = checkout
    this.sales = sales
    this.correction = correction
    this.customerAccess = customerAccess
    this.access = access
    this.repository = repository
    this.permissionCheck = permissionCheck
    this.logger = logger
  }

  async requireConversion(req, targetSaleType) {
    const requiredPermission = {
      retail: ['sales:sell', 'business'],
      wholesale: ['sales:wholesale', 'business'],
      supplier_proxy: ['sales:proxy-transfer', 'business']
    }[targetSaleType]
    const hasTargetPermission = requiredPermission
      ? await this.permissionCheck(req.user, requiredPermission[0], requiredPermission[1])
      : false
    const hasInventorySellPermission = targetSaleType === 'retail'
      ? await this.permissionCheck(req.user, 'inventory:sell', 'system')
      : false

    if (!hasTargetPermission && !hasInventorySellPermission) {
      const error = new Error('缺少目标交易类型的操作权限')
      error.status = 403
      error.code = 'INSUFFICIENT_PERMISSIONS'
      throw error
    }
  }

  async resolveCustomer(connection, req, originalId = null) {
    const { customer_id = originalId, customer_name, customer_phone, apple_id } = req.body
    if (customer_id != null && !validId(customer_id)) throw new Error('所选客户无效')
    if (customer_phone && customer_phone !== '-' && !isMobilePhone(customer_phone)) throw new Error('请输入有效的手机号码')
    if (apple_id != null && (typeof apple_id !== 'string' || apple_id.length > 100)) throw new Error('Apple ID 格式无效')
    // 客户归属保存在 sales.customer_id。旧客户端可能回传显示占位符。
    const customerName = isMissingCustomerValue(customer_name) ? null : customer_name
    const customerPhone = isMissingCustomerValue(customer_phone) ? '' : normalizePhone(customer_phone)
    let finalCustomerId = customer_id || null
    let customer = finalCustomerId
      ? await this.repository.findCustomerById(connection, finalCustomerId)
      : null
    if (finalCustomerId && !customer) throw new Error('所选客户不存在')

    let customerCreated = false
    if (customerPhone && customerPhone !== normalizePhone(customer?.phone)) {
      const matchedCustomer = await this.repository.findCustomerByPhone(connection, customerPhone)
      if (matchedCustomer) {
        customer = matchedCustomer
        finalCustomerId = customer.id
      } else {
        const newCustomerName = customerName || customer?.name
        if (!isCustomerName(newCustomerName)) throw new Error('客户姓名至少需要2个字符')
        await this.customerAccess.require(req.user, 'create')
        const memberNumber = await generateMemberNumber({ connection })
        finalCustomerId = await this.repository.createCustomer(connection, {
          name: newCustomerName.trim(),
          phone: customerPhone,
          memberNumber
        })
        customer = null
        customerCreated = true
      }
    }

    if (customer && customerName && customerName !== customer.name) {
      if (!isCustomerName(customerName)) throw new Error('客户姓名至少需要2个字符')
      await this.customerAccess.require(req.user, 'edit')
      await this.repository.updateCustomer(connection, ['name = ?'], [customerName.trim()], finalCustomerId)
    }

    if (apple_id !== undefined && apple_id !== '-' && finalCustomerId) {
      const appleId = apple_id || null
      if (appleId !== (customer?.apple_id || null)) {
        if (!customerCreated) await this.customerAccess.require(req.user, 'edit')
        await this.repository.updateCustomerAppleId(connection, appleId, finalCustomerId)
      }
    }

    return finalCustomerId ? Number(finalCustomerId) : null
  }

  async updateCheckoutDevice(connection, id, phone, changes) {
    const fields = []
    const values = []
    for (const key of checkoutDeviceIds) {
      if (!Object.hasOwn(changes, key)) continue
      const value = changes[key]
      if (!(key === 'supplier_id' && value === null) && !validId(value)) {
        throw new Error('请从已有资料中选择有效的品牌、型号、颜色、内存或供应商')
      }
      fields.push(`${key} = ?`)
      values.push(value === null ? null : Number(value))
    }
    let nextSerial = phone.serial_number
    if (Object.hasOwn(changes, 'imei') || Object.hasOwn(changes, 'serial_number')) {
      const imei = Object.hasOwn(changes, 'imei') ? changes.imei : phone.imei
      const serial = Object.hasOwn(changes, 'serial_number') ? changes.serial_number : phone.serial_number
      const result = validateImei(imei, serial)
      if (!result.valid) throw new Error(result.reason)
      if (Object.hasOwn(changes, 'imei')) {
        fields.push('imei = ?')
        values.push(result.normalizedImei)
      }
      if (Object.hasOwn(changes, 'serial_number')) {
        nextSerial = result.normalizedSerialNumber || null
        fields.push('serial_number = ?')
        values.push(nextSerial)
      }
    }
    let nextInventoryTime = phone.inventory_time
    if (Object.hasOwn(changes, 'inventory_time')) {
      nextInventoryTime = normalizeBusinessDateTime(changes.inventory_time, undefined, phone.inventory_time)
      if (!nextInventoryTime) throw new Error('入库时间格式无效')
      fields.push('inventory_time = ?')
      values.push(nextInventoryTime)
    }
    if (Object.hasOwn(changes, 'remarks')) {
      fields.push('remarks = ?')
      values.push(changes.remarks)
      await this.repository.updateSale(connection, ['remarks = ?', 'updated_at = NOW()'], [changes.remarks], phone.current_sale_id)
    }
    const nextIsNew = changes.condition === undefined ? Number(phone.is_new) : Number(changes.condition === 'new')
    if (changes.condition !== undefined) {
      fields.push('is_new = ?', 'quality_grade = ?')
      values.push(nextIsNew, nextIsNew ? 'A' : 'B')
    }
    if (changes.purchase_cost !== undefined) {
      fields.push('purchase_cost = ?')
      values.push(moneyCents(changes.purchase_cost) / 100)
    }
    if (fields.length) await this.repository.updatePhone(connection, fields, values, id)
    if (nextIsNew !== Number(phone.is_new) || nextSerial !== phone.serial_number || nextInventoryTime !== phone.inventory_time) {
      return syncPhoneMediaDirectory(id, {
        is_new: nextIsNew, serial_number: nextSerial, inventory_time: nextInventoryTime
      }, connection, this.repository)
    }
    return null
  }

  async update(req) {
    let transactionStarted = false
    let rollbackMediaDirectory = null
    let finalizeMediaDirectory = null
    try {
      const { id } = req.params
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) throw new Error('编辑内容无效')
      if (Object.hasOwn(req.body, 'purchase_operator_id') || Object.hasOwn(req.body, 'inventory_operator_id')) {
        throw Object.assign(new Error('入库员不能修改'), { status: 403 })
      }
      const expectedSale = req.query?.sale_id
      if (expectedSale !== undefined && !validId(expectedSale)) throw new Error('销售记录编号无效')
      // 库存编辑复用手机写服务，但只能使用库存模块的动作与字段授权。
      const fieldModule = req.query?.field_module
      if (fieldModule !== undefined && fieldModule !== 'inventory_inventoryview' && fieldModule !== 'query_queryview') {
        throw Object.assign(new Error('字段权限模块无效'), { status: 400 })
      }
  
      const {
        brand_id,
        model_id,
        color_id,
        memory_id,
        supplier_id,
        store_id,
        condition,
        imei,
        serial_number,
        purchase_cost,
        sale_price,
        sale_operator_id,
        inventory_time,
        sale_time,
        payment_method,
        payment_channel,
        // 客户信息字段 - 使用customer_id关联customers表
        customer_id,
        customer_name,       // 客户姓名
        customer_phone,      // 客户手机号
        apple_id,            // Apple ID
        status,               // 状态字段 (in_stock, sold, peer_transfer, supplier_proxy等)
        remarks
      } = req.body
  
      // 获取数据库连接
      return await this.repository.withConnection(async connection => {
        try {
  
          // 先读取当前记录。编辑请求可能只提交被修改的字段，未提交字段必须保留原值。
          let currentPhone = await this.repository.getPhoneForUpdate(connection, id)
  
          if (!currentPhone) {
            const error = new Error('手机不存在')
            error.status = 404
            throw error
          }
  
          const allowedSources = fieldModule === 'inventory_inventoryview' ? ['inventory', 'phones']
            : fieldModule === 'query_queryview' || currentPhone.checkout_order_id ? ['query'] : undefined
          const authorize = async phone => {
            if (expectedSale !== undefined && String(phone.current_sale_id) !== String(expectedSale)) {
              throw editConflict('当前销售已变更，请重新打开编辑')
            }
            // 划拨会将成交价归零，更换客户会同步姓名和电话，派生变动也须验权。
            const fields = { ...req.body }
            if (normalizePhoneStatus(status) === 'supplier_proxy' && normalizePhoneStatus(phone.status) !== 'supplier_proxy') {
              fields.sale_price = 0
            }
            if (fieldModule === 'query_queryview' || phone.checkout_order_id) {
              if (customer_id != null || customer_phone) {
                fields.customer_id ??= null
                fields.customer_phone ??= null
              }
            }
            await this.access.authorize(req.user, phone, 'edit', fields, allowedSources)
            if (phone.payment_status === 'paid' && (
              purchase_cost !== undefined && moneyCents(purchase_cost) !== moneyCents(phone.purchase_cost) ||
              supplier_id !== undefined && Number(supplier_id) !== Number(phone.supplier_id))) {
              throw editConflict('该设备已结算供应商货款，请先撤销原付款再更正成本或供应商')
            }
          }
          await authorize(currentPhone)
          if (status !== undefined && !isPhoneStatusAlias(status)) throw new Error('设备状态无效')
          if (condition !== undefined && !['new', 'used'].includes(condition)) throw new Error('设备成色无效')
          if (remarks !== undefined && (typeof remarks !== 'string' || remarks.length > 200)) throw new Error('备注最多200字')
          if (sale_operator_id != null && !validId(sale_operator_id)) throw new Error('销售员无效')
          if ([purchase_cost, sale_price].some(value => value !== undefined && value !== null && moneyCents(value) === null)) {
            throw new Error('价格须为非负金额且最多两位小数')
          }
          if (fieldModule === 'query_queryview' && currentPhone.current_sale_id && purchase_cost === null) throw new Error('入库价格不能清空')
          const nextStatus = normalizePhoneStatus(status ?? currentPhone.status)
          if (COMPLETED_TRANSACTION_STATUSES.includes(normalizePhoneStatus(currentPhone.status)) &&
            !COMPLETED_TRANSACTION_STATUSES.includes(nextStatus)) throw editConflict('已出库设备请先办理退库，再修改库存状态')

          if (currentPhone.checkout_order_id) {
            if (sale_time !== undefined || status !== undefined) await prepareInvoiceNumberTransaction(connection)
            await connection.beginTransaction()
            transactionStarted = true
            const order = await this.correction.lock(connection, currentPhone, req.user)
            const lockedPhone = await this.repository.getPhoneForUpdate(connection, id, { lock: true })
            const lockedStatus = lockedPhone && await this.repository.lockPhoneStatus(connection, id)
            if (!lockedStatus?.checkout_order_id ||
              String(lockedStatus.checkout_order_id) !== String(currentPhone.checkout_order_id) ||
              normalizePhoneStatus(lockedPhone.status) !== normalizePhoneStatus(currentPhone.status)) {
              throw editConflict('设备销售记录已变更，请刷新后重试')
            }
            await authorize(lockedPhone)
            if (String(lockedPhone.current_sale_id) !== String(order.target.sale_id)) throw editConflict('销售已变更，请刷新')
            const saleType = transactionTypeByStatus[nextStatus]
            if (!saleType) throw editConflict('请先核对当前销售状态')
            if (saleType !== order.target.phone_sale_type) await this.requireConversion(req, saleType)
            if (purchase_cost === null || sale_price === null || sale_operator_id === null) throw new Error('价格和销售员不能清空')
            const changeCustomer = [customer_id, customer_phone, customer_name, apple_id].some(value => value !== undefined)
            const nextCustomer = changeCustomer ? await this.resolveCustomer(connection, req, order.header.customer_id)
              : Number(order.header.customer_id)
            if (!nextCustomer) throw new Error('请为共同订单选择客户')
            const changes = status === undefined ? req.body : { ...req.body, status: nextStatus }
            const media = await this.updateCheckoutDevice(connection, id, lockedPhone, changes)
            rollbackMediaDirectory = media?.rollback
            finalizeMediaDirectory = media?.finalize
            await this.correction.correct(connection, order, lockedPhone, changes, saleType, nextCustomer)
            await connection.commit()
            transactionStarted = false
            if (finalizeMediaDirectory) await finalizeMediaDirectory()
            try { clearPhoneCaches() } catch (error) { this.logger.warn('手机更新后缓存清理失败', error.message) }
            return { id: Number(id) }
          }

          const lockDevice = async () => {
            await prepareInvoiceNumberTransaction(connection)
            await connection.beginTransaction()
            transactionStarted = true
            const locked = await this.repository.lockPhoneStatus(connection, id)
            if (!locked || normalizePhoneStatus(locked.status) !== normalizePhoneStatus(currentPhone.status) || locked.checkout_order_id) {
              throw editConflict('设备状态或销售记录已变更，请刷新后重试')
            }
            if (fieldModule || currentPhone.current_sale_id || expectedSale !== undefined) {
              const phone = await this.repository.getPhoneForUpdate(connection, id, { lock: true })
              if (!phone || String(phone.current_sale_id) !== String(currentPhone.current_sale_id) || phone.checkout_order_id) {
                throw editConflict('销售记录已变化，请重新打开编辑')
              }
              await authorize(phone)
              currentPhone = phone
            }
          }
          let activeSale
          if (fieldModule === 'query_queryview' || currentPhone.current_sale_id) await lockDevice()
          if (currentPhone.current_sale_id) {
            activeSale = await this.repository.findLatestSaleByPhone(connection, id)
            if (!activeSale || Number(activeSale.id) !== Number(currentPhone.current_sale_id)) throw editConflict('销售记录已变化，请刷新')
            assertStoreInScope(resolveStoreScope(req.user), activeSale.store_id)
            if (sale_operator_id !== undefined && Number(activeSale.operator_id) !== Number(sale_operator_id) &&
              !(await this.checkout.seller(connection, sale_operator_id))) throw new Error('请选择有效的销售员')
            if (store_id !== undefined && Number(store_id) !== Number(activeSale.store_id) &&
              !(await this.checkout.validStore(connection, store_id))) throw new Error('销售店铺不存在或已停用')
            if (sale_operator_id === null || sale_time === null || sale_time === '' || sale_price === null) throw new Error('销售员、销售时间和售价不能清空')
          }
          const valueOrCurrent = (value, currentValue) => (
            value === undefined ? currentValue : value
          )
          const effectiveBrandId = valueOrCurrent(brand_id, currentPhone.brand_id)
          const effectiveModelId = valueOrCurrent(model_id, currentPhone.model_id)
          const effectiveColorId = valueOrCurrent(color_id, currentPhone.color_id)
          const effectiveMemoryId = valueOrCurrent(memory_id, currentPhone.memory_id)
          const effectiveStoreId = valueOrCurrent(store_id, activeSale?.store_id ?? currentPhone.store_id)
          const effectiveImei = valueOrCurrent(imei, currentPhone.imei)
          const effectiveSerialNumber = valueOrCurrent(serial_number, currentPhone.serial_number)
          const effectiveCondition = valueOrCurrent(
            condition,
            Number(currentPhone.is_new) === 1 ? 'new' : 'used'
          )
          const effectiveSupplierId = valueOrCurrent(supplier_id, currentPhone.supplier_id)
          const effectivePurchaseCost = valueOrCurrent(purchase_cost, currentPhone.purchase_cost)
          const effectiveSalePrice = valueOrCurrent(sale_price, activeSale?.sale_price ?? currentPhone.sale_price)
          const effectiveInventoryTime = inventory_time === undefined || inventory_time === null || inventory_time === ''
            ? valueOrCurrent(inventory_time, currentPhone.inventory_time)
            : normalizeBusinessDateTime(inventory_time, undefined, currentPhone.inventory_time)
          if (inventory_time !== undefined && inventory_time !== null && inventory_time !== '' && !effectiveInventoryTime) throw new Error('入库时间格式无效')
          const effectiveSaleTime = sale_time === undefined || sale_time === null || sale_time === ''
            ? valueOrCurrent(sale_time, activeSale?.sale_time ?? currentPhone.sale_time)
            : normalizeBusinessDateTime(sale_time, undefined, activeSale?.sale_time ?? currentPhone.sale_time)
          if (sale_time !== undefined && sale_time !== null && sale_time !== '' && !effectiveSaleTime) throw new Error('销售时间格式无效')
          const effectiveStatus = normalizePhoneStatus(valueOrCurrent(status, currentPhone.status))
          const finalNotes = valueOrCurrent(remarks, currentPhone.remarks) ?? ''

          if ((payment_method !== undefined || payment_channel !== undefined) && ['sold', 'peer_transfer'].includes(effectiveStatus)) {
            validateSalePayment(payment_method === undefined ? activeSale?.payment_method : payment_method,
              payment_channel === undefined ? activeSale?.payment_channel : payment_channel)
          }
  
          if (status && effectiveStatus !== normalizePhoneStatus(currentPhone.status)) {
            if (effectiveStatus === 'rented') {
              throw new Error('请在租赁管理创建按天租赁合同后设置租赁状态')
            }
            if (normalizePhoneStatus(currentPhone.status) === 'rented') {
              throw new Error('租赁中的设备请在租赁管理完成归还后再修改状态')
            }
          }
  
          if (!effectiveBrandId || !effectiveModelId || !effectiveColorId || !effectiveMemoryId) {
            throw new Error('品牌、型号、颜色和内存必须使用有效的数据库 ID')
          }
          if (!effectiveStoreId) {
            throw new Error('缺少店铺字段')
          }
          if (!effectiveImei) {
            throw new Error('缺少IMEI号')
          }
  
          const imeiValidation = validateImei(effectiveImei, effectiveSerialNumber)
          if (!imeiValidation.valid) {
            throw new Error(imeiValidation.reason)
          }
  
          const normalizedImei = imeiValidation.normalizedImei
          const normalizedSerialNumber = imeiValidation.normalizedSerialNumber || null
  
          // 部分更新省略客户 ID 时，重复 IMEI 检查沿用现有客户归属。
          const duplicateImei = await this.repository.findDuplicateImei(connection, normalizedImei, id)
          if (duplicateImei.length > 0) {
            const imeiCustomerId = customer_id === undefined
              ? (await this.repository.findLatestSaleByPhone(connection, id))?.customer_id
              : customer_id
            if (duplicateImei.some(item => item.customer_id === imeiCustomerId)) {
              throw new Error('该客户已存在相同IMEI的手机')
            }
          }

          const brandId = Number(effectiveBrandId)
          const modelId = Number(effectiveModelId)
          const colorId = Number(effectiveColorId)
          const memoryId = Number(effectiveMemoryId)
          const storeId = Number(effectiveStoreId)
          if (![brandId, modelId, colorId, memoryId, storeId].every(Number.isInteger)) {
            throw new Error('品牌、型号、颜色和内存 ID 无效')
          }
  
          const saleOperatorId = sale_operator_id ?? activeSale?.operator_id ?? currentPhone.sale_operator_id

          // 构建动态更新SQL语句 - 不更新phones表的customer_id，只更新sales表
          const updateFields = [
            'brand_id = ?',
            'model_id = ?',
            'color_id = ?',
            'memory_id = ?',
            'store_id = ?',
            'imei = ?',
            'serial_number = ?',
            'purchase_cost = ?', // 只更新purchase_cost字段（真正的成本价）
            'sale_price = ?',     // 更新销售价格字段
            'is_new = ?',         // 更新全新/二手状态 (1=全新, 0=二手)
            'quality_grade = ?',
            'supplier_id = ?',
            'sale_operator_id = ?', // 更新销售员ID
            'remarks = ?',
            'inventory_time = ?',
            'sale_time = ?'
          ]
  
          // 如果提供了status字段，添加到更新列表
          if (status) {
            updateFields.push('status = ?')
          }
  
          const finalPurchaseCost = effectivePurchaseCost === null || effectivePurchaseCost === undefined || effectivePurchaseCost === ''
            ? null
            : Number(effectivePurchaseCost)
          let finalSalePrice = effectiveSalePrice === null || effectiveSalePrice === undefined || effectiveSalePrice === ''
            ? null
            : Number(effectiveSalePrice)
          if ([finalPurchaseCost, finalSalePrice].some(value => value !== null && !Number.isFinite(value))) {
            throw new Error('价格字段必须是有效数字')
          }
          const targetSaleType = transactionTypeByStatus[effectiveStatus]
          const isTransactionTypeChange = Boolean(
            status && targetSaleType && effectiveStatus !== normalizePhoneStatus(currentPhone.status)
          )
  
          if (isTransactionTypeChange) await this.requireConversion(req, targetSaleType)

          if (effectiveStatus === 'supplier_proxy') {
            if (sale_price !== undefined && Number(sale_price) !== 0) throw new Error('供应商划拨的交易金额必须为零')
            finalSalePrice = 0
          } else if (isTransactionTypeChange && effectiveStatus === 'peer_transfer' && (!finalSalePrice || finalSalePrice <= 0)) {
            throw new Error('转为批发/调货时，批发价格必须大于0')
          } else if (isTransactionTypeChange && effectiveStatus === 'sold' && (!finalSalePrice || finalSalePrice <= 0)) {
            throw new Error('转为销售时，销售价格必须大于0')
          }
          if ((activeSale || sale_price !== undefined) && ['sold', 'peer_transfer'].includes(effectiveStatus) && !(finalSalePrice > 0)) {
            throw new Error('销售或批发价格须大于零')
          }
          const finalTransactionCost = effectiveStatus === 'supplier_proxy' ? 0
            : activeSale && purchase_cost === undefined && !isTransactionTypeChange ? activeSale.purchase_cost : finalPurchaseCost
          const normalizedCondition = effectiveCondition === 'new' || effectiveCondition === '全新' ? 'new' : 'used'
  
          const updateValues = [
            brandId || null,     // 使用转换后的brand_id
            modelId || null,     // 使用转换后的model_id
            colorId || null,     // 使用转换后的color_id
            memoryId || null,    // 使用转换后的memory_id
            activeSale ? currentPhone.store_id : storeId,
            normalizedImei,
            normalizedSerialNumber,
            finalPurchaseCost,
            finalSalePrice,     // 更新sale_price字段（销售价格）
            normalizedCondition === 'new' ? 1 : 0,
            normalizedCondition === 'new' ? 'A' : 'B',
            effectiveSupplierId || null,
            saleOperatorId, // 更新销售员ID
            finalNotes,
            effectiveInventoryTime ?? null,
            effectiveSaleTime ?? null
          ]
  
          // 如果提供了status字段，添加到更新值
          if (status || effectiveStatus === 'peer_transfer') {
            if (status) updateValues.push(effectiveStatus)
            if (targetSaleType) {
              updateFields.push('wholesale_date = ?', 'wholesale_price = ?')
              updateValues.push(
                effectiveStatus === 'peer_transfer' ? effectiveSaleTime : null,
                effectiveStatus === 'peer_transfer' ? finalSalePrice : 0
              )
            }
          }
  
          // 添加id作为最后一个参数
          updateValues.push(id)
  
          if (!transactionStarted) await lockDevice()

          // 执行更新phones表
          await this.repository.updatePhone(connection, updateFields, updateValues.slice(0, -1), id)
  
          const nextIsNew = normalizedCondition === 'new' ? 1 : 0
          const mediaDirectoryFieldsChanged = (
            String(normalizedSerialNumber || '') !== String(currentPhone.serial_number || '') ||
        String(effectiveInventoryTime || '') !== String(currentPhone.inventory_time || '') ||
        nextIsNew !== Number(currentPhone.is_new)
          )
          if (mediaDirectoryFieldsChanged) {
            const mediaDirectoryActions = await syncPhoneMediaDirectory(id, {
              is_new: nextIsNew,
              serial_number: normalizedSerialNumber,
              inventory_time: effectiveInventoryTime
            }, connection, this.repository)
            rollbackMediaDirectory = mediaDirectoryActions.rollback
            finalizeMediaDirectory = mediaDirectoryActions.finalize
          }
  
          const customerEdited = [customer_id, customer_phone, customer_name, apple_id].some(value => value !== undefined)
          const finalCustomerId = customerEdited ? await this.resolveCustomer(connection, req, activeSale?.customer_id) : null
          const existingSale = activeSale || await this.repository.findLatestSaleByPhone(connection, id)
          if (!activeSale && existingSale?.store_id && req.user) assertStoreInScope(resolveStoreScope(req.user), existingSale.store_id)
          let synchronizedSaleId = existingSale?.id || null
          if (activeSale) {
            const nextCustomer = finalCustomerId ?? activeSale.customer_id
            const customerChanged = Number(nextCustomer) !== Number(activeSale.customer_id)
            const amountChanged = moneyCents(finalSalePrice) !== moneyCents(activeSale.sale_price)
            const paymentEdited = payment_method !== undefined || payment_channel !== undefined
            if (customerChanged || amountChanged || isTransactionTypeChange || sale_time !== undefined || sale_operator_id !== undefined) {
              await this.repository.correctPreorder(connection, { sale_id: activeSale.id, sale_customer_id: nextCustomer,
                phone_sale_type: targetSaleType }, finalSalePrice, sale_time ? effectiveSaleTime : null, saleOperatorId)
            }
            if (customerChanged || amountChanged || paymentEdited || sale_time !== undefined || isTransactionTypeChange) {
              const payments = await this.repository.lockPayments(connection, null, activeSale.id, activeSale.customer_id)
              const payment = payments[0]
              if (payments.length > 1 || payment && (payment.payment_status !== 'success' ||
                moneyCents(payment.amount) !== moneyCents(activeSale.sale_price))) throw editConflict('原销售收款不匹配，请核对后再修改')
              const method = payment_method === undefined ? activeSale.payment_method : payment_method
              const channel = payment_channel === undefined ? activeSale.payment_channel : payment_channel
              if (paymentEdited || isTransactionTypeChange && targetSaleType === 'retail') validateSalePayment(method, channel)
              if (payment) {
                await this.repository.correctPayment(connection, payment.id, { customer_id: nextCustomer,
                  payment_method: method, payment_channel: channel, amount: finalSalePrice, time: sale_time ? effectiveSaleTime : null })
              } else if (isTransactionTypeChange && targetSaleType === 'retail') {
                if (!nextCustomer) throw new Error('转为销售时请选择客户')
                await this.sales.createPayment(connection, { orderId: activeSale.id, customerId: nextCustomer, paymentMethod: method,
                  paymentChannel: channel, amount: finalSalePrice, status: 'success', transactionNo: null,
                  paymentTime: effectiveSaleTime, remarks: finalNotes })
              }
            }
          }

          // 有客户关联或明确切换交易状态时，才为旧设备补建销售记录。
          if (
            !existingSale && targetSaleType &&
        (finalCustomerId || isTransactionTypeChange)
          ) {
  
            // 确定销售类型
            const saleType = targetSaleType
  
            const saleDate = effectiveSaleTime ?? null
            const invoiceNumber = await generateInvoiceNumber(saleType, connection, saleDate)
  
            // 创建销售记录
            synchronizedSaleId = await this.repository.createSale(connection, {
              phoneId: id,
              customerId: finalCustomerId || null,
              saleType,
              operatorId: saleOperatorId || null,
              storeId,
              salePrice: finalSalePrice,
              purchaseCost: finalTransactionCost ?? null,
              paymentMethod: payment_method || null,
              paymentChannel: payment_channel || null,
              saleTime: saleDate || null,
              invoiceNumber,
              remarks: finalNotes || null
            })
  
            await reconcileCustomerPointsForSale({
              executor: connection,
              saleId: synchronizedSaleId,
              customerId: finalCustomerId || null,
              saleType,
              salePrice: finalSalePrice,
              isNew: nextIsNew,
              initialize: true
            })
  
          } else if (existingSale) {
  
            // 存在销售记录，执行更新
            const updateSalesFields = []
            const updateSalesValues = []
  
            // 只按业务日期比较，避免同一天的日期/日期时间格式差异触发重复换号。
            const nextSaleDate = sale_time ? formatLocalDate(sale_time) : ''
            const isSaleDateChange = Boolean(
              nextSaleDate && nextSaleDate !== formatLocalDate(existingSale.sale_time)
            )
            if (!existingSale.invoice_number || isTransactionTypeChange || isSaleDateChange) {
              const invoiceSaleType = isTransactionTypeChange
                ? targetSaleType
                : existingSale.sale_type || targetSaleType || 'retail'
              const invoiceNumber = await generateInvoiceNumber(
                invoiceSaleType,
                connection,
                effectiveSaleTime || existingSale.sale_time
              )
              if (isTransactionTypeChange) {
                updateSalesFields.push('sale_type = ?', 'invoice_number = ?')
                updateSalesValues.push(invoiceSaleType, invoiceNumber)
              } else {
                updateSalesFields.push('invoice_number = ?')
                updateSalesValues.push(invoiceNumber)
              }
              log.info('销售单据编号已更新', {
                phone_id: Number(id),
                sale_id: existingSale.id,
                from: existingSale.sale_type,
                to: invoiceSaleType,
                sale_date_changed: isSaleDateChange,
                previous_invoice_number: existingSale.invoice_number,
                invoice_number: invoiceNumber
              })
            }
  
            // 同步 customer_id（使用处理后的finalCustomerId）
            if (finalCustomerId !== null && finalCustomerId !== undefined && finalCustomerId !== '') {
              updateSalesFields.push('customer_id = ?')
              updateSalesValues.push(finalCustomerId)
            }

            if (payment_method !== undefined) {
              updateSalesFields.push('payment_method = ?')
              updateSalesValues.push(payment_method || null)
            }
            if (payment_channel !== undefined) {
              updateSalesFields.push('payment_channel = ?')
              updateSalesValues.push(payment_channel || null)
            }
  
            // 同步 operator_id（如果前端提供了）
            if (saleOperatorId !== null && saleOperatorId !== undefined) {
              updateSalesFields.push('operator_id = ?')
              updateSalesValues.push(saleOperatorId)
            }
  
            // 同步 sale_date（从phones表同步）
            if (effectiveSaleTime !== null && effectiveSaleTime !== undefined) {
              updateSalesFields.push('sale_time = ?')
              updateSalesValues.push(effectiveSaleTime)
            }
  
            // 同步 store_id
            if (effectiveStoreId !== null && effectiveStoreId !== undefined) {
              updateSalesFields.push('store_id = ?')
              updateSalesValues.push(storeId)
            }
  
            // 同步销售价格
            if (effectiveSalePrice !== null && effectiveSalePrice !== undefined) {
              updateSalesFields.push('sale_price = ?')
              updateSalesValues.push(finalSalePrice)
            }
  
            // 同步入库成本
            if (purchase_cost !== undefined || isTransactionTypeChange) {
              updateSalesFields.push('purchase_cost = ?')
              updateSalesValues.push(finalTransactionCost)
            }
  
            // 同步 remarks
            updateSalesFields.push('remarks = ?')
            updateSalesValues.push(remarks === undefined ? existingSale.remarks ?? finalNotes : finalNotes)
  
            const pointsCustomerId = finalCustomerId !== null && finalCustomerId !== undefined && finalCustomerId !== ''
              ? finalCustomerId
              : existingSale.customer_id
            if (isTransactionTypeChange || sale_price !== undefined || condition !== undefined ||
              Number(pointsCustomerId ?? 0) !== Number(existingSale.customer_id ?? 0)) await reconcileCustomerPointsForSale({
              executor: connection,
              saleId: existingSale.id,
              customerId: pointsCustomerId,
              saleType: transactionTypeByStatus[effectiveStatus] || 'non_retail',
              salePrice: finalSalePrice,
              isNew: nextIsNew,
              initialize: isTransactionTypeChange
            })
  
            if (updateSalesFields.length > 0) {
              updateSalesFields.push('updated_at = NOW()')
              updateSalesValues.push(existingSale.id)
  
              await this.repository.updateSale(
                connection,
                updateSalesFields,
                updateSalesValues.slice(0, -1),
                existingSale.id
              )
  
            }
          }
  
          if (synchronizedSaleId) {
            await this.repository.linkPhoneSale(connection, {
              saleId: synchronizedSaleId,
              operatorId: saleOperatorId || null,
              phoneId: id
            })
          }
  
          await connection.commit()
          transactionStarted = false
          if (finalizeMediaDirectory) await finalizeMediaDirectory()
  
          const updatedPhone = fieldModule ? null : await this.repository.getUpdatedPhone(connection, id)
  
          // 清除相关缓存，确保前端能看到最新数据
          try {
            clearPhoneCaches()
          } catch (cacheError) {
            log.warn('⚠️ 缓存清除失败:', cacheError.message)
          }
  
          // 自动匹配预定单（当手机入库且状态为 in_stock 时）
          if (effectiveStatus === 'in_stock') {
  
            try {
              // 查找符合条件的最早期预定单
              const preorder = await this.repository.findOldestMatchingPreorder(connection, {
                brandId,
                modelId,
                colorId,
                memoryId,
                isNew: nextIsNew
              })
  
              if (preorder) {
  
                // 自动匹配预定单
                await this.repository.matchPreorderToPhone(connection, {
                  phoneId: id,
                  imei: normalizedImei,
                  brandId,
                  modelId,
                  preorderId: preorder.id
                })
  
                // 更新手机状态为已预定
                await this.repository.markPhonePreordered(connection, id)
  
  
                // 添加提示信息到响应中
                if (updatedPhone) {
                  updatedPhone.auto_matched_preorder = preorder.preorder_number
                  updatedPhone.auto_matched_customer = preorder.customer_name
                }
              }
            } catch (matchError) {
              log.error('❌ 自动匹配预定单失败:', matchError)
              // 不影响主流程，继续返回成功
            }
          }
  
          // 库存编辑只需要成功回执，不能透传通用手机查询中的完整敏感资料。
          return fieldModule ? { id: Number(id) } : updatedPhone
        } catch (error) {
          if (transactionStarted) {
            await connection.rollback()
            transactionStarted = false
          }
          if (rollbackMediaDirectory) {
            try {
              await rollbackMediaDirectory()
            } catch (rollbackError) {
              error.message += `；手机图片回滚失败: ${rollbackError.message}`
            }
          }
          throw error
        }
      })
    } catch (error) {
      throw error
    }
  }
}

module.exports = PhoneUpdateService
