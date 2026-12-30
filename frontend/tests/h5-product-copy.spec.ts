import { flushPromises, mount } from '@vue/test-utils'
import { ElButton } from 'element-plus'
import { expect, it, vi } from 'vitest'
import SmartProductDetail from '@/views/H5-mobile/page/SmartProductDetail.vue'
import ProductDetail from '@/views/H5-mobile/page/ProductDetail.vue'

const mocks = vi.hoisted(() => ({ detail: vi.fn(), copy: vi.fn(), downloadImage: vi.fn(), success: vi.fn() }))

vi.mock('@/api/shop-public', () => ({
  getProductDetail: mocks.detail,
  getPublicConfig: async () => ({}),
  downloadUsedProductImage: mocks.downloadImage
}))
vi.mock('@/composables', async () => {
  const { ref } = await import('vue')
  return {
    useCart: () => ({ refreshCart: vi.fn() }),
    useClipboard: () => ({ copy: mocks.copy, copying: ref(false) })
  }
})
vi.mock('@/composables/useNotification', () => ({
  useNotification: () => ({ success: mocks.success, error: vi.fn(), warning: vi.fn() })
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '16532' }, query: {} }),
  useRouter: () => ({})
}))

it.each([
  ['国行', '26.5', '国行', '26.5', '012345678901234', '0123****1234'],
  [undefined, undefined, '-', '-', 'K9PQRSTUKQG2', undefined]
])('核对二手机机器参数和八行复制文案，机型版本 %s，系统版本 %s', async (modelVersion, systemVersion, expectedVersion, expectedSystem, imei, maskedImei) => {
  mocks.detail.mockResolvedValue({
    id: 16532,
    is_new: 0,
    brand_name: '苹果',
    model_name: 'iPhone15',
    color_name: '蓝色',
    memory_name: '256GB',
    condition_grade: '97新',
    serial_number: 'K9PQRSTUKQG2',
    imei,
    remarks: '屏幕有划痕\n边框完好',
    inspection: { model_version: modelVersion, system_version: systemVersion },
    images: []
  })
  const wrapper = mount(ProductDetail, {
    props: { productId: 16532 },
    global: {
      components: { ElButton },
      stubs: { Swiper: true, MobileDialog: true, DataEmptyState: true }
    }
  })
  try {
    await flushPromises()
    const machineSpecs = wrapper.findAll('.specs-grid .spec-card').map(card => [
      card.get('.spec-card-title').text(),
      card.get('.spec-card-value').text()
    ])
    expect(machineSpecs.at(maskedImei ? -2 : -1)).toEqual(['序列号', 'K9PQ****KQG2'])
    if (maskedImei) {
      expect(machineSpecs.at(-1)).toEqual(['IMEI', maskedImei])
    } else {
      expect(machineSpecs.some(([label]) => label === 'IMEI')).toBe(false)
    }
    const copyButton = wrapper.get('.price-row').findAll('button').find(button => button.text() === '复制信息')
    expect(copyButton).toBeDefined()
    await copyButton?.trigger('click')
    expect(mocks.copy).toHaveBeenCalledExactlyOnceWith([
      '品牌：苹果',
      '型号：iPhone15',
      '颜色：蓝色',
      '内存：256GB',
      '成色：97新',
      `版本：${expectedVersion}`,
      `系统：${expectedSystem}`,
      '备注：屏幕有划痕 边框完好'
    ].join('\n'))
  } finally {
    wrapper.unmount()
  }
})

it('二手机销售价旁提供保存和复制，按顺序下载原图并提示结果', async () => {
  mocks.downloadImage.mockResolvedValue(undefined)
  mocks.detail.mockResolvedValue({
    id: 16532,
    is_new: 0,
    images: [
      { id: 10, image_url: '/uploads/phones/front.jpeg' },
      { id: 11, image_url: '/uploads/videos/inspection.mp4' },
      { id: 12, image_url: '/uploads/phones/back.jpeg' }
    ]
  })
  const wrapper = mount(ProductDetail, {
    props: { productId: 16532 },
    global: {
      components: { ElButton },
      stubs: { Swiper: true, MobileDialog: true, DataEmptyState: true, IconRenderer: true }
    }
  })
  try {
    await flushPromises()
    const buttons = wrapper.get('.price-row').findAll('button')
    expect(wrapper.get('.detail-content').findAll('button').filter(button => (
      ['保存图片', '复制信息'].includes(button.text())
    ))).toHaveLength(2)
    expect(buttons.map(button => button.text())).toEqual(['保存图片', '复制信息'])
    await buttons[0]?.trigger('click')
    await flushPromises()
    expect(mocks.downloadImage.mock.calls.map(args => args.slice(0, 3))).toEqual([
      [16532, 10, '商品-16532-图片-01.jpeg'],
      [16532, 12, '商品-16532-图片-02.jpeg']
    ])
    expect(mocks.success).toHaveBeenCalledWith('已发起 2 张图片下载', { customClass: 'tf-message--single-line' })
  } finally {
    wrapper.unmount()
  }
})

it('智能详情判定商品类型后直接展示返回的数据，只读取一次', async () => {
  mocks.detail.mockClear().mockResolvedValue({ id: 16532, is_new: 0, images: [], sale_price: 1234 })
  const wrapper = mount(SmartProductDetail, {
    global: {
      components: { ElButton },
      stubs: { Swiper: true, MobileDialog: true, DataEmptyState: true, IconRenderer: true }
    }
  })
  try {
    await flushPromises()
    expect(wrapper.findComponent(ProductDetail).exists()).toBe(true)
    expect(mocks.detail).toHaveBeenCalledTimes(1)
  } finally {
    wrapper.unmount()
  }
})
