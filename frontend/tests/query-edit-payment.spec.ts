import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { computed, defineComponent, h } from 'vue'
import ElementPlus, { ElForm } from 'element-plus'
import QueryEditModal from '@/components/query/QueryEditModal.vue'
import { PaymentChannelSelect, PaymentMethodSelect } from '@/components/payment'
import unifiedApi from '@/utils/unified-api'
import { fieldPermissions } from '@/composables/useFieldPermissions'
import { useNotification } from '@/composables/useNotification'
import type { QueryOperationOptions } from '@/types'

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({}) }))
vi.mock('@/utils/unified-api', () => {
  const api = { get: vi.fn(), put: vi.fn().mockResolvedValue({ success: true }) }
  return { default: api, unifiedApi: api }
})
vi.mock('@/composables/useNotification', () => {
  const notifications = { success: vi.fn(), error: vi.fn(), info: vi.fn() }
  return { useNotification: () => notifications }
})
vi.mock('@/services/reference-options', () => ({
  getModels: vi.fn().mockResolvedValue({ success: true, data: [{ id: 2, name: '测试型号', brand_id: 1 }] }),
  getCachedBrands: vi.fn(), getCachedColors: vi.fn(), getCachedMemories: vi.fn(),
  getStores: vi.fn(), getCachedSuppliers: vi.fn(), searchEmployees: vi.fn()
}))

vi.mock('@/composables/usePagePermissions', () => ({ usePagePermissions: () => ({
  canCreate: computed(() => true), canEdit: computed(() => true), requirePermission: () => true
}) }))

const options: QueryOperationOptions = {
  brands: [{ id: 1, name: '测试品牌' }], models: [{ id: 2, name: '测试型号', brand_id: 1 }],
  colors: [{ id: 3, name: '黑色' }], memories: [{ id: 4, name: '128GB', size: '128GB' }],
  suppliers: [], stores: [{ id: 5, name: '测试门店' }], users: []
}
const wrappers: ReturnType<typeof mount>[] = []
const render = async (method: string, channel: string | null, status = 'sold', customerInfo = {}, hasCheckoutOrder = false) => {
  vi.mocked(unifiedApi.get).mockResolvedValue({ success: true, data: {
    basic_info: { phone_id: 11, brand_id: 1, brand: '测试品牌', model_id: 2, model: '测试型号',
      color_id: 3, color: '黑色', memory_id: 4, memory: '128GB', serial_number: 'TESTSERIAL', imei: 'TESTSERIAL', is_new: 1, status_code: status },
    price_info: { purchase_cost: 100, sale_price: 200 },
    time_info: { inventory_time: '2026-11-12', sale_time: '2026-11-12' },
    store_info: { store_id: 5 }, sale_info: { sale_id: 33, payment_method: method, payment_channel: channel, has_checkout_order: hasCheckoutOrder },
    customer_info: customerInfo
  } })
  const wrapper = mount(QueryEditModal, {
    props: { modelValue: false, phoneId: 11, sharedOptions: options },
    global: {
      plugins: [ElementPlus],
      stubs: { ElSelect: true, ElOption: true, ElDatePicker: true, MobileDialog: defineComponent({ inheritAttrs: false,
        setup: (_, { slots }) => () => h('section', [slots.header?.(), slots.default?.(), slots.footer?.()]) }) }
    }
  })
  wrappers.push(wrapper)
  await wrapper.setProps({ modelValue: true })
  await flushPromises()
  return wrapper
}
const save = async (wrapper: ReturnType<typeof mount>) => {
  const button = wrapper.findAll('button').find(item => item.text().includes('保存'))
  expect(button).toBeDefined()
  await button!.trigger('click')
  await flushPromises()
}
afterEach(() => {
  wrappers.splice(0).forEach(wrapper => wrapper.unmount())
  vi.restoreAllMocks()
})

describe('综合查询手机字段权限', () => {
  it('隐藏售价、只读成本时仍能单独编辑支付渠道，保存不回写受限字段', async () => {
    vi.spyOn(fieldPermissions, 'isFieldVisible').mockImplementation((_module, field) => field !== 'basic_info.sale_price')
    vi.spyOn(fieldPermissions, 'isFieldEditable').mockImplementation((_module, field) => field === 'sale_info.payment_channel')
    const wrapper = await render('mobile', 'wechat', 'sold', {}, true)
    expect(wrapper.text()).not.toContain('销售价格')
    expect(wrapper.get('input[placeholder="请输入入库价格"]').attributes('disabled')).toBeDefined()
    expect(wrapper.getComponent(PaymentMethodSelect).vm.$attrs.disabled).toBe(true)
    const channel = wrapper.getComponent(PaymentChannelSelect)
    expect(channel.vm.$attrs.disabled).toBe(false)
    channel.vm.$emit('update:modelValue', 'alipay')
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledExactlyOnceWith('/phones/11', { payment_channel: 'alipay' }, expect.anything())
  })

  it('隐藏支付字段时允许改售价，不校验已遮蔽的收款值', async () => {
    vi.spyOn(fieldPermissions, 'isFieldVisible').mockImplementation((_module, field) => !field.startsWith('sale_info.'))
    vi.spyOn(fieldPermissions, 'isFieldEditable').mockImplementation((_module, field) => field === 'basic_info.sale_price')
    const wrapper = await render('-', '-')
    expect(wrapper.findComponent(PaymentMethodSelect).exists()).toBe(false)
    const model = wrapper.getComponent(ElForm).props('model')
    if (!model) throw new Error('编辑表单缺少数据模型')
    model.sale_price = 310
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledExactlyOnceWith('/phones/11', { sale_price: 310 }, expect.anything())
  })
})

describe('综合查询编辑客户资料', () => {
  it.each([
    { customer_id: null, customer_name: '-', customer_phone: '-', apple_id: '-' },
    { customer_id: 9, customer_name: '-', customer_phone: 'TEMP_1234567890000', apple_id: '-' }
  ])('只改设备备注时不回写历史客户字段 %j', async customerInfo => {
    const wrapper = await render('cash', null, 'sold', customerInfo)
    const model = wrapper.getComponent(ElForm).props('model')
    if (!model) throw new Error('编辑表单缺少数据模型')
    expect(model.customer_name).toBe('')
    expect(model.apple_id).toBe('')
    if (customerInfo.customer_id === null) expect(model.customer_phone).toBe('')
    model.remarks = '已核对设备'
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledExactlyOnceWith('/phones/11', expect.objectContaining({ remarks: '已核对设备' }), { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
    const payload = vi.mocked(unifiedApi.put).mock.calls[0]?.[1]
    for (const field of ['customer_id', 'customer_name', 'customer_phone', 'apple_id']) {
      expect(payload).not.toHaveProperty(field)
    }
  })
})

describe('共同结算设备编辑', () => {
  it('已结算手机更正价格、成色、交易类型和支付，只提交改动并固定入库员', async () => {
    const wrapper = await render('cash', null, 'peer_transfer', {}, true)
    const form = wrapper.getComponent(ElForm)
    const items = form.findAll('.el-form-item')
    expect(items.find(row => row.text().includes('入库员'))?.get('input').attributes('disabled')).toBeDefined()
    for (const label of ['入库价格', '批发价格']) {
      expect(items.find(row => row.text().includes(label))!.get('input').attributes('disabled')).toBeUndefined()
    }
    const model = form.props('model')
    if (!model) throw new Error('编辑表单缺少数据模型')
    Object.assign(model, { purchase_cost: 125, sale_price: 289, is_new: '0', status: 'sold', sale_operator_id: 7,
      payment_method: 'mobile', payment_channel: 'wechat', purchase_operator_id: 10 })
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledExactlyOnceWith('/phones/11', {
      purchase_cost: 125, sale_price: 289, condition: 'used', status: 'sold', sale_operator_id: 7,
      payment_method: 'mobile', payment_channel: 'wechat'
    }, { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
  })

  it('更正客户档案与手机备注共用一次保存请求', async () => {
    const wrapper = await render('cash', null, 'sold', { customer_id: 9, customer_phone: '13900000001', customer_name: '原客户' }, true)
    const model = wrapper.getComponent(ElForm).props('model')
    if (!model) throw new Error('编辑表单缺少数据模型')
    Object.assign(model, { customer_name: '更正姓名', apple_id: 'apple@example.org', remarks: '已核对' })
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledExactlyOnceWith('/phones/11', {
      customer_name: '更正姓名', apple_id: 'apple@example.org', remarks: '已核对'
    }, { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
  })

  it('旧单支付方式缺失时也能单独保存备注', async () => {
    const wrapper = await render('-', '-', 'sold', {}, true)
    await wrapper.get('textarea').setValue('已核对贴膜')
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledExactlyOnceWith('/phones/11', { remarks: '已核对贴膜' }, { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
    expect(wrapper.emitted('success')).toHaveLength(1)
  })

  it('无IMEI设备更正序列号时同步设备编码', async () => {
    const wrapper = await render('cash', null, 'sold', {}, true)
    const model = wrapper.getComponent(ElForm).props('model')
    if (!model) throw new Error('编辑表单缺少数据模型')
    model.serial_number = 'CORRECTEDSN'
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledExactlyOnceWith('/phones/11', {
      imei: 'CORRECTEDSN', serial_number: 'CORRECTEDSN'
    }, { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
  })
})

describe('综合查询编辑支付记录', () => {
  it.each([
    { serial_number: 'ABCD中文' }, { serial_number: 'ABCD_123' }, { serial_number: 'A'.repeat(51) },
    { imei: '123456a789012345', isNoIMEIMode: false }
  ])('设备非法原文阻止保存请求：%j', async values => {
    const wrapper = await render('cash', null)
    const model = wrapper.getComponent(ElForm).props('model')
    if (!model) throw new Error('编辑表单缺少数据模型')
    Object.assign(model, values)
    await save(wrapper)
    expect(unifiedApi.put).not.toHaveBeenCalled()
    await expect.poll(() => wrapper.find('.el-form-item__error').exists()).toBe(true)
  })

  it('编辑保留包含分隔符及前导零的长序列号', async () => {
    const wrapper = await render('cash', null)
    const model = wrapper.getComponent(ElForm).props('model')
    if (!model) throw new Error('编辑表单缺少数据模型')
    const serial = '0001/AB-' + 'A'.repeat(42)
    Object.assign(model, { serial_number: serial, imei: serial, isNoIMEIMode: true })
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledWith('/phones/11', expect.objectContaining({ serial_number: serial, imei: serial }), { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
  })

  it.each(['-', null, ''])('现金无渠道 %s 直接保存为 null，不提交显示占位符', async channel => {
    const wrapper = await render('cash', channel)
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledWith('/phones/11', expect.objectContaining({ payment_method: 'cash', payment_channel: null }), { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
    expect(useNotification().error).not.toHaveBeenCalled()
  })

  it.each(['sold', 'peer_transfer'])('%s 的历史空渠道恢复为空，选择有效渠道后才可保存', async status => {
    const wrapper = await render('mobile', '-', status)
    expect(wrapper.findComponent(PaymentChannelSelect).props('modelValue')).toBe('')
    await save(wrapper)
    expect(unifiedApi.put).not.toHaveBeenCalled()
    expect(useNotification().error).toHaveBeenCalledWith('请选择有效的支付渠道')
    wrapper.findComponent(PaymentChannelSelect).vm.$emit('update:modelValue', 'wechat')
    await flushPromises()
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledWith('/phones/11', expect.objectContaining({ payment_method: 'mobile', payment_channel: 'wechat' }), { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
  })

  it('拒绝错配渠道，切换现金后清空旧渠道并保存', async () => {
    const wrapper = await render('bank_card', 'wechat')
    await save(wrapper)
    expect(unifiedApi.put).not.toHaveBeenCalled()
    expect(useNotification().error).toHaveBeenCalledWith('请选择有效的支付渠道')
    const method = wrapper.findComponent(PaymentMethodSelect)
    method.vm.$emit('update:modelValue', 'cash')
    await flushPromises()
    method.vm.$emit('change', 'cash')
    await flushPromises()
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledWith('/phones/11', expect.objectContaining({ payment_method: 'cash', payment_channel: null }), { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
  })

  it('支付方式占位符必须重新选择，不提交无效编码', async () => {
    const wrapper = await render('-', '-')
    expect(wrapper.findComponent(PaymentMethodSelect).props('modelValue')).toBe('')
    await save(wrapper)
    expect(unifiedApi.put).not.toHaveBeenCalled()
    expect(useNotification().error).toHaveBeenCalledWith('请选择有效的支付方式')
  })

  it.each([['mobile', 'alipay'], ['bank_card', 'bank_transfer'], ['subsidy_card', 'subsidy_card']])('合法 %s / %s 原样保存', async (method, channel) => {
    const wrapper = await render(method, channel)
    await save(wrapper)
    expect(unifiedApi.put).toHaveBeenCalledWith('/phones/11', expect.objectContaining({ payment_method: method, payment_channel: channel }), { showError: false, params: { field_module: 'query_queryview', sale_id: 33 } })
  })
})

it('公共字段过滤保留可写的联系人和零值，排除隐藏、只读、未登记及显式未授权字段', () => {
  const permissions = fieldPermissions.permissions.value
  const input = { contact: '甲', sort_order: 0, phone: '保留原值', status: 0, name: '原名', extra: true }
  try {
    permissions.suppliers_suppliersview = {
      hidden_fields: ['supplier.phone'], readonly_fields: ['supplier.status'],
      editable_fields: ['supplier.contact_person', 'supplier.sort_order', 'supplier.phone', 'supplier.status'],
      has_editable_scope: true
    }
    expect(fieldPermissions.pickEditableFields('suppliers', input)).toEqual({ contact: '甲', sort_order: 0 })
    permissions.suppliers_suppliersview.editable_fields = []
    expect(fieldPermissions.pickEditableFields('suppliers', input)).toEqual({})
  } finally {
    delete permissions.suppliers_suppliersview
  }
})
