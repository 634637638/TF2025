import { flushPromises, mount } from '@vue/test-utils'
import { ElButton, ElIcon, ElInput } from 'element-plus'
import { defineComponent, h, ref } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { afterEach, expect, it, vi } from 'vitest'
import H5MobileLayout from '@/views/H5-mobile/H5-mobileView.vue'
import MobileHome from '@/views/H5-mobile/page/MobileHome.vue'

const { success, sections } = vi.hoisted(() => ({
  success: vi.fn(),
  sections: vi.fn(async () => ({ success: true, data: [] }))
}))

vi.mock('@/api/shop-public', () => ({
  getPublicConfig: async () => ({ shop_name: '测试商城' }),
  getActiveBanners: async () => []
}))
vi.mock('@/api/home-sections', () => ({
  getActiveHomeSections: sections
}))
vi.mock('@/composables', () => ({
  useCart: () => ({ cartCount: ref(0), syncCartCount: vi.fn(), refreshCart: async () => {} }),
  useLoadingState: (initial: boolean) => ({ loading: ref(initial) })
}))
vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({ success })
}))
vi.mock('@/utils/logger', () => ({ logger: { error: vi.fn() } }))

const emptyPage = { render: () => h('main') }
const shareSelector = 'button[aria-label="分享"]'
const productPath = '/m/product?brand_id=1&model_id=2&color_id=3&is_new=1'
const clipboard = (writeText: ReturnType<typeof vi.fn>) => ({ writeText })
const locationUrl = (path: string) => new URL(path, window.location.origin).href

let wrapper: ReturnType<typeof mount> | undefined

async function open(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{
      path: '/m',
      component: H5MobileLayout,
      children: [
        { path: '', name: 'MobileHome', component: MobileHome },
        { path: 'products', name: 'MobileProducts', component: emptyPage, meta: { title: '商城商品' } },
        { path: 'product/new/:id', name: 'MobileAggregatedProduct', component: emptyPage },
        { path: 'product/:id', name: 'MobileProductDetail', component: emptyPage },
        { path: 'product', name: 'MobileAggregatedProductQuery', component: emptyPage },
        { path: 'cart', name: 'MobileCart', component: emptyPage }
      ]
    }]
  })
  await router.push(path)
  wrapper = mount(defineComponent({ render: () => h(RouterView) }), {
    global: {
      plugins: [router],
      components: { ElButton, ElIcon, ElInput },
      stubs: {
        DataEmptyState: true,
        MobileDialog: { props: ['modelValue'], template: '<div v-if="modelValue" role="dialog"><slot /></div>' }
      }
    }
  })
  await flushPromises()
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.unstubAllGlobals()
})

it('首页把商城链接交给系统分享且去掉首页追踪参数', async () => {
  const share = vi.fn().mockResolvedValue(undefined)
  const writeText = vi.fn()
  vi.stubGlobal('navigator', { share, clipboard: clipboard(writeText) })
  const page = await open('/m?source=test')
  await page.get(shareSelector).trigger('click')
  await flushPromises()
  expect(share).toHaveBeenCalledExactlyOnceWith({ url: locationUrl('/m'), title: '测试商城', text: '欢迎光临' })
  expect(writeText).not.toHaveBeenCalled()
})

it.each([
  ['缺少系统分享', undefined, undefined],
  ['系统拒绝分享', new DOMException('Share denied', 'NotAllowedError'), true],
  ['能力检查拒绝', new DOMException('Share denied', 'NotSupportedError'), false]
])('%s时复制当前商品链接并提示成功', async (_label, error, supported) => {
  const share = error ? vi.fn().mockRejectedValue(error) : undefined
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { share, canShare: () => supported, clipboard: clipboard(writeText) })
  const page = await open(productPath)
  await page.get(shareSelector).trigger('click')
  await flushPromises()
  expect(writeText).toHaveBeenCalledExactlyOnceWith(locationUrl(productPath))
  expect(success).toHaveBeenCalledExactlyOnceWith('链接已复制')
  if (supported === false) expect(share).not.toHaveBeenCalled()
})

it('发起分享后防止重复触发，用户取消时保持安静', async () => {
  let cancelShare: (reason: DOMException) => void = () => {}
  const share = vi.fn(() => new Promise<void>((_resolve, reject) => { cancelShare = reject }))
  const writeText = vi.fn()
  vi.stubGlobal('navigator', { share, clipboard: clipboard(writeText) })
  const page = await open('/m/product/42')
  const button = page.get(shareSelector)
  await button.trigger('click')
  expect(button.attributes()).toHaveProperty('disabled')
  await button.trigger('click')
  expect(share).toHaveBeenCalledTimes(1)
  cancelShare(new DOMException('Cancelled', 'AbortError'))
  await flushPromises()
  expect(button.attributes()).not.toHaveProperty('disabled')
  expect(writeText).not.toHaveBeenCalled()
  expect(page.find('[role="dialog"]').exists()).toBe(false)
  expect(success).not.toHaveBeenCalled()
})

it.each([false, true])('现代剪贴板可用为 %s 时都可尝试兼容复制', async hasClipboard => {
  const writeText = vi.fn().mockRejectedValue(new DOMException('Copy denied', 'NotAllowedError'))
  vi.stubGlobal('navigator', { clipboard: hasClipboard ? clipboard(writeText) : undefined })
  const execCommand = vi.fn(() => document.body.querySelector('textarea')?.value === locationUrl('/m/product/new/42'))
  Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand })
  try {
    const page = await open('/m/product/new/42')
    await page.get(shareSelector).trigger('click')
    await flushPromises()
    expect(writeText).toHaveBeenCalledTimes(hasClipboard ? 1 : 0)
    expect(execCommand).toHaveBeenCalledExactlyOnceWith('copy')
    expect(success).toHaveBeenCalledExactlyOnceWith('链接已复制')
    expect(document.body.querySelector('textarea')).toBeNull()
  } finally {
    Reflect.deleteProperty(document, 'execCommand')
  }
})

it('复制受限时展示可手动复制的只读链接并移除临时文本框', async () => {
  const writeText = vi.fn().mockRejectedValue(new DOMException('Copy denied', 'NotAllowedError'))
  vi.stubGlobal('navigator', { clipboard: clipboard(writeText) })
  Object.defineProperty(document, 'execCommand', { configurable: true, value: () => { throw new Error('Copy blocked') } })
  try {
    const page = await open(productPath)
    await page.get(shareSelector).trigger('click')
    await flushPromises()
    const field = page.get('[role="dialog"] textarea')
    expect(field.element.value).toBe(locationUrl(productPath))
    expect(field.element.readOnly).toBe(true)
    expect(document.body.querySelector('textarea')).toBeNull()
    expect(success).not.toHaveBeenCalled()
  } finally {
    Reflect.deleteProperty(document, 'execCommand')
  }
})

it.each([
  ['/m/cart?private=value', '/m'],
  ['/m/products?category=new', '/m/products?category=new']
])('%s 页在圆形分享按钮发送对应的公开链接', async (path, expected) => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: clipboard(writeText) })
  const page = await open(path)
  const button = page.get(shareSelector)
  expect(button.classes()).toContain('tf-button--h5-header')
  await button.trigger('click')
  await flushPromises()
  expect(writeText).toHaveBeenCalledExactlyOnceWith(locationUrl(expected))
})

it('首页和列表各自保留，短时间详情往返不重读推荐，过期后重新获取', async () => {
  sections.mockClear()
  const page = await open('/m')
  const router = page.vm.$router
  await router.push('/m/product/42')
  await router.push('/m')
  await router.push('/m/products')
  expect(page.find('.mobile-home').exists()).toBe(false)
  await router.push('/m')
  expect(page.find('.mobile-home').exists()).toBe(true)
  expect(sections).toHaveBeenCalledTimes(1)
  await router.push('/m/product/42')
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000)
  try {
    await router.push('/m')
    await flushPromises()
    expect(sections).toHaveBeenCalledTimes(2)
  } finally {
    clock.mockRestore()
  }
})
