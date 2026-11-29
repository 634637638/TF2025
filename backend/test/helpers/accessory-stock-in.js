'use strict'

/** 正式业务夹具：跟随调用方事务状态读取已提交的原采购请求。 */
module.exports = function stockInRequestsFixture(repository, entries) {
  repository.stockInReady = async () => true
  repository.purchaseSnapshotSource = async (accessory_id, supplier_id, store_id) => ({ accessory_id, supplier_id, store_id,
    name: '原采购商品', category: '充电器', brand_name: null, product_model: null, color_name: null,
    unit: '个', supplier_name: '原供应商', store_name: '原入库门店' })
  repository.getStockInByKey = async key => {
    const row = entries().find(item => item.request_key === key)
    return row ? { ...row, id: row.id || entries().indexOf(row) + 1 } : null
  }
  return repository
}

module.exports.createSequenceExecutor = function createSequenceExecutor() {
  const sequences = new Map()
  return async (sql, params = []) => {
    if (sql.includes('CREATE TABLE IF NOT EXISTS invoice_sequences')) return [[]]
    if (sql.includes('INSERT IGNORE INTO invoice_sequences')) {
      const key = params.join(':')
      if (!sequences.has(key)) sequences.set(key, 0)
      return [{ affectedRows: 1 }]
    }
    if (sql.includes('SELECT current_sequence')) {
      return [[{ current_sequence: sequences.get(params.join(':')) }]]
    }
    if (sql.includes('UPDATE invoice_sequences')) {
      sequences.set(params.slice(1).join(':'), params[0])
      return [{ affectedRows: 1 }]
    }
    throw new Error('测试未实现的单据序列语句')
  }
}
