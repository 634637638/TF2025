<!--
  AggregatedProductDetail - H5聚合商品详情页
  功能：按品牌+型号+颜色聚合展示，支持内存选择、店铺选择、购买
-->
<template>
  <div
    v-if="!loading && productData"
    class="aggregated-product-page"
  >
    <!-- 商品图片轮播 -->
    <div class="product-gallery-card">
      <Swiper
        :modules="[SwiperPagination, SwiperAutoplay]"
        class="product-swiper"
      >
        <SwiperSlide
          v-for="(image, index) in productImages"
          :key="index"
        >
          <div class="swiper-image-wrapper">
            <img
              :src="getImageUrl(image)"
              :alt="`${productData.brand_name} ${productData.model_name}`"
            >
          </div>
        </SwiperSlide>
      </Swiper>
      <div class="gallery-tags">
        <span
          v-if="!productData.is_new"
          class="tag-used"
        >二手</span>
        <span
          v-else
          class="tag-new"
        >全新</span>
      </div>
    </div>

    <!-- 商品基本信息卡片 -->
    <div class="info-card">
      <h1 class="product-title">
        {{ productData.brand_name }} {{ productData.model_name }} {{ productData.color_name }} {{ selectedMemory?.name }}
      </h1>
    </div>

    <!-- 价格卡片 -->
    <div
      v-if="displayMinPrice"
      class="price-card"
    >
      <div class="price-label">
        销售价
      </div>
      <div class="price-values">
        <span class="price-symbol">¥</span>
        <span class="price-value">{{ displayMinPrice }}</span>
        <span
          v-if="displayMaxPrice && displayMaxPrice !== displayMinPrice"
          class="price-separator"
        >~</span>
        <span
          v-if="displayMaxPrice && displayMaxPrice !== displayMinPrice"
          class="price-value"
        >{{ displayMaxPrice }}</span>
      </div>
    </div>
    <div
      v-else
      class="price-card price-inquire"
    >
      <div class="price-label">
        销售价
      </div>
      <div class="price-values">
        <span class="price-value inquire">电询</span>
        <a
          v-if="config.shop_phone"
          class="price-value inquire inquiry-phone"
          :href="`tel:${config.shop_phone}`"
        >{{ formatPhone(config.shop_phone, '-') }}</a>
      </div>
    </div>

    <!-- 内存规格选择卡片 -->
    <div class="spec-card">
      <div class="card-header">
        <h3 class="card-title">
          <i class="fas fa-memory" />
          选择内存规格
        </h3>
        <span class="required-mark">{{ hasAvailableMemory ? '必选' : '暂无库存' }}</span>
      </div>
      <div class="memory-options">
        <el-button
          v-for="memory in productData.memories"
          :key="memory.id"
          class="memory-option tf-button--content tf-button--compact"
          :aria-pressed="selectedMemory?.id === memory.id"
          @click="selectMemory(memory)"
        >
          <span class="memory-info">
            <span class="memory-name">{{ memory.name }}</span>
            <el-tag
              size="small"
              class="tf-tag--compact"
              :type="memory.stock > 0 ? 'success' : 'info'"
              :class="{ 'tf-tag--neutral': memory.stock <= 0 }"
            >{{ memory.stock > 0 ? '有货' : '缺货' }}</el-tag>
          </span>
        </el-button>
      </div>
    </div>

    <!-- 店铺选择卡片 -->
    <div
      v-if="stockDistribution"
      class="store-card"
    >
      <div class="card-header">
        <h3 class="card-title">
          <i class="fas fa-store" />
          选择店铺
        </h3>
        <span class="required-mark">必选</span>
      </div>
      <div class="store-list">
        <div
          v-for="store in stockDistribution.stores"
          :key="store.store_id"
          class="store-option"
          :class="{ active: selectedStore?.store_id === store.store_id }"
          @click="selectStore(store)"
        >
          <div class="store-content">
            <div class="store-header-info">
              <h4 class="store-name">
                {{ store.store_name }}
              </h4>
              <div class="store-check-indicator">
                <i
                  v-if="selectedStore?.store_id === store.store_id"
                  class="fas fa-check-circle"
                />
                <i
                  v-else
                  class="far fa-circle"
                />
              </div>
            </div>
            <div
              v-if="store.store_address || store.store_phone"
              class="store-contacts"
            >
              <span
                v-if="store.store_address"
                class="store-address"
              >
                <i
                  class="fas fa-map-marker-alt fa-fw"
                  aria-hidden="true"
                />
                {{ store.store_address }}
              </span>
              <span
                v-if="store.store_phone"
                class="store-phone"
              >
                <i
                  class="fas fa-phone fa-fw"
                  aria-hidden="true"
                />
                {{ formatPhone(store.store_phone, '-') }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 商品详情卡片 -->
    <div class="detail-card">
      <div class="card-header">
        <h3 class="card-title">
          <i class="fas fa-info-circle" />
          商品详情
        </h3>
      </div>
      <div class="detail-content">
        <div class="detail-grid">
          <div class="detail-item">
            <span class="detail-label">品牌</span>
            <span class="detail-value">{{ productData.brand_name }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">型号</span>
            <span class="detail-value">{{ productData.model_name }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">颜色</span>
            <span class="detail-value">{{ productData.color_name }}</span>
          </div>
          <div class="detail-item">
            <span class="detail-label">成色</span>
            <span class="detail-value">
              <span :class="{ 'tag-new': productData.is_new, 'tag-used-mini': !productData.is_new }">
                {{ productData.is_new ? '全新' : '二手' }}
              </span>
            </span>
          </div>
        </div>
        <div class="warranty-info">
          <i class="fas fa-shield-alt" />
          <span>{{ productData.is_new ? '全新机保修1年，人为损坏不保修' : '二手机保修1月，人为损坏不保修' }}</span>
        </div>
      </div>
    </div>

    <!-- 底部安全间距 -->
    <div class="bottom-spacer" />

    <!-- 底部操作栏 -->
    <div class="bottom-bar">
      <a
        v-if="config.shop_phone"
        :href="`tel:${config.shop_phone}`"
        class="service-btn"
      >
        <i class="fas fa-headset" />
        <span>客服</span>
      </a>

      <!-- 购买按钮组 - 根据direct_buy_enabled控制显示 -->
      <template v-if="config.direct_buy_enabled">
        <el-button
          v-if="config.cart_enabled && canAddToCart"
          class="cart-btn tf-button--h5-action tf-button--h5-action-neutral"
          :disabled="!canPurchase"
          @click="addToCart"
        >
          <i class="fas fa-cart-plus" />
          加入购物车
        </el-button>
        <el-button
          type="primary"
          class="buy-btn tf-button--h5-action tf-button--h5-action-primary"
          :class="{ 'full-width': !config.cart_enabled || !canAddToCart }"
          :disabled="!canPurchase"
          @click="buyNow"
        >
          {{ purchaseLabel }}
        </el-button>
      </template>

      <!-- 购买禁用提示 -->
      <div
        v-else
        class="purchase-disabled"
      >
        <i class="fas fa-ban" />
        <span>商品暂停销售</span>
      </div>
    </div>
  </div>

  <!-- 加载状态 -->
  <SectionLoading
    v-else
    text="正在读取商品配置..."
  />
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { Swiper, SwiperSlide } from 'swiper/vue'
import { Pagination, Autoplay } from 'swiper/modules'

import SectionLoading from '@/components/SectionLoading.vue'
import 'swiper/css'
import 'swiper/css/pagination'
import { getPublicConfig, getStockDistribution, getProductDetail, getAggregatedProducts, type ShopConfig } from '@/api/shop-public'
import type { ProductDetail, AggregatedProduct, StockDistribution, StoreStock } from '@/api/shop-public'
import { useCart } from '@/composables'
import { formatAmount, formatImageUrl, formatPhone } from '@/utils/format'
import { storage } from '@/services/storage'
import { H5_STORAGE_KEYS } from '@/constants/storage'
import { logger } from '@/utils/logger'
import { getRequestErrorMessage } from '@/utils/api-response'
import { useNotification } from '@/composables/useNotification'
import { useLatestRequest } from '@/composables/useLatestRequest'
const globalNotifications = useNotification()

// 注册 Swiper 模块
const SwiperPagination = Pagination
const SwiperAutoplay = Autoplay

// Swiper 配置
const props = defineProps<{ initialProduct?: ProductDetail }>()
const router = useRouter()
const route = useRoute()
const { addCartItem } = useCart()

// 数据
const loading = ref(true)
const loadSequence = ref(0)
const config = ref<Partial<ShopConfig>>({ cart_enabled: true, direct_buy_enabled: true })
const productData = ref<AggregatedProduct | null>(null)
const stockDistribution = ref<StockDistribution | null>(null)
const stockRequests = useLatestRequest()
const selectedMemory = ref<AggregatedProduct['memories'][0] | null>(null)
const selectedStore = ref<StoreStock | null>(null)

type ProductImageItem =
  | string
  | {
      image_url?: string
      url?: string
    }

// 获取图片 URL
const getImageUrl = (image: ProductImageItem): string => {
  if (typeof image === 'string') {
    return formatImageUrl(image)
  }

  if (image && typeof image === 'object') {
    const imageUrl = image.image_url || image.url || ''
    return formatImageUrl(imageUrl)
  }

  return ''
}

// 商品图片
const productImages = computed(() => {
  if (!productData.value) return []
  // 优先使用模板的图片数组，如果没有则使用 main_image
  if (productData.value.images && productData.value.images.length > 0) {
    return productData.value.images.filter((image) => Boolean(getImageUrl(image as ProductImageItem)))
  }
  if (productData.value.main_image) {
    return [productData.value.main_image]
  }
  return []
})

const hasAvailableMemory = computed(() => productData.value?.memories.some(memory => memory.stock > 0) ?? false)
const hasSelectedPrice = computed(() => (selectedMemory.value?.price ?? 0) > 0)
const canPurchase = computed(() => hasSelectedPrice.value && Boolean(selectedStore.value?.items.length))
const purchaseLabel = computed(() => {
  if (selectedMemory.value && selectedMemory.value.stock <= 0) return '该规格缺货'
  if (!hasAvailableMemory.value) return '暂无库存'
  if (!selectedMemory.value) return '请选择内存规格'
  if (!hasSelectedPrice.value) return '价格电询'
  if (!canPurchase.value) return '请选择店铺'
  return '立即购买'
})

// 是否可以加入购物车
const canAddToCart = computed(() => {
  return config.value.cart_enabled && selectedStore.value && selectedStore.value.items.length > 0
})

// 价格显示计算属性
const displayMinPrice = computed(() => {
  const price = selectedMemory.value ? selectedMemory.value.price : Number(productData.value?.min_price)
  return price !== null && price > 0 ? formatAmount(price) : null
})

const displayMaxPrice = computed(() => {
  if (selectedMemory.value) return null
  const price = Number(productData.value?.max_price)
  return price > 0 ? formatAmount(price) : null
})

const routeProductKey = computed(() => JSON.stringify({
  id: route.params.id ?? null,
  brand_id: route.query.brand_id ?? null,
  model_id: route.query.model_id ?? null,
  color_id: route.query.color_id ?? null,
  is_new: route.query.is_new ?? null
}))

const resetDetailState = () => {
  stockRequests.cancelLatest()
  loading.value = true
  productData.value = null
  stockDistribution.value = null
  selectedMemory.value = null
  selectedStore.value = null
}

// 加载商城配置
const loadConfig = async () => {
  try {
    const shopConfig = await getPublicConfig()
    // 设置默认值，防止后端没有返回配置项
    config.value = {
      ...shopConfig,
      cart_enabled: shopConfig.cart_enabled !== false,
      direct_buy_enabled: shopConfig.direct_buy_enabled !== false
    }
  } catch (error) {
    logger.error('获取配置失败:', error)
  }
}

// 从路由参数构建产品数据
const loadProductFromRoute = async () => {
  const sequence = ++loadSequence.value

  // 优先使用路径参数（模板 ID）
  const templateId = route.params.id as string
  // 兼容查询参数方式
  const { brand_id, model_id, color_id, is_new } = route.query

  if (templateId) {
    // 使用模板 ID 加载
    await loadProductByTemplateId(parseInt(templateId), sequence)
  } else if (brand_id && model_id && color_id && is_new !== undefined) {
    // 使用查询参数加载（兼容旧版）
    await loadProductByQuery(
      parseInt(brand_id as string),
      parseInt(model_id as string),
      parseInt(color_id as string),
      is_new === 'true' || is_new === '1',
      sequence
    )
  } else {
    if (sequence === loadSequence.value) {
      globalNotifications.error('商品信息不完整')
      router.push('/m')
    }
  }
}

// 通过模板 ID 加载商品
const loadProductByTemplateId = async (templateId: number, sequence = loadSequence.value) => {
  loading.value = true
  try {
    // 直接通过模板 ID 获取模板详情
    const templateData = props.initialProduct ?? await getProductDetail(templateId, { useCache: false })
    if (sequence !== loadSequence.value) {
      return
    }

    if (!templateData || !templateData.template_name) {
      if (sequence === loadSequence.value) {
        globalNotifications.error('模板商品不存在')
        router.push('/m')
      }
      return
    }

    const memories = (templateData.price_options ?? []).map(option => ({
      id: option.memory_id,
      name: option.memory_name,
      price: option.sale_price,
      stock: Number(option.stock) || 0
    }))
    const prices = memories.map(memory => memory.price ?? 0).filter(price => price > 0)
    const templatePrice = Number(templateData.sale_price) || 0

    productData.value = {
      product_key: `${templateData.brand_id}-${templateData.model_id}-${templateData.color_id}-1`,
      brand_id: templateData.brand_id,
      brand_name: templateData.brand_name,
      model_id: templateData.model_id,
      model_name: templateData.model_name,
      color_id: Number(templateData.color_id || 0),
      color_name: templateData.color_name,
      is_new: 1,
      min_price: prices.length ? Math.min(...prices) : templatePrice,
      max_price: prices.length ? Math.max(...prices) : templatePrice,
      total_stock: Number(templateData.stock_count || 0),
      main_image: templateData.main_image,
      images: templateData.images?.map(image => typeof image === 'string' ? image : image.image_url) || [],
      template_id: templateId,
      memory_ids: templateData.memory_ids,
      memories
    }
  } catch (error) {
    if (sequence !== loadSequence.value) {
      return
    }
    logger.error('获取模板商品信息失败:', error)
    globalNotifications.error('获取商品信息失败')
    router.push('/m')
  } finally {
    if (sequence === loadSequence.value) {
      loading.value = false
    }
  }
}

// 通过查询参数加载商品（兼容旧版）
const loadProductByQuery = async (brandId: number, modelId: number, colorId: number, isNew: boolean, sequence = loadSequence.value) => {
  loading.value = true
  try {
    const result = await getAggregatedProducts({
      brand_id: brandId,
      model_id: modelId,
      color_id: colorId,
      is_new: isNew,
      page: 1,
      page_size: 1
    })
    if (sequence !== loadSequence.value) {
      return
    }

    const product = result.data[0]
    if (product?.template_id) {
      await loadProductByTemplateId(product.template_id, sequence)
    } else if (product) {
      productData.value = { ...product, memories: product.memories ?? [] }
    } else {
      globalNotifications.error('商品不存在')
      router.push('/m')
    }
  } catch (error) {
    if (sequence !== loadSequence.value) {
      return
    }
    logger.error('获取商品信息失败:', error)
    globalNotifications.error('获取商品信息失败')
    router.push('/m')
  } finally {
    if (sequence === loadSequence.value) {
      loading.value = false
    }
  }
}

// 选择内存规格
const selectMemory = async (memory: AggregatedProduct['memories'][0]) => {
  const product = productData.value
  if (!product) return

  selectedMemory.value = memory
  selectedStore.value = null
  stockDistribution.value = null
  if (memory.stock <= 0) {
    stockRequests.cancelLatest()
    return
  }

  const request = stockRequests.nextRequest()
  try {
    const result = await getStockDistribution({
      brand_id: product.brand_id,
      model_id: product.model_id,
      color_id: product.color_id,
      memory_id: memory.id,
      is_new: Number(product.is_new) === 1
    }, { signal: request.signal, useCache: false })
    if (!request.isLatest()) return
    if (result.total_stock === 0 || result.stores.length === 0) {
      memory.stock = 0
      globalNotifications.warning('该规格暂时缺货')
      return
    }
    stockDistribution.value = result
  } catch (error) {
    if (!request.isLatest()) return
    logger.error('获取库存分布失败:', error)
    globalNotifications.error('获取库存信息失败')
  }
}

// 选择店铺
const selectStore = (store: StoreStock) => {
  selectedStore.value = store
}

// 加入购物车
const addToCart = async () => {
  if (!canPurchase.value || !canAddToCart.value || !selectedStore.value) {
    globalNotifications.warning('请先选择内存规格和店铺')
    return
  }

  // 检查 items 是否存在
  if (!selectedStore.value.items || selectedStore.value.items.length === 0) {
    globalNotifications.error('该店铺暂时没有库存')
    return
  }

  // 选择该店铺的第一个库存商品
  const firstItem = selectedStore.value.items[0]

  try {
    const result = await addCartItem(firstItem.phone_id)
    if (result.success) {
      globalNotifications.success('已加入购物车')
    } else {
      globalNotifications.error(result.message || '加入购物车失败')
    }
  } catch (error: unknown) {
    logger.error('加入购物车失败:', error)
    globalNotifications.error(getRequestErrorMessage(error, '加入购物车失败'))
  }
}

// 立即购买
const buyNow = async () => {
  const memory = selectedMemory.value
  if (!canPurchase.value || !selectedStore.value || !memory || memory.price === null) {
    globalNotifications.warning('请先选择内存规格和店铺')
    return
  }

  // 选择该店铺的第一个库存商品
  const firstItem = selectedStore.value.items[0]

  // 构建商品数据
  const itemData = {
    phoneId: firstItem.phone_id,
    quantity: 1,
    brand_name: productData.value!.brand_name,
    model_name: productData.value!.model_name,
    color_name: productData.value!.color_name,
    memory_name: memory.name,
    salePrice: memory.price,
    image: firstItem.image_url,
    // 添加店铺信息
    store_id: selectedStore.value.store_id,
    store_name: selectedStore.value.store_name,
    store_address: selectedStore.value.store_address || '',
    store_phone: selectedStore.value.store_phone || ''
  }

  // 使用 sessionStorage 存储商品数据
  storage.set(H5_STORAGE_KEYS.CHECKOUT_ITEMS, [itemData], 'session')

  // 跳转到结算页面
  router.push({
    path: '/m/checkout'
  })
}

onMounted(async () => {
  await loadConfig()
})

watch(routeProductKey, () => {
  resetDetailState()
  void loadProductFromRoute()
}, { immediate: true })
</script>

<style scoped lang="scss" src="./styles/aggregated-product-detail/gallery-and-info.scss"></style>
<style scoped lang="scss" src="./styles/aggregated-product-detail/specs-and-details.scss"></style>
<style scoped lang="scss" src="./styles/aggregated-product-detail/bottom-bar.scss"></style>
