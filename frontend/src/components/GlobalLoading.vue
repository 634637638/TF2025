<template>
  <Teleport to="body">
    <Transition
      name="loading"
      :duration="{ enter: 180, leave: 0 }"
    >
      <div
        v-if="showGlobalLoading && loadingStore.isGlobalVisible"
        v-bind="$attrs"
        class="global-loading"
        role="status"
        aria-live="polite"
        :aria-label="loadingStore.loadingText || '正在处理，请稍候...'"
      >
        <div class="loading-backdrop">
          <div class="loading-content">
            <div
              class="global-loading-ring"
              :class="`global-loading-ring--${size}`"
              aria-hidden="true"
            >
              <InlineLoading :size="size" />
            </div>
            <div class="loading-copy">
              <div
                class="loading-title"
                :title="loadingStore.loadingText || '正在处理，请稍候...'"
              >
                {{ loadingStore.loadingText || '正在处理，请稍候...' }}
              </div>
              <div class="loading-subtitle">
                请稍候，正在处理当前操作
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script>
import { defineComponent, ref, watch, onBeforeUnmount } from 'vue'
import { useLoadingStore } from '@/stores/loading'
import InlineLoading from '@/components/InlineLoading.vue'
import { GLOBAL_LOADING_SHOW_DELAY_MS } from '@/constants/loading'

export default defineComponent({
  name: 'GlobalLoading',
  components: {
    InlineLoading
  },
  inheritAttrs: false,
  props: {
    size: {
      type: String,
      default: 'medium',
      validator: (value) => ['small', 'medium', 'large'].includes(value)
    }
  },
  setup(_props) {
    const loadingStore = useLoadingStore()
    const showGlobalLoading = ref(false)
    let showTimer = null

    watch(
      () => loadingStore.isGlobalVisible,
      (isGlobalVisible) => {
        if (showTimer) {
          clearTimeout(showTimer)
          showTimer = null
        }

        if (isGlobalVisible) {
          showTimer = setTimeout(() => {
            showGlobalLoading.value = true
            showTimer = null
          }, GLOBAL_LOADING_SHOW_DELAY_MS)
          return
        }

        showGlobalLoading.value = false
      },
      { immediate: true }
    )

    // 局部表格遮罩出现时，立即取消全屏 Loading 的等待和离场动画，
    // 避免刷新瞬间同时看到全局和区域提示。
    watch(
      () => loadingStore.hasLocalLoading,
      (hasLocalLoading) => {
        if (!hasLocalLoading) return

        if (showTimer) {
          clearTimeout(showTimer)
          showTimer = null
        }
        showGlobalLoading.value = false
      }
    )

    onBeforeUnmount(() => {
      if (showTimer) {
        clearTimeout(showTimer)
      }
    })

    return {
      loadingStore,
      showGlobalLoading
    }
  }
})
</script>

<style scoped>
.global-loading {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  min-height: 100dvh;
  box-sizing: border-box;
  z-index: var(--tf-z-loading);
  pointer-events: auto;
}

.loading-backdrop {
  position: relative;
  width: 100%;
  height: 100dvh;
  min-height: 100%;
  box-sizing: border-box;
  padding: max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
  background: rgba(15, 23, 42, 0.22);
  -webkit-backdrop-filter: blur(4px);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.loading-content {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--tf-space-3);
  width: min(280px, 100%);
  min-width: 0;
  padding: 24px 22px 22px;
  border: 1px solid var(--tf-loading-surface-border, rgba(226, 232, 240, 0.78));
  border-radius: var(--tf-loading-surface-radius, 16px);
  background: var(--tf-loading-surface-bg, rgba(255, 255, 255, 0.96));
  box-shadow: var(--tf-loading-surface-shadow, 0 18px 50px rgba(15, 23, 42, 0.2));
  -webkit-backdrop-filter: blur(20px);
  backdrop-filter: blur(20px);
  animation: content-rise 0.34s cubic-bezier(0.22, 1, 0.36, 1);
}

.loading-content::before {
  content: '';
  position: absolute;
  top: -1px;
  left: 20px;
  right: 20px;
  height: 3px;
  border-radius: 0 0 4px 4px;
  background: linear-gradient(90deg, var(--tf-loading-ring-secondary), var(--tf-loading-ring-primary));
}

.global-loading-ring {
  --loading-frame-size: calc(var(--tf-loading-spinner-medium) * 2 + var(--tf-space-2));
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--loading-frame-size);
  height: var(--loading-frame-size);
  border-radius: 50%;
  background: rgba(239, 246, 255, 0.9);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.9), 0 12px 26px rgba(37, 99, 235, 0.14);
}

.global-loading-ring::before {
  content: '';
  position: absolute;
  inset: calc(-1 * var(--tf-space-1));
  border-radius: 50%;
  border: 1px solid rgba(56, 189, 248, 0.28);
  animation: ring-pulse 1.8s ease-in-out infinite;
}

.global-loading-ring :deep(.inline-loading) {
  position: relative;
  z-index: 1;
}

.global-loading-ring--small {
  --loading-frame-size: calc(var(--tf-loading-spinner-small) * 2 + var(--tf-space-2));
}

.global-loading-ring--large {
  --loading-frame-size: calc(var(--tf-loading-spinner-large) * 2 + var(--tf-space-2));
}

.loading-copy {
  position: relative;
  z-index: 1;
  min-width: 0;
  width: 100%;
  text-align: center;
}

.loading-title {
  font-size: var(--tf-loading-font-size);
  color: var(--tf-loading-surface-text, var(--tf-color-slate-900));
  font-weight: 800;
  letter-spacing: 0;
}

.loading-subtitle {
  margin-top: 6px;
  font-size: var(--tf-loading-font-size);
  color: var(--tf-color-slate-500);
  font-weight: 600;
  letter-spacing: 0;
}

@keyframes ring-pulse {
  0%,
  100% {
    transform: scale(1);
    opacity: 0.55;
  }
  50% {
    transform: scale(1.08);
    opacity: 1;
  }
}

@keyframes content-rise {
  from {
    transform: translateY(10px) scale(0.98);
    opacity: 0;
  }
  to {
    transform: translateY(0) scale(1);
    opacity: 1;
  }
}

/* 过渡动画 */
.loading-enter-active,
.loading-leave-active {
  transition: opacity 0.18s ease;
}

.loading-enter-from,
.loading-leave-to {
  opacity: 0;
}

@media (max-width: 479px) {
  .loading-content {
    width: min(248px, 100%);
    padding: 20px 18px 18px;
  }
}

@media (max-width: 767px) {
  .loading-title,
  .loading-subtitle {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

@media (prefers-reduced-motion: reduce) {
  .loading-content,
  .global-loading-ring::before,
  .global-loading-ring :deep(.inline-loading__spinner) {
    animation: none;
  }
}
</style>
