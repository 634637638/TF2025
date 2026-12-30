import { onBeforeUnmount, onMounted } from 'vue'
import { TIME_FORMATS, TimeUtil } from '@/utils/time'

export interface PublicPriceContact {
  name: string
  phone: string
}

export const getPublicPriceContactKey = (contact?: PublicPriceContact | null) => {
  if (!contact) return ''
  return `${contact.name}|${contact.phone}`
}

export const parsePublicPriceContacts = (raw: string | PublicPriceContact[] | undefined): PublicPriceContact[] => {
  if (Array.isArray(raw)) {
    return raw
      .map(item => ({ name: String(item?.name || '').trim(), phone: String(item?.phone || '').trim() }))
      .filter(item => item.name && item.phone)
  }

  return String(raw || '').split(/\r?\n/).map(line => {
    const [name, ...phoneParts] = line.split('|')
    return { name: String(name || '').trim(), phone: phoneParts.join('|').trim() }
  }).filter(item => item.name && item.phone)
}

export const getDefaultPublicPriceContact = (
  contacts: PublicPriceContact[],
  configuredKey?: string
) => {
  if (!contacts.length) return undefined
  const key = String(configuredKey || '').trim()
  return contacts.find(contact => getPublicPriceContactKey(contact) === key) || contacts[0]
}

export const formatPublicPriceWatermark = (template: string | undefined, contact?: PublicPriceContact, includeTime = true): string => {
  // 兼容旧版本变量模板，但号码和名称不再由系统自动注入。
  const value = String(template || '').replace(/\{(?:name|phone)\}/g, '').replace(/\s+/g, ' ').trim()
  if (!value) return ''
  const withoutLegacyTime = value.replace(/\s*\{time\}\s*/g, ' ').trim()
  return includeTime
    ? `${withoutLegacyTime} ${TimeUtil.nowFormatted(TIME_FORMATS.DATETIME)}`.trim()
    : withoutLegacyTime
}

/** 批发报价、销售报价均为实时数据。返回前台或浏览器恢复页面时只刷新一次。 */
export function usePublicPriceRefresh(loadPrices: () => Promise<unknown>, loadSettings: (force: boolean) => Promise<unknown>) {
  let suspended = false
  const refresh = (forceSettings: boolean) => {
    void Promise.allSettled([loadSettings(forceSettings), loadPrices()])
  }
  const suspend = () => { suspended = true }
  const resume = () => {
    if (!suspended || document.visibilityState === 'hidden') return
    suspended = false
    refresh(true)
  }
  const visibilityChanged = () => {
    if (document.visibilityState === 'hidden') suspend()
    else resume()
  }
  const settingsChanged = (event: StorageEvent) => {
    if (event.key === 'tf2025:site-settings-version' && event.newValue && !suspended) void loadSettings(true)
  }

  onMounted(() => {
    suspended = document.visibilityState === 'hidden'
    document.addEventListener('visibilitychange', visibilityChanged)
    window.addEventListener('pagehide', suspend)
    window.addEventListener('pageshow', resume)
    window.addEventListener('storage', settingsChanged)
    // Pinia 可复用应用刚启动时的站点设置，报价始终重新取数。
    refresh(false)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', visibilityChanged)
    window.removeEventListener('pagehide', suspend)
    window.removeEventListener('pageshow', resume)
    window.removeEventListener('storage', settingsChanged)
  })
}
