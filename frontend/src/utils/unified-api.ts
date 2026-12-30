/**
 * 统一API配置和管理
 * 解决多个API实例冲突问题
 */

import axios, { AxiosHeaders, AxiosInstance, AxiosRequestConfig, AxiosResponse, AxiosError, InternalAxiosRequestConfig } from 'axios'
import type { RawAxiosHeaders } from 'axios'
import { getPermissionActionMeta } from '@/config/permission-actions'
import { PermissionMapper } from './permissionMapper'
import { globalErrorLogger } from './error-logger'
import { ErrorLevel, ErrorType } from './error-boundary'
import { clearPersistedAuthData, H5_SESSION_EXPIRED_EVENT, setBackendDisconnectedState } from './auth-session'
import { showElementError, showElementNotification, showElementSuccess, showElementWarning } from './element-feedback'
import { storage } from '@/services/storage'
import { AUTH_STORAGE_KEYS, CACHE_STORAGE_KEYS, H5_STORAGE_KEYS, ROUTER_STORAGE_KEYS, SECURITY_STORAGE_KEYS } from '@/constants/storage'
import type { ApiResponse } from '@/types'
import logger from '@/utils/logger'
import { clearCache as clearPageCache } from '@/composables/usePageCache'
import type { CacheScope } from '@/composables/page-cache-store'
import { useLoadingStore } from '@/stores/loading'
import { extractBlobResponse, normalizeDownloadUrl } from './download-response'
import { resolveRequestLoadingText } from './loading-text'
import { isPublicSitePath } from '@/constants/routePermissions'

// API基础配置
const csrfErrorCodes = new Set(['CSRF_TOKEN_MISSING', 'CSRF_TOKEN_INVALID'])
const DEFAULT_READ_TIMEOUT = 30000
const DEFAULT_WRITE_TIMEOUT = 120000
const TRANSIENT_READ_RETRY_LIMIT = 2
const TRANSIENT_READ_RETRY_BASE_DELAY = 350

// 只有公开配置和分类字典默认复用。其他可缓存的匿名读取须由业务显式指定有效期。
const publicReadPaths = new Set([
  '/public/shop/config', '/public/shop/banners',
  '/public/brands', '/public/models', '/public/colors', '/public/memories'
])
const defaultReadTTL = 3000

// 兼容不支持 structuredClone 的旧版移动浏览器，仅用于默认 JSON 响应。
const copyReadResult = (data: unknown): unknown =>
  typeof structuredClone === 'function' ? structuredClone(data) : JSON.parse(JSON.stringify(data))

const API_CONFIG = {
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: DEFAULT_WRITE_TIMEOUT,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  }
}

const enableApiLogs = import.meta.env.DEV && import.meta.env.VITE_API_LOGGING === 'true'

const expectedInventoryCorrectionErrors = new Set([
  'STOCK_CORRECTION_USED',
  'STOCK_CORRECTION_PAID',
  'STOCK_CORRECTION_DISTRIBUTION',
  'STOCK_CORRECTION_UNTRACKED',
  'STOCK_CORRECTION_STALE',
  'INVENTORY_LEDGER_CONFLICT'
])

const expectedAccessoryBusinessErrors = new Set([
  'ACCESSORY_DELETE_HAS_HISTORY',
  'ACCESSORY_DELETE_HAS_ACTIVITY',
  'ACCESSORY_TEMPLATE_DELETE_BLOCKED',
  'ACCESSORY_DELETE_STALE',
  'ACCESSORY_DELETE_NOT_READY',
  'PROFILE_CORRECTION_STALE',
  'TEMPLATE_COLOR_IN_USE',
  'DUPLICATE_BRAND_VARIANT'
])

/** 可预期的业务拒绝由页面提示并允许修正，不应升级为技术故障日志或错误上报。 */
const isExpectedBusinessError = (error: AxiosError): boolean => {
  const status = error.response?.status
  const data = error.response?.data as Record<string, unknown> | undefined
  if (data?.success !== false || typeof data.code !== 'string') return false
  if (status === 400) return ['CHECKOUT_INVALID', 'CHECKOUT_RETURN_INVALID', 'POINTS_AVAILABLE_INSUFFICIENT'].includes(data.code)
  return status === 409 && (
    ['CHECKOUT_RETURN_QUOTE_CHANGED', 'CHECKOUT_RETURN_PAYMENT_REQUIRED',
      'SHOP_ORDER_ITEM_UNAVAILABLE', 'SHOP_ORDER_STATE_CONFLICT'].includes(data.code) ||
    expectedInventoryCorrectionErrors.has(data.code) ||
    expectedAccessoryBusinessErrors.has(data.code)
  )
}

// 请求配置接口
export interface RequestConfig extends AxiosRequestConfig {
  showLoading?: boolean
  /** 当前业务操作文案；未提供时由公共规则按请求资源和动作选择。 */
  loadingText?: string
  showError?: boolean
  /** 仅错误上报请求关闭，防止上报失败再次进入上报队列。 */
  reportError?: boolean
  showSuccess?: boolean
  successMessage?: string
  useCache?: boolean
  cacheTTL?: number
  cacheInvalidationScope?: CacheScope | CacheScope[] | false
  metadata?: {
    requestId: string
    startTime: number
    url?: string
    method?: string
    cacheGeneration?: number
  }
  transientRetryCount?: number
}

interface ReadConfig extends RequestConfig {
  readCacheKey?: string
  readGeneration?: number
}

interface PendingRead {
  promise: Promise<unknown>
  session: string | null
  controller: AbortController
  cacheKey?: string
  subscribers: number
}

type InternalRequestConfig = InternalAxiosRequestConfig & ReadConfig

// API响应接口 - 使用全局类型定义
// 第三方/旧接口响应结构在运行时动态变化；以 JSON.parse 的运行时结果作为单一动态边界。
type DynamicResponse = ReturnType<typeof JSON.parse>
type UnifiedApiResponse<T = DynamicResponse, TSummary = Record<string, unknown>> = ApiResponse<T, TSummary>

/**
 * Axios 响应拦截器会返回响应体本身，文件请求因此可能得到 Blob，也可能得到带 data 的原始响应。
 * 下载和媒体预览统一通过这里解包，避免把 undefined 传给 URL.createObjectURL。
 */
export { extractBlobResponse } from './download-response'

/**
 * 统一API管理器
 */
class UnifiedApiManager {
  private instance: AxiosInstance
  private cache = new Map<string, { data: unknown, timestamp: number, ttl: number }>()
  private cacheGeneration = 0
  private pendingReads = new Map<string, PendingRead>()
  private refreshPromise: Promise<boolean> | null = null
  private sessionRefreshes = new Set<Promise<unknown>>()
  private signingOut = false
  private csrfToken: string | null = null
  private csrfTokenExpiresAt = 0
  private csrfTokenPromise: Promise<string | null> | null = null
  private static readonly REDIRECT_COOLDOWN_TIME = 3000 // 3秒内不重复跳转

  constructor() {
    this.instance = this.createInstance()
    this.setupInterceptors()
  }

  /**
   * 创建统一的Axios实例
   */
  private createInstance(): AxiosInstance {
    return axios.create({
      baseURL: API_CONFIG.baseURL,
      timeout: API_CONFIG.timeout,
      headers: API_CONFIG.headers,
      withCredentials: true
    })
  }

  /**
   * 设置请求和响应拦截器
   */
  private setupInterceptors(): void {
    // 请求拦截器
    this.instance.interceptors.request.use(
      (config) => this.handleRequest(config),
      (error) => this.handleRequestError(error)
    )

    // 响应拦截器
    this.instance.interceptors.response.use(
      (response) => this.handleResponse(response),
      (error) => this.handleResponseError(error)
    )
  }

  /**
   * 处理请求
   */
  private async handleRequest(config: InternalRequestConfig): Promise<InternalRequestConfig> {
    const requestConfig = config

    // 统一 API 默认反馈请求加载状态：首次进入页面由 GlobalLoading 承担。
    // 手动刷新由 v-tf-loading/useRefreshData 抑制全局层；明确不需要反馈的请求仍可传 showLoading: false。
    if (requestConfig.showLoading === undefined) {
      requestConfig.showLoading = true
    }

    if (!requestConfig.timeout) {
      const method = String(config.method || 'get').toLowerCase()
      requestConfig.timeout = method === 'get' ? DEFAULT_READ_TIMEOUT : DEFAULT_WRITE_TIMEOUT
    }

    // 添加认证信息
    this.addAuthHeaders(config)
    // 认证业务响应每次执行当前授权；不能用本地快照覆盖服务端新脱敏结果。
    if (config.headers?.Authorization || config.headers?.authorization) requestConfig.useCache = false

    // 添加CSRF防护
    try {
      await this.addCSRFHeaders(config)
    } catch (caught) {
      // 预取 CSRF 失败仍属于原请求，保留其提示/上报策略，避免后台日志请求递归。
      if (axios.isAxiosError(caught)) caught.config = config
      throw caught
    }

    // 添加请求ID和时间戳
    config.metadata = {
      requestId: this.generateRequestId(),
      startTime: Date.now(),
      url: config.url,
      method: config.method?.toUpperCase(),
      cacheGeneration: requestConfig.readGeneration ?? this.cacheGeneration
    }

    // 显示加载状态
    if (requestConfig.showLoading) {
      const priority = ['get', 'head', 'options'].includes(config.method || 'get') ? -2 : -1
      useLoadingStore().startLoading(resolveRequestLoadingText(requestConfig), config.metadata.requestId, priority)
    }

    return config
  }

  /**
   * 处理请求错误
   */
  private handleRequestError(error: unknown): Promise<never> {
    logger.error('请求配置错误', error)
    return Promise.reject(error)
  }

  /**
   * 处理响应
   */
  private handleResponse(response: AxiosResponse): AxiosResponse {
    const requestConfig = response.config as ReadConfig
    const metadata = requestConfig.metadata || {
      requestId: 'unknown',
      startTime: Date.now(),
      url: requestConfig.url,
      method: requestConfig.method?.toUpperCase(),
      cacheGeneration: requestConfig.readGeneration ?? this.cacheGeneration
    }

    // 计算请求耗时
    const duration = Date.now() - metadata.startTime

    const method = requestConfig.method?.toLowerCase()

    // 写操作成功后统一失效读取缓存，确保页面紧接着重载时获得最新数据。
    if (this.isMutationMethod(method) && response.data?.success !== false) {
      const scope = requestConfig.cacheInvalidationScope === undefined
        ? this.getDefaultMutationCacheScope(requestConfig.url)
        : requestConfig.cacheInvalidationScope

      if (scope !== false) {
        this.invalidateReadCache(scope)
      }
    }

    // 写入前发出的慢请求不能回填，服务端的缓存指令优先于业务指定的有效期。
    const key = requestConfig.readCacheKey
    if (method === 'get' && key && metadata?.cacheGeneration === this.cacheGeneration) {
      const control = String(response.headers?.['cache-control'] ?? response.headers?.['Cache-Control'] ?? '')
      const maxAge = control.match(/(?:^|,)\s*max-age\s*=\s*"?(\d+)/i)
      const ttl = Math.min(requestConfig.cacheTTL ?? defaultReadTTL, maxAge ? Number(maxAge[1]) * 1000 : Infinity)
      if (requestConfig.useCache !== false && response.status === 200 && response.data?.success === true &&
          ttl > 0 && !/(?:^|,)\s*(?:private|no-store|no-cache)\b/i.test(control)) {
        if (this.cache.size >= 100) {
          const oldest = this.cache.keys().next().value
          if (oldest !== undefined) this.cache.delete(oldest)
        }
        this.cache.set(key, { data: copyReadResult(response.data), timestamp: Date.now(), ttl })
      } else {
        this.cache.delete(key)
      }
    }

    // 性能监控
    this.recordPerformance(metadata, duration, response.status)

    // 隐藏加载状态
    if (requestConfig.showLoading) {
      this.hideLoading(requestConfig)
    }

    // 显示成功消息
    if (requestConfig.showSuccess && response.data?.success) {
      const message = requestConfig.successMessage || response.data?.message || '操作成功'
      showElementSuccess(message)
    }

    return response.data as AxiosResponse
  }

  /**
   * 处理响应错误
   */
  private async handleResponseError(error: AxiosError): Promise<unknown> {
    const requestConfig = error.config as RequestConfig
    const metadata = requestConfig?.metadata

    // 隐藏加载状态
    if (requestConfig?.showLoading) {
      this.hideLoading(requestConfig)
    }

    // 对于被取消的请求，不记录错误日志
    if (error.message === 'canceled' || error.code === 'ERR_CANCELED') {
      throw error
    }

    const path = this.normalizeApiPath(requestConfig?.url || '')
    if (error.response?.status === 401 && (
      path === '/screen-lock/verify-inventory-query' || this.handleH5SessionExpired(path, requestConfig)
    )) {
      if (metadata) {
        this.recordPerformance(metadata, Date.now() - metadata.startTime, error.response?.status || 0)
      }
      throw error
    }

    const transientRecoveredResponse = await this.tryRecoverTransientReadError(error)
    if (transientRecoveredResponse !== null) {
      return transientRecoveredResponse
    }

    // 记录性能数据
    if (metadata) {
      const duration = Date.now() - metadata.startTime
      this.recordPerformance(metadata, duration, error.response?.status || 0)
    }

    const recoveredResponse = await this.tryRecoverAuthError(error)
    if (recoveredResponse) {
      return recoveredResponse
    }

    const csrfRecoveredResponse = await this.tryRecoverCSRFError(error)
    if (csrfRecoveredResponse) {
      return csrfRecoveredResponse
    }

    const expectedBusinessError = isExpectedBusinessError(error)
    if (enableApiLogs && metadata && requestConfig?.reportError !== false && !expectedBusinessError) {
      logger.error(`API错误 [${metadata.requestId}]`, {
        status: error.response?.status,
        message: error.message,
        data: error.response?.data,
        baseURL: error.config?.baseURL,
        url: error.config?.url
      })
    }
    if (requestConfig?.reportError !== false && !expectedBusinessError) this.logApiError(error, metadata)

    // 处理特定状态码错误
    const feedbackHandled = this.handleHttpError(error)

    // 显示错误消息
    if (requestConfig?.showError !== false && !feedbackHandled) {
      this.showErrorMessage(error)
    }

    return Promise.reject(error)
  }

  private handleH5SessionExpired(path: string, config?: RequestConfig): boolean {
    if (!path.startsWith('/public/auth/') || /\/(?:login|register|logout)\/?$/.test(path)) return false

    const authorization = AxiosHeaders.from(config?.headers as RawAxiosHeaders | AxiosHeaders | undefined).get('Authorization')
    const currentToken = storage.getH5AuthToken()
    // 并发的旧 401 不清理新会话，也不重复触发登录跳转。
    const matchesSession = currentToken
      ? authorization === `Bearer ${currentToken}`
      : !authorization && storage.has(H5_STORAGE_KEYS.AUTH_USER, 'session')
    if (matchesSession) {
      storage.clearH5Auth()
      window.dispatchEvent(new Event(H5_SESSION_EXPIRED_EVENT))
    }
    return true
  }

  /**
   * 开发代理或后端短暂重启时可能返回空 500，或暂时没有响应。
   * 仅重试幂等读取，避免任何写操作被重复提交。
   */
  private async tryRecoverTransientReadError(error: AxiosError): Promise<unknown | null> {
    const requestConfig = error.config as RequestConfig | undefined
    if (!requestConfig || String(requestConfig.method || 'get').toLowerCase() !== 'get') {
      return null
    }

    if (requestConfig.signal?.aborted) {
      return null
    }

    const status = error.response?.status
    const responseData = error.response?.data
    const hasEmptyResponse = responseData === null || responseData === undefined || (
      typeof responseData === 'string' && responseData.trim() === ''
    )
    const isEmptyProxyFailure = status === 500 && hasEmptyResponse
    const isGatewayFailure = status !== null && status !== undefined && [502, 503, 504].includes(status)
    const isNetworkFailure = !error.response && [
      'ERR_NETWORK',
      'ECONNABORTED',
      'ECONNREFUSED',
      'ETIMEDOUT'
    ].includes(String(error.code || ''))

    if (!isEmptyProxyFailure && !isGatewayFailure && !isNetworkFailure) {
      return null
    }

    const retryCount = requestConfig.transientRetryCount || 0
    if (retryCount >= TRANSIENT_READ_RETRY_LIMIT) {
      return null
    }

    requestConfig.transientRetryCount = retryCount + 1
    const delay = TRANSIENT_READ_RETRY_BASE_DELAY * (2 ** retryCount)
    await new Promise(resolve => setTimeout(resolve, delay))

    if (requestConfig.signal?.aborted) {
      return null
    }

    return this.instance.request(requestConfig)
  }

  private async tryRecoverAuthError(error: AxiosError): Promise<unknown | null> {
    const status = error.response?.status
    const responseData = error.response?.data as Record<string, unknown> | undefined
    const requestConfig = (error.config || {}) as RequestConfig & { _retry?: boolean }
    const requestUrl = requestConfig.url || ''
    const tokenError = responseData?.code
    const isRefreshRequest = requestUrl.includes('/auth/refresh')
    const isAuthRequest = requestUrl.includes('/auth/login') || requestUrl.includes('/auth/logout')

    if (status !== 401 || requestConfig._retry || isRefreshRequest || isAuthRequest ||
      this.normalizeApiPath(requestUrl).startsWith('/public/auth/')) {
      return null
    }

    // 仅对 access token 明确过期的情况执行静默刷新
    // TOKEN_REVOKED / TOKEN_INVALID 表示登录态已不可信，应直接走退出流程
    if (tokenError && tokenError !== 'TOKEN_EXPIRED') {
      return null
    }

    const refreshed = await this.refreshAccessToken()
    if (!refreshed) {
      return null
    }

    requestConfig._retry = true
    this.addAuthHeaders(requestConfig)
    return this.instance(requestConfig)
  }

  private async tryRecoverCSRFError(error: AxiosError): Promise<unknown | null> {
    const status = error.response?.status
    const responseData = error.response?.data as Record<string, unknown> | undefined
    const requestConfig = (error.config || {}) as RequestConfig & { _csrfRetry?: boolean }
    const tokenError = responseData?.code

    if (
      status !== 403 ||
      requestConfig._csrfRetry ||
      !csrfErrorCodes.has(String(tokenError)) ||
      !this.shouldAttachCSRF(requestConfig)
    ) {
      return null
    }

    const token = await this.getCSRFToken(true).catch(() => null)
    if (!token) {
      return null
    }

    requestConfig._csrfRetry = true
    requestConfig.headers = {
      ...(requestConfig.headers || {}),
      'X-CSRF-Token': token
    }

    return this.instance(requestConfig)
  }

  private async refreshAccessToken(): Promise<boolean> {
    if (this.signingOut) return false
    if (this.refreshPromise) {
      return this.refreshPromise
    }

    this.refreshPromise = this.performTokenRefresh()
      .finally(() => {
        this.refreshPromise = null
      })

    return this.refreshPromise
  }

  private async performTokenRefresh(): Promise<boolean> {
    const authData = this.readPersistedAuthData()

    try {
      const refreshClient = axios.create({
        baseURL: API_CONFIG.baseURL,
        timeout: API_CONFIG.timeout,
        headers: API_CONFIG.headers,
        withCredentials: true
      })

      const response = await refreshClient.post('/auth/refresh', undefined)

      const payload = response?.data?.data && typeof response.data.data === 'object'
        ? response.data.data
        : response?.data

      const nextToken = payload?.token || payload?.accessToken || ''

      if (!response?.data?.success || !nextToken) {
        return false
      }

      const nextAuthData = {
        ...(authData || {}),
        ...payload,
        token: nextToken,
        accessToken: nextToken,
        user: payload?.user || authData?.user || null,
        roles: payload?.user?.roles || authData?.roles || [],
        permissions: payload?.accessProfile || payload?.permissions || authData?.permissions || [],
        lastActivity: authData?.lastActivity || Date.now()
      }

      storage.setAuth(nextAuthData)
      storage.setToken(nextToken)
      setBackendDisconnectedState(false)
      return true
    } catch (refreshError) {
      logger.warn('刷新 access token 失败', refreshError)
      return false
    }
  }

  private readPersistedAuthData(): Record<string, unknown> | null {
    try {
      const raw = storage.getAuth()
      if (!raw) {
        return null
      }
      return raw as Record<string, unknown>
    } catch (error) {
      logger.warn('读取本地认证数据失败', error)
      return null
    }
  }

  /**
   * 记录API错误到日志系统
   */
  private logApiError(error: AxiosError, metadata?: RequestConfig['metadata']): void {
    const status = error.response?.status
    const url = error.config?.url || ''
    const method = error.config?.method?.toUpperCase() || 'GET'

    // 确定错误级别
    let level = ErrorLevel.MEDIUM
    if (typeof status === 'number' && status >= 500) {
      level = ErrorLevel.HIGH
    } else if (!error.response) {
      // 单次断网或超时不等同于系统严重故障，保留批量诊断上报。
      level = ErrorLevel.HIGH
    }

    // 确定错误类型
    let type = ErrorType.NETWORK
    if (!error.response) {
      type = ErrorType.NETWORK
    } else if (status === 401 || status === 403) {
      type = ErrorType.PERMISSION
    } else if (status === 400 || status === 422) {
      type = ErrorType.VALIDATION
    } else if (typeof status === 'number' && status >= 500) {
      type = ErrorType.JAVASCRIPT
    }

    // 从URL中提取模块名
    const moduleMatch = url.match(/\/?([a-z]+)/i)
    const module = moduleMatch ? moduleMatch[1].toLowerCase() : 'unknown'

    globalErrorLogger.logError({
      level,
      type,
      message: this.getApiErrorMessage(error),
      stack: error.stack,
      context: {
        requestId: metadata?.requestId,
        url: error.config?.url,
        method,
        status,
        responseData: error.response?.data,
        requestConfig: metadata,
        duration: metadata ? Date.now() - metadata.startTime : undefined
      },
      component: `API:${module}`,
      action: `${method} ${url}`,
      tags: ['api', module.toLowerCase(), method.toLowerCase()]
    })
  }

  /**
   * 获取友好的API错误消息
   */
  private getApiErrorMessage(error: AxiosError): string {
    const status = error.response?.status
    const responseData = error.response?.data as Record<string, unknown> | undefined

    // 优先使用服务器返回的错误消息
    if (responseData?.message) {
      return String(responseData.message)
    }

    // 根据状态码返回默认消息
    if (status) {
      switch (status) {
      case 400:
        return '请求参数错误'
      case 401:
        return '未授权访问'
      case 403:
        return '权限不足'
      case 404:
        return '资源不存在'
      case 408:
        return '请求超时'
      case 409:
        return '请求冲突'
      case 422:
        return '数据验证失败'
      case 429:
        return '请求过于频繁'
      case 500:
        return '服务器内部错误'
      case 502:
        return '网关错误'
      case 503:
        return '服务不可用'
      case 504:
        return '网关超时'
      default:
        return `请求失败 (${status})`
      }
    }

    // 网络错误
    if (!error.response) {
      if (error.code === 'ERR_NETWORK') {
        return '网络连接失败'
      } else if (error.code === 'TIMEOUT') {
        return '请求超时'
      } else if (error.code === 'ECONNABORTED') {
        return '请求被中断'
      }
      return '网络错误'
    }

    // 默认错误消息
    return error.message || '未知错误'
  }

  /**
   * 添加认证头信息
   */
  private addAuthHeaders(config: RequestConfig): void {
    const headers = AxiosHeaders.from(config.headers as RawAxiosHeaders | AxiosHeaders | undefined)
    config.headers = headers
    const urlPath = this.normalizeApiPath(config.url || '')
    const isH5AuthApi = urlPath.startsWith('/public/auth/')
    const isH5AuthAnonymousApi = isH5AuthApi && (
      urlPath.endsWith('/login') ||
      urlPath.endsWith('/register')
    )
    const isPublicAPI = urlPath.startsWith('/public/') ||
                        urlPath.startsWith('/screen-lock/verify-inventory-query')

    let token = ''

    if (isH5AuthApi) {
      token = isH5AuthAnonymousApi ? '' : (storage.getH5AuthToken() || '')
    } else if (!isPublicAPI) {
      token = this.getValidToken() || ''
    }

    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    } else {
      headers.delete('Authorization')
    }

    // 添加设备信息
    headers.set('X-Device-Info', JSON.stringify({
      userAgent: navigator.userAgent,
      platform: navigator.platform,
      language: navigator.language,
      screenResolution: `${screen.width}x${screen.height}`,
      timestamp: Date.now()
    }))

    // 添加权限映射转换头信息
    // 将前端的详细权限代码转换为后端期望的简单格式
    const method = config.method?.toUpperCase() || 'GET'

    // 根据URL路径和HTTP方法确定需要的权限
    const requiredPermission = this.convertPermissionForAPI(urlPath, method)
    if (requiredPermission) {
      headers.set('X-Required-Permission', requiredPermission)
    }
  }

  /**
   * 将前端权限代码转换为后端API期望的格式
   * 先转换为前端模块权限格式，再转换为后端简单格式
   */
  private convertPermissionForAPI(urlPath: string, method: string): string | null {
    // 从URL中提取模块名 - 支持带ID的路径如 customers/123 或 /api/customers/123
    let normalizedPath = urlPath.replace(/^\/+/, '') // 移除开头的斜杠

    // 移除查询参数
    const queryIndex = normalizedPath.indexOf('?')
    if (queryIndex !== -1) {
      normalizedPath = normalizedPath.substring(0, queryIndex)
    }

    // 移除 /api 前缀（如果存在）
    if (normalizedPath.startsWith('api/')) {
      normalizedPath = normalizedPath.substring(4) // 移除 'api/' 前缀
    }

    const pathParts = normalizedPath.split('/')
    const module = pathParts[0]?.toLowerCase()

    if (!module) {
      return null
    }

    // 豁免认证相关API和设置API的权限检查
    // Git管理使用独立的 git-management:* 权限映射
    // employees 路径下的工资相关接口使用 salary:view 权限
    // options 提供基础数据选项（颜色、内存、品牌等），不需要特殊权限
    // stores 提供门店基础数据，不需要特殊权限
    // operators 提供操作员基础数据，不需要特殊权限
    // subsidy 国补管理模块，使用独立权限系统
    // csrf CSRF令牌获取，无需权限检查
    // upload 文件上传，使用统一的上传权限
    // brands, models, colors 提供基础数据，不需要特殊权限
    // database-sync 数据库同步，属于数据优化模块，豁免权限检查
    // system 系统设置（站点信息、品牌设置等），登录前需要访问（如Logo）
    const authExemptPaths = ['auth', 'login', 'logout', 'register', 'refresh', 'permissions', 'permission-logs', 'settings', 'public', 'screen-lock', 'git', 'attendance', 'employees', 'salary', 'salary-records', 'salary-templates', 'options', 'stores', 'operators', 'subsidy', 'csrf', 'upload', 'brands', 'models', 'colors', 'database-sync', 'data-sync', 'system']
    if (authExemptPaths.includes(module)) {
      return null
    }

    let action = ''

    // 特殊路径处理
    const isCleanupPath = normalizedPath.includes('/cleanup')
    const isSyncPath = normalizedPath.includes('/sync') // 同步操作使用 edit 权限

    // 根据HTTP方法确定操作类型
    switch (method) {
    case 'GET':
      action = 'view'
      break
    case 'POST':
      // cleanup 或 sync 操作使用 edit 权限
      if (isCleanupPath || isSyncPath) {
        action = 'edit'
      } else {
        action = 'create'
      }
      break
    case 'PUT':
    case 'PATCH':
      action = 'edit'
      break
    case 'DELETE':
      action = 'delete'
      break
    default:
      return null
    }

    // 特殊处理：data-import 模块使用 upload/execute 而不是 create
    if (module === 'data-import') {
      // 检查具体路径
      if (normalizedPath.includes('/upload')) {
        action = 'upload'
      } else if (normalizedPath.includes('/import')) {
        action = 'execute'
      } else if (normalizedPath.includes('/analyze')) {
        action = 'upload' // analyze 也使用 upload 权限
      }
    }

    // 权限转换
    const frontendPermission = PermissionMapper.toModulePermission(action, module)
    const backendPermission = PermissionMapper.toBackendPermission(frontendPermission)

    return backendPermission
  }

  /**
   * 处理权限错误
   */
  private handlePermissionError(error: AxiosError): boolean {
    const urlPath = error.config?.url || ''
    const method = error.config?.method?.toUpperCase() || 'GET'

    // 只在用户主动操作时显示提示（避免页面初始化时的批量错误）
    const isUserAction = method !== 'GET' || urlPath.includes('/export') || urlPath.includes('/delete')

    if (isUserAction) {
      // 按需加载 Element Plus 消息组件，避免 API 入口提前拉起整包
      const action = this.inferActionFromRequest(method, urlPath)
      const actionName = this.getActionDisplayName(action)
      const message = action === 'view'
        ? '您没有访问此页面的权限'
        : `您没有${actionName}权限`
      showElementWarning({
        message,
        duration: 3000,
        showClose: true
      })
      return true
    }
    return false
  }

  private inferActionFromRequest(method: string, urlPath: string): string {
    const normalizedPath = urlPath.toLowerCase()

    if (normalizedPath.includes('/export')) return 'export'
    if (normalizedPath.includes('/import')) return 'import'
    if (normalizedPath.includes('/approve')) return 'approve'
    if (normalizedPath.includes('/reject')) return 'reject'
    if (normalizedPath.includes('/delete') || normalizedPath.includes('/remove')) return 'delete'

    switch (method) {
    case 'GET':
      return 'view'
    case 'POST':
      return 'create'
    case 'PUT':
    case 'PATCH':
      return 'edit'
    case 'DELETE':
      return 'delete'
    default:
      return '操作'
    }
  }

  /**
   * 获取权限的友好显示名称
   */
  private getPermissionDisplayName(permissionCode: string): string {
    if (permissionCode.includes(':')) {
      // 使用PermissionMapper获取权限显示名称
      return PermissionMapper.getPermissionDisplayName(permissionCode)
    }
    return permissionCode
  }

  /**
   * 获取操作的友好显示名称
   */
  private getActionDisplayName(action: string): string {
    return getPermissionActionMeta(action).name
  }

  /**
   * 获取模块的友好显示名称
   */
  private getModuleDisplayName(urlPath: string): string {
    const moduleMatch = urlPath.match(/^\/?([a-z]+)/i)
    if (!moduleMatch) return '该模块'

    const module = moduleMatch[1].toLowerCase()
    return PermissionMapper.getModuleDisplayName(module)
  }

  /**
   * 添加CSRF防护头
   */
  private async addCSRFHeaders(config: RequestConfig): Promise<void> {
    if (!this.shouldAttachCSRF(config)) {
      return
    }

    const token = await this.getCSRFToken()
    const headers = AxiosHeaders.from(config.headers as RawAxiosHeaders | AxiosHeaders | undefined)
    config.headers = headers
    if (token) {
      headers.set('X-CSRF-Token', token)
      return
    }

    // 兼容旧页面里可能存在的 meta token
    const csrfMeta = (document as Document & { querySelector: (selectors: string) => Element | null })
      .querySelector('meta[name="csrf-token"]') as HTMLMetaElement | null
    const csrfToken = csrfMeta?.content
    if (csrfToken) {
      headers.set('X-CSRF-Token', csrfToken)
    }
  }

  private shouldAttachCSRF(config: RequestConfig): boolean {
    const method = String(config.method || 'get').toUpperCase()
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      return false
    }

    const url = String(config.url || '')
    const normalizedPath = this.normalizeApiPath(url)

    if (!normalizedPath) {
      return false
    }

    const exactExemptPaths = new Set([
      '/csrf/token',
      '/csrf/verify',
      '/auth/login',
      '/auth/refresh',
      '/auth/init-admin',
      '/screen-lock/verify-inventory-query'
    ])

    if (exactExemptPaths.has(normalizedPath)) {
      return false
    }

    const exemptPatterns = [
      /^\/public\/cart(?:\/|$)/,
      /^\/public\/orders\/create$/,
      /^\/public\/orders\/[^/]+\/confirm-payment$/,
      /^\/public\/orders\/[^/]+\/cancel$/,
      /^\/public\/auth\/(?:register|login|profile|logout)$/
    ]

    return !exemptPatterns.some(pattern => pattern.test(normalizedPath))
  }

  private normalizeApiPath(url: string): string {
    if (!url) {
      return ''
    }

    try {
      const parsed = new URL(url, window.location.origin)
      const basePath = String(API_CONFIG.baseURL || '/api').replace(/^https?:\/\/[^/]+/i, '').replace(/\/+$/, '')
      const path = parsed.pathname.startsWith(basePath)
        ? parsed.pathname.slice(basePath.length) || '/'
        : parsed.pathname
      return path.startsWith('/') ? path : `/${path}`
    } catch {
      const [pathOnly] = url.split('?')
      const normalized = pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`
      return normalized.startsWith('/api/') ? normalized.slice('/api'.length) : normalized
    }
  }

  private readCachedCSRFToken(): string | null {
    if (this.csrfToken && this.csrfTokenExpiresAt > Date.now() + 60_000) {
      return this.csrfToken
    }

    const cached = storage.get<{ token: string; expiresAt: number }>(SECURITY_STORAGE_KEYS.CSRF_TOKEN, 'session')
    if (cached?.token && cached.expiresAt > Date.now() + 60_000) {
      this.csrfToken = cached.token
      this.csrfTokenExpiresAt = cached.expiresAt
      return cached.token
    }

    return null
  }

  private async getCSRFToken(forceRefresh = false): Promise<string | null> {
    if (!forceRefresh) {
      const cached = this.readCachedCSRFToken()
      if (cached) {
        return cached
      }
    }

    if (this.csrfTokenPromise) {
      return this.csrfTokenPromise
    }

    this.csrfTokenPromise = this.fetchCSRFToken()
      .finally(() => {
        this.csrfTokenPromise = null
      })

    return this.csrfTokenPromise
  }

  private async fetchCSRFToken(): Promise<string | null> {
    const csrfClient = axios.create({
      baseURL: API_CONFIG.baseURL,
      timeout: DEFAULT_READ_TIMEOUT,
      headers: API_CONFIG.headers,
      withCredentials: true
    })

    const token = this.getValidToken()
    const headers: Record<string, string> = {}
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }

    const response = await csrfClient.get('/csrf/token', { headers })
    const payload = response?.data?.data || response?.data
    const nextToken = payload?.csrfToken || response.headers?.['x-csrf-token']
    if (!nextToken) {
      return null
    }

    const expiresInSeconds = Number(payload?.expiresIn || 3600)
    const expiresAt = Date.now() + Math.max(60, expiresInSeconds) * 1000
    this.csrfToken = nextToken
    this.csrfTokenExpiresAt = expiresAt
    storage.set(SECURITY_STORAGE_KEYS.CSRF_TOKEN, { token: nextToken, expiresAt }, 'session')

    return nextToken
  }

  /**
   * 检查是否可以执行跳转（防止短时间内重复跳转）
   */
  private canRedirect(): boolean {
    const now = Date.now()
    const lastRedirect = storage.get<string>(ROUTER_STORAGE_KEYS.REDIRECT_COOLDOWN, 'session')

    if (lastRedirect) {
      const lastRedirectTime = parseInt(lastRedirect, 10)
      if (now - lastRedirectTime < UnifiedApiManager.REDIRECT_COOLDOWN_TIME) {
        return false // 还在冷却期内，不能跳转
      }
    }

    return true // 可以跳转
  }

  /**
   * 标记已执行跳转
   */
  private markRedirected(): void {
    storage.set(ROUTER_STORAGE_KEYS.REDIRECT_COOLDOWN, Date.now().toString(), 'session')
  }

  /**
   * 处理HTTP状态码错误
   */
  private handleHttpError(error: AxiosError): boolean {
    const status = error.response?.status
    const showFeedback = (error.config as RequestConfig | undefined)?.showError !== false

    const pathname = window.location.pathname
    const isPublicRoute = isPublicSitePath(pathname)

    // 网络错误或后端无法连接：保留本地登录态，只标记后端不可用
    if (!error.response || error.code === 'ERR_NETWORK' || error.code === 'ECONNREFUSED') {
      if (!isPublicRoute) {
        setBackendDisconnectedState(true)
      }
      return false
    }

    // 静默请求仍执行认证清理；普通状态码不得绕过 showError 再弹提示。
    if (status !== 401 && !showFeedback) return false

    switch (status) {
    case 401:
      const errorCode = (error.response?.data as Record<string, unknown> | undefined)?.code

      // TOKEN_EXPIRED 已经在 tryRecoverAuthError 中处理，这里跳过
      if (errorCode === 'TOKEN_EXPIRED') {
        return true
      }

      // 确定友好的错误提示
      let logoutReason = '认证已失效'
      let notificationTitle = '登录已过期'
      let notificationMessage = '您的登录已过期，请重新登录'

      if (errorCode === 'TOKEN_REVOKED') {
        logoutReason = '登录已失效，请重新登录'
        notificationTitle = '登录已失效'
        notificationMessage = '您的账号在其他地方登录，当前登录已失效'
      } else if (errorCode === 'TOKEN_INVALID') {
        logoutReason = '登录信息无效，请重新登录'
        notificationTitle = '登录信息无效'
        notificationMessage = '登录信息验证失败，请重新登录'
      } else if (errorCode === 'TOKEN_MISSING') {
        logoutReason = '未登录'
        notificationTitle = '需要登录'
        notificationMessage = '请先登录后再继续操作'
      } else if (!errorCode) {
        logoutReason = '登录状态校验失败，请重新登录'
        notificationTitle = '登录状态异常'
        notificationMessage = '登录状态验证失败，请重新登录'
      }

      // 公开页面、H5页面和登录页不跳转
      if (!isPublicRoute && this.canRedirect()) {
        this.markRedirected()

        // 显示友好的通知
        if (showFeedback) showElementNotification({
          title: notificationTitle,
          message: notificationMessage,
          type: 'warning',
          duration: 4000,
          position: 'top-right'
        })

        setBackendDisconnectedState(false)
        clearPersistedAuthData()
        window.dispatchEvent(new CustomEvent('tf2025:auth:logout', {
          detail: { reason: logoutReason }
        }))

        // 延迟跳转，让用户看到提示
        setTimeout(() => {
          window.location.href = '/login'
        }, 1000)
      }
      return true
    case 403: {
      const code = (error.response.data as Record<string, unknown> | undefined)?.code
      if (csrfErrorCodes.has(String(code))) {
        showElementError('安全校验失败，请刷新页面后重试')
        return true
      }
      // 只有业务权限拒绝才根据请求推断动作，登录等请求沿用业务提示。
      const path = this.normalizeApiPath(error.config?.url || '')
      if (code !== 'INSUFFICIENT_PERMISSIONS' || /^\/(?:public\/)?auth\//.test(path)) return false
      return this.handlePermissionError(error)
    }
    case 404:
      if (pathname !== '/login' && pathname !== '/m/login') {
        showElementError('请求的资源不存在')
        return true
      }
      return false
    case 422:
      // 表单验证错误，不显示通用错误消息
      return false
    case 429:
      showElementError('请求过于频繁，请稍后再试')
      return true
    case 500:
      showElementError('服务器内部错误，请稍后再试')
      return true
    case 502:
      showElementError('服务器网关错误，请稍后再试')
      return true
    case 503:
      showElementError('服务暂时不可用，请稍后再试')
      return true
    default:
      if (status && status >= 500) {
        showElementError('服务器错误，请稍后再试')
        return true
      }
      return false
    }
  }

  /**
   * 显示错误消息
   */
  private showErrorMessage(error: AxiosError): void {
    let message = '请求失败'

    // 从响应中获取错误消息
    if (error.response?.data) {
      const data = error.response.data as Record<string, unknown>
      message = String(data.message || data.error || message)

      // 特殊处理认证恢复相关错误，不显示重复弹窗
      if (data.code === 'TOKEN_EXPIRED' || data.code === 'TOKEN_REVOKED') {
        return
      }
    } else if (error.message) {
      message = error.message
    }

    // 特殊处理网络错误
    if (!error.response) {
      if (error.code === 'ERR_NETWORK') {
        message = '网络连接失败，请检查网络设置或联系管理员'
      } else if (error.code === 'TIMEOUT') {
        message = '请求超时，请稍后再试'
      }
    }

    showElementError(message)
  }

  /**
   * 隐藏加载状态
   */
  private hideLoading(config: RequestConfig): void {
    if (config.metadata?.requestId) useLoadingStore().stopLoading(config.metadata.requestId)
  }

  /**
   * 生成请求ID
   */
  private generateRequestId(): string {
    return `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  }

  // 批发报价、销售报价每次独立实时读取。鉴权、下载及自定义 Axios 行为也不参与合并。
  private canShareRead(url: string, path: string, config: RequestConfig): boolean {
    if (!/^\/(?!\/)/.test(url) || /^(?:\/public)?\/(?:price|price-list|auth|screen-lock|permissions)(?:\/|$)/.test(path)) return false
    return Object.keys(config).every(key => [
      'params', 'signal', 'showLoading', 'loadingText', 'showError', 'reportError', 'useCache', 'cacheTTL', 'timeout'
    ].includes(key))
  }

  /** 合并网络请求，保留每个调用方自己的取消语义。最后一位取消时才中止 Axios。 */
  private subscribeRead<T>(read: PendingRead, signal?: RequestConfig['signal']): Promise<T> {
    read.subscribers++
    return new Promise<T>((resolve, reject) => {
      const cancel = () => {
        if (--read.subscribers === 0) read.controller.abort()
        reject(new axios.CanceledError('canceled'))
      }
      signal?.addEventListener?.('abort', cancel, { once: true })
      read.promise.then(data => {
        signal?.removeEventListener?.('abort', cancel)
        if (!signal?.aborted) resolve((read.subscribers > 1 ? copyReadResult(data) : data) as T)
      }, error => {
        signal?.removeEventListener?.('abort', cancel)
        reject(error)
      })
    })
  }

  private isMutationMethod(method?: string): boolean {
    return method === 'post' || method === 'put' || method === 'patch' || method === 'delete'
  }

  private invalidateReadCache(scope?: CacheScope | CacheScope[]): void {
    this.cacheGeneration += 1
    this.pendingReads.clear()

    if (!scope) {
      this.cache.clear()
      clearPageCache()
      return
    }

    const scopes = Array.isArray(scope) ? scope : [scope]
    const matches = (key: string): boolean => {
      return scopes.some(item => {
        if (item instanceof RegExp) {
          item.lastIndex = 0
          return item.test(key)
        }
        return key.includes(item)
      })
    }

    for (const key of this.cache.keys()) {
      if (matches(key)) {
        this.cache.delete(key)
      }
    }

    clearPageCache(scope)
  }

  private getDefaultMutationCacheScope(url?: string): CacheScope[] | undefined {
    const path = this.normalizeUrlPath(url)
    const [moduleName] = path.split('/').filter(Boolean)
    if (!moduleName) return undefined
    if (path.startsWith('/public/cart/')) return ['/public/cart']
    if (path === '/query/film-services/checkout') {
      return ['/sales', '/accessories', '/customers', '/dashboard', '/analytics', '/salary', '/query']
    }

    const scopeDependencies: Record<string, string[]> = {
      attendance: ['/attendance', '/dashboard', '/analytics'],
      brands: ['/brands', '/accessories/options', '/options/phone-options', '/query/options', '/preorders/options', '/repairs/options', '/public/price/brands'],
      customers: ['/customers', '/dashboard', '/analytics'],
      'data-check': ['/data-check', '/phones', '/dashboard', '/analytics', '/query'],
      employees: ['/employees', '/users', '/dashboard', '/analytics'],
      inventory: ['/inventory', '/phones', '/dashboard', '/analytics', '/query'],
      menus: ['/menus'],
      payments: ['/payments', '/dashboard', '/analytics'],
      phones: ['/phones', '/inventory', '/dashboard', '/analytics', '/query', '/shop'],
      'price-list': ['/price-list', '/phones', '/inventory', '/sales', '/query'],
      preorders: ['/preorders', '/phones', '/dashboard', '/analytics'],
      repairs: ['/repairs', '/dashboard', '/analytics'],
      sales: ['/sales', '/phones', '/inventory', '/accessories', '/customers', '/dashboard', '/analytics', '/salary', '/query'],
      'salary-records': ['/salary-records', '/employees', '/dashboard', '/analytics'],
      'system-settings': ['/system-settings', '/shop', '/dashboard'],
      users: ['/users', '/employees', '/permissions'],
      shop: ['/shop', '/home']
    }

    const scopes = scopeDependencies[moduleName] || [`/${moduleName}`]
    if (['phones', 'inventory', 'sales', 'shop', 'brands', 'models', 'colors', 'memories'].includes(moduleName)) {
      scopes.push('/public/brands', '/public/models', '/public/colors', '/public/memories', '/public/home/sections', '/public/products', '/public/templates')
    }
    return scopes
  }

  private normalizeUrlPath(url?: string): string {
    if (!url) return ''

    try {
      return new URL(url, window.location.origin).pathname.replace(/^\/api(?=\/)/, '')
    } catch (error) {
      const pathOnly = url.split('?')[0] || ''
      return pathOnly.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/api(?=\/)/, '')
    }
  }

  /**
   * 获取有效的JWT Token（浏览器兼容版本）
   */
  private getValidToken(): string | null {
    const invalidTokenMarkers = new Set(['', 'null', 'undefined'])
    const decodeBase64Url = (value: string): string => {
      const normalized = value.replace(/-/g, '+').replace(/_/g, '/')
      const padding = normalized.length % 4
      const padded = padding === 0 ? normalized : normalized + '='.repeat(4 - padding)
      return atob(padded)
    }

    let token = null
    let tokenSource = ''

    // 尝试从多个来源获取 token，优先使用当前认证存储。
    // access_token 仅作为旧版本数据的兼容回退，不能覆盖新登录令牌。
    // 1. sessionStorage tf2025_token
    token = storage.getToken()
    if (token) {
      tokenSource = 'sessionStorage (tf2025_token)'
    }

    // 2. sessionStorage access_token (兼容旧版本)
    if (!token) {
      token = storage.get<string>('access_token', 'session')
      if (token) {
        tokenSource = 'sessionStorage (access_token)'
      }
    }

    // 3. localStorage (持久化存储)
    if (!token) {
      try {
        const authData = storage.getAuth()
        if (authData) {
          const persisted = authData as Record<string, unknown>
          token = String(persisted.token || persisted.accessToken || '') || null
          if (token) {
            tokenSource = 'localStorage (tf2025_auth)'
          }
        }
      } catch (error) {
        logger.warn('解析localStorage认证数据失败', error)
        // 不清除数据，让其他来源有机会提供token
      }
    }

    // 调试信息：显示token来源（用于跨浏览器问题排查）
    // 已移除调试日志

    // 验证token格式
    if (!token) {
      return null
    }

    if (invalidTokenMarkers.has(String(token).trim().toLowerCase())) {
      this.clearAuthData()
      return null
    }

    // 验证JWT格式 (应该包含3个部分，用.分隔)
    const parts = token.split('.')
    if (parts.length !== 3) {
      logger.warn(`Token格式无效（包含${parts.length}个部分，应该为3个），来源: ${tokenSource}`)
      this.clearAuthData()
      return null
    }

    // 验证JWT格式的有效性（只验证header和payload部分）
    // 使用try-catch包裹，防止某些浏览器不支持atob
    try {
      // JWT的header和payload应该是base64编码的
      const [header, payload] = parts

      // 检查浏览器是否支持atob
      if (typeof atob === 'function') {
        // JWT 使用 base64url 编码，不能直接把原始片段传给 atob
        decodeBase64Url(header)
        decodeBase64Url(payload)
      } else {
        // 降级处理：只检查不为空
        if (!header || !payload) {
          throw new Error('JWT header或payload为空')
        }
      }

      // signature部分不需要base64验证，它是加密签名
    } catch (error) {
      logger.warn(`JWT格式验证失败，清除认证数据 (来源: ${tokenSource})`, error instanceof Error ? error.message : error)
      this.clearAuthData()
      return null
    }

    return token
  }

  /**
   * 清除认证数据
   */
  private clearAuthData(): void {
    storage.remove('access_token', 'session')
    storage.remove(AUTH_STORAGE_KEYS.TOKEN, 'session')
    storage.remove(AUTH_STORAGE_KEYS.AUTH, 'session')
    storage.remove(AUTH_STORAGE_KEYS.AUTH, 'local')
    storage.remove(SECURITY_STORAGE_KEYS.CSRF_TOKEN, 'session')
    storage.remove(SECURITY_STORAGE_KEYS.CSRF_TOKEN, 'local')
    storage.remove(CACHE_STORAGE_KEYS.PERMISSIONS_CACHE, 'local')
    this.csrfToken = null
    this.csrfTokenExpiresAt = 0
  }

  /**
   * 记录性能数据
   */
  private recordPerformance(metadata: NonNullable<RequestConfig['metadata']>, duration: number, _status: number): void {
    if (!String(metadata.url || '').includes('/performance/report')) window.__TF2025__?.performance?.recordApiLatency(duration)
  }

  /**
   * GET请求
   */
  get<T = DynamicResponse, TSummary = Record<string, unknown>>(url: string, config?: RequestConfig): Promise<UnifiedApiResponse<T, TSummary>> {
    type Result = UnifiedApiResponse<T, TSummary>
    const options = config ?? {}
    const path = this.normalizeApiPath(url)
    if (!this.canShareRead(url, path, options)) return this.instance.get(url, config)
    if (options.signal?.aborted) return Promise.reject(new axios.CanceledError('canceled'))

    // 使用 Axios 实际序列化的地址，保留分页、重复参数和数组的顺序。
    const uri = this.instance.getUri({ url, params: options.params })
    const session = path.startsWith('/public/') ? null : this.getValidToken()
    const explicitTTL = options.cacheTTL !== undefined && Number.isFinite(options.cacheTTL)
    const canCache = !session && (publicReadPaths.has(path) || explicitTTL) &&
      !/^\/(?:public\/)?(?:cart|orders|users|backup|system|payments|salary)(?:\/|$)/.test(path)
    const ttl = options.cacheTTL ?? defaultReadTTL
    const bypass = options.useCache === false || ttl <= 0
    if (canCache && !bypass) {
      const cached = this.cache.get(uri)
      if (cached && Date.now() - cached.timestamp < Math.min(ttl, cached.ttl)) {
        return Promise.resolve(copyReadResult(cached.data) as Result)
      }
      this.cache.delete(uri)
    }

    const key = JSON.stringify([uri, bypass, ttl, options.timeout, options.showLoading ?? true,
      options.loadingText, options.showError ?? true, options.reportError ?? true])
    const pending = this.pendingReads.get(key)
    if (pending && pending.session === session && !pending.controller.signal.aborted) {
      return this.subscribeRead<Result>(pending, options.signal)
    }

    // 实时重读也要使此前显式指定 TTL 的慢请求失效，防止晚到的旧响应重新进入缓存。
    if (bypass && (this.cache.has(uri) || [...this.pendingReads.values()].some(read => read.cacheKey === uri))) {
      this.invalidateReadCache(uri)
    }
    const controller = new AbortController()
    const requestConfig: ReadConfig = {
      ...options,
      signal: controller.signal,
      readGeneration: this.cacheGeneration,
      readCacheKey: canCache && !bypass ? uri : undefined
    }
    const promise = this.instance.get<unknown, Result>(url, requestConfig).finally(() => {
      if (this.pendingReads.get(key)?.promise === promise) this.pendingReads.delete(key)
    })
    const read = { promise, session, controller, cacheKey: requestConfig.readCacheKey, subscribers: 0 }
    this.pendingReads.set(key, read)
    return this.subscribeRead<Result>(read, options.signal)
  }

  /**
   * POST请求
   */
  post<T = DynamicResponse, TSummary = Record<string, unknown>>(url: string, data?: unknown, config?: RequestConfig): Promise<UnifiedApiResponse<T, TSummary>> {
    if (url === '/auth/logout') {
      this.signingOut = true
      // 先等待已发出的刷新响应（包括 HttpOnly Cookie 轮换），再注销最新会话。
      return Promise.allSettled([...this.sessionRefreshes, ...(this.refreshPromise ? [this.refreshPromise] : [])])
        .then(() => this.instance.post<unknown, UnifiedApiResponse<T, TSummary>>(url, data, config))
        .finally(() => { this.signingOut = false })
    }
    if (url === '/auth/refresh') {
      if (this.signingOut) return Promise.reject(new Error('正在退出登录'))
      const request = this.instance.post<unknown, UnifiedApiResponse<T, TSummary>>(url, data, config)
      this.sessionRefreshes.add(request)
      return request.finally(() => { this.sessionRefreshes.delete(request) })
    }
    return this.instance.post(url, data, config)
  }

  /**
   * PUT请求
   */
  put<T = DynamicResponse, TSummary = Record<string, unknown>>(url: string, data?: unknown, config?: RequestConfig): Promise<UnifiedApiResponse<T, TSummary>> {
    return this.instance.put(url, data, config)
  }

  /**
   * DELETE请求
   */
  delete<T = DynamicResponse, TSummary = Record<string, unknown>>(url: string, config?: RequestConfig): Promise<UnifiedApiResponse<T, TSummary>> {
    return this.instance.delete(url, config)
  }

  /**
   * PATCH请求
   */
  patch<T = DynamicResponse, TSummary = Record<string, unknown>>(url: string, data?: unknown, config?: RequestConfig): Promise<UnifiedApiResponse<T, TSummary>> {
    return this.instance.patch(url, data, config)
  }

  /**
   * 上传文件
   */
  upload<T = DynamicResponse, TSummary = Record<string, unknown>>(url: string, formData: FormData, config?: RequestConfig): Promise<UnifiedApiResponse<T, TSummary>> {
    return this.instance.post(url, formData, {
      ...config,
      headers: {
        'Content-Type': 'multipart/form-data',
        ...config?.headers
      }
    })
  }

  /**
   * 下载文件
   */
  download(url: string, filename?: string, config?: RequestConfig): Promise<void> {
    return this.instance.get<Blob>(normalizeDownloadUrl(url, API_CONFIG.baseURL), {
      ...config,
      responseType: 'blob'
    }).then((response: AxiosResponse<Blob> | Blob) => {
      const blob = extractBlobResponse(response)
      const downloadUrl = window.URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = filename || 'download'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      window.URL.revokeObjectURL(downloadUrl)
    })
  }

  /**
   * 清除缓存
   */
  clearCache(scope?: CacheScope | CacheScope[]): void {
    this.invalidateReadCache(scope)
  }

  /**
   * 获取Axios实例（用于特殊需求）
   */
  getInstance(): AxiosInstance {
    return this.instance
  }
}

// 创建全局统一API实例
export const unifiedApi = new UnifiedApiManager()

// 兼容性导出
export { unifiedApi as api }

export default unifiedApi
