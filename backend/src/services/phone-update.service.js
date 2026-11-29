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
const { normalizePhoneStatus } = require('../utils/phone-status')
const PhoneUpdateRepository = require('../repositories/phone-update.repository')
const syncPhoneMediaDirectory = require('./phone-media-directory.service')
const { validateSalePayment } = require('../utils/sale-payment')
const { validId } = require('../utils/sale-input')
const { isCustomerName, isEmptyInput, isMobilePhone, normalizePhone } = require('../utils/input-values')

const isMissingCustomerValue = value => isEmptyInput(value) || value === '-'
const checkoutDeviceIds = ['brand_id', 'model_id', 'color_id', 'memory_id', 'supplier_id']
const checkoutEditableFields = new Set([...checkoutDeviceIds, 'imei', 'serial_number', 'inventory_time', 'remarks'])
const editConflict = message => Object.assign(new Error(message), { status: 409, statusCode: 409 })

class PhoneUpdateService {
  constructor({ repository = new PhoneUpdateRepository(), permissionCheck = hasUnifiedPermission, logger = log, customerAccess = new CustomerMutationAccessService(), access = new PhoneMutationAccessService() } = {}) {
    this.customerAccess = customerAccess
    this.access = access
    this.repository = repository
    this.permissionCheck = permissionCheck
    this.logger = logger
  }

  async updateCheckoutDevice(connection, id, phone, changes) {
    if (Object.keys(changes).some(key => !checkoutEditableFields.has(key))) {
      throw editConflict('共同结算单可更正设备资料和备注。成交金额、客户、门店、支付及销售字段由原单管理')
    }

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
        const sale = await this.repository.findLatestSaleByPhone(connection, id)
        const duplicates = await this.repository.findDuplicateImei(connection, result.normalizedImei, id)
        if (duplicates.some(item => String(item.customer_id ?? '') === String(sale?.customer_id ?? ''))) {
          throw new Error('该客户已存在相同IMEI的手机')
        }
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
      if (typeof changes.remarks !== 'string' || changes.remarks.length > 200) {
        throw new Error('备注最多200字')
      }
      fields.push('remarks = ?')
      values.push(changes.remarks)
      const sale = await this.repository.findLatestSaleByPhone(connection, id)
      if (!sale) throw editConflict('共同结算销售记录已变更，请刷新后重试')
      await this.repository.updateSale(connection, ['remarks = ?', 'updated_at = NOW()'], [changes.remarks], sale.id)
    }
    if (fields.length) await this.repository.updatePhone(connection, fields, values, id)
    if (nextSerial !== phone.serial_number || nextInventoryTime !== phone.inventory_time) {
      return syncPhoneMediaDirectory(id, {
        is_new: Number(phone.is_new), serial_number: nextSerial, inventory_time: nextInventoryTime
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
      // 库存编辑复用手机写服务，但只能使用库存模块的动作与字段授权。
      const fieldModule = req.query?.field_module
      if (fieldModule !== undefined && fieldModule !== 'inventory_inventoryview') {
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
        purchase_operator_id,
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
          const currentPhone = await this.repository.getPhoneForUpdate(connection, id)
  
          if (!currentPhone) {
            const error = new Error('手机不存在')
            error.status = 404
            throw error
          }
  
          await this.access.authorize(req.user, currentPhone, 'edit', req.body,
            fieldModule === 'inventory_inventoryview' ? ['inventory', 'phones'] : undefined)

          if (currentPhone.checkout_order_id) {
            await connection.beginTransaction()
            transactionStarted = true
            const lockedPhone = await this.repository.getPhoneForUpdate(connection, id, { lock: true })
            const lockedStatus = lockedPhone && await this.repository.lockPhoneStatus(connection, id)
            if (!lockedStatus?.checkout_order_id ||
              String(lockedStatus.checkout_order_id) !== String(currentPhone.checkout_order_id) ||
              normalizePhoneStatus(lockedPhone.status) !== normalizePhoneStatus(currentPhone.status)) {
              throw editConflict('设备销售记录已变更，请刷新后重试')
            }
            await this.access.authorize(req.user, lockedPhone, 'edit', req.body,
              fieldModule === 'inventory_inventoryview' ? ['inventory', 'phones'] : undefined)
            const media = await this.updateCheckoutDevice(connection, id, lockedPhone, req.body)
            rollbackMediaDirectory = media?.rollback
            finalizeMediaDirectory = media?.finalize
            await connection.commit()
            transactionStarted = false
            if (finalizeMediaDirectory) await finalizeMediaDirectory()
            clearCache('/api/query/comprehensive')
            clearCache('/api/query/phone')
            return { id: Number(id) }
          }

          const valueOrCurrent = (value, currentValue) => (
            value === undefined ? currentValue : value
          )
          const effectiveBrandId = valueOrCurrent(brand_id, currentPhone.brand_id)
          const effectiveModelId = valueOrCurrent(model_id, currentPhone.model_id)
          const effectiveColorId = valueOrCurrent(color_id, currentPhone.color_id)
          const effectiveMemoryId = valueOrCurrent(memory_id, currentPhone.memory_id)
          const effectiveStoreId = valueOrCurrent(store_id, currentPhone.store_id)
          const effectiveImei = valueOrCurrent(imei, currentPhone.imei)
          const effectiveSerialNumber = valueOrCurrent(serial_number, currentPhone.serial_number)
          const effectiveCondition = valueOrCurrent(
            condition,
            Number(currentPhone.is_new) === 1 ? 'new' : 'used'
          )
          const effectiveSupplierId = valueOrCurrent(supplier_id, currentPhone.supplier_id)
          const effectivePurchaseCost = valueOrCurrent(purchase_cost, currentPhone.purchase_cost)
          const effectiveSalePrice = valueOrCurrent(sale_price, currentPhone.sale_price)
          const effectiveInventoryTime = inventory_time === undefined || inventory_time === null || inventory_time === ''
            ? valueOrCurrent(inventory_time, currentPhone.inventory_time)
            : normalizeBusinessDateTime(inventory_time, undefined, currentPhone.inventory_time)
          if (inventory_time !== undefined && inventory_time !== null && inventory_time !== '' && !effectiveInventoryTime) throw new Error('入库时间格式无效')
          const effectiveSaleTime = sale_time === undefined || sale_time === null || sale_time === ''
            ? valueOrCurrent(sale_time, currentPhone.sale_time)
            : normalizeBusinessDateTime(sale_time, undefined, currentPhone.sale_time)
          if (sale_time !== undefined && sale_time !== null && sale_time !== '' && !effectiveSaleTime) throw new Error('销售时间格式无效')
          const effectiveStatus = normalizePhoneStatus(valueOrCurrent(status, currentPhone.status))
          const finalNotes = valueOrCurrent(remarks, currentPhone.remarks) ?? ''

          if (payment_method !== undefined && ['sold', 'peer_transfer'].includes(effectiveStatus)) {
            validateSalePayment(payment_method, payment_channel)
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
  
          // 打印调试信息
          log.debug('📝 收到的更新数据:', {
            id,
            brand_id: effectiveBrandId,
            model_id: effectiveModelId,
            color_id: effectiveColorId,
            memory_id: effectiveMemoryId,
            store_id: effectiveStoreId,
            imei: normalizedImei
          })
  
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
  
          // 获取对应的inventory_operator_id
          let inventoryOperatorId = null
          // 直接使用前端发送的操作员ID
          if (purchase_operator_id) {
            inventoryOperatorId = purchase_operator_id
            log.debug(`✅ 使用前端发送的入库员ID: ${inventoryOperatorId}`)
          } else {
            // 如果前端没有发送操作员ID，保持原有的操作员ID不变
            const currentPhoneRows = currentPhone
            if (currentPhoneRows) {
              inventoryOperatorId = currentPhoneRows.inventory_operator_id
              log.debug(`🔧 保持原有入库员ID: ${inventoryOperatorId}`)
            }
          }
  
          // 获取对应的sale_operator_id
          let saleOperatorId = null
          // 直接使用前端发送的销售员ID
          if (sale_operator_id) {
            saleOperatorId = sale_operator_id
            log.debug(`✅ 使用前端发送的销售员ID: ${saleOperatorId}`)
          } else {
            // 如果前端没有发送销售员ID，保持原有的销售员ID不变
            const currentPhoneRows = currentPhone
            if (currentPhoneRows) {
              saleOperatorId = currentPhoneRows.sale_operator_id
              log.debug(`🔧 保持原有销售员ID: ${saleOperatorId}`)
            }
          }
  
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
            'inventory_operator_id = ?', // 更新入库员ID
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
          const transactionTypeByStatus = {
            sold: 'retail',
            peer_transfer: 'wholesale',
            supplier_proxy: 'supplier_proxy'
          }
          const targetSaleType = transactionTypeByStatus[effectiveStatus]
          const isTransactionTypeChange = Boolean(
            status && targetSaleType && effectiveStatus !== normalizePhoneStatus(currentPhone.status)
          )
  
          if (isTransactionTypeChange) {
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
  
          if (isTransactionTypeChange && effectiveStatus === 'supplier_proxy') {
            finalSalePrice = 0
          } else if (isTransactionTypeChange && effectiveStatus === 'peer_transfer' && (!finalSalePrice || finalSalePrice <= 0)) {
            throw new Error('转为批发/调货时，批发价格必须大于0')
          } else if (isTransactionTypeChange && effectiveStatus === 'sold' && (!finalSalePrice || finalSalePrice <= 0)) {
            throw new Error('转为销售时，销售价格必须大于0')
          }
          const finalTransactionCost = effectiveStatus === 'supplier_proxy'
            ? 0
            : finalPurchaseCost
          const normalizedCondition = effectiveCondition === 'new' || effectiveCondition === '全新' ? 'new' : 'used'
  
          const updateValues = [
            brandId || null,     // 使用转换后的brand_id
            modelId || null,     // 使用转换后的model_id
            colorId || null,     // 使用转换后的color_id
            memoryId || null,    // 使用转换后的memory_id
            storeId,
            normalizedImei,
            normalizedSerialNumber,
            finalPurchaseCost,
            finalSalePrice,     // 更新sale_price字段（销售价格）
            normalizedCondition === 'new' ? 1 : 0,
            normalizedCondition === 'new' ? 'A' : 'B',
            effectiveSupplierId || null,
            inventoryOperatorId, // 更新入库员ID
            saleOperatorId, // 更新销售员ID
            finalNotes,
            effectiveInventoryTime ?? null,
            effectiveSaleTime ?? null
          ]
  
          // 如果提供了status字段，添加到更新值
          if (status) {
            updateValues.push(effectiveStatus)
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
  
          // 锁定并在单一事务内同步设备、销售记录和新类型单号。
          await prepareInvoiceNumberTransaction(connection)
          await connection.beginTransaction()
          transactionStarted = true
          const lockedStatus = await this.repository.lockPhoneStatus(connection, id)
          if (!lockedStatus || normalizePhoneStatus(lockedStatus.status) !== normalizePhoneStatus(currentPhone.status)) {
            throw new Error('设备状态已被其他操作修改，请刷新后重试')
          }
          if (lockedStatus.checkout_order_id) {
            throw editConflict('设备已归入共同结算单，请重新打开编辑')
          }
          if (fieldModule === 'inventory_inventoryview') {
            // 锁定后重核当前门店和字段，避免读取后设备已被移店或角色规则已变化。
            const lockedPhone = await this.repository.getPhoneForUpdate(connection, id)
            await this.access.authorize(req.user, lockedPhone, 'edit', req.body, ['inventory', 'phones'])
          }
  
          // 执行更新phones表
          await this.repository.updatePhone(connection, updateFields, updateValues.slice(0, -1), id)
          log.debug('✅ phones表更新成功')
  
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
            log.debug('✅ 手机图片目录已同步:', id)
          }
  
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
            if (!isMobilePhone(customerPhone)) throw new Error('请输入有效的手机号码')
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

          // 🔥 联动更新sales表 - 只要phones表更新了，就同步更新对应的sales记录
          // 先检查是否存在销售记录
          const existingSale = await this.repository.findLatestSaleByPhone(connection, id)
          let synchronizedSaleId = existingSale?.id || null
  
          // 预定交付后，销售管理或综合查询修改销售员时同步回预定单。
          // 预定页只读这条销售员关系，避免三个页面显示不一致。
          if (existingSale && saleOperatorId !== null && saleOperatorId !== undefined) {
            await this.repository.syncCompletedPreorderOperator(connection, {
              operatorId: saleOperatorId,
              saleId: existingSale.id,
              phoneId: id
            })
          }
  
          // 有客户关联或明确切换交易状态时，才为旧设备补建销售记录。
          if (
            !existingSale && targetSaleType &&
        (finalCustomerId || isTransactionTypeChange)
          ) {
            log.debug('没有销售记录，按客户关联或交易类型变更创建销售记录')
  
            // 确定销售类型
            const statusToSaleType = {
              'sold': 'retail',
              'peer_transfer': 'wholesale',
              'supplier_proxy': 'supplier_proxy'
            }
            const saleType = statusToSaleType[effectiveStatus] || 'retail'
  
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
              purchaseCost: finalTransactionCost || null,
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
  
            log.debug(`✅ 创建销售记录成功, ID: ${synchronizedSaleId}, customer_id: ${finalCustomerId}, invoice_number: ${invoiceNumber}`)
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
              log.debug(`✅ 同步customer_id到sales表: ${finalCustomerId}`)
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
  
            // 🔥 同步销售价格 (price字段)
            if (effectiveSalePrice !== null && effectiveSalePrice !== undefined) {
              updateSalesFields.push('sale_price = ?')
              updateSalesValues.push(finalSalePrice)
              log.debug(`✅ 同步销售价格: ${finalSalePrice}`)
            }
  
            // 同步入库成本
            const costValue = effectivePurchaseCost !== null && effectivePurchaseCost !== undefined
              ? finalTransactionCost
              : null
            if (costValue !== null && costValue !== undefined) {
              updateSalesFields.push('purchase_cost = ?')
              updateSalesValues.push(parseFloat(costValue))
              log.debug(`✅ 同步入库成本: ${costValue}`)
            }
  
            // 同步 remarks
            updateSalesFields.push('remarks = ?')
            updateSalesValues.push(finalNotes)
  
            const pointsCustomerId = finalCustomerId !== null && finalCustomerId !== undefined && finalCustomerId !== ''
              ? finalCustomerId
              : existingSale.customer_id
            await reconcileCustomerPointsForSale({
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
  
              const updateSalesResult = await this.repository.updateSale(
                connection,
                updateSalesFields,
                updateSalesValues.slice(0, -1),
                existingSale.id
              )
  
              log.debug(`✅ 同步更新sales表成功，影响行数: ${updateSalesResult.affectedRows}`)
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
  
          // 获取更新后的完整手机信息
          log.debug(`🔍 查询更新后的手机信息，ID: ${id}`)
          const updatedPhone = await this.repository.getUpdatedPhone(connection, id)
          log.debug('📋 返回给前端的更新后数据:', {
            id: updatedPhone?.id,
            imei: updatedPhone?.imei,
            sale_operator_id: updatedPhone?.sale_operator_id,
            sale_operator_name: updatedPhone?.sale_operator_name,
            inventory_operator_id: updatedPhone?.inventory_operator_id,
            inventory_operator_name: updatedPhone?.inventory_operator_name
          })
  
          // 清除相关缓存，确保前端能看到最新数据
          log.debug('🧹 清除查询接口缓存...')
          try {
            clearCache('/api/query/comprehensive')
            clearCache('/api/query/statistics')
            log.debug('✅ 缓存清除完成')
          } catch (cacheError) {
            log.warn('⚠️ 缓存清除失败:', cacheError.message)
          }
  
          // 自动匹配预定单（当手机入库且状态为 in_stock 时）
          if (effectiveStatus === 'in_stock') {
            log.debug('🔍 开始自动匹配预定单...')
  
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
                log.debug(`✅ 找到匹配的预定单: ${preorder.preorder_number}`)
  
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
  
                log.debug(`✅ 预定单 ${preorder.preorder_number} 自动匹配成功`)
  
                // 添加提示信息到响应中
                if (updatedPhone) {
                  updatedPhone.auto_matched_preorder = preorder.preorder_number
                  updatedPhone.auto_matched_customer = preorder.customer_name
                }
              } else {
                log.debug('ℹ️ 没有找到匹配的预定单')
              }
            } catch (matchError) {
              log.error('❌ 自动匹配预定单失败:', matchError)
              // 不影响主流程，继续返回成功
            }
          }
  
          // 库存编辑只需要成功回执，不能透传通用手机查询中的完整敏感资料。
          return fieldModule === 'inventory_inventoryview' ? { id: Number(id) } : updatedPhone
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
