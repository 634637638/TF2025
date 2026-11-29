import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTableImage } from '@/utils/table-image'
import { createSettlementImage } from '@/views/payments/settlement-image'

const render = vi.hoisted(() => vi.fn<(element: HTMLElement, options: {
  width: number
  height: number
  scale: number
}) => Promise<HTMLCanvasElement>>())
vi.mock('@/utils/html2canvas', () => ({ loadHtml2Canvas: async () => render }))

const png = new Blob(['original high resolution PNG'], { type: 'image/png' })
let source: HTMLElement
let canvas: HTMLCanvasElement

beforeEach(() => {
  source = document.createElement('div')
  source.className = 'inventory-summary-capture'
  source.style.width = '1400px'
  source.innerHTML = '<div class="el-table"><div class="el-table__header-wrapper"><table><thead><tr><th><div class="cell">型号</div></th><th><div class="cell">内存</div></th></tr></thead></table></div><div class="el-table__body-wrapper"><table><tbody><tr><td><div class="cell">iPhone 17 Pro Max</div></td><td><div class="cell"><span class="memory-badge">8+256GB</span></div></td></tr></tbody></table></div></div>'
  document.body.append(source)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const width = this.matches('th, td')
      ? (this.textContent?.length ?? 0) * 8 + 20
      : Number.parseFloat(this.style.width) || 500
    return new DOMRect(0, 0, width, 144)
  })
  canvas = document.createElement('canvas')
  vi.spyOn(canvas, 'toBlob').mockImplementation(callback => callback(png))
  render.mockImplementation(async (_element: HTMLElement, options: { width: number; height: number; scale: number }) => {
    canvas.width = Math.floor(options.width * options.scale)
    canvas.height = Math.floor(options.height * options.scale)
    return canvas
  })
})

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('销售对库图片导出', () => {
  it('按内容收紧宽度，原样保存高清 PNG 并保留字段和徽章', async () => {
    const before = source.outerHTML
    const result = await createTableImage(source)
    expect(result.blob).toBe(png)
    expect(result.width).toBe(canvas.width)
    expect(result.height).toBe(canvas.height)
    expect(result.width).toBeLessThan(1400)
    const [capture, options] = render.mock.calls[0]
    expect(capture).not.toBe(source)
    expect(capture.textContent).toBe(source.textContent)
    expect(capture.querySelector('.memory-badge')?.textContent).toBe('8+256GB')
    expect(result.width / options.width).toBe(3)
    expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), 'image/png')
    expect(source.outerHTML).toBe(before)
    expect(document.querySelectorAll('.inventory-summary-capture')).toHaveLength(1)
  })

  it('等待 PNG 编码完成才返回导出结果', async () => {
    let complete: BlobCallback | undefined
    vi.mocked(canvas.toBlob).mockImplementation(callback => { complete = callback })
    let resolved = false
    const pending = createTableImage(source).then(result => { resolved = true; return result })
    await vi.waitFor(() => expect(complete).toBeDefined())
    expect(resolved).toBe(false)
    complete?.(png)
    expect((await pending).blob).toBe(png)
  })

  it('截图失败也清理副本并保持页面表格不变', async () => {
    const before = source.outerHTML
    render.mockRejectedValueOnce(new Error('截图失败'))
    await expect(createTableImage(source)).rejects.toThrow('截图失败')
    expect(source.outerHTML).toBe(before)
    expect(document.querySelectorAll('.inventory-summary-capture')).toHaveLength(1)
  })

  it('编码失败返回错误并清理副本', async () => {
    vi.mocked(canvas.toBlob).mockImplementation(callback => callback(null))
    await expect(createTableImage(source)).rejects.toThrow('生成图片失败')
    expect(document.querySelectorAll('.inventory-summary-capture')).toHaveLength(1)
  })
})

describe('货款结算核对图片', () => {
  it.each(['单个打款', '批量打款', '批次详情'])('%s 保留核对字段并移除利润及填写区', async mode => {
    const rows = mode === '批量打款' ? 2 : 1
    const labels = ['型号', '序列号', 'IMEI', '入库价格', '利润']
    const values = ['iPhone 17 Pro Max', 'SERIAL123456789', '123456789012345', '¥6,800.00', '内部利润500']
    const commonFields = mode === '批次详情'
      ? ['核对供应商', '打款时间：2026-11-10', '支付方式：银行转账', '打款人：测试人员', '手机数量：1台', '总成本：6800']
      : ['核对供应商', '数量：2台', '手机货款：6800']
    const summaryFields = mode === '批量打款' ? [...commonFields, '商品货款：5262'] : commonFields
    const summaryHtml = `<section class="settlement-summary"><div class="settlement-summary__fields" style="width: 900px">
      ${summaryFields.map(field => `<span class="settlement-summary__badge">${field}</span>`).join('')}
      <span class="hide-in-capture">内部利润摘要</span>
      ${mode === '批次详情' ? '<span class="hide-in-capture">总销售：7300</span>' : ''}
    </div>${mode === '批次详情' ? '<dl class="settlement-summary__remarks"><dt>备注</dt><dd>核对备注</dd></dl>' : ''}</section>`
    source.innerHTML = `${summaryHtml}
      <div class="table-responsive"><div class="el-table">
        <table><thead><tr>${labels.map((label, index) => `<th${index === 4 ? ' class="hide-in-capture"' : ''}><div class="cell">${label}</div></th>`).join('')}</tr></thead></table>
        <table><tbody>${Array.from({ length: rows }, () => `<tr class="admin-row--peer-transfer is-admin-table-row-hover hover-row row-selected current-row">${values.map((value, index) => `<td${index === 4 ? ' class="hide-in-capture"' : ''}><div class="cell">${value}</div></td>`).join('')}</tr>`).join('')}</tbody></table>
      </div></div>
      ${mode !== '批次详情' ? '<div class="payment-form-cards hide-in-capture">打款方式 打款时间 打款人 备注<input value="内部打款人"><textarea>内部备注</textarea></div>' : ''}`
    const before = source.outerHTML

    await createSettlementImage(source)

    const [capture] = render.mock.calls[0]
    expect(capture.style.padding).toBe('var(--tf-space-2)')
    expect(capture.querySelector('.payment-form-cards')).toBeNull()
    expect(capture.querySelector('input, textarea')).toBeNull()
    expect(capture.textContent).not.toContain('内部')
    values.slice(0, 4).forEach(value => expect(capture.textContent).toContain(value))
    expect(capture.querySelectorAll('th')).toHaveLength(4)
    expect(capture.querySelectorAll('tbody tr')).toHaveLength(rows)
    expect(capture.querySelectorAll('tbody tr.admin-row--peer-transfer')).toHaveLength(rows)
    expect(capture.querySelector('tr:is(.is-admin-table-row-hover, .hover-row, .row-selected, .current-row)')).toBeNull()
    expect(Array.from(capture.querySelectorAll<HTMLElement>('tbody td:first-child'), cell => cell.style.boxShadow)).toEqual(Array(rows).fill('none'))
    expect(Array.from(capture.querySelectorAll('colgroup')).map(group => group.children.length)).toEqual([4, 4])
    const summary = capture.querySelector('.settlement-summary--image')
    expect(summary).not.toBeNull()
    expect(Array.from(summary?.querySelectorAll('.settlement-summary__badge') ?? [], badge => badge.textContent)).toEqual(summaryFields)
    const tables = Array.from(capture.querySelectorAll('table'))
    const columnWidths = (table: HTMLTableElement) => Array.from(table.querySelectorAll('col'), column => Number(column.width))
    expect(columnWidths(tables[0])).toEqual(columnWidths(tables[1]))
    expect(columnWidths(tables[0]).reduce((sum, width) => sum + width, 0)).toBe(898)
    expect(tables.map(table => table.style.width)).toEqual(['898px', '898px'])
    if (mode === '批次详情') {
      expect(summary?.querySelector('.settlement-summary__remarks')?.textContent).toBe('备注核对备注')
      expect(summary?.textContent).not.toContain('总销售')
    }
    expect(source.outerHTML).toBe(before)
    expect(document.querySelector('[aria-hidden="true"]')).toBeNull()
  })
})
