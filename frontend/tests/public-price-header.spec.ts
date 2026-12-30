import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { usePublicPriceRefresh } from '@/utils/publicPriceSettings'
import PublicPriceHeader from '@/components/base/PublicPriceHeader.vue'

describe('公开报价按钮声明', () => {
  it('默认继承公共规格，显式声明宽度与尺寸后可动态撤销', async () => {
    const wrapper = mount(PublicPriceHeader, { props: { title: '报价' }, slots: { actions: '<span>操作</span>' } })
    const header = wrapper.get('.public-price-header')
    expect(header.attributes('style')).toBeUndefined()
    expect(header.attributes('data-action-size')).toBeUndefined()
    await wrapper.setProps({ actionWidth: 80, actionSize: 'small' })
    expect((header.element as HTMLElement).style.getPropertyValue('--tf-price-header-action-width')).toBe('80px')
    expect(header.attributes('data-action-size')).toBe('small')
    await wrapper.setProps({ actionWidth: undefined, actionSize: undefined })
    expect((header.element as HTMLElement).style.getPropertyValue('--tf-price-header-action-width')).toBe('')
    expect(header.attributes('data-action-size')).toBeUndefined()
    wrapper.unmount()
  })

  it('支持 CSS 长度声明，空声明回到默认；无操作插槽不创建按钮区域', async () => {
    const wrapper = mount(PublicPriceHeader, { props: { title: '营销', actionWidth: ' 7rem ' } })
    expect((wrapper.element as HTMLElement).style.getPropertyValue('--tf-price-header-action-width')).toBe('7rem')
    expect(wrapper.find('.notice-section').exists()).toBe(false)
    await wrapper.setProps({ actionWidth: ' ' })
    expect((wrapper.element as HTMLElement).style.getPropertyValue('--tf-price-header-action-width')).toBe('')
    wrapper.unmount()
  })
})

it('实时批发与销售报价进入时取数，恢复事件合并，卸载后不再刷新', () => {
  const prices = vi.fn(async () => [])
  const settings = vi.fn(async (_force: boolean) => ({}))
  const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const page = mount({
    setup() { usePublicPriceRefresh(prices, settings) },
    render: () => null
  })
  const restore = () => {
    visible.mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pagehide'))
    visible.mockReturnValue('visible')
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pageshow'))
  }
  try {
    window.dispatchEvent(new Event('pageshow'))
    expect(prices).toHaveBeenCalledTimes(1)
    expect(settings).toHaveBeenCalledWith(false)
    restore()
    expect(prices).toHaveBeenCalledTimes(2)
    expect(settings).toHaveBeenLastCalledWith(true)
    page.unmount()
    restore()
    expect(prices).toHaveBeenCalledTimes(2)
  } finally {
    visible.mockRestore()
  }
})
