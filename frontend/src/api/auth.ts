/**
 * H5用户认证API
 * 功能：用户注册、登录、获取用户信息、订单查询、登出
 */

import publicApi from './shop-public'
import { storage } from '@/services/storage'
import { H5_STORAGE_KEYS } from '@/constants/storage'
import { extractPaginatedData } from '@/utils/api-response'
import type { PaginatedData } from '@/types'
import type { RegionSelection } from '@/services/region-options'

const unwrapData = <T>(response: unknown): T => {
  if (response && typeof response === 'object' && 'data' in response) {
    return response.data as T
  }
  return response as T
}

export interface AuthUser {
  id: number
  name: string
  phone: string
  avatar?: string
  member_number?: string
}

export interface AuthResponse {
  token: string
  user: AuthUser
}

export interface LoginParams {
  phone: string
  password: string
}

export interface RegisterParams {
  name: string
  phone: string
  password: string
}

export interface H5CustomerSale {
  id: number
  invoice_number: string | null
  sale_time: string | null
  sale_price: number | null
  payment_method: string | null
  store_name: string | null
  operator_name: string | null
  imei: string | null
  serial_number: string | null
  product_name: string | null
  brand_name: string | null
  model_name: string | null
  color_name: string | null
  is_new: number | null
}

/**
 * 用户注册
 * POST /api/public/auth/register
 */
export function register(data: RegisterParams) {
  return publicApi.post<AuthResponse>('/public/auth/register', data, { showError: false })
    .then((response) => unwrapData<AuthResponse>(response))
}

/**
 * 用户登录
 * POST /api/public/auth/login
 */
export function login(data: LoginParams) {
  return publicApi.post<AuthResponse>('/public/auth/login', data, { showError: false })
    .then((response) => unwrapData<AuthResponse>(response))
}

/**
 * 获取当前用户信息
 * GET /api/public/auth/me
 */
export function getCurrentUser() {
  return publicApi.get<AuthUser>('/public/auth/me').then((response) => unwrapData<AuthUser>(response))
}

/**
 * 获取用户订单列表
 * GET /api/public/auth/orders
 */
export function getUserOrders(params?: { page?: number; page_size?: number }): Promise<PaginatedData<import('@/api/shop-public').PublicOrder>> {
  return publicApi.get<import('@/api/shop-public').PublicOrder[]>('/public/auth/orders', { params, showError: false })
    .then((response) => extractPaginatedData<import('@/api/shop-public').PublicOrder>(response))
}

/**
 * 获取用户销售记录
 * GET /api/public/auth/sales
 */
export function getUserSales(params?: { page?: number; page_size?: number }, signal?: AbortSignal): Promise<PaginatedData<H5CustomerSale>> {
  return publicApi.get<H5CustomerSale[]>('/public/auth/sales', { params, signal, showLoading: false, showError: false })
    .then((response) => extractPaginatedData<H5CustomerSale>(response))
}

/**
 * 获取当前 H5 用户完整资料
 * GET /api/public/auth/profile
 * 注意：此函数无参数，用于获取当前登录用户
 * 与 user.ts 中的 getUserProfile(username) 区分（后台管理，按用户名查询）
 */
export function getUserProfile() {
  return publicApi.get<H5CustomerProfile>('/public/auth/profile', { useCache: false, showError: false }).then((response) => unwrapData<H5CustomerProfile>(response))
}

/**
 * 用户登出
 * POST /api/public/auth/logout
 */
export function logout() {
  return publicApi.post('/public/auth/logout', undefined, { showError: false }).then((response) => unwrapData(response))
}

/**
 * 更新用户资料
 * PUT /api/public/auth/profile
 */
type H5ProfileFields = {
  gender: 'male' | 'female' | 'other' | null
  id_card: string | null
  apple_id: string | null
  wechat: string | null
  qq: string | null
  address: string | null
}

export type H5CustomerProfile = AuthUser & H5ProfileFields & Partial<{ [K in keyof RegionSelection]: RegionSelection[K] | null }> & {
  address_levels_ready: boolean
  region_version?: string | null
}

export function updateProfile(data: Partial<H5ProfileFields & RegionSelection & Pick<AuthUser, 'name'>>) {
  return publicApi.put<H5CustomerProfile>('/public/auth/profile', data, { showError: false }).then((response) => unwrapData<H5CustomerProfile>(response))
}

/**
 * Token管理工具
 */
export const tokenManager = {
  // 保存token
  setToken(token: string) {
    storage.setH5AuthToken(token)
  },

  // 获取token
  getToken(): string | null {
    return storage.getH5AuthToken()
  },

  // 移除token
  removeToken() {
    storage.remove(H5_STORAGE_KEYS.AUTH_TOKEN, 'session')
    storage.remove(H5_STORAGE_KEYS.AUTH_TOKEN, 'local')
  },

  // 检查是否已登录
  isAuthenticated(): boolean {
    return !!this.getToken()
  }
}

/**
 * 用户信息管理工具
 */
export const userManager = {
  // 保存用户信息
  setUser(user: AuthUser) {
    storage.set(H5_STORAGE_KEYS.AUTH_USER, user, 'session')
  },

  // 获取用户信息
  getUser(): AuthUser | null {
    if (!tokenManager.isAuthenticated()) return null
    const sessionUser = storage.get<AuthUser>(H5_STORAGE_KEYS.AUTH_USER, 'session')
    storage.remove(H5_STORAGE_KEYS.AUTH_USER, 'local')
    return sessionUser
  },

  // 移除用户信息
  removeUser() {
    storage.remove(H5_STORAGE_KEYS.AUTH_USER, 'session')
    storage.remove(H5_STORAGE_KEYS.AUTH_USER, 'local')
  },

  // 清除所有认证信息
  clearAuth() {
    storage.clearH5Auth()
  }
}
