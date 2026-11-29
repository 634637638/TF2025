import { createTableImage } from '@/utils/table-image'

/** 对外核对图片保留摘要与明细，排除内部销售、利润和打款填写区。 */
export const createSettlementImage = (source: HTMLElement) => createTableImage(source, {
  contextClass: 'supplier-phone-payments-view supplier-phone-payments-dialog',
  widthReferenceSelector: '.settlement-summary__fields',
  prepareClone: capture => {
    capture.style.padding = 'var(--tf-space-2)'
    capture.querySelector('.settlement-summary')?.classList.add('settlement-summary--image')
    capture.querySelectorAll('tr').forEach(row => {
      row.classList.remove('is-admin-table-row-hover', 'hover-row', 'row-selected', 'current-row')
    })
    // html2canvas can paint the inset wholesale accent over the whole first cell.
    capture.querySelectorAll<HTMLElement>('tr.admin-row--peer-transfer > td:first-child').forEach(cell => {
      cell.style.setProperty('box-shadow', 'none', 'important')
    })
  }
})
