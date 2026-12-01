<template>
  <el-button
    v-bind="$attrs"
    native-type="button"
    title="分享"
    aria-label="分享"
    :disabled="sharing"
    @click="shareLink"
  >
    <el-icon aria-hidden="true">
      <Share />
    </el-icon>
  </el-button>

  <MobileDialog
    v-model="showLink"
    title="分享链接"
    dialog-class="crud-dialog-sm"
    :show-default-footer="false"
  >
    <p>请选择下方链接并复制。</p>
    <el-input
      :model-value="link"
      class="tf-textarea"
      type="textarea"
      :rows="3"
      readonly
      aria-label="分享链接"
    />
  </MobileDialog>
</template>

<script setup lang="ts">
import { Share } from '@element-plus/icons-vue'
import { ref } from 'vue'
import { useRouter, type RouteLocationRaw } from 'vue-router'
import { useClipboard } from '@/composables/utils/useClipboard'
import { useNotification } from '@/composables/useNotification'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  to: RouteLocationRaw
  shareTitle: string
  shareText?: string
}>()

const router = useRouter()
const { copy } = useClipboard()
const { success } = useNotification()
const sharing = ref(false)
const showLink = ref(false)
const link = ref('')

const shareLink = async () => {
  if (sharing.value) return
  sharing.value = true

  try {
    const url = new URL(router.resolve(props.to).href, window.location.origin).href
    const data: ShareData = { url, title: props.shareTitle, text: props.shareText }
    if (typeof navigator.share === 'function') {
      try {
        if (!navigator.canShare || navigator.canShare(data)) {
          await navigator.share(data)
          return
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }

    try {
      await copy(url)
      success('链接已复制')
    } catch {
      link.value = url
      showLink.value = true
    }
  } finally {
    sharing.value = false
  }
}
</script>
