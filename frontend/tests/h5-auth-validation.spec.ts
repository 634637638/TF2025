import { defineComponent, h, ref } from 'vue'
import { ElButton, ElCheckbox, ElForm, ElFormItem, ElInput } from 'element-plus'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useForm, ValidationRules } from '@/composables/forms/useForm'
import LoginView from '@/views/H5-mobile/page/LoginView.vue'
import RegisterView from '@/views/H5-mobile/page/RegisterView.vue'
import OrderQuery from '@/views/H5-mobile/page/OrderQuery.vue'
import Checkout from '@/views/H5-mobile/page/Checkout.vue'
import { H5_STORAGE_KEYS } from '@/constants/storage'
import { storage } from '@/services/storage'
import { unifiedApi } from '@/utils/unified-api'

const mocks = vi.hoisted(() => ({ login: vi.fn(), register: vi.fn(), orders: vi.fn(), createOrder: vi.fn(), push: vi.fn(), replace: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn(), setToken: vi.fn(), setUser: vi.fn() }))
vi.mock('@/composables', () => ({ useForm, ValidationRules, useLoadingState: () => ({ loading: ref(false) }) }))
vi.mock('@/api/auth', () => ({ login: mocks.login, register: mocks.register, getUserOrders: vi.fn(), tokenManager: { setToken: mocks.setToken, isAuthenticated: () => false }, userManager: { setUser: mocks.setUser, getUser: () => null } }))
vi.mock('@/api/shop-public', () => ({ getPublicConfig: async () => ({ success: true, data: {} }), getOrdersByPhone: mocks.orders,
  createOrder: mocks.createOrder,
  getProductDetail: async () => ({ brand_id: 1, model_id: 1, color_id: 1, memory_id: 1 }),
  getStockDistribution: async () => ({ stores: [{ store_id: 8, store_name: '测试门店', stock_count: 1 }] })
}))
vi.mock('@/composables/useNotification', () => ({ useNotification: () => mocks }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push, replace: mocks.replace, currentRoute: ref({ name: 'MobileOrderQuery' }) }), useRoute: () => ({ query: {} }) }))

const wrappers: ReturnType<typeof mount>[] = []
const render = async (view: typeof LoginView) => {
  const wrapper = mount(view, { attachTo: document.body, global: { components: { ElButton, ElCheckbox, ElForm, ElFormItem, ElInput }, stubs: { RouterLink: defineComponent({ setup: (_, { slots }) => () => h('a', slots.default?.()) }), SectionLoading: true, DataEmptyState: true }, directives: { 'tf-loading': {} } } })
  wrappers.push(wrapper)
  await flushPromises()
  return wrapper
}
const fill = async (wrapper: ReturnType<typeof mount>, values: string[]) => {
  const inputs = wrapper.findAll('input:not([type="checkbox"])')
  for (const [index, value] of values.entries()) await inputs[index].setValue(value)
}
const click = async (wrapper: ReturnType<typeof mount>) => { await wrapper.get('.el-button').trigger('click'); await flushPromises() }
beforeEach(() => {
  mocks.login.mockResolvedValue({ token: 'mock-session', user: {} })
  mocks.register.mockResolvedValue({ token: 'mock-session', user: {} })
  mocks.orders.mockResolvedValue({ data: [{ customer_name: '张三', items: [] }], total: 1 })
})
afterEach(() => { wrappers.splice(0).forEach(wrapper => wrapper.unmount()); vi.clearAllMocks() })

describe('H5 实际视图首次提交校验', () => {
  it('不先失焦也拒绝非法登录；合法格式手机号与原密码提交', async () => {
    const wrapper = await render(LoginView)
    await fill(wrapper, ['138中00138000', '  Ab<&123  '])
    await click(wrapper)
    expect(mocks.login).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(wrapper.text()).toContain('请输入正确的手机号'))
    await fill(wrapper, ['+86 138-0013-8000', '  Ab<&123  '])
    await click(wrapper)
    expect(mocks.login).toHaveBeenCalledExactlyOnceWith({ phone: '13800138000', password: '  Ab<&123  ' })
  })
  it('注册必须同意协议且两次密码一致，失败不写认证状态', async () => {
    const wrapper = await render(RegisterView)
    await fill(wrapper, ['张三', '13800138000', 'Abc123', 'Abc124'])
    await click(wrapper)
    expect(mocks.register).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(wrapper.text()).toContain('两次输入的密码不一致'))
    await vi.waitFor(() => expect(wrapper.text()).toContain('请阅读并同意用户协议和隐私政策'))
    expect(mocks.setToken).not.toHaveBeenCalled()
    await fill(wrapper, ['张三', '13800138000', 'Abc123', 'Abc123'])
    await wrapper.get('input[type="checkbox"]').setValue(true)
    await click(wrapper)
    expect(mocks.register).toHaveBeenCalledExactlyOnceWith({ name: '张三', phone: '13800138000', password: 'Abc123' })
  })
  it('订单验证拒绝纯空白姓名和非法手机号，合法值才查询', async () => {
    const wrapper = await render(OrderQuery)
    await fill(wrapper, ['138001380001', '   '])
    await click(wrapper)
    expect(mocks.orders).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(wrapper.text()).toContain('请输入姓名'))
    await fill(wrapper, ['13800138000', '张三'])
    await click(wrapper)
    expect(mocks.orders).toHaveBeenCalledExactlyOnceWith('13800138000', { page: 1, page_size: 10, customer_name: '张三' })
  })
})

describe('H5 商城结算库存冲突', () => {
  afterEach(() => {
    storage.remove(H5_STORAGE_KEYS.CHECKOUT_ITEMS, 'session')
    storage.remove(H5_STORAGE_KEYS.LAST_NAME, 'session')
    storage.remove(H5_STORAGE_KEYS.LAST_PHONE, 'session')
  })

  it.each([
    { cartItemId: 1, destination: '/m/cart' },
    { cartItemId: undefined, destination: '/m/products' }
  ])('提示占用并返回 $destination，旧草稿只提交一次', async ({ cartItemId, destination }) => {
    storage.set(H5_STORAGE_KEYS.CHECKOUT_ITEMS, [{
      phoneId: 7, cartItemId, brand_name: '测试品牌', model_name: '测试型号', salePrice: 1200
    }], 'session')
    storage.set(H5_STORAGE_KEYS.LAST_NAME, '测试买家', 'session')
    storage.set(H5_STORAGE_KEYS.LAST_PHONE, '13800138000', 'session')
    const clearCache = vi.spyOn(unifiedApi, 'clearCache').mockImplementation(() => {})
    const response = Promise.withResolvers<never>()
    mocks.createOrder.mockReturnValue(response.promise)
    const wrapper = mount(Checkout, {
      global: { components: { ElButton, ElInput }, stubs: { MobileDialog: true, SectionLoading: true } }
    })
    wrappers.push(wrapper)
    await flushPromises()

    const submit = wrapper.get('.submit-btn')
    await submit.trigger('click')
    await submit.trigger('click')
    expect(mocks.createOrder).toHaveBeenCalledTimes(1)

    response.reject({
      response: { status: 409, data: { code: 'SHOP_ORDER_ITEM_UNAVAILABLE', message: '商品已被其他订单占用' } }
    })
    await flushPromises()

    expect(mocks.warning).toHaveBeenCalledExactlyOnceWith('商品已被其他订单占用')
    expect(mocks.error).not.toHaveBeenCalled()
    expect(clearCache).toHaveBeenCalledWith('/public/')
    expect(mocks.replace).toHaveBeenCalledExactlyOnceWith(destination)
    expect(submit.attributes('disabled')).toBeDefined()
    expect(storage.get(H5_STORAGE_KEYS.ORDER_SUCCESS, 'session')).toBeNull()
  })
})
