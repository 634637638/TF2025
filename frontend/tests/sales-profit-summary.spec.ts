import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SalesProfitSummary from '@/views/sales/page/SalesProfitSummary.vue'
import type { CheckoutGoodsDraft } from '@/types/sales-checkout'

const hidden = vi.hoisted(() => new Set<string>())
vi.mock('@/components/accessory-field-permissions', async importOriginal => ({
  ...await importOriginal<typeof import('@/components/accessory-field-permissions')>(),
  canViewAccessoryField: (field: string) => !hidden.has(field)
}))

const goodsLine = (overrides: Partial<CheckoutGoodsDraft> = {}): CheckoutGoodsDraft => ({
  key: '1',
  option: { id: 1, name: '数据线', brand_name: null, product_model: null, barcode: null,
    sale_price: 150, quantity: 20, serial_quantity: 0, purchase_cost: 20 },
  quantity: 1, unit_price: 150, sale_type: 'sale', linked_phone_id: 1, serial_mode: false,
  serial_numbers: [], gift_return_unit_price: null, ...overrides
})

afterEach(() => hidden.clear())

describe('SalesProfitSummary', () => {
  it('同时汇总手机、收费商品和赠送商品的成本与利润', () => {
    const wrapper = mount(SalesProfitSummary, {
      props: {
        lines: [{ key: 'phone:1', name: '手机 PD-L', purchase_cost: 5999, sale_price: 6000 }],
        goods: [
          goodsLine({ quantity: 2, unit_price: 30 }),
          goodsLine({ key: '2', option: { ...goodsLine().option!, name: '保护壳', purchase_cost: 15 }, unit_price: 20, sale_type: 'gift' })
        ],
        showPhoneSalePrice: true,
        showGoods: true
      }
    })

    expect(wrapper.text()).toContain('手机 PD-L')
    expect(wrapper.text()).toContain('数据线')
    expect(wrapper.text()).toContain('赠送')
    expect(wrapper.text()).toContain('总成本 ¥6054')
    expect(wrapper.text()).toContain('整单销售额 ¥6060')
    expect(wrapper.text()).toContain('总利润 ¥6')
    expect(wrapper.text()).toContain('利润率 0.1%')
  })

  it('从150改为100时，商品单价、小计和整单销售额分别更新，缺少成本时仍显示售价', async () => {
    const line = goodsLine({ option: { ...goodsLine().option!, purchase_cost: null } })
    const wrapper = mount(SalesProfitSummary, {
      props: {
        lines: [{ key: 'phone:1', name: '手机', purchase_cost: 9000, sale_price: 9400 }],
        goods: [line], showPhoneSalePrice: true, showGoods: true
      }
    })
    expect(wrapper.text()).toContain('整单销售额 ¥9550')
    await wrapper.setProps({ goods: [{ ...line, unit_price: 100 }] })
    const goodsRow = wrapper.findAll('[role="row"]').at(-1)
    expect(goodsRow?.findAll('[role="cell"]').slice(1).map(cell => cell.text())).toEqual(['1', '待核对', '¥100', '¥100', '优惠 -¥50', '待核对'])
    expect(wrapper.text()).toContain('整单销售额 ¥9500')
    expect(wrapper.text()).toContain('总利润 待核对')
    expect(wrapper.text()).toContain('部分商品缺少参考进价')
  })

  it('SN明细按实际串码数量计算分币，单价与小计独立显示', () => {
    const wrapper = mount(SalesProfitSummary, {
      props: {
        lines: [], showPhoneSalePrice: true, showGoods: true,
        goods: [goodsLine({ quantity: 9, unit_price: 0.29, serial_mode: true, serial_numbers: ['00ABC', '00DEF'] })]
      }
    })
    expect(wrapper.findAll('[role="cell"]').map(cell => cell.text()).slice(1, 5)).toEqual(['2', '¥20', '¥0.29', '¥0.58'])
    expect(wrapper.text()).toContain('整单销售额 ¥0.58')
  })

  it('未填售价时不将缺失金额当作0元', async () => {
    const wrapper = mount(SalesProfitSummary, {
      props: {
        lines: [{ key: 'phone:1', name: '手机', purchase_cost: 0, sale_price: null }],
        goods: [goodsLine({ unit_price: 100 })], showPhoneSalePrice: true, showGoods: true
      }
    })
    expect(wrapper.text()).toContain('整单销售额 待填写')
    expect(wrapper.text()).toContain('总利润 待核对')
    await wrapper.setProps({ lines: [{ key: 'phone:1', name: '手机', purchase_cost: null, sale_price: 300 }] })
    expect(wrapper.text()).toContain('总成本 待核对')
    expect(wrapper.text()).toContain('整单销售额 ¥400')
  })

  it('区分成本无权查看，并在销售小计隐藏时同步隐藏整单金额和派生利润', async () => {
    hidden.add('purchase_cost')
    hidden.add('total_price')
    const wrapper = mount(SalesProfitSummary, {
      props: {
        lines: [{ key: 'phone:1', name: '手机', purchase_cost: 80, sale_price: 200 }],
        goods: [goodsLine()], showPhoneSalePrice: true, showGoods: true
      }
    })
    expect(wrapper.text()).toContain('整单销售额 无权查看')
    expect(wrapper.text()).toContain('总成本 无权查看')
    expect(wrapper.text()).toContain('总利润 无权查看')
    expect(wrapper.text()).not.toContain('¥350')
    expect(wrapper.text()).not.toContain('参考进价，结算时')
    await wrapper.setProps({ showGoods: false })
    expect(wrapper.text()).not.toContain('数据线')
    expect(wrapper.text()).toContain('整单销售额 无权查看')
  })

  it('销售员隐藏进价时仍实时显示价差，获权后用商品参考进价汇总', async () => {
    hidden.add('purchase_cost')
    hidden.add('profit')
    const props = {
      lines: [{ key: 'phone:1', name: '手机', purchase_cost: 9000, sale_price: 9400 }],
      goods: [goodsLine({ unit_price: 100 })], showPhoneSalePrice: true, showGoods: true
    }
    const wrapper = mount(SalesProfitSummary, { props })
    expect(wrapper.text()).toContain('整单销售额 ¥9500')
    expect(wrapper.text()).toContain('当前角色的商品进价字段已隐藏')
    expect(wrapper.get('.status-danger').text()).toBe('优惠 -¥50')
    await wrapper.setProps({ goods: [goodsLine({ unit_price: 160, quantity: 2 })] })
    expect(wrapper.get('.status-success').text()).toBe('溢价 +¥20')
    await wrapper.setProps({ ...props, showSalesAccessoryPrice: true })
    expect(wrapper.text()).toContain('总成本 ¥9020')
    expect(wrapper.text()).toContain('总利润 ¥480')
    expect(wrapper.text()).not.toContain('无权查看')
    await wrapper.setProps({ showPhoneCost: false })
    expect(wrapper.text()).toContain('总成本 无权查看')
    expect(wrapper.text()).toContain('¥20')
    expect(wrapper.text()).not.toContain('¥9000')
    await wrapper.setProps({ showPhoneCost: true, showSalesAccessoryPrice: false })
    expect(wrapper.text()).toContain('总成本 无权查看')
    expect(wrapper.text()).not.toContain('¥20')
  })
})
