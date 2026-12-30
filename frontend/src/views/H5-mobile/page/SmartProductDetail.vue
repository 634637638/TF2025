<!--
  SmartProductDetail - 智能商品详情页路由组件
  根据 ID 类型自动判断是模板商品还是普通商品，然后加载对应的详情页
-->
<template>
  <SectionLoading
    v-if="loading"
    text="正在读取商品详情..."
    size="page"
  />
  <ProductDetail
    v-else-if="product && !product.template_name"
    :initial-product="product"
    :product-id="productId ?? undefined"
  />
  <AggregatedProductDetail
    v-else-if="product"
    :initial-product="product"
  />
  <DataEmptyState
    v-else
    state="error"
    size="page"
    description="商品详情加载失败"
    action-text="重试"
    @action="resolveProductType(productId)"
  />
</template>

<script setup lang="ts">
import { ref, shallowRef, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import SectionLoading from '@/components/SectionLoading.vue'
import ProductDetail from './ProductDetail.vue'
import AggregatedProductDetail from './AggregatedProductDetail.vue'
import { getProductDetail, type ProductDetail as ShopProductDetail } from '@/api/shop-public'
import { useLatestRequest } from '@/composables/useLatestRequest'
import { logger } from '@/utils/logger'
const route = useRoute()
const loading = ref(true)
const product = shallowRef<ShopProductDetail>()
const requests = useLatestRequest()
const productId = computed(() => {
  const rawId = route.params.id as string | undefined
  const parsedId = Number.parseInt(rawId || '', 10)
  return Number.isNaN(parsedId) ? null : parsedId
})

const resolveProductType = async (id: number | null) => {
  const request = requests.nextRequest()

  product.value = undefined
  if (!id) {
    loading.value = false
    return
  }

  loading.value = true
  try {
    const data = await getProductDetail(id, { signal: request.signal })
    if (request.isLatest()) product.value = data
  } catch (error) {
    if (!request.isLatest() || requests.isCanceledError(error)) {
      return
    }
    logger.error('获取商品信息失败:', error)
  } finally {
    if (request.isLatest()) {
      loading.value = false
    }
  }
}

watch(productId, (id) => {
  void resolveProductType(id)
}, { immediate: true })
</script>
