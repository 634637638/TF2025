/**
 * 价目表 API 接口
 */
import { unifiedApi } from '@/utils/unified-api'
import type { RequestConfig } from '@/utils/unified-api'
import type { ApiResponse } from '@/types'
import type { PriceMarkupConfig, PriceBatchSettingsPayload, PriceSyncSummary } from '@/types/price-list'
export type { PriceMarkupConfig } from '@/types/price-list'

/**
 * 获取在库手机列表（价目表用）- 参考销售管理的逻辑
 * 直接从 phones 表获取 status='in_stock' 的商品
 */
export function getStockPhones(params?: unknown) {
  return unifiedApi.get('/sales/phones/available', { params })
}

/** 获取令牌范围内的在库二手机型号汇总，不返回设备识别信息。 */
export function getInventoryUsedModels(queryToken: string, keyword = '', signal?: AbortSignal) {
  return unifiedApi.get('/phones/used-models', {
    signal,
    params: keyword ? { keyword } : undefined,
    headers: { 'X-Inventory-Query-Token': queryToken },
    useCache: false
  })
}

/**
 * 获取价格列表（管理端）
 */
export function getPriceList(params?: unknown, config?: RequestConfig) {
  return unifiedApi.get('/price-list', { params, ...config })
}

/**
 * 根据ID获取价格历史
 */
export function getPriceHistory(id: number, params?: unknown, config?: RequestConfig) {
  return unifiedApi.get(`/price-list/${id}/history`, { params, ...config })
}

/**
 * 批量获取价格趋势
 */
export function getPriceHistoryTrends(ids: number[], config?: RequestConfig) {
  return unifiedApi.get('/price-list/history/trends', {
    params: { ids: ids.join(',') },
    ...config
  })
}

/**
 * 删除单条价格历史记录
 */
export function deletePriceHistory(priceListId: number, historyId: number) {
  return unifiedApi.delete(`/price-list/${priceListId}/history/${historyId}`)
}

/**
 * 批量删除价格历史记录
 */
export function batchDeletePriceHistory(priceListId: number, historyIds: number[]) {
  return unifiedApi.post(`/price-list/${priceListId}/history/batch-delete`, { historyIds })
}

/**
 * 清空价格历史记录
 */
export function clearPriceHistory(priceListId: number) {
  return unifiedApi.delete(`/price-list/${priceListId}/history`)
}

/**
 * 清空全部价格历史记录
 */
export function clearAllPriceHistory() {
  return unifiedApi.delete('/price-list/history/all')
}

/**
 * 创建/更新价格记录
 */
export function upsertPriceItem(data: unknown) {
  return unifiedApi.post('/price-list', data)
}

/**
 * 批量修改所选规格的采集源、状态与独立批发规则。
 */
export function batchUpdatePriceSettings(payload: PriceBatchSettingsPayload) {
  return unifiedApi.put<{ requested: number; updated: number }>('/price-list/batch-settings', payload, { showError: false })
}

/**
 * 删除价格记录
 */
export function deletePriceItem(id: number) {
  return unifiedApi.delete(`/price-list/${id}`)
}

/**
 * 获取所有同步配置列表
 */
export function getAllSyncConfigs() {
  return unifiedApi.get('/price-list/sync/configs')
}

/**
 * 创建新的同步配置
 */
export function createSyncConfig(data: unknown) {
  return unifiedApi.post('/price-list/sync/configs', data)
}

/**
 * 设置默认同步配置
 */
export function setDefaultSyncConfig(configId: number) {
  return unifiedApi.put(`/price-list/sync/config/${configId}/default`)
}

/**
 * 获取指定ID的同步配置详情（密码永不回显）
 */
export function getSyncConfigById(configId: number) {
  return unifiedApi.get(`/price-list/sync/config/${configId}`)
}

/**
 * 删除同步配置
 */
export function deleteSyncConfig(configId: number) {
  return unifiedApi.delete(`/price-list/sync/config/${configId}`)
}

/**
 * 更新指定ID的同步配置
 */
export function updateSyncConfigById(configId: number, data: unknown) {
  return unifiedApi.put(`/price-list/sync/config/${configId}`, data)
}

/**
 * 手动触发同步
 */
export function triggerSync(configId: 'all'): Promise<ApiResponse<PriceSyncSummary>>
export function triggerSync(configId?: number): Promise<ApiResponse<unknown>>
export function triggerSync(configId?: number | 'all') {
  return unifiedApi.post('/price-list/sync/trigger', configId ? { configId } : undefined)
}

/**
 * 获取同步日志
 */
export function getSyncLogs(params?: unknown) {
  return unifiedApi.get('/price-list/sync/logs', { params })
}

/**
 * 获取同步日志汇总统计
 */
export function getSyncLogStatistics() {
  return unifiedApi.get('/price-list/sync/logs/statistics', { useCache: false })
}

/**
 * 删除同步日志
 */
export function deleteSyncLog(id: number) {
  return unifiedApi.delete(`/price-list/sync/logs/${id}`)
}

/**
 * 清空同步日志
 */
export function clearSyncLogs() {
  return unifiedApi.delete('/price-list/sync/logs')
}

// ==================== 公开接口（无需登录）====================

/**
 * 获取所有价格（公开，批发报价用，只显示采集的商品）
 */
export function getAllPrices(config?: RequestConfig) {
  return unifiedApi.get('/public/price/all', {
    ...config,
    params: { _t: Date.now() },
    useCache: false
  })
}

/**
 * 获取所有销售价格（公开，销售报价用，显示所有有价格的商品）
 */
export function getAllSalesPrices(signal?: AbortSignal) {
  return unifiedApi.get('/public/price/sales/all', {
    signal,
    params: { _t: Date.now() },
    useCache: false
  })
}

/**
 * 搜索销售价格（公开，不限采集状态）
 */
export function searchSalesPrices(keyword: string, signal?: AbortSignal) {
  return unifiedApi.get(`/public/price/sales/search/${encodeURIComponent(keyword)}`, {
    signal,
    params: { _t: Date.now() },
    useCache: false
  })
}

/**
 * 获取所有品牌列表（公开）
 */
export function getPublicBrands() {
  return unifiedApi.get('/public/price/brands', { useCache: false, params: { _t: Date.now() } })
}

/**
 * 搜索价格（公开，批发报价用，只显示采集的商品）
 */
export function searchPrices(keyword: string, signal?: AbortSignal) {
  return unifiedApi.get(`/public/price/search/${encodeURIComponent(keyword)}`, {
    signal,
    params: { _t: Date.now() },
    useCache: false
  })
}

// ==================== 加价配置接口 ====================

/**
 * 加价配置接口
 */
/**
 * 获取加价配置
 */
export function getMarkupConfig() {
  return unifiedApi.get<PriceMarkupConfig>('/system-settings/price-markup-config', {
    params: { _t: Date.now() },
    useCache: false
  })
}

/**
 * 保存加价配置
 */
export function saveMarkupConfig(config: PriceMarkupConfig) {
  return unifiedApi.post('/system-settings/price-markup-config', config)
}

/**
 * 一键清零所有采集价格
 */
export function clearPrices() {
  return unifiedApi.post('/price-list/clear-prices')
}
