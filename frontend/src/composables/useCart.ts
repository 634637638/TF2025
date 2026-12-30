/**
 * 购物车管理 Composable
 * 功能：购物车ID管理、添加商品、获取购物车
 */
import { ref, computed } from 'vue'
import { addToCart, getCart as fetchCart, type CartData } from '@/api/shop-public'
import { storage } from '@/services/storage'
import { logger } from '@/utils/logger'

// 获取或生成购物车ID
export function getCartId(): string {
  const cartId = storage.getH5CartId()
  if (cartId && /^cart_[a-f0-9]{32}$/.test(cartId)) {
    return cartId
  }

  const cryptoApi = globalThis.crypto
  const randomPart = cryptoApi?.randomUUID
    ? cryptoApi.randomUUID().replace(/-/g, '')
    : cryptoApi
      ? Array.from(cryptoApi.getRandomValues(new Uint8Array(16)), value => value.toString(16).padStart(2, '0')).join('')
      : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32)
  const generatedCartId = `cart_${randomPart}`
  storage.setH5CartId(generatedCartId)
  return generatedCartId
}

// 购物车状态
const cartCount = ref(0)
const cartTotal = ref(0)
let cartRevision = 0

function setCartSummary(data: Pick<CartData, 'count' | 'total'>) {
  cartRevision++
  cartCount.value = data.count || 0
  cartTotal.value = data.total || 0
  storage.setH5CartCount(cartCount.value)
}

function syncCartCount() {
  cartRevision++
  cartCount.value = storage.getH5CartId() ? storage.getH5CartCount() : 0
}

export function useCart() {
  // 添加商品到购物车
  const addCartItem = async (phoneId: number, quantity: number = 1) => {
    try {
      const cartId = getCartId()
      const response = await addToCart(cartId, phoneId, quantity)
      if (response.success === false) return { success: false, message: response.message }

      // 更新购物车数量
      await refreshCart()

      return { success: true }
    } catch (error: unknown) {
      logger.error('添加到购物车失败:', error)
      const message = error instanceof Error ? error.message : '添加失败'
      return { success: false, message }
    }
  }

  // 刷新购物车数据
  const refreshCart = async () => {
    try {
      const cartId = getCartId()
      const revision = ++cartRevision
      const data = await fetchCart(cartId)
      if (revision === cartRevision && storage.getH5CartId() === cartId) setCartSummary(data)
    } catch (error) {
      logger.error('获取购物车失败:', error)
    }
  }

  // 清空购物车
  const clearCartData = () => {
    cartRevision++
    cartCount.value = 0
    cartTotal.value = 0
  }

  return {
    cartCount: computed(() => cartCount.value),
    cartTotal: computed(() => cartTotal.value),
    getCartId,
    addCartItem,
    refreshCart,
    setCartSummary,
    syncCartCount,
    clearCartData
  }
}
