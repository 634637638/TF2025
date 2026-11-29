/**
 * Time utilities
 * - Normalize date inputs to Beijing datetime string: YYYY-MM-DD HH:mm:ss
 */

const BEIJING_OFFSET_HOURS = 8

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const DATETIME_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/
const DATETIME_NO_SECONDS_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/
const ISO_LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/
const ISO_TZ_RE = /[zZ]$|[+-]\d{2}:\d{2}$/

function pad2(value) {
  return String(value).padStart(2, '0')
}

function formatBeijingDateTime(date) {
  // getTime() 已是绝对时间点，不能再叠加主机时区，否则在北京时间主机会少 8 小时。
  const beijingMs = date.getTime() + BEIJING_OFFSET_HOURS * 60 * 60 * 1000
  return new Date(beijingMs).toISOString().slice(0, 19).replace('T', ' ')
}

function getBeijingTimeString() {
  return formatBeijingDateTime(new Date())
}

/** 完整秒级北京时间；往返核对拒绝不存在的日期、溢出时分秒及尾随内容。 */
function isBeijingDateTime(value) {
  if (typeof value !== 'string' || value.length !== 19 || !DATETIME_RE.test(value) || Number(value.slice(0, 4)) < 1000) return false
  const parsed = new Date(`${value.replace(' ', 'T')}+08:00`)
  return Number.isFinite(parsed.getTime()) && formatBeijingDateTime(parsed) === value
}

// 时间点转北京时间日期；不依赖部署机器的时区，用于业务单号等日期键。
function formatBeijingDate(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input)
  if (isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function getBeijingDayStart(input = new Date()) {
  const date = formatBeijingDate(input)
  return date ? `${date} 00:00:00` : null
}

function parseLocalDate(input) {
  if (input instanceof Date) {
    return new Date(input.getFullYear(), input.getMonth(), input.getDate())
  }

  if (typeof input === 'string') {
    const match = input.trim().match(/^(\d{4})-(\d{2})-(\d{2})/)
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    }
  }

  const parsed = new Date(input)
  if (isNaN(parsed.getTime())) {
    return null
  }

  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
}

function formatLocalDate(input) {
  if (typeof input === 'string') {
    const match = input.trim().match(/^(\d{4}-\d{2}-\d{2})/)
    if (match) {
      return match[1]
    }
  }

  const date = input instanceof Date ? input : new Date(input)
  if (isNaN(date.getTime())) {
    return ''
  }

  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function addDaysToDateKey(input, days) {
  const date = parseLocalDate(input)
  if (!date) {
    return ''
  }

  date.setDate(date.getDate() + days)
  return formatLocalDate(date)
}

function getMonthDateRange(input) {
  const date = parseLocalDate(input)
  if (!date) {
    return null
  }

  const start = new Date(date.getFullYear(), date.getMonth(), 1)
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0)

  return {
    period_start: formatLocalDate(start),
    period_end: formatLocalDate(end)
  }
}

function getTimeMinutes(input) {
  if (input === undefined || input === null || input === '') {
    return null
  }

  if (input instanceof Date) {
    return input.getHours() * 60 + input.getMinutes()
  }

  if (typeof input === 'string') {
    const match = input.trim().match(/(?:^|\s|T)(\d{2}):(\d{2})(?::\d{2})?/)
    if (match) {
      return Number(match[1]) * 60 + Number(match[2])
    }
  }

  const parsed = new Date(input)
  if (isNaN(parsed.getTime())) {
    return null
  }

  return parsed.getHours() * 60 + parsed.getMinutes()
}

/**
 * Normalize date input to Beijing datetime string.
 * Accepts:
 * - YYYY-MM-DD
 * - YYYY-MM-DD HH:mm[:ss]
 * - YYYY-MM-DDTHH:mm[:ss]
 * - ISO with timezone (Z / +08:00)
 * - Date / timestamp
 */
function normalizeDateTime(input, defaultToNow = true) {
  if (input === undefined || input === null || input === '') {
    return defaultToNow ? getBeijingTimeString() : null
  }

  if (input instanceof Date) {
    return Number.isFinite(input.getTime()) ? formatBeijingDateTime(input) : null
  }

  if (typeof input === 'number') {
    const parsed = new Date(input)
    return Number.isFinite(parsed.getTime()) ? formatBeijingDateTime(parsed) : null
  }

  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) {
      return defaultToNow ? getBeijingTimeString() : null
    }

    if (DATE_ONLY_RE.test(trimmed)) {
      return `${trimmed} 00:00:00`
    }
    if (DATETIME_RE.test(trimmed)) {
      return trimmed
    }
    if (DATETIME_NO_SECONDS_RE.test(trimmed)) {
      return `${trimmed}:00`
    }
    if (ISO_LOCAL_RE.test(trimmed)) {
      const withSpace = trimmed.replace('T', ' ')
      return withSpace.length === 16 ? `${withSpace}:00` : withSpace
    }

    // ISO with timezone or other parseable formats
    if (ISO_TZ_RE.test(trimmed)) {
      const parsed = new Date(trimmed)
      if (!isNaN(parsed.getTime())) {
        return formatBeijingDateTime(parsed)
      }
    }

    const parsed = new Date(trimmed)
    if (!isNaN(parsed.getTime())) {
      return formatBeijingDateTime(parsed)
    }
  }

  return defaultToNow ? getBeijingTimeString() : null
}

/**
 * 归一化交易业务时间。日期-only输入使用所选日期和当前北京时间时分秒，
 * 编辑回传同一业务日期时保留原时间，完整输入保留调用方提供的时分秒。
 */
function normalizeBusinessDateTime(input, now = getBeijingTimeString, existing) {
  const normalized = normalizeDateTime(input, false)
  if (!normalized || !isBeijingDateTime(normalized)) return null
  const dateOnly = typeof input === 'string' && DATE_ONLY_RE.test(input.trim())
  if (!dateOnly) return normalized
  const previous = preserveDateOnlyTime(input, existing)
  if (previous) return previous
  const current = now()
  if (typeof current !== 'string' || !isBeijingDateTime(current)) return null
  const value = `${normalized.slice(0, 10)} ${current.slice(11)}`
  return isBeijingDateTime(value) ? value : null
}

function preserveDateOnlyTime(input, existing) {
  if (typeof input !== 'string' || !DATE_ONLY_RE.test(input.trim())) return null
  const previous = normalizeDateTime(existing, false)
  return isBeijingDateTime(previous) && previous.slice(0, 10) === input.trim() ? previous : null
}

module.exports = {
  isBeijingDateTime,
  getBeijingTimeString,
  formatBeijingDateTime,
  formatBeijingDate,
  getBeijingDayStart,
  normalizeDateTime,
  parseLocalDate,
  formatLocalDate,
  addDaysToDateKey,
  getMonthDateRange,
  getTimeMinutes,
  normalizeBusinessDateTime,
  preserveDateOnlyTime
}
