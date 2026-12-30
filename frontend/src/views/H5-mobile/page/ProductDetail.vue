<!--
  ProductDetail - H5商品详情页
  功能：商品图片轮播、信息展示、验机报告、加入购物车/立即购买
-->
<template>
  <div class="product-detail-page">
    <SectionLoading
      v-if="loading"
      text="加载商品详情中..."
      size="large"
    />

    <div
      v-else-if="product"
      class="detail-content"
    >
      <!-- 图片/视频轮播 -->
      <div class="image-swiper-section">
        <swiper
          :modules="[SwiperPagination, SwiperZoom]"
          class="image-swiper"
          @slide-change="handleSlideChange"
        >
          <swiper-slide
            v-for="(image, index) in product.images"
            :key="index"
          >
            <div class="swiper-zoom-container">
              <video
                v-if="isVideoMedia(image)"
                :src="getImageUrl(image.image_url)"
                controls
                playsinline
                autoplay
                muted
                class="media-item"
              />
              <Image
                v-else
                :src="image.image_url"
                :alt="`${product.brand_name} ${product.model_name} 图片${index + 1}`"
                mode="eager"
                class="media-item"
              />
            </div>
            <!-- 视频标记 -->
            <div
              v-if="isVideoMedia(image)"
              class="media-video-label"
            >
              <i class="fas fa-video" /> 验机视频
            </div>
          </swiper-slide>
        </swiper>
        <div
          v-if="product.images && product.images.length > 0"
          class="image-count"
        >
          {{ currentImageIndex + 1 }} / {{ product.images.length }}
        </div>
      </div>

      <!-- 价格和标题 -->
      <div class="price-section">
        <div class="price-row">
          <div class="price-summary">
            <span class="price-label">销售价</span>
            <span
              v-if="displaySalePrice !== null"
              class="price"
            >¥{{ formatAmount(displaySalePrice) }}</span>
            <span
              v-else
              class="price inquire"
            >电询</span>
            <span
              v-if="Number(product.is_new) === 0"
              class="tag-used"
            >二手</span>
          </div>
          <div
            v-if="Number(product.is_new) === 0"
            class="product-share-actions"
          >
            <el-button
              class="tf-button--neutral tf-button--compact"
              :loading="downloadingImages"
              :disabled="downloadableImages.length === 0"
              @click="downloadProductImages"
            >
              {{ downloadingImages ? `下载 ${downloadProgress}` : '保存图片' }}
            </el-button>
            <el-button
              class="tf-button--neutral tf-button--compact"
              :loading="copyingProductInfo"
              @click="copyProductInfo"
            >
              复制信息
            </el-button>
          </div>
        </div>
        <h1
          class="product-title"
          :class="{ 'product-title--used': !product.is_new }"
        >
          <template
            v-for="(item, index) in productTitleItems"
            :key="`${item}-${index}`"
          >
            <span
              v-if="index > 0"
              class="title-separator"
            >|</span>
            <span class="title-item">{{ item }}</span>
          </template>
        </h1>
      </div>

      <!-- 规格信息 -->
      <div class="specs-section">
        <h3 class="section-title">
          📱 机器参数
        </h3>
        <div class="specs-grid">
          <div
            v-for="spec in machineSpecItems"
            :key="spec.label"
            class="spec-card"
          >
            <div class="spec-card-title">
              {{ spec.label }}
            </div>
            <div class="spec-card-value">
              {{ spec.value }}
            </div>
          </div>
        </div>
      </div>

      <!-- 商家描述（备注） -->
      <div
        v-if="product.remarks"
        class="merchant-description-section"
      >
        <h3 class="section-title">
          💬 商家描述
        </h3>
        <div class="description-content">
          <p>{{ product.remarks }}</p>
        </div>
      </div>

      <!-- 验机报告 -->
      <div
        v-if="hasInspectionReport"
        class="inspection-section"
      >
        <h3 class="section-title">
          📊 验机报告
        </h3>
        <div class="inspection-content">
          <div class="inspection-grid">
            <div
              v-for="item in inspectionItems"
              :key="item.label"
              class="inspection-item"
            >
              <IconRenderer :icon="item.icon" />
              <div class="item-content">
                <span class="item-label">{{ item.label }}</span>
                <span
                  class="item-value"
                  :class="item.className"
                >{{ item.value }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <!-- 默认验机报告（无验机信息时显示） -->
      <div
        v-else-if="!product.is_new"
        class="inspection-section"
      >
        <h3 class="section-title">
          📊 验机报告
        </h3>
        <div class="inspection-content">
          <div
            v-if="displayConditionText"
            class="inspection-grid"
          >
            <div class="inspection-item">
              <i class="fas fa-star" />
              <div class="item-content">
                <span class="item-label">成色</span>
                <span class="item-value condition-grade">{{ displayConditionText }}</span>
              </div>
            </div>
          </div>
          <div class="inspection-empty">
            {{ inspectionEmptyText }}
          </div>
        </div>
      </div>

      <!-- 商品详情 -->
      <div class="detail-section">
        <h3 class="section-title">
          📝 商品详情
        </h3>
        <div class="detail-content-inner">
          <p v-if="product.is_new">
            保修说明：全新机保修1年，人为损坏不保修
          </p>
          <p v-else>
            保修说明：二手机保修1月，人为损坏不保修
          </p>
          <p v-if="product.store_address">
            门店地址：{{ product.store_address }}
          </p>
          <p v-if="product.store_phone">
            联系电话：<a :href="`tel:${product.store_phone}`">{{ product.store_phone }}</a>
          </p>
        </div>
      </div>
    </div>

    <!-- 底部操作栏 -->
    <div
      v-if="product"
      class="bottom-bar"
    >
      <!-- 购买按钮组 - 根据direct_buy_enabled控制显示 -->
      <template v-if="config.direct_buy_enabled">
        <el-button
          v-if="config.cart_enabled"
          class="cart-btn tf-button--h5-action tf-button--h5-action-neutral"
          @click="handleAddToCart"
        >
          <i class="fas fa-cart-plus" />
          加入购物车
        </el-button>
        <el-button
          type="primary"
          class="buy-btn tf-button--h5-action tf-button--h5-action-primary"
          :class="{ 'full-width': !config.cart_enabled }"
          @click="handleBuyNow"
        >
          立即购买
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

    <!-- 内存选择弹窗 -->
    <MobileDialog
      v-model="showMemoryDialog"
      title="选择内存规格"
      :close-on-click-modal="false"
      dialog-class="memory-dialog"
      :show-default-footer="false"
    >
      <SectionLoading
        v-if="loadingMemories"
        text="正在读取商品规格..."
      />
      <div
        v-else-if="memoryOptions.length > 0"
        class="memory-options"
      >
        <div
          v-for="option in memoryOptions"
          :key="option.phone_id"
          class="memory-option"
          :class="{ selected: selectedPhone?.phone_id === option.phone_id }"
          @click="selectMemory(option)"
        >
          <div class="memory-info">
            <span class="memory-name">{{ option.memory_name }}</span>
            <span class="memory-price">¥{{ formatAmount(option.sale_price) }}</span>
          </div>
          <div class="memory-store">
            <span class="store-name">{{ option.store_name }}</span>
            <span
              v-if="option.quality_grade"
              class="quality-grade"
            >{{ option.quality_grade }}成</span>
          </div>
        </div>
      </div>
      <DataEmptyState
        v-else
        description="暂无其他规格"
      />

      <template #footer>
        <div class="tf-dialog-actions">
          <el-button
            type="default"
            @click="showMemoryDialog = false"
          >
            取消
          </el-button>
          <el-button
            type="primary"
            :disabled="!selectedPhone"
            @click="confirmMemorySelection"
          >
            确认选择
          </el-button>
        </div>
      </template>
    </MobileDialog>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { Swiper, SwiperSlide } from 'swiper/vue'
import { Pagination, Zoom } from 'swiper/modules'

import SectionLoading from '@/components/SectionLoading.vue'
import 'swiper/css'
import 'swiper/css/pagination'
import { downloadUsedProductImage, getProductDetail, getPublicConfig, getProducts, type Product } from '@/api/shop-public'
import { useCart, useClipboard } from '@/composables'
import { formatDate, formatImageUrl, formatAmount } from '@/utils/format'
import Image from '@/components/Image.vue'
import type { ProductDetail, ShopConfig } from '@/api/shop-public'
import { storage } from '@/services/storage'
import { H5_STORAGE_KEYS } from '@/constants/storage'
import { logger } from '@/utils/logger'
import { getRequestErrorMessage } from '@/utils/api-response'
import { isDeviceIMEI } from '@/utils/device-identifier'
import { isVideoMedia } from '@/utils/media'
import { useNotification } from '@/composables/useNotification'
import { useLatestRequest } from '@/composables/useLatestRequest'
const globalNotifications = useNotification()

const SwiperPagination = Pagination
const SwiperZoom = Zoom

const router = useRouter()
const route = useRoute()

interface Props {
  productId?: number
  initialProduct?: ProductDetail
}

const props = defineProps<Props>()

// 购物车功能
const { addCartItem } = useCart()

// 获取图片 URL - 使用统一的图片URL处理函数
const getImageUrl = (imageUrl: string): string => {
  if (!imageUrl) return ''
  return formatImageUrl(imageUrl)
}

// 数据
const product = ref<ProductDetail | null>(null)
const loading = ref(true)
const loadSequence = ref(0)
const currentImageIndex = ref(0)
const shopConfig = ref<Partial<ShopConfig>>({})
const config = ref({ cart_enabled: true, direct_buy_enabled: true })
const downloadRequests = useLatestRequest()
const downloadingImages = ref(false)
const downloadProgress = ref('')
const { copy: copyText, copying: copyingProductInfo } = useClipboard()
const downloadableImages = computed(() => (product.value?.images ?? []).filter(image => (
  Number.isSafeInteger(image.id) && image.id > 0 && image.image_url && !isVideoMedia(image)
)))

// 内存选择相关
const showMemoryDialog = ref(false)
const loadingMemories = ref(false)
type MemoryProduct = Product & { phone_id?: number, memory_name?: string, is_current?: boolean }
const memoryOptions = ref<MemoryProduct[]>([])
const selectedPhone = ref<MemoryProduct | null>(null)
const pendingAction = ref<'cart' | 'buy' | null>(null)

const normalizeText = (value: unknown): string => {
  return typeof value === 'string' ? value.trim() : ''
}

const getConditionText = (target?: Partial<ProductDetail> | null): string => {
  if (!target || target.is_new) {
    return ''
  }

  const conditionGrade = normalizeText((target as ProductDetail & { condition_grade?: string }).condition_grade)
  if (conditionGrade) {
    return conditionGrade
  }

  if (target.inspection?.condition_grade) {
    const inspectionCondition = normalizeText(target.inspection.condition_grade)
    if (inspectionCondition) {
      return inspectionCondition
    }
  }

  if (target.quality_grade !== null && target.quality_grade !== undefined && `${target.quality_grade}`.trim()) {
    return `${target.quality_grade}成新`
  }

  return ''
}

const getDisplayValue = (value: unknown, fallback = '-'): string => {
  const normalizedValue = normalizeText(value)
  return normalizedValue || fallback
}

const copyProductInfo = async () => {
  const current = product.value
  if (!current || Number(current.is_new) !== 0) return
  const fields = [
    ['品牌', current.brand_name],
    ['型号', current.model_name],
    ['颜色', current.color_name],
    ['内存', current.memory_name],
    ['成色', getConditionText(current)],
    ['版本', current.inspection?.model_version],
    ['系统', current.inspection?.system_version],
    ['备注', current.remarks]
  ]
  const text = fields.map(([label, value]) => `${label}：${getDisplayValue(value).replace(/[\r\n]+\s*/g, ' ')}`).join('\n')
  try {
    await copyText(text)
    globalNotifications.success('商品信息已复制')
  } catch {
    globalNotifications.error('复制失败，请重试')
  }
}

const productImageFilename = (productId: number, imageUrl: string, index: number) => {
  const extension = /\.(jpe?g|png|gif|webp|ico)(?:[?#]|$)/i.exec(imageUrl)?.[1]?.toLowerCase()
  return `商品-${productId}-图片-${String(index + 1).padStart(2, '0')}${extension ? `.${extension}` : ''}`
}

const downloadProductImages = async () => {
  const current = product.value
  const images = downloadableImages.value
  if (!current || Number(current.is_new) !== 0 || !images.length || downloadingImages.value) return

  const request = downloadRequests.nextRequest()
  downloadingImages.value = true
  let started = 0
  try {
    for (const [index, image] of images.entries()) {
      downloadProgress.value = `${index + 1}/${images.length}`
      try {
        await downloadUsedProductImage(current.id, image.id, productImageFilename(current.id, image.image_url, index), request.signal)
        started += 1
      } catch (error) {
        if (!request.isLatest()) return
        logger.warn('商品图片下载失败:', error instanceof Error ? error.message : '未知错误')
      }
      if (!request.isLatest()) return
    }
    if (started === images.length) {
      globalNotifications.success(`已发起 ${started} 张图片下载`, {
        customClass: 'tf-message--single-line'
      })
    } else {
      globalNotifications.warning(`已发起 ${started} 张图片下载，${images.length - started} 张失败`)
    }
  } finally {
    if (request.isLatest()) downloadingImages.value = false
  }
}

const getWarrantyText = (inspection?: ProductDetail['inspection']): string => {
  if (!inspection) {
    return ''
  }

  if (inspection.is_warranty_expired === true) {
    return '已过保'
  }

  return inspection.warranty_date ? formatDate(inspection.warranty_date) : ''
}

const displaySalePrice = computed(() => {
  const currentProduct = product.value
  if (!currentProduct) {
    return null
  }

  const candidatePrices = [currentProduct.actual_sale_price, currentProduct.sale_price]
  for (const price of candidatePrices) {
    const numericPrice = typeof price === 'number' ? price : Number(price)
    if (!Number.isNaN(numericPrice) && numericPrice > 0) {
      return numericPrice
    }
  }

  return null
})

const displayConditionText = computed(() => getConditionText(product.value))

const productTitleItems = computed(() => {
  const currentProduct = product.value
  if (!currentProduct) {
    return []
  }

  return [
    normalizeText(currentProduct.brand_name),
    normalizeText(currentProduct.model_name),
    normalizeText(currentProduct.color_name),
    normalizeText(currentProduct.memory_name),
    displayConditionText.value
  ].filter(Boolean)
})

const machineSpecItems = computed(() => {
  const currentProduct = product.value
  if (!currentProduct) {
    return []
  }

  const items = [
    { label: '品牌', value: getDisplayValue(currentProduct.brand_name) },
    { label: '型号', value: getDisplayValue(currentProduct.model_name) },
    { label: '颜色', value: getDisplayValue(currentProduct.color_name) },
    { label: '内存', value: getDisplayValue(currentProduct.memory_name) },
    {
      label: '上架时间',
      value: currentProduct.created_at ? formatDate(currentProduct.created_at) : '-'
    }
  ]

  if (!currentProduct.is_new) {
    items.splice(4, 0, {
      label: '成色',
      value: displayConditionText.value || '-'
    })
  }

  if (currentProduct.serial_number) {
    items.push({
      label: '序列号',
      value: maskDeviceIdentifier(currentProduct.serial_number)
    })
  }

  const imei = normalizeText(currentProduct.imei)
  if (Number(currentProduct.is_new) === 0 && isDeviceIMEI(imei)) {
    items.push({ label: 'IMEI', value: maskDeviceIdentifier(imei) })
  }

  return items
})

const inspectionItems = computed(() => {
  const currentProduct = product.value
  if (!currentProduct || currentProduct.is_new) {
    return []
  }

  const items: Array<{ icon: string; label: string; value: string; className?: string }> = []

  if (displayConditionText.value) {
    items.push({
      icon: 'fas fa-star',
      label: '成色',
      value: displayConditionText.value,
      className: 'condition-grade'
    })
  }

  if (currentProduct.inspection?.battery_status) {
    items.push({
      icon: 'fas fa-battery-three-quarters',
      label: '电池',
      value: formatBattery(currentProduct.inspection.battery_status)
    })
  }

  if (currentProduct.inspection?.screen_condition_text) {
    items.push({
      icon: 'fas fa-mobile-alt',
      label: '屏幕',
      value: currentProduct.inspection.screen_condition_text
    })
  }

  if (currentProduct.inspection?.model_version) {
    items.push({
      icon: 'fas fa-tag',
      label: '版本',
      value: currentProduct.inspection.model_version
    })
  }

  const warrantyText = getWarrantyText(currentProduct.inspection)
  if (warrantyText) {
    items.push({
      icon: 'fas fa-shield-alt',
      label: '保修',
      value: warrantyText
    })
  }

  if (currentProduct.inspection?.system_version) {
    items.push({
      icon: 'fas fa-cog',
      label: '系统',
      value: currentProduct.inspection.system_version
    })
  }

  return items
})

const hasInspectionReport = computed(() => inspectionItems.value.length > 0)
const inspectionEmptyText = computed(() => {
  return displayConditionText.value
    ? '暂未上传完整验机报告，其余项目待补充。'
    : '暂未上传验机报告。'
})

// 格式化电池健康度
const formatBattery = (battery: unknown) => {
  if (!battery) return ''
  // 如果是纯数字，添加%符号
  const numValue = typeof battery === 'number' ? battery : Number.parseInt(String(battery), 10)
  if (!isNaN(numValue) && numValue > 0) {
    return `${numValue}%`
  }
  // 如果是其他文本（如"电池更换新"），直接返回
  return battery.toString()
}

const maskDeviceIdentifier = (identifier: string) => {
  if (identifier.length <= 8) return identifier
  return `${identifier.slice(0, 4)}****${identifier.slice(-4)}`
}

// 切换slide时暂停所有视频
const handleSlideChange = (swiper: { activeIndex: number }) => {
  currentImageIndex.value = swiper.activeIndex

  // 暂停所有非当前slide的视频
  const swiperContainer = document.querySelector('.image-swiper') as Element | null
  if (swiperContainer) {
    const allVideos = Array.from(swiperContainer.querySelectorAll('video')) as HTMLVideoElement[]
    allVideos.forEach((video, index) => {
      if (index !== swiper.activeIndex) {
        video.pause()
      }
    })

    // 如果当前slide是视频，自动播放
    const currentSlide = product.value?.images[swiper.activeIndex]
    if (isVideoMedia(currentSlide)) {
      const currentVideo = allVideos[swiper.activeIndex] as HTMLVideoElement
      if (currentVideo) {
        currentVideo.play().catch(() => {
          // 自动播放可能需要用户交互
        })
      }
    }
  }
}

const resolvedProductId = computed(() => {
  const rawId = props.productId ?? route.params.id

  if (typeof rawId === 'number') {
    return Number.isFinite(rawId) ? rawId : null
  }

  if (typeof rawId === 'string') {
    const parsedId = Number.parseInt(rawId, 10)
    return Number.isNaN(parsedId) ? null : parsedId
  }

  return null
})

const resetDetailState = () => {
  downloadRequests.cancelLatest()
  downloadingImages.value = false
  product.value = null
  currentImageIndex.value = 0
  showMemoryDialog.value = false
  loadingMemories.value = false
  memoryOptions.value = []
  selectedPhone.value = null
  pendingAction.value = null
}

// 获取商品详情
const loadProduct = async (id = resolvedProductId.value) => {
  const sequence = ++loadSequence.value

  if (!id) {
    resetDetailState()
    if (sequence === loadSequence.value) {
      loading.value = false
      globalNotifications.error('商品参数错误')
    }
    return
  }

  loading.value = true
  try {
    const response = props.initialProduct && props.productId === id ? { ...props.initialProduct } : await getProductDetail(id)
    if (sequence !== loadSequence.value) {
      return
    }

    const data = response

    // 确保 images 字段始终是数组
    if (data) {
      if (!Array.isArray(data.images)) {
        data.images = []
      }
      // 确保每个 image 对象有必要的字段
      data.images = data.images.map((img, index: number) => {
        if (typeof img === 'string') {
          // 如果是字符串（模板商品旧格式），转换为对象格式
          return {
            id: index,
            image_url: img,
            image_type: 'other',
            is_primary: index === 0
          }
        }
        return img
      })

      if (data.images.length === 0 && data.main_image) {
        data.images = [{
          id: 0,
          image_url: data.main_image,
          image_type: 'other',
          is_primary: true
        }]
      }
    }

    product.value = data
  } catch (error) {
    if (sequence !== loadSequence.value) {
      return
    }
    logger.error('获取商品详情失败:', error)
    globalNotifications.error('获取商品详情失败')
  } finally {
    if (sequence === loadSequence.value) {
      loading.value = false
    }
  }
}

// 获取商城配置
const loadConfig = async () => {
  try {
    const response = await getPublicConfig()
    shopConfig.value = response || {}
    // 设置默认值，防止后端没有返回配置项
    config.value = {
      cart_enabled: shopConfig.value.cart_enabled !== false,
      direct_buy_enabled: shopConfig.value.direct_buy_enabled !== false
    }
  } catch (error) {
    logger.error('获取配置失败:', error)
  }
}

// 获取相同品牌+型号+颜色的其他内存选项
const loadMemoryOptions = async () => {
  if (!product.value) return

  loadingMemories.value = true
  try {
    const result = await getProducts({
      brand_id: product.value.brand_id,
      model_id: product.value.model_id,
      // color_id: product.value.color_id,  // 移除这个字段，因为类型定义中没有
      is_new: product.value.is_new === 1,
      page: 1,
      page_size: 100
    })

    // 过滤出当前商品并添加选中标记
    // result 是一个包含 data 属性的对象，data 属性是数组
    const products = result.data || []
    memoryOptions.value = products.map(p => ({
      ...p,
      is_current: p.id === product.value!.id
    }))

    // 默认选中当前商品
    selectedPhone.value = memoryOptions.value.find(p => p.is_current) || memoryOptions.value[0]
  } catch (error) {
    logger.error('获取内存选项失败:', error)
  } finally {
    loadingMemories.value = false
  }
}

// 选择内存规格
const selectMemory = (option: MemoryProduct) => {
  selectedPhone.value = option
}

// 确认内存选择
const confirmMemorySelection = () => {
  if (!selectedPhone.value) return

  showMemoryDialog.value = false

  if (pendingAction.value === 'cart') {
    executeAddToCart(selectedPhone.value.id)
  } else if (pendingAction.value === 'buy') {
    executeBuyNow(selectedPhone.value.id)
  }

  pendingAction.value = null
}

// 处理加入购物车点击
const handleAddToCart = async () => {
  if (!product.value) return

  // 二手机直接添加，不显示选择弹窗
  if (!product.value.is_new) {
    executeAddToCart(product.value.id)
    return
  }

  // 全新机检查是否有其他内存选项
  await loadMemoryOptions()

  if (memoryOptions.value.length > 1) {
    // 有多个选项，显示选择弹窗
    pendingAction.value = 'cart'
    showMemoryDialog.value = true
  } else {
    // 只有一个选项，直接添加
    executeAddToCart(product.value.id)
  }
}

// 执行加入购物车
const executeAddToCart = async (phoneId: number) => {
  try {
    const result = await addCartItem(phoneId)
    if (result.success) {
      globalNotifications.success('已加入购物车')
    } else {
      globalNotifications.error(result.message || '加入购物车失败')
    }
  } catch (error: unknown) {
    logger.error('添加到购物车失败:', error)
    globalNotifications.error(getRequestErrorMessage(error, '加入购物车失败'))
  }
}

// 处理立即购买点击
const handleBuyNow = async () => {
  if (!product.value) return

  // 二手机直接购买，不显示选择弹窗
  if (!product.value.is_new) {
    executeBuyNow(product.value.id)
    return
  }

  // 全新机检查是否有其他内存选项
  await loadMemoryOptions()

  if (memoryOptions.value.length > 1) {
    // 有多个选项，显示选择弹窗
    pendingAction.value = 'buy'
    showMemoryDialog.value = true
  } else {
    // 只有一个选项，直接购买
    executeBuyNow(product.value.id)
  }
}

// 执行立即购买
const executeBuyNow = (phoneId: number) => {
  // 将商品信息存储到 sessionStorage，避免 URL 参数暴露
  // 注意：需要存储为数组格式，与购物车保持一致
  const orderItem = [{ phoneId, quantity: 1 }]
  storage.set(H5_STORAGE_KEYS.CHECKOUT_ITEMS, orderItem, 'session')

  // 使用简洁的 URL 跳转
  router.push('/m/checkout')
}

// 添加到购物车（保留原方法供兼容）
const _addToCart = async () => {
  handleAddToCart()
}

// 立即购买（保留原方法供兼容）
const _buyNow = () => {
  handleBuyNow()
}

watch(resolvedProductId, (newId, oldId) => {
  if (newId === oldId) {
    return
  }

  resetDetailState()
  void loadProduct(newId)
}, { immediate: true })

onMounted(() => {
  void loadConfig()
})
</script>

<style scoped lang="scss" src="./styles/product-detail/gallery-and-product.scss"></style>
<style scoped lang="scss" src="./styles/product-detail/details-and-actions.scss"></style>
