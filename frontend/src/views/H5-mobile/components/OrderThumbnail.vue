<template>
  <span
    class="order-thumbnail"
    :class="{ 'order-thumbnail--detail': detail }"
  >
    <Image
      v-if="source && !failed"
      :key="source"
      :src="source"
      :alt="item.product_name || '商品图片'"
      width="100%"
      height="100%"
      fit="cover"
      default-image=""
      @error="failed = true"
    />
    <span
      v-else
      class="order-thumbnail__placeholder"
      role="img"
      :aria-label="label"
    >
      <i
        class="fas fa-mobile-alt"
        aria-hidden="true"
      />
      {{ label }}
    </span>
  </span>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Image from '@/components/Image.vue'
import type { PublicOrderItem } from '@/api/shop-public'
import { isVideoMedia } from '@/utils/media'

const props = defineProps<{ item: PublicOrderItem; detail?: boolean }>()
const failed = ref(false)
const removed = computed(() => props.item.thumbnail_status === 'removed')
const label = computed(() => removed.value ? '已下架' : '暂无图')
const source = computed(() => {
  const url = props.item.image_url
  return removed.value || !url || isVideoMedia(url) ? '' : url
})
watch(source, () => { failed.value = false })
</script>

<style scoped>
.order-thumbnail {
  display: inline-flex;
  flex: none;
  width: var(--tf-space-8);
  aspect-ratio: 1;
  overflow: hidden;
  border-radius: var(--tf-radius-control);
  background: var(--tf-color-gray-100);
  color: var(--text-secondary);
}

.order-thumbnail--detail {
  width: 100%;
  height: 100%;
}

.order-thumbnail__placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  gap: var(--tf-space-1);
  font-size: var(--tf-type-scale-12);
  white-space: nowrap;
}
</style>
