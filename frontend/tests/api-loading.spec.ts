import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import axios, { AxiosError, AxiosHeaders, CanceledError } from 'axios'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { unifiedApi } from '@/utils/unified-api'
import { useCachedRequest } from '@/composables/usePageCache'
import { useLoadingStore } from '@/stores/loading'
import { storage } from '@/services/storage'
import { SECURITY_STORAGE_KEYS } from '@/constants/storage'
import { H5_SESSION_EXPIRED_EVENT } from '@/utils/auth-session'
import { showElementError, showElementWarning } from '@/utils/element-feedback'
import { globalErrorLogger } from '@/utils/error-logger'

vi.mock('@/utils/element-feedback', () => ({
  showElementError: vi.fn(), showElementWarning: vi.fn(),
  showElementNotification: vi.fn(), showElementSuccess: vi.fn()
}))
vi.mock('@/utils/error-logger', () => ({ globalErrorLogger: { logError: vi.fn() } }))

const instance = unifiedApi.getInstance()
const originalAdapter = instance.defaults.adapter
const pending = new Map<string, {
  config: InternalAxiosRequestConfig
  resolve: (response: AxiosResponse) => void
  reject: (error: AxiosError) => void
}>()

function succeed(url: string, data: unknown = [], headers = new AxiosHeaders()) {
  const request = pending.get(url)
  if (!request) throw new Error(`未登记模拟请求 ${url}`)
  pending.delete(url)
  request.resolve({
    config: request.config, status: 200, statusText: 'OK',
    headers, data: { success: true, data }
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  pending.clear()
  unifiedApi.clearCache()
  storage.set(SECURITY_STORAGE_KEYS.CSRF_TOKEN, {
    token: 'synthetic-csrf-token', expiresAt: Date.now() + 3_600_000
  }, 'session')
  instance.defaults.adapter = vi.fn((config: InternalAxiosRequestConfig) => new Promise<AxiosResponse>((resolve, reject) => {
    pending.set(config.url || '', { config, resolve, reject })
  }))
})

afterEach(() => {
  instance.defaults.adapter = originalAdapter
  storage.remove(SECURITY_STORAGE_KEYS.CSRF_TOKEN, 'session')
  useLoadingStore().clearAllLoading()
  storage.clearH5Auth()
})

it.each([
  ['/auth/login', 'ACCOUNT_DISABLED', true, 'business'],
  ['/auth/login', 'INSUFFICIENT_PERMISSIONS', true, 'business'],
  ['/sales', 'INSUFFICIENT_PERMISSIONS', true, 'permission'],
  ['/sales', 'INSUFFICIENT_PERMISSIONS', false, 'silent'],
  ['/auth/login', 'CSRF_TOKEN_INVALID', true, 'csrf'],
  ['/sales', 'CSRF_TOKEN_MISSING', true, 'csrf'],
  ['/sales', 'CSRF_TOKEN_INVALID', false, 'silent']
] as const)('区分 403 提示 %s %s showError=%s', async (path, code, showError, expected) => {
  const original = axios.defaults.adapter
  axios.defaults.adapter = async () => { throw new AxiosError('模拟刷新失败') }
  try {
    const result = expect(unifiedApi.post(path, {}, { showError })).rejects.toMatchObject({ response: { status: 403 } })
    await flushPromises()
    const entry = pending.get(path)
    if (!entry) throw new Error('未登记请求')
    entry.reject(new AxiosError('Forbidden', 'ERR_BAD_REQUEST', entry.config, undefined, {
      config: entry.config, status: 403, statusText: 'Forbidden', headers: new AxiosHeaders(),
      data: { code, message: '业务拒绝' }
    }))
    await result
    if (expected === 'permission') {
      expect(showElementWarning).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ message: '您没有新增权限' }))
    } else expect(showElementWarning).not.toHaveBeenCalled()
    if (expected === 'business' || expected === 'csrf') {
      expect(showElementError).toHaveBeenCalledExactlyOnceWith(expected === 'csrf' ? '安全校验失败，请刷新页面后重试' : '业务拒绝')
    } else expect(showElementError).not.toHaveBeenCalled()
    expect(useLoadingStore().isLoading).toBe(false)
  } finally {
    axios.defaults.adapter = original
  }
})

it('库存密码错误透传原始拒绝，不触发认证恢复、错误日志或全局提示', async () => {
  const path = '/screen-lock/verify-inventory-query'
  const original = axios.defaults.adapter
  const refresh = vi.fn(async () => { throw new AxiosError('不应刷新') })
  axios.defaults.adapter = refresh
  try {
    const request = unifiedApi.post(path, {})
    await flushPromises()
    const entry = pending.get(path)
    if (!entry) throw new Error('未登记库存查询')
    const error = new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', entry.config, undefined, {
      config: entry.config, status: 401, statusText: 'Unauthorized', headers: new AxiosHeaders(), data: { success: false }
    })
    entry.reject(error)
    await expect(request).rejects.toBe(error)
    expect(refresh).not.toHaveBeenCalled()
    expect(globalErrorLogger.logError).not.toHaveBeenCalled()
    expect(showElementError).not.toHaveBeenCalled()
    expect(useLoadingStore().isLoading).toBe(false)
  } finally {
    axios.defaults.adapter = original
  }
})

describe('商城会话失效', () => {
  it.each([false, true])('商城 401 只清理当前会话（已有新会话：%s）', async replaced => {
    const expired = vi.fn()
    window.addEventListener(H5_SESSION_EXPIRED_EVENT, expired)
    storage.setH5AuthToken('fake-old-session')
    try {
      const path = '/public/auth/profile'
      const request = unifiedApi.get(path)
      const rejected = expect(request).rejects.toMatchObject({ response: { status: 401 } })
      await flushPromises()
      const entry = pending.get(path)
      if (!entry) throw new Error('未登记商城资料请求')
      if (replaced) storage.setH5AuthToken('fake-new-session')
      entry.reject(new AxiosError('模拟会话失效', 'ERR_BAD_REQUEST', entry.config, undefined, {
        config: entry.config, status: 401, statusText: 'Unauthorized', headers: new AxiosHeaders(), data: { success: false }
      }))
      await rejected
      expect(expired).toHaveBeenCalledTimes(replaced ? 0 : 1)
      expect(storage.getH5AuthToken()).toBe(replaced ? 'fake-new-session' : null)
      expect(useLoadingStore().isLoading).toBe(false)
    } finally {
      window.removeEventListener(H5_SESSION_EXPIRED_EVENT, expired)
    }
  })
})

it.each(['success', 'server-failure', 'refresh-failure'] as const)('出库 CSRF 刷新后只记录最终失败（%s）', async outcome => {
  const original = axios.defaults.adapter
  const refresh = vi.fn(async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
    if (outcome === 'refresh-failure') throw new AxiosError('模拟安全令牌获取失败')
    return { config, status: 200, statusText: 'OK', headers: new AxiosHeaders(), data: { data: { csrfToken: 'synthetic-csrf-refresh' } } }
  })
  const log = vi.mocked(globalErrorLogger.logError)
  log.mockClear()
  axios.defaults.adapter = refresh
  const path = '/sales/checkout'
  const rejectCheckout = (status: number, code: string) => {
    const request = pending.get(path)
    if (!request) throw new Error('未登记结算请求')
    pending.delete(path)
    request.reject(new AxiosError('模拟结算失败', 'ERR_BAD_RESPONSE', request.config, undefined, {
      config: request.config, status, statusText: 'Failure', headers: new AxiosHeaders(), data: { success: false, code }
    }))
    return request.config
  }
  try {
    const request = unifiedApi.post(path, { request_key: 'synthetic-request-id' }, { showError: false })
    const result = outcome === 'success' ? expect(request).resolves.toMatchObject({ success: true })
      : expect(request).rejects.toMatchObject({ response: { status: outcome === 'server-failure' ? 500 : 403 } })
    await flushPromises()
    const first = rejectCheckout(403, 'CSRF_TOKEN_INVALID')
    await flushPromises()
    expect(refresh).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ url: '/csrf/token' }))
    if (outcome !== 'refresh-failure') {
      const retry = pending.get(path)?.config
      expect(retry?.data).toEqual(first.data)
      expect(retry?.headers.get('X-CSRF-Token')).toBe('synthetic-csrf-refresh')
      if (outcome === 'success') succeed(path)
      else rejectCheckout(500, 'INTERNAL_ERROR')
    }
    await result
    expect(pending.has(path)).toBe(false)
    if (outcome === 'success') expect(log).not.toHaveBeenCalled()
    else expect(log).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      context: expect.objectContaining({ status: outcome === 'server-failure' ? 500 : 403 })
    }))
    expect(useLoadingStore().isLoading).toBe(false)
  } finally {
    axios.defaults.adapter = original
  }
})

describe('统一 Axios Loading 生命周期与业务文案', () => {
  it('备份页显式提示不会被自动请求或后续列表读取覆盖', async () => {
    const store = useLoadingStore()
    store.startLoading('正在创建数据库备份，请稍候...', 'backup-ui')
    const backup = unifiedApi.post('/backup/create', { type: 'database' })
    const read = unifiedApi.get('/employees')
    await flushPromises()
    expect(store.activeOperationCount).toBe(3)
    expect(store.loadingText).toBe('正在创建数据库备份，请稍候...')
    succeed('/backup/create')
    await backup
    expect(store.loadingText).toBe('正在创建数据库备份，请稍候...')
    store.stopLoading('backup-ui')
    expect(store.loadingText).toBe('正在读取员工资料...')
    succeed('/employees')
    await read
    expect(store.isLoading).toBe(false)
    expect(store.activeOperationCount).toBe(0)
  })

  it('写操作优于并发读，完成后切回仍在等待的读取文案', async () => {
    const store = useLoadingStore()
    const write = unifiedApi.post('/backup/cleanup', {})
    const read = unifiedApi.get('/backup/list')
    await flushPromises()
    expect(store.loadingText).toBe('正在清理旧备份...')
    succeed('/backup/cleanup')
    await write
    expect(store.loadingText).toBe('正在读取备份记录...')
    succeed('/backup/list')
    await read
    expect(store.loadingText).toBe('')
  })

  it('调用方 loadingText 生效；静默请求结束不清理其他任务', async () => {
    const store = useLoadingStore()
    const active = unifiedApi.post('/backup/create', {}, { loadingText: '正在创建完整备份...' })
    const silent = unifiedApi.get('/employees', { showLoading: false })
    await flushPromises()
    expect(store.activeOperationCount).toBe(1)
    expect(store.loadingText).toBe('正在创建完整备份...')
    succeed('/employees')
    await silent
    expect(store.activeOperationCount).toBe(1)
    succeed('/backup/create')
    await active
    expect(store.activeOperationCount).toBe(0)
  })

  it.each(['failure', 'cancel'] as const)('%s 只释放自己的任务', async kind => {
    const store = useLoadingStore()
    store.startLoading('正在导出文件...', 'export')
    const request = unifiedApi.post('/backup/create', {}, { showError: false })
    const rejected = expect(request).rejects.toBeInstanceOf(AxiosError)
    await flushPromises()
    const entry = pending.get('/backup/create')
    if (!entry) throw new Error('未登记模拟请求')
    entry.reject(kind === 'cancel'
      ? new CanceledError('canceled', entry.config)
      : new AxiosError('模拟备份失败', 'ERR_BAD_RESPONSE', entry.config, undefined, {
        config: entry.config, status: 500, statusText: 'Failure', headers: new AxiosHeaders(), data: { success: false }
      }))
    pending.delete('/backup/create')
    await rejected
    expect(store.activeOperationCount).toBe(1)
    expect(store.loadingText).toBe('正在导出文件...')
    store.stopLoading('export')
    expect(store.isLoading).toBe(false)
  })

  it('请求发送前配置失败不清理另一项业务操作', async () => {
    const store = useLoadingStore()
    store.startLoading('正在创建备份...', 'backup-ui')
    const interceptor = instance.interceptors.request.use(() => { throw new AxiosError('模拟请求配置失败') })
    try {
      await expect(unifiedApi.get('/employees', { showError: false })).rejects.toBeInstanceOf(AxiosError)
      expect(store.activeOperationCount).toBe(1)
      expect(store.loadingText).toBe('正在创建备份...')
      expect(pending.size).toBe(0)
    } finally {
      instance.interceptors.request.eject(interceptor)
    }
  })

  it('瞬时读取失败重试不会泄漏原请求任务或影响其他业务文案', async () => {
    const store = useLoadingStore()
    store.startLoading('正在创建备份...', 'backup-ui')
    const request = unifiedApi.get('/employees')
    await flushPromises()
    const first = pending.get('/employees')
    if (!first) throw new Error('未登记模拟请求')
    pending.delete('/employees')
    first.reject(new AxiosError('模拟暂时不可用', 'ERR_BAD_RESPONSE', first.config, undefined, {
      config: first.config, status: 503, statusText: 'Unavailable', headers: new AxiosHeaders(), data: ''
    }))
    await vi.waitFor(() => expect(pending.has('/employees')).toBe(true))
    expect(store.activeOperationCount).toBe(2)
    expect(store.loadingText).toBe('正在创建备份...')
    succeed('/employees')
    await request
    expect(store.activeOperationCount).toBe(1)
    store.stopLoading('backup-ui')
    expect(store.activeOperationCount).toBe(0)
  })
})

it('注销等待在途刷新完成，期间不允许再刷新，然后通过同一 Axios 请求退出', async () => {
  const refresh = unifiedApi.post('/auth/refresh', undefined, { showLoading: false })
  await flushPromises()
  expect(pending.has('/auth/refresh')).toBe(true)
  const logout = unifiedApi.post('/auth/logout', undefined, { showLoading: false })
  await flushPromises()
  expect(pending.has('/auth/logout')).toBe(false)
  await expect(unifiedApi.post('/auth/refresh')).rejects.toThrow('正在退出登录')
  succeed('/auth/refresh')
  await refresh
  await flushPromises()
  expect(pending.has('/auth/logout')).toBe(true)
  succeed('/auth/logout')
  await logout
})

it('服务端 no-store 响应替换旧公开缓存，后续请求不能继续使用旧数据', async () => {
  const first = unifiedApi.get('/public/shop/config', { showLoading: false })
  await flushPromises()
  succeed('/public/shop/config', { cost: 300 })
  await first
  const second = unifiedApi.get('/public/shop/config', { showLoading: false, useCache: false })
  await flushPromises()
  succeed('/public/shop/config', { cost: null }, new AxiosHeaders({ 'cache-control': 'no-store' }))
  expect((await second).data).toEqual({ cost: null })
  const third = unifiedApi.get('/public/shop/config', { showLoading: false })
  await flushPromises()
  succeed('/public/shop/config', { cost: 100 })
  expect((await third).data).toEqual({ cost: 100 })
})

it('携带认证的请求始终展示新响应，不复用同 URL 的历史缓存', async () => {
  const first = unifiedApi.get('/isolated-auth-scope', { showLoading: false, cacheTTL: 60_000 })
  await flushPromises()
  succeed('/isolated-auth-scope', { stores: [1, 2] })
  await first
  const cached = await unifiedApi.get('/isolated-auth-scope', { showLoading: false, cacheTTL: 60_000 })
  expect(cached.data).toEqual({ stores: [1, 2] })
  expect(instance.defaults.adapter).toHaveBeenCalledTimes(1)
  // 认证头统一由存储生成，不能通过请求参数伪造登录身份。
  vi.spyOn(storage, 'getToken').mockReturnValue([btoa('{}'), btoa('{"sub":7}'), 'isolated'].join('.'))
  const second = unifiedApi.get('/isolated-auth-scope', { showLoading: false, cacheTTL: 60_000 })
  await flushPromises()
  succeed('/isolated-auth-scope', { stores: [1] })
  expect((await second).data).toEqual({ stores: [1] })
})

it('公开配置并发只走一次适配器，命中时不启动 Loading，也不共享可变对象', async () => {
  const path = '/public/shop/config'
  const read = () => unifiedApi.get<{ name: string }>(path)
  const first = read()
  const joined = read()
  await flushPromises()
  expect(useLoadingStore().activeOperationCount).toBe(1)
  succeed(path, { name: '原值' })
  const [a, b] = await Promise.all([first, joined])
  if (a.data) a.data.name = '本地修改'
  expect(b.data?.name).toBe('原值')
  const start = vi.spyOn(useLoadingStore(), 'startLoading')
  expect((await read()).data?.name).toBe('原值')
  expect(start).not.toHaveBeenCalled()
  expect(instance.defaults.adapter).toHaveBeenCalledTimes(1)
})

it('服务器 max-age 限制本地有效期，写入后立即读取新数据', async () => {
  const path = '/public/shop/config'
  const first = unifiedApi.get(path)
  await flushPromises()
  succeed(path, 1, new AxiosHeaders({ 'Cache-Control': 'public, max-age=1' }))
  await first
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1100)
  try {
    const expired = unifiedApi.get(path)
    await flushPromises()
    succeed(path, 2)
    await expired
    const write = unifiedApi.put('/shop/config/title', {})
    await flushPromises()
    succeed('/shop/config/title')
    await write
    const latest = unifiedApi.get(path)
    await flushPromises()
    succeed(path, 3)
    expect((await latest).data).toBe(3)
  } finally {
    clock.mockRestore()
  }
})

it('同条件读取分别取消，仍有订阅时保留网络请求', async () => {
  const path = '/query/options'
  const a = new AbortController()
  const b = new AbortController()
  const canceled = expect(unifiedApi.get(path, { signal: a.signal })).rejects.toMatchObject({ code: 'ERR_CANCELED' })
  const second = unifiedApi.get(path, { signal: b.signal })
  await flushPromises()
  a.abort()
  await canceled
  expect(pending.get(path)?.config.signal?.aborted).toBe(false)
  succeed(path, 2)
  expect((await second).data).toBe(2)
  expect(instance.defaults.adapter).toHaveBeenCalledTimes(1)
})

it('清理后旧请求迟到不能删除新请求或覆盖缓存', async () => {
  const path = '/public/shop/banners'
  const previous = unifiedApi.get(path)
  await flushPromises()
  const oldEntry = pending.get(path)
  if (!oldEntry) throw new Error('旧请求没有发出')
  unifiedApi.clearCache('/shop')
  const current = unifiedApi.get(path)
  await flushPromises()
  oldEntry.resolve({ config: oldEntry.config, data: { success: true, data: 1 }, headers: {}, status: 200, statusText: 'OK' })
  await previous
  const joined = unifiedApi.get(path)
  await flushPromises()
  expect(instance.defaults.adapter).toHaveBeenCalledTimes(2)
  succeed(path, 2)
  expect((await current).data).toBe(2)
  expect((await joined).data).toBe(2)
  expect((await unifiedApi.get(path)).data).toBe(2)
})

it('页面级缓存清理后，旧请求完成不会让新请求失去去重保护', async () => {
  let finishOld!: (value: number) => void
  let finishNew!: (value: number) => void
  const key = '/query/cache'
  const old = useCachedRequest(key, () => new Promise<number>(resolve => { finishOld = resolve }))
  unifiedApi.clearCache(key)
  const latest = useCachedRequest(key, () => new Promise<number>(resolve => { finishNew = resolve }))
  finishOld(1)
  await old
  const duplicate = vi.fn(async () => 3)
  const joined = useCachedRequest(key, duplicate)
  finishNew(2)
  expect(await latest).toBe(2)
  expect(await joined).toBe(2)
  expect(duplicate).not.toHaveBeenCalled()
})

it.each(['/public/price/all', '/public/price/sales/all', '/public/price/search/ab', '/public/price/sales/search/ab'])(
  '批发报价和销售报价每次请求实时读取，显式开启缓存也无效 %s', async path => {
    for (const value of [1, 2]) {
      const read = unifiedApi.get(path, { useCache: true, cacheTTL: 60_000 })
      await flushPromises()
      succeed(path, value)
      expect((await read).data).toBe(value)
    }
    expect(instance.defaults.adapter).toHaveBeenCalledTimes(2)
  }
)

it.each(['no-store', 'private', 'no-cache', 'max-age=0'])('公开接口服从 %s，不在本地命中', async directive => {
  const path = '/public/brands'
  for (const value of [1, 2]) {
    const request = unifiedApi.get(path)
    await flushPromises()
    succeed(path, value, new AxiosHeaders({ 'Cache-Control': directive }))
    expect((await request).data).toBe(value)
  }
})

it('失败响应不进缓存，重试可重新发起，参数隔离', async () => {
  const path = '/public/models'
  const read = (brand: number) => unifiedApi.get(path, { params: { brand_id: brand } })
  const failed = read(1)
  await flushPromises()
  const entry = pending.get(path)
  if (!entry) throw new Error('请求没有发出')
  entry.resolve({ config: entry.config, data: { success: false }, headers: {}, status: 200, statusText: 'OK' })
  expect((await failed).success).toBe(false)
  for (const brand of [1, 2]) {
    const request = read(brand)
    await flushPromises()
    succeed(path, brand)
    expect((await request).data).toBe(brand)
  }
  expect((await read(1)).data).toBe(1)
  expect(instance.defaults.adapter).toHaveBeenCalledTimes(3)
})

it('最后一位调用方取消后终止传输，下一次读取重新请求', async () => {
  const path = '/public/shop/config'
  const controller = new AbortController()
  const aborted = expect(unifiedApi.get(path, { signal: controller.signal })).rejects.toMatchObject({ code: 'ERR_CANCELED' })
  await flushPromises()
  const old = pending.get(path)
  if (!old) throw new Error('请求没有发出')
  controller.abort()
  expect(old.config.signal?.aborted).toBe(true)
  old.reject(new CanceledError('canceled', old.config))
  await aborted
  const request = unifiedApi.get(path)
  await flushPromises()
  succeed(path, 2)
  expect((await request).data).toBe(2)
  expect(useLoadingStore().activeOperationCount).toBe(0)
})
