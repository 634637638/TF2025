/**
 * 全局指令系统
 * 提供移动端优化和常用功能指令
 */

import { h, render, type App, type Directive, type DirectiveBinding } from 'vue'
import { installPermissionDirective } from './permission'
import { isCurrentMobileViewport } from '@/utils/device-detection'
import { useLoadingStore } from '@/stores/loading'
import { vTableDoubleTap } from './table-double-tap'
import { vIdentifierInput } from './identifier-input'
import InlineLoading from '@/components/InlineLoading.vue'

type DirectiveHandler = (...args: unknown[]) => unknown

interface DirectiveElement extends HTMLElement {
  _copyHandler?: EventListener
  _debounceHandler?: EventListener
  _throttleHandler?: EventListener
  _longPressCleanup?: () => void
  _lazyPlaceholder?: HTMLElement
  _numberHandler?: EventListener
  _rippleHandler?: EventListener
  _tfLoadingRegistered?: boolean
  _tfLoadingInitialPending?: boolean
  _tfLoadingInitialised?: boolean
  _tfLoadingPositionCleanup?: () => void
}

// 加载指令
export type TFLoadingValue = boolean | { active: boolean; text: string }

const tableLoadingOptions = (value: TFLoadingValue) => typeof value === 'boolean'
  ? { active: value, text: '正在读取列表...' }
  : value

export const vTFLoading: Directive = {
  mounted(el: HTMLElement, binding: DirectiveBinding<TFLoadingValue>) {
    const options = tableLoadingOptions(binding.value)
    if (options.active) {
      startTableLoading(el, options.text)
    } else {
      // 已就绪的列表（含缓存命中、条件挂载）下一次加载即为刷新。
      ;(el as DirectiveElement)._tfLoadingInitialised = true
    }
  },
  updated(el: HTMLElement, binding: DirectiveBinding<TFLoadingValue>) {
    const options = tableLoadingOptions(binding.value)
    if (options.active) {
      startTableLoading(el, options.text)
    } else {
      markInitialTableLoadComplete(el)
      hideLoading(el)
    }
  },
  unmounted(el: HTMLElement) {
    hideLoading(el)
  }
}

/**
 * 表格首次加载由全局 Loading 负责，首次完成后的再次加载才视为刷新。
 * 这样页面进入/F5 与点击刷新不会同时出现两套可见 Loading。
 */
function startTableLoading(el: HTMLElement, text: string) {
  const loadingElement = el as DirectiveElement

  if (!loadingElement._tfLoadingInitialised) {
    loadingElement._tfLoadingInitialPending = true
    return
  }

  showLoading(el, text)
}

function markInitialTableLoadComplete(el: HTMLElement) {
  const loadingElement = el as DirectiveElement
  if (!loadingElement._tfLoadingInitialPending) return

  loadingElement._tfLoadingInitialPending = false
  loadingElement._tfLoadingInitialised = true
}

// 复制指令
export const vCopy: Directive = {
  mounted(el: HTMLElement, binding: DirectiveBinding<string>) {
    el.style.cursor = 'pointer'
    el.title = '点击复制'

    const clickHandler = async () => {
      try {
        await navigator.clipboard.writeText(binding.value)

        // 显示复制成功提示
        showCopySuccess(el)
      } catch (error) {
        showCopyError(el)
      }
    }

    el.addEventListener('click', clickHandler)
    ;(el as DirectiveElement)._copyHandler = clickHandler
  },
  updated(el: HTMLElement, binding: DirectiveBinding<string>) {
    el.title = `点击复制: ${binding.value}`
  },
  unmounted(el: HTMLElement) {
    const handler = (el as DirectiveElement)._copyHandler
    if (handler) {
      el.removeEventListener('click', handler)
    }
  }
}

// 防抖指令
export const vDebounce: Directive = {
  mounted(el: HTMLElement, binding: DirectiveBinding<{
    fn: DirectiveHandler
    delay?: number
    immediate?: boolean
  }>) {
    let timeout: ReturnType<typeof setTimeout> | null = null

    const handler = (event: Event) => {
      const { fn, delay = 300, immediate = false } = binding.value

      if (timeout) {
        clearTimeout(timeout)
      }

      if (immediate) {
        const callNow = !timeout
        timeout = setTimeout(() => {
          timeout = null
        }, delay)

        if (callNow) {
          fn(event)
        }
      } else {
        timeout = setTimeout(() => {
          fn(event)
        }, delay)
      }
    }

    el.addEventListener('click', handler)
    ;(el as DirectiveElement)._debounceHandler = handler
  },
  unmounted(el: HTMLElement) {
    const handler = (el as DirectiveElement)._debounceHandler
    if (handler) {
      el.removeEventListener('click', handler)
    }
  }
}

// 节流指令
export const vThrottle: Directive = {
  mounted(el: HTMLElement, binding: DirectiveBinding<{
    fn: DirectiveHandler
    delay?: number
  }>) {
    let lastCall = 0

    const handler = (event: Event) => {
      const { fn, delay = 300 } = binding.value
      const now = Date.now()

      if (now - lastCall >= delay) {
        lastCall = now
        fn(event)
      }
    }

    el.addEventListener('click', handler)
    ;(el as DirectiveElement)._throttleHandler = handler
  },
  unmounted(el: HTMLElement) {
    const handler = (el as DirectiveElement)._throttleHandler
    if (handler) {
      el.removeEventListener('click', handler)
    }
  }
}

// 长按指令
export const vLongPress: Directive = {
  mounted(el: HTMLElement, binding: DirectiveBinding<{
    fn: DirectiveHandler
    delay?: number
  }>) {
    let timeout: ReturnType<typeof setTimeout>

    const start = () => {
      const { fn, delay = 500 } = binding.value

      timeout = setTimeout(() => {
        fn()
      }, delay)
    }

    const cancel = () => {
      if (timeout) {
        clearTimeout(timeout)
      }
    }

    // 移动端触摸事件
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchend', cancel, { passive: true })
    el.addEventListener('touchmove', cancel, { passive: true })

    // 桌面端鼠标事件
    el.addEventListener('mousedown', start)
    el.addEventListener('mouseup', cancel)
    el.addEventListener('mouseleave', cancel)

    ;(el as DirectiveElement)._longPressCleanup = () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchend', cancel)
      el.removeEventListener('touchmove', cancel)
      el.removeEventListener('mousedown', start)
      el.removeEventListener('mouseup', cancel)
      el.removeEventListener('mouseleave', cancel)
    }
  },
  unmounted(el: HTMLElement) {
    const cleanup = (el as DirectiveElement)._longPressCleanup
    if (cleanup) {
      cleanup()
    }
  }
}

// 懒加载指令
export const vLazy: Directive = {
  mounted(el: HTMLImageElement, binding: DirectiveBinding<string>) {
    const src = binding.value

    // 创建占位图
    const placeholder = document.createElement('div')
    placeholder.style.width = el.offsetWidth + 'px'
    placeholder.style.height = el.offsetHeight + 'px'
    placeholder.style.backgroundColor = '#f0f0f0'
    placeholder.style.display = 'flex'
    placeholder.style.alignItems = 'center'
    placeholder.style.justifyContent = 'center'
    placeholder.setAttribute('role', 'status')
    placeholder.setAttribute('aria-live', 'polite')
    render(h(InlineLoading, { text: '正在加载图片...', size: 'small' }), placeholder)

    el.parentNode?.insertBefore(placeholder, el)
    el.style.display = 'none'

    // 创建图片对象
    const img = new Image()
    img.onload = () => {
      el.src = src
      el.style.display = ''
      render(null, placeholder)
      placeholder.remove()
    }

    img.onerror = () => {
      render(null, placeholder)
      placeholder.textContent = '加载失败'
    }

    img.src = src
    ;(el as DirectiveElement)._lazyPlaceholder = placeholder
  },
  unmounted(el: HTMLImageElement) {
    const placeholder = (el as DirectiveElement)._lazyPlaceholder
    if (placeholder && placeholder.parentNode) {
      render(null, placeholder)
      placeholder.remove()
    }
  }
}

// 自动聚焦指令
export const vFocus: Directive = {
  mounted(el: HTMLElement) {
    el.focus()
  }
}

// 自动选择指令
export const vSelect: Directive = {
  mounted(el: HTMLInputElement) {
    el.select()
  }
}

// 数字输入指令
export const vNumber: Directive = {
  mounted(el: HTMLInputElement) {
    el.type = 'text'

    const handler: EventListener = (event) => {
      if (!(event instanceof KeyboardEvent)) return
      const e = event
      // 允许数字、小数点、退格键、删除键
      const allowedKeys = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', 'Backspace', 'Delete', 'Tab', 'Enter']
      const ctrlKey = e.ctrlKey || e.metaKey

      if (!ctrlKey && !allowedKeys.includes(e.key) && !e.key.startsWith('Arrow')) {
        e.preventDefault()
      }
    }

    el.addEventListener('keydown', handler)
    ;(el as DirectiveElement)._numberHandler = handler
  },
  unmounted(el: HTMLInputElement) {
    const handler = (el as DirectiveElement)._numberHandler
    if (handler) {
      el.removeEventListener('keydown', handler)
    }
  }
}

// 移动端优化指令
export const vMobileOptimize: Directive = {
  mounted(el: HTMLElement) {
    // 添加触摸反馈
    const addTouchFeedback = () => {
      el.style.transition = 'all 0.1s ease'
      el.addEventListener('touchstart', () => {
        el.style.transform = 'scale(0.98)'
        el.style.opacity = '0.8'
      }, { passive: true })

      el.addEventListener('touchend', () => {
        el.style.transform = 'scale(1)'
        el.style.opacity = '1'
      }, { passive: true })
    }

    // 添加点击波纹效果
    const addRippleEffect: EventListener = (event) => {
      if (!(event instanceof MouseEvent)) return
      const e = event
      const ripple = document.createElement('span')
      ripple.style.position = 'absolute'
      ripple.style.borderRadius = '50%'
      ripple.style.backgroundColor = 'rgba(255, 255, 255, 0.6)'
      ripple.style.width = '20px'
      ripple.style.height = '20px'
      ripple.style.pointerEvents = 'none'
      ripple.style.transform = 'translate(-50%, -50%) scale(0)'
      ripple.style.animation = 'ripple 0.6s ease-out'

      const rect = el.getBoundingClientRect()
      ripple.style.left = (e.clientX - rect.left) + 'px'
      ripple.style.top = (e.clientY - rect.top) + 'px'

      el.appendChild(ripple)

      setTimeout(() => {
        ripple.remove()
      }, 600)
    }

    addTouchFeedback()

    if (isMobileDevice()) {
      el.addEventListener('click', addRippleEffect)
      ;(el as DirectiveElement)._rippleHandler = addRippleEffect
    }
  },
  unmounted(el: HTMLElement) {
    const handler = (el as DirectiveElement)._rippleHandler
    if (handler) {
      el.removeEventListener('click', handler)
    }
  }
}

// 工具函数
function showLoading(el: HTMLElement, text: string) {
  const existingText = el.querySelector(':scope > .tf2025-loading-spinner span')
  if (existingText) {
    existingText.textContent = text
    existingText.setAttribute('title', text)
    updateLoadingContentPosition(el)
    return
  }

  el.classList.add('tf2025-loading')
  el.setAttribute('aria-busy', 'true')

  const loadingElement = el as DirectiveElement
  if (!loadingElement._tfLoadingRegistered) {
    useLoadingStore().startLocalLoading()
    loadingElement._tfLoadingRegistered = true
  }

  // 创建加载动画元素
  const overlay = document.createElement('div')
  overlay.className = 'tf2025-loading-overlay'
  overlay.setAttribute('aria-hidden', 'true')

  const loading = document.createElement('div')
  loading.className = 'tf2025-loading-spinner'
  const content = document.createElement('div')
  content.className = 'tf2025-loading-spinner__content'
  const icon = document.createElement('div')
  icon.className = 'tf2025-loading-spinner__icon'
  const message = document.createElement('span')
  message.textContent = text
  message.title = text
  content.append(icon, message)
  loading.append(content)

  el.appendChild(overlay)
  el.appendChild(loading)

  const updatePosition = () => updateLoadingContentPosition(el)
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updatePosition)
  observer?.observe(el)
  observer?.observe(content)
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', updatePosition, true)
  loadingElement._tfLoadingPositionCleanup = () => {
    observer?.disconnect()
    window.removeEventListener('resize', updatePosition)
    window.removeEventListener('scroll', updatePosition, true)
  }
  updatePosition()
}

function hideLoading(el: HTMLElement) {
  el.classList.remove('tf2025-loading')
  el.removeAttribute('aria-busy')
  const loadingElement = el as DirectiveElement
  if (loadingElement._tfLoadingRegistered) {
    useLoadingStore().stopLocalLoading()
    loadingElement._tfLoadingRegistered = false
  }
  loadingElement._tfLoadingPositionCleanup?.()
  loadingElement._tfLoadingPositionCleanup = undefined
  const overlay = el.querySelector(':scope > .tf2025-loading-overlay')
  if (overlay) {
    overlay.remove()
  }
  const spinner = el.querySelector(':scope > .tf2025-loading-spinner')
  if (spinner) {
    spinner.remove()
  }
}

function updateLoadingContentPosition(el: HTMLElement) {
  const content = el.querySelector<HTMLElement>(':scope > .tf2025-loading-spinner > .tf2025-loading-spinner__content')
  const layer = content?.parentElement
  if (!content || !layer) return

  const bounds = layer.getBoundingClientRect()
  if (bounds.height === 0) return

  const viewportHeight = document.documentElement.clientHeight
  let visibleTop = Math.max(0, bounds.top)
  let visibleBottom = Math.min(viewportHeight, bounds.bottom)
  for (let ancestor: HTMLElement | null = el; ancestor; ancestor = ancestor.parentElement) {
    if (!/^(auto|scroll|hidden|clip|overlay)$/.test(getComputedStyle(ancestor).overflowY)) continue
    const clip = ancestor.getBoundingClientRect()
    visibleTop = Math.max(visibleTop, clip.top)
    visibleBottom = Math.min(visibleBottom, clip.bottom)
  }

  // 以遮罩为定位参照，避免弹窗变换或背景滤镜改变 fixed 的坐标系。
  const visibleHeight = Math.max(0, visibleBottom - visibleTop)
  content.style.setProperty('--tf-loading-content-height', `${visibleHeight / bounds.height * layer.clientHeight}px`)
  const halfHeight = content.getBoundingClientRect().height / 2
  const center = visibleHeight <= halfHeight * 2
    ? (visibleTop + visibleBottom) / 2
    : Math.min(visibleBottom - halfHeight, Math.max(visibleTop + halfHeight, viewportHeight / 2))
  content.style.top = `${Math.min(100, Math.max(0, (center - bounds.top) / bounds.height * 100))}%`
}

function showCopySuccess(el: HTMLElement) {
  showToast(el, '复制成功！', 'success')
}

function showCopyError(el: HTMLElement) {
  showToast(el, '复制失败，请手动复制', 'error')
}

function showToast(el: HTMLElement, message: string, type: 'success' | 'error') {
  const toast = document.createElement('div')
  toast.className = `tf2025-toast tf2025-toast-${type}`
  toast.textContent = message
  toast.style.cssText = `
    position: fixed;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    padding: 8px 16px;
    border-radius: 4px;
    color: white;
    font-size: 14px;
    z-index: 9999;
    animation: toast-fade-in 0.3s ease;
    ${type === 'success' ? 'background-color: #67c23a;' : 'background-color: #f56c6c;'}
  `

  // 添加动画样式
  if (!document.getElementById('tf2025-toast-styles')) {
    const style = document.createElement('style')
    style.id = 'tf2025-toast-styles'
    style.textContent = `
      @keyframes toast-fade-in {
        from { opacity: 0; transform: translate(-50%, -20px); }
        to { opacity: 1; transform: translate(-50%, 0); }
      }
      @keyframes toast-fade-out {
        from { opacity: 1; transform: translate(-50%, 0); }
        to { opacity: 0; transform: translate(-50%, -20px); }
      }
    `
    document.head.appendChild(style)
  }

  document.body.appendChild(toast)

  setTimeout(() => {
    toast.style.animation = 'toast-fade-out 0.3s ease'
    setTimeout(() => {
      toast.remove()
    }, 300)
  }, 2000)
}

function isMobileDevice() {
  return isCurrentMobileViewport()
}

// 安装所有指令
export function installDirectives(app: App) {
  // 安装权限指令
  installPermissionDirective(app)

  // 注册其他指令
  app.directive('tf-loading', vTFLoading)
  app.directive('table-double-tap', vTableDoubleTap)
  app.directive('copy', vCopy)
  app.directive('debounce', vDebounce)
  app.directive('throttle', vThrottle)
  app.directive('long-press', vLongPress)
  app.directive('lazy', vLazy)
  app.directive('focus', vFocus)
  app.directive('select', vSelect)
  app.directive('number', vNumber)
  app.directive('mobile-optimize', vMobileOptimize)
  app.directive('identifier-input', vIdentifierInput)
}

// 指令已在定义时通过 export const 导出，无需重复导出

export default {
  install: installDirectives
}
