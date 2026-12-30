<!--
  ProductList - H5商品列表页
  功能：商品搜索、分页加载
-->
<template>
  <div class="product-list-page">
    <!-- 商品搜索 -->
    <section
      class="brands-section"
      aria-label="商品搜索"
    >
      <div class="brands-row">
        <span class="brands-label">搜索</span>
        <div class="brands-scroll">
          <div class="brands-list">
            <el-button
              native-type="button"
              class="brand-item tf-button--pill-filter"
              :class="{ 'is-active': draftFilters.brand_id === null }"
              :aria-pressed="draftFilters.brand_id === null"
              :aria-expanded="searchExpanded && draftFilters.brand_id === null"
              @click="selectBrand(null)"
            >
              全部
            </el-button>
            <el-button
              v-for="brand in brands"
              :key="brand.id"
              native-type="button"
              class="brand-item tf-button--pill-filter"
              :class="{ 'is-active': draftFilters.brand_id === brand.id }"
              :aria-pressed="draftFilters.brand_id === brand.id"
              :aria-expanded="searchExpanded && draftFilters.brand_id === brand.id"
              @click="selectBrand(brand.id)"
            >
              <span>{{ brand.name }}</span>
            </el-button>
          </div>
        </div>
      </div>
      <div
        v-if="searchExpanded"
        class="brand-search-panel"
      >
        <div class="brand-search-header">
          <strong
            class="brand-search-title"
            :title="selectedBrandName"
          >{{ selectedBrandName }}</strong>
          <div class="brand-search-actions">
            <el-button
              native-type="button"
              class="tf-button--compact"
              type="primary"
              @click="applyFilters"
            >
              搜索
            </el-button>
            <el-button
              native-type="button"
              class="tf-button--neutral tf-button--compact"
              @click="searchExpanded = false"
            >
              收起
            </el-button>
            <el-button
              native-type="button"
              class="tf-button--neutral tf-button--compact"
              @click="resetFilters"
            >
              重置
            </el-button>
          </div>
        </div>
        <div class="brand-search-grid">
          <div class="brand-field">
            <label for="shop-search-model">型号</label>
            <el-select
              id="shop-search-model"
              v-model="draftFilters.model_id"
              :disabled="draftFilters.brand_id === null"
              placeholder="全部"
              filterable
              clearable
              :value-on-clear="null"
              :loading="loadingBrandModels"
              @change="applyFilters"
            >
              <el-option
                v-for="model in brandModels"
                :key="model.id"
                :label="model.name"
                :value="model.id"
              />
            </el-select>
          </div>
          <div class="brand-field">
            <label for="shop-search-color">颜色</label>
            <el-select
              id="shop-search-color"
              v-model="draftFilters.color_id"
              placeholder="全部"
              filterable
              clearable
              :value-on-clear="null"
              @change="applyFilters"
            >
              <el-option
                v-for="color in colors"
                :key="color.id"
                :label="color.name"
                :value="color.id"
              />
            </el-select>
          </div>
          <div class="brand-field">
            <label for="shop-search-memory">内存</label>
            <el-select
              id="shop-search-memory"
              v-model="draftFilters.memory_id"
              placeholder="全部"
              filterable
              clearable
              :value-on-clear="null"
              @change="applyFilters"
            >
              <el-option
                v-for="memory in memories"
                :key="memory.id"
                :label="getMemoryLabel(memory)"
                :value="memory.id"
              />
            </el-select>
          </div>
          <div class="brand-field">
            <label for="shop-search-condition">商品类型</label>
            <el-select
              id="shop-search-condition"
              v-model="draftProductType"
              @change="applyFilters"
            >
              <el-option
                label="全部"
                value="all"
              />
              <el-option
                label="全新"
                :value="true"
              />
              <el-option
                label="二手"
                :value="false"
              />
            </el-select>
          </div>
        </div>
      </div>
    </section>

    <!-- 商品列表 -->
    <div class="product-list">
      <SectionLoading
        v-if="loading && products.length === 0"
        text="加载商品中..."
        size="large"
      />

      <DataEmptyState
        v-else-if="products.length === 0"
        size="page"
        :state="productsFailed ? 'error' : 'empty'"
        :description="productsFailed ? '商品加载失败' : '暂无商品'"
        :action-text="productsFailed ? '重试' : undefined"
        @action="reloadProductsByRoute"
      />

      <div
        v-else
        class="products"
      >
        <template
          v-for="product in products"
          :key="getProductKey(product)"
        >
          <div
            v-if="product"
            class="product-card"
            @click="goDetail(product)"
          >
            <div class="product-image">
              <img
                :src="getProductImage(product)"
                :alt="product.brand_name + ' ' + product.model_name"
                loading="lazy"
                :_product="product"
                @error="handleImageError"
              >
              <span
                v-if="isProductUsed(product)"
                class="tag-used"
              >二手</span>
              <span
                v-else
                class="tag-new"
              >全新</span>
            </div>
            <div class="product-info">
              <h4 class="product-title">
                <template v-if="isProductUsed(product)">
                  {{ product.model_name || '未知型号' }} {{ product.color_name || '' }} {{ getProductMemoryName(product) || '内存待确认' }}
                </template>
                <template v-else>
                  {{ product.brand_name }} {{ product.model_name || '未知型号' }}
                  <span v-if="product.color_name">{{ product.color_name }}</span>
                </template>
              </h4>
              <div class="product-footer">
                <span class="product-price">
                  <span class="price-label">销售价</span>
                  <span
                    class="price-value"
                    :class="{ 'price-inquire': !getDisplayPrice(product) }"
                  >
                    <template v-if="getDisplayPrice(product)">
                      ¥{{ formatAmount(getDisplayPrice(product)) }}
                    </template>
                    <template v-else>
                      电询
                    </template>
                  </span>
                </span>
                <!-- 购物车图标按钮 - 只有有价格时才显示 -->
                <i
                  v-if="config?.cart_enabled && getDisplayPrice(product)"
                  class="fas fa-shopping-cart cart-icon"
                  :class="{ 'adding': addingToCart === getProductKey(product) }"
                  @click.stop="handleCartClick(product)"
                />
              </div>
            </div>
          </div>
        </template>
      </div>

      <!-- 加载更多提示 -->
      <div
        v-if="loading && products.length > 0"
        class="loading-more"
      >
        <InlineLoading
          text="正在读取更多商品..."
          size="small"
        />
      </div>
      <div
        v-else-if="!hasMore && products.length > 0"
        class="no-more-data"
      >
        <div class="no-more-line">
          <span class="line" />
          <span class="text">
            <i class="fas fa-check-circle" />
            没有更多了
          </span>
          <span class="line" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { DEFAULT_CACHE_TTL } from '@/composables/usePageCache'
import { ref, computed, onActivated, onDeactivated, onMounted, onUnmounted, watch } from 'vue'
import { isNavigationFailure, NavigationFailureType, useRouter, useRoute } from 'vue-router'

import { getAggregatedProducts, getProducts, getPublicConfig } from '@/api/shop-public'
import { baseDataApi } from '@/api/base-data'
import { useCart, useLoadingState } from '@/composables'
import InlineLoading from '@/components/InlineLoading.vue'
import SectionLoading from '@/components/SectionLoading.vue'
import type { AggregatedProduct, Product, ShopConfig } from '@/api/shop-public'
import type { Brand, Color, MemoryOption, Model } from '@/types'
import { formatImageUrl, generateProductPlaceholder, formatAmount } from '@/utils/format'
import { logger } from '@/utils/logger'
import { useNotification } from '@/composables/useNotification'
import { sortOptionsByOrder } from '@/utils/option-sort'
import { useLatestRequest } from '@/composables/useLatestRequest'
const globalNotifications = useNotification()

// 定义组件名称，供 keep-alive 使用
defineOptions({
  name: 'MobileProducts'
})

const router = useRouter()
const route = useRoute()

// 数据
type ProductListItem = (Product & { first_phone_id?: number, memory_size?: string }) | AggregatedProduct

const products = ref<ProductListItem[]>([])
const brands = ref<Brand[]>([])
const memories = ref<MemoryOption[]>([])
const { loading } = useLoadingState(true)
const productsFailed = ref(false)
const colors = ref<Color[]>([])
const brandModels = ref<Model[]>([])
const loadingBrandModels = ref(false)
const searchExpanded = ref(false)
const modelRequests = useLatestRequest()
const productRequests = useLatestRequest()
const hasMore = ref(true)
const currentPage = ref(1)
const page_size = 20
const reloadSequence = ref(0) // 用于终止旧的分批加载流程
const config = ref<ShopConfig | null>(null) // 商城配置

// 购物车功能
const { addCartItem } = useCart()
const addingToCart = ref<string | null>(null)

const scrollToTop = () => {
  window.scrollTo({ top: 0, behavior: 'instant' })
}

// 滚动加载更多（带节流）
let scrollThrottleTimer: ReturnType<typeof setTimeout> | null = null
const handleScroll = () => {
  if (loading.value || !hasMore.value) {
    return
  }

  // 节流处理
  if (scrollThrottleTimer) return

  scrollThrottleTimer = setTimeout(() => {
    scrollThrottleTimer = null

    const scrollTop = window.scrollY || document.documentElement.scrollTop
    const windowHeight = window.innerHeight
    const documentHeight = document.documentElement.scrollHeight

    // 距离底部 200px 时触发加载
    if (scrollTop + windowHeight >= documentHeight - 200) {
      loadNextPage()
    }
  }, 100) // 100ms 节流
}

const loadNextPage = async () => {
  if (loading.value || !hasMore.value) {
    return
  }

  const nextPage = currentPage.value + 1
  await loadProducts(nextPage, true)
}

type ProductFilters = {
  brand_id: number | null
  model_id: number | null
  color_id: number | null
  memory_id: number | null
  is_new: boolean | null
  condition_grade: string | null
  search: string
}

const createDefaultFilters = (): ProductFilters => ({
  brand_id: null,
  model_id: null,
  color_id: null,
  memory_id: null,
  is_new: null,
  condition_grade: null,
  search: ''
})

const parseNumberQuery = (value: unknown): number | null => {
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = parseInt(value, 10)
    return Number.isNaN(parsed) ? null : parsed
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  return null
}

const parseBooleanQuery = (value: unknown): boolean | null => {
  if (value === undefined || value === null || value === '') {
    return null
  }

  if (typeof value === 'boolean') {
    return value
  }

  if (typeof value === 'string') {
    if (value === 'true') return true
    if (value === 'false') return false
  }

  return null
}

const getFiltersFromRouteQuery = (query: Record<string, unknown>) => {
  const nextFilters = createDefaultFilters()

  nextFilters.brand_id = parseNumberQuery(query.brand_id)
  nextFilters.model_id = parseNumberQuery(query.model_id)
  nextFilters.color_id = parseNumberQuery(query.color_id)
  nextFilters.memory_id = parseNumberQuery(query.memory_id)
  nextFilters.is_new = parseBooleanQuery(query.is_new)
  nextFilters.condition_grade = typeof query.condition_grade === 'string' && query.condition_grade.trim()
    ? query.condition_grade
    : null
  nextFilters.search = typeof query.search === 'string' ? query.search.trim() : ''

  return nextFilters
}

const filters = computed(() => getFiltersFromRouteQuery(route.query))
const draftFilters = ref<ProductFilters>({ ...filters.value })
const draftProductType = computed({
  get: () => draftFilters.value.is_new ?? 'all',
  set: (value: boolean | 'all') => { draftFilters.value.is_new = value === 'all' ? null : value }
})
const selectedBrandName = computed(() => brands.value.find(brand => brand.id === draftFilters.value.brand_id)?.name || '全部品牌')
const getMemoryLabel = (memory: MemoryOption) => memory.size || memory.name || ''

const selectBrand = async (brandId: number | null) => {
  if (draftFilters.value.brand_id === brandId) {
    searchExpanded.value = !searchExpanded.value
    if (!searchExpanded.value) return
  } else {
    draftFilters.value.brand_id = brandId
    draftFilters.value.model_id = null
    searchExpanded.value = true
  }

  await applyFilters()
}

const resetFilters = async () => {
  draftFilters.value = { ...createDefaultFilters(), brand_id: draftFilters.value.brand_id }
  await applyFilters()
}

const applyFilters = async () => {
  const selected = draftFilters.value
  const query: Record<string, string> = {}
  if (selected.brand_id) query.brand_id = String(selected.brand_id)
  if (selected.model_id) query.model_id = String(selected.model_id)
  if (selected.color_id) query.color_id = String(selected.color_id)
  if (selected.memory_id) query.memory_id = String(selected.memory_id)
  if (selected.is_new !== null) query.is_new = String(selected.is_new)
  scrollToTop()
  const failure = await router.replace({ path: route.path, query })
  if (isNavigationFailure(failure, NavigationFailureType.duplicated)) {
    await reloadProductsByRoute()
  }
}

const loadInitialPages = async (sequence: number) => {
  const targetPages = 3 // 自动加载前3页

  for (let i = 2; i <= targetPages; i++) {
    if (sequence !== reloadSequence.value || !hasMore.value) {
      break
    }

    if (!await loadProducts(i, true) || sequence !== reloadSequence.value) {
      break
    }

    await new Promise(resolve => setTimeout(resolve, 100))
  }
}

const loadBrands = async () => {
  try {
    brands.value = await baseDataApi.getPublicBrands(true)
  } catch (error) {
    logger.error('获取品牌列表失败:', error)
  }
}

const loadSearchOptions = async () => {
  const [colorResult, memoryResult] = await Promise.allSettled([
    baseDataApi.getPublicColors(),
    baseDataApi.getPublicMemories()
  ])
  if (colorResult.status === 'fulfilled') {
    colors.value = colorResult.value
  } else {
    logger.error('获取颜色列表失败:', colorResult.reason)
  }
  if (memoryResult.status === 'fulfilled') {
    memories.value = sortOptionsByOrder(memoryResult.value, { labelKeys: ['size', 'name'] })
  } else {
    logger.error('获取内存列表失败:', memoryResult.reason)
  }
}

watch(() => draftFilters.value.brand_id, async brandId => {
  const request = modelRequests.nextRequest()
  brandModels.value = []
  loadingBrandModels.value = brandId !== null
  if (brandId === null) return

  try {
    const models = await baseDataApi.getPublicModels(brandId, false, { signal: request.signal })
    if (request.isLatest()) brandModels.value = models
  } catch (error) {
    if (request.isLatest()) logger.error('获取型号列表失败:', error)
  } finally {
    if (request.isLatest()) loadingBrandModels.value = false
  }
}, { immediate: true })

// 获取商城配置
const loadConfig = async () => {
  try {
    const data = await getPublicConfig()
    config.value = data
  } catch (error) {
    logger.error('获取配置失败:', error)
  }
}

// 全新和混合结果保留模板聚合，二手机逐台展示。
const loadProducts = async (page = 1, append = false) => {
  const request = productRequests.nextRequest()
  if (!append) productsFailed.value = false
  const { brand_id, model_id, color_id, memory_id, is_new, condition_grade, search } = filters.value
  const params = {
    page,
    page_size,
    brand_id: brand_id ?? undefined,
    model_id: model_id ?? undefined,
    color_id: color_id ?? undefined,
    memory_id: memory_id ?? undefined,
    is_new: is_new ?? undefined,
    condition_grade: condition_grade ?? undefined,
    search: search || undefined
  }
  loading.value = true

  try {
    const readProducts = is_new === false ? getProducts : getAggregatedProducts
    const response = await readProducts(params, { signal: request.signal })
    if (!request.isLatest()) return false

    if (append) {
      products.value.push(...response.data)
    } else {
      products.value = response.data
    }
    hasMore.value = response.page * response.page_size < response.total
    currentPage.value = response.page
    return true
  } catch (error) {
    if (request.isLatest()) {
      if (!append) productsFailed.value = true
      logger.error('获取商品列表失败:', error)
    }
    return false
  } finally {
    if (request.isLatest()) loading.value = false
  }
}

// 判断是否为聚合商品
const isProductAggregated = (product: ProductListItem): product is AggregatedProduct => {
  return 'product_key' in product || 'template_id' in product || 'template_name' in product
}

// 获取商品唯一标识
const getProductKey = (product: ProductListItem) => {
  if (isProductAggregated(product)) {
    return `agg_${product.product_key || product.template_id}`
  }
  return `prod_${product.id}`
}

// 默认占位图（使用品牌、型号、颜色、内存生成SVG占位图 - 横向布局）
const getProductMemoryName = (product: ProductListItem): string => {
  return product.memory_name?.trim() || ('memory_size' in product ? product.memory_size?.trim() || '' : '')
}

const generatePlaceholderImage = (product: ProductListItem): string => {
  if (!product) return DEFAULT_PLACEHOLDER
  return generateProductPlaceholder({
    brand: product.brand_name || '',
    model: product.model_name || '',
    color: product.color_name || '',
    memory: isProductUsed(product) ? getProductMemoryName(product) : '',
    size: 200,
    layout: 'horizontal'
  })
}

// 默认占位图（SVG格式，避免额外请求）
const DEFAULT_PLACEHOLDER = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"%3E%3Crect width="200" height="200" fill="%23f5f5f5"/%3E%3Ctext x="50%25" y="50%25" text-anchor="middle" dy=".3em" fill="%23999" font-size="16"%3E%E6%97%A0%E5%9B%BE%E7%89%87%3C/text%3E%3C/svg%3E'

// 获取商品图片
const getProductImage = (product: ProductListItem) => {
  if (!product) {
    return DEFAULT_PLACEHOLDER
  }
  // 如果有图片URL，直接返回
  if (product.main_image) {
    const resolvedImageUrl = formatImageUrl(product.main_image)
    if (resolvedImageUrl) {
      return resolvedImageUrl
    }
  }
  // 没有图片时，使用生成的占位图
  return generatePlaceholderImage(product)
}

// 处理图片加载错误
const handleImageError = (event: Event) => {
  const img = event.target as HTMLImageElement
  // 避免重复设置占位图
  if (!img.dataset.placeholderUsed) {
    const product = (img as HTMLImageElement & { _product?: ProductListItem })._product
    if (product) {
      img.src = generatePlaceholderImage(product)
      img.dataset.placeholderUsed = 'true'
    } else if (!img.src.includes('data:image/svg+xml')) {
      img.src = DEFAULT_PLACEHOLDER
    }
  }
}

// 判断是否为二手机
const isProductUsed = (product: ProductListItem) => {
  if (!product) return false

  // 聚合商品：检查 is_new 字段（可能是数字或字符串）
  if (isProductAggregated(product)) {
    const isNewVal = product.is_new
    const isNewNum = Number(isNewVal)
    return isNewNum === 0
  }
  // 普通商品：检查 is_new 字段
  const isNewVal = product.is_new
  const isNewNum = Number(isNewVal)
  return isNewNum === 0
}

// 获取商品显示价格
const getDisplayPrice = (product: ProductListItem) => {
  if (!product) return null

  if (isProductAggregated(product)) {
    // 聚合商品：检查 min_price
    return product.min_price || null
  } else {
    // 普通商品：检查 sale_price
    return (product as Product).sale_price || null
  }
}

// 处理购物车图标点击
const handleCartClick = async (product: ProductListItem) => {
  // 全新机需要找到对应的商品
  if (isProductAggregated(product) && product.template_id) {
    addingToCart.value = getProductKey(product)
    try {
      // 使用模板商品API获取详细信息
      const { getTemplatePhones } = await import('@/api/shop-public')
      const response = await getTemplatePhones(product.template_id)
      const phones = response || []

      if (phones && phones.length > 0) {
        // 获取第一个有库存的商品
        const availablePhone = phones.find(p => p.status === 'in_stock')

        if (availablePhone) {
          const result = await addCartItem(availablePhone.id, 1)
          if (result.success) globalNotifications.success('已加入购物车')
          else globalNotifications.error(result.message || '加入购物车失败')
        } else {
          globalNotifications.warning('该商品暂无库存')
        }
      } else {
        globalNotifications.warning('该商品暂无库存')
      }
    } catch (error) {
      logger.error('加入购物车失败:', error)
      globalNotifications.error('加入购物车失败')
    } finally {
      addingToCart.value = null
    }
    return
  }

  // 二手机直接加入购物车
  const phoneId = isProductAggregated(product) ? undefined : (product.first_phone_id || product.id)
  if (!phoneId) return
  addingToCart.value = getProductKey(product)
  try {
    const result = await addCartItem(phoneId, 1)
    if (result.success) globalNotifications.success('已加入购物车')
    else globalNotifications.error(result.message || '加入购物车失败')
  } catch (error) {
    logger.error('加入购物车失败:', error)
    globalNotifications.error('加入购物车失败')
  } finally {
    addingToCart.value = null
  }
}

// 跳转详情
const goDetail = (product: ProductListItem) => {
  // 判断是否为全新机聚合商品（有 template_id）
  if (isProductAggregated(product) && product.template_id) {
    // 全新机：跳转到聚合商品详情页，使用新的路由 /m/product/new/:id
    router.push(`/m/product/new/${product.template_id}`)
  } else {
    // 二手机：跳转到普通商品详情页，使用 phone ID
    const phoneId = product.first_phone_id ?? ('id' in product ? product.id : undefined)
    if (!phoneId) return
    router.push(`/m/product/${phoneId}`)
  }
}

let loadedAt = 0
const reloadProductsByRoute = async () => {
  loadedAt = Date.now()
  const sequence = ++reloadSequence.value
  products.value = []
  currentPage.value = 1
  hasMore.value = true
  if (!await loadProducts(1) || sequence !== reloadSequence.value) {
    return
  }
  await loadInitialPages(sequence)
}

onMounted(() => {
  void loadConfig()
  void loadBrands()
  void loadSearchOptions()
})

onActivated(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
})

onDeactivated(() => {
  window.removeEventListener('scroll', handleScroll)
  if (scrollThrottleTimer) {
    clearTimeout(scrollThrottleTimer)
    scrollThrottleTimer = null
  }
})

onUnmounted(() => {
  reloadSequence.value += 1
})

let displayedListPath: string | undefined
watch(() => route.name === 'MobileProducts' ? route.fullPath : undefined, fullPath => {
  if (!fullPath) return
  if (fullPath === displayedListPath) {
    if (loading.value || (!productsFailed.value && Date.now() - loadedAt < DEFAULT_CACHE_TTL.DYNAMIC)) return
    void loadConfig()
  }

  displayedListPath = fullPath
  draftFilters.value = { ...filters.value }
  void reloadProductsByRoute()
}, { immediate: true })
</script>

<style scoped lang="scss">
.product-list-page {
  min-height: 100vh;
  background: var(--tf-color-surface-soft);
  isolation: isolate;
}
</style>

<style scoped lang="scss">
/* 商品搜索 */
.brands-section {
  background: var(--color-bg-white);
  position: sticky;
  top: var(--tf-shop-header-height);
  z-index: var(--tf-z-sidebar);
  padding: var(--tf-space-2) var(--tf-space-4);

  .brands-row {
    display: flex;
    align-items: center;
    gap: var(--tf-space-2);
  }

  .brands-label {
    flex: none;
    font-size: var(--tf-type-scale-14);
    font-weight: 600;
    white-space: nowrap;
  }

  .brands-scroll {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    padding-bottom: calc(var(--tf-space-1) / 2);

    &::-webkit-scrollbar {
      display: none;
    }
  }

  .brands-list {
    display: inline-flex;
    align-items: stretch;
    min-width: max-content;
    gap: var(--tf-space-2);
  }

  .brands-list,
  .brand-search-actions {
    > :deep(.el-button + .el-button) {
      margin-inline-start: 0;
    }
  }

  .brand-item {
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    transition: transform var(--tf-motion-fast) var(--tf-motion-ease-standard);

    span {
      max-width: 84px;
      font-size: var(--tf-type-scale-12);
      line-height: 1;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    &:active {
      transform: scale(0.97);
    }
  }

  .brand-search-panel {
    margin-top: var(--tf-space-3);
    padding: var(--tf-space-3);
    border-radius: var(--tf-radius-panel);
    background: linear-gradient(180deg, var(--tf-color-amber-surface) 0%, var(--color-bg-white) 100%);
    border: 1px solid var(--tf-color-warning-legacy);
  }

  .brand-search-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--tf-space-2);
    margin-bottom: var(--tf-space-2);
  }

  .brand-search-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--tf-type-scale-14);
    color: var(--text-primary);
  }

  .brand-search-actions {
    display: flex;
    flex: none;
    gap: var(--tf-space-1);
  }

  .brand-search-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--tf-space-2);
  }

  .brand-field {
    display: grid;
    gap: var(--tf-space-1);
    min-width: 0;

    label {
      font-size: var(--tf-type-scale-12);
      color: var(--text-muted);
    }
  }
}

</style>

<style scoped lang="scss">
// 商品列表
.product-list {
  padding: 8px;

  .products {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }

  .product-card {
    background: var(--color-bg-white);
    border-radius: 8px;
    overflow: hidden;
    cursor: pointer;

      .product-image {
        position: relative;
        width: 100%;
        padding-top: 100%;
        background: var(--tf-color-surface-soft);

      img {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        object-fit: cover;
      }

      .tag-used {
        position: absolute;
        top: 8px;
        left: 8px;
        background: rgba(255, 107, 0, 0.9);
        color: var(--color-bg-white);
        font-size: var(--tf-type-scale-10);
        padding: 2px 6px;
        border-radius: 4px;
      }

      .tag-new {
        position: absolute;
        top: 8px;
        left: 8px;
        background: linear-gradient(135deg, var(--tf-color-indigo-brand) 0%, var(--tf-color-purple-brand) 100%);
        color: var(--color-bg-white);
        font-size: var(--tf-type-scale-10);
        padding: 2px 6px;
        border-radius: 4px;
      }
    }

    .product-info {
      padding: 8px;

.product-title {
        font-size: var(--tf-type-scale-14);
        font-weight: 500;
        color: var(--text-primary);
        margin: 0 0 8px;
        line-height: 1.4;
        min-height: 20px;

        span {
          font-weight: normal;
        }
      }

      .product-footer {
        display: flex;
        align-items: center;
        justify-content: space-between;

        .product-price {
          display: flex;
          align-items: baseline;
          gap: 4px;

          .price-label {
            font-size: var(--tf-type-scale-11);
            color: var(--text-muted);
            font-weight: normal;
          }

          .price-value {
            font-size: var(--tf-type-scale-17);
            font-weight: 600;
            color: var(--tf-color-accent-pink);
            letter-spacing: -0.3px;

            &.price-inquire {
              font-size: var(--tf-type-scale-15);
              color: var(--tf-color-accent-orange);
              font-weight: 500;
            }
          }
        }

        .cart-icon {
          font-size: var(--tf-type-scale-18);
          color: var(--tf-color-accent-orange);
          cursor: pointer;
          padding: 4px;
          transition: all 0.2s;

          &:hover {
            color: var(--tf-color-orange-dark);
            transform: scale(1.1);
          }

          &:active {
            transform: scale(0.95);
          }

          &.adding {
            animation: rotate 1s linear infinite;
            color: var(--text-muted);
          }
        }

        .product-grade {
          font-size: var(--tf-type-scale-11);
          color: var(--tf-color-accent-green);
          background: rgba(0, 200, 83, 0.1);
          padding: 2px 6px;
          border-radius: 4px;
        }
      }
    }
  }

  // 加载更多样式
  .loading-more {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 16px;
    color: var(--text-muted);
    font-size: var(--tf-type-scale-14);

    .el-icon {
      font-size: var(--tf-type-scale-18);
    }
  }

  // 没有更多数据样式
  .no-more-data {
    padding: 20px 16px;

    .no-more-line {
      display: flex;
      align-items: center;
      gap: 12px;

      .line {
        flex: 1;
        height: 1px;
        background: linear-gradient(to right, transparent, var(--tf-color-gray-material-300), transparent);
      }

      .text {
        display: flex;
        align-items: center;
        gap: 6px;
        color: var(--text-muted);
        font-size: var(--tf-type-scale-13);
        white-space: nowrap;

        i {
          color: var(--tf-color-green-material);
          font-size: var(--tf-type-scale-14);
        }
      }
    }
  }
}

@keyframes rotate {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

</style>
