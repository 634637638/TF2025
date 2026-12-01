import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import { parse } from '@vue/compiler-sfc'
import { auditAsyncSearchButtonUsage, auditBatchButtonSizes, auditButtonContract, auditButtonInlineStyles, auditButtonSizeDeclarations, auditCommandButtonSizes, auditOverlayDangerUsage, auditRefreshButtonUsage, auditTableButtonUsage, collectButtonClasses } from './lib/button-contract.mjs'

const root = resolve(import.meta.dirname, '..')
const sourceRoot = join(root, 'src')
const adminLayoutSource = readFileSync(join(sourceRoot, 'styles/admin-layout.css'), 'utf8')
const tableStyleSource = readFileSync(join(sourceRoot, 'styles/components/_table.scss'), 'utf8')
const tableLayoutSource = readFileSync(join(sourceRoot, 'utils/table-layout.ts'), 'utf8')
const messageBoxSource = readFileSync(join(sourceRoot, 'utils/message-box.ts'), 'utf8')
const buttonStyleSource = readFileSync(join(sourceRoot, 'styles/components/_buttons.scss'), 'utf8')
const standardsViewSource = readFileSync(join(sourceRoot, 'views/standards/StandardsAuditView.vue'), 'utf8')
const checkedExtensions = new Set(['.vue', '.scss', '.css'])
const publicLayoutFiles = new Set([
  'src/styles/admin-layout.css',
  'src/styles/components/_table.scss',
  'src/styles/components/_dialog-actions.scss',
  'src/styles/components/_tabs.scss'
])
const colorSourceFile = 'src/styles/components/_buttons.scss'
const manifest = JSON.parse(readFileSync(resolve(root, '../docs/frontend/standards-manifest.json'), 'utf8'))

// 已登记的公共控件按对应专项规范维护；业务及未登记组件只能引用公共按钮规格。
const publicControlSources = new Set()
function registerPublicControl(file) {
  if (!existsSync(file) || publicControlSources.has(file)) return
  publicControlSources.add(file)
  const source = readFileSync(file, 'utf8')
  if (file.endsWith('.vue')) {
    for (const style of parse(source).descriptor.styles) {
      if (style.src?.startsWith('.')) registerPublicControl(resolve(dirname(file), style.src))
    }
  } else {
    for (const match of source.matchAll(/@(?:use|forward|import)\s+['"]([^'"]+)['"]/g)) {
      if (!match[1].startsWith('.')) continue
      const target = resolve(dirname(file), match[1])
      const candidates = [target, `${target}.scss`, `${target}.css`, join(dirname(target), `_${basename(target)}.scss`)]
      const dependency = candidates.find(candidate => existsSync(candidate) && statSync(candidate).isFile())
      if (dependency) registerPublicControl(dependency)
    }
  }
}
for (const standard of manifest.standards) {
  for (const source of standard.publicSources) {
    if (source.startsWith('frontend/src/components/')) registerPublicControl(resolve(root, '..', source))
  }
}

const semanticSelector = /\.(?:el-button--(?:primary|success|warning|danger|info)|btn-(?:primary|secondary|success|warning|danger|info|default|light|dark|edit|delete|view|permission|field-permission|role|manage|pin|outline-(?:primary|secondary|success|warning|danger|info)))\b/
const unifiedContext = /\.(?:action-buttons|mobile-row-actions|mobile-inline-actions|table-actions|tf-table-actions|card-actions|batch-actions-buttons|tf-dialog-actions|tf-dialog-toolbar|mobile-dialog-footer|default-footer|dialog-footer|modal-footer|image-modal-footer|confirm-footer|icon-picker-footer|photo-preview-footer|photo-viewer-footer|quick-sale-footer|publish-to-h5-footer|receipt-footer|record-footer|scanner-footer|mobile-footer|inventory-mobile-footer|payment-dialog-footer|sale-dialog-footer|apply-dialog-footer|detail-modal-footer|return-dialog-footer|edit-dialog-footer|scanner-dialog-footer|wholesale-modal-footer|footer-actions|user-role-footer-actions)\b/
const tableActionContainer = /\.(?:action-buttons|mobile-row-actions|mobile-inline-actions|table-actions|tf-table-actions)(?:\)|:[\w-]+(?:\([^)]*\))?)*\s*$/
const buttonSelector = /(?:\.el-button|\.btn(?:\b|[-_])|button\b)/
const allButtonSelector = /(?:^|[\s>+~,(])(?:button\b|\.el-button\b|\.[\w-]*(?:btn|button)[\w-]*\b)/i
const legacyButtonSelector = /(?:^|[\s>+~,])(?:button)?\.(?:btn|btn-(?:sm|md|lg|action|edit|delete|view|permission|field-permission|role|manage|pin))(?=[\s:.#>+~,{]|$)/
const visualProperties = new Set([
  'background', 'background-color', 'border', 'border-color', 'border-radius',
  'box-shadow', 'color', 'font-size', 'font-weight', 'height', 'line-height',
  'max-height', 'max-width', 'min-height', 'min-width', 'padding',
  'padding-block', 'padding-bottom', 'padding-inline', 'padding-left',
  'padding-right', 'padding-top', 'transform', 'width'
])
const colorProperties = new Set(['background', 'background-color', 'border', 'border-color', 'box-shadow', 'color', 'fill', 'stroke'])
const literalColorPattern = /(?:#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\bwhite\b|\bblack\b)/i

function walk(directory, files = []) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry)
    const stat = statSync(path)
    if (stat.isDirectory()) walk(path, files)
    else if (checkedExtensions.has(extname(path))) files.push(path)
  }
  return files
}

function styleSections(file, source) {
  if (!file.endsWith('.vue')) return [{ source, lineOffset: 0 }]
  return [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(match => ({
    source: match[1],
    lineOffset: source.slice(0, match.index).split('\n').length - 1
  }))
}

function lineNumber(source, index) {
  return source.slice(0, index).split('\n').length
}

function declarations(body) {
  let depth = 0
  let topLevel = ''
  for (const character of body) {
    if (character === '{') {
      depth += 1
      topLevel += ' '
    } else if (character === '}') {
      depth = Math.max(0, depth - 1)
      topLevel += ' '
    } else {
      topLevel += depth === 0 ? character : ' '
    }
  }
  const result = []
  const pattern = /(?:^|[;{}])\s*([\w-]+)\s*:\s*([^;{}]+)/g
  let match
  while ((match = pattern.exec(topLevel))) result.push({ property: match[1].toLowerCase(), value: match[2].trim() })
  return result
}

function auditSection(relativeFile, source, lineOffset) {
  const findings = []
  const isPublicLayout = publicLayoutFiles.has(relativeFile)
  const isColorSource = relativeFile === colorSourceFile
  const stack = []
  let tokenStart = 0

  const reportLine = index => lineOffset + lineNumber(source, index)

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]
    if (character === '{') {
      const header = source.slice(tokenStart, index)
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '')
        .trim()
      stack.push({ header, start: index + 1, line: reportLine(index) })
      tokenStart = index + 1
      continue
    }
    if (character !== '}' || stack.length === 0) continue

    const block = stack.pop()
    const body = source.slice(block.start, index)
    const selectorPath = [...stack.map(item => item.header), block.header].join(' ')
    const props = declarations(body)

    if (!isColorSource && allButtonSelector.test(selectorPath)) {
      const privateColors = props.filter(item => (
        colorProperties.has(item.property) &&
        literalColorPattern.test(item.value) &&
        !/^var\(/i.test(item.value)
      ))
      if (privateColors.length) {
        findings.push(`${relativeFile}:${block.line} 按钮颜色必须读取 _buttons.scss 公共变量 (${privateColors.map(item => item.property).join(', ')})`)
      }
    }

    if (!isPublicLayout && !isColorSource && semanticSelector.test(selectorPath)) {
      const forbidden = props.filter(item => colorProperties.has(item.property))
      if (forbidden.length) {
        findings.push(`${relativeFile}:${block.line} 语义按钮颜色必须由 _buttons.scss 控制 (${forbidden.map(item => item.property).join(', ')})`)
      }
    }

    if (!isPublicLayout && !isColorSource && unifiedContext.test(selectorPath) && buttonSelector.test(selectorPath)) {
      const forbidden = props.filter(item => visualProperties.has(item.property))
      if (forbidden.length) {
        findings.push(`${relativeFile}:${block.line} 统一操作区按钮不得覆盖视觉尺寸 (${forbidden.map(item => item.property).join(', ')})`)
      }
    }

    if (!isPublicLayout && !isColorSource && unifiedContext.test(selectorPath)) {
      const wrapping = props.filter(item => item.property === 'flex-wrap' && /^wrap(?:-reverse)?(?:\s*!important)?$/i.test(item.value))
      if (wrapping.length) {
        findings.push(`${relativeFile}:${block.line} 统一操作按钮必须保持一行，业务页面不得覆盖 flex-wrap`)
      }

      const spacing = tableActionContainer.test(block.header)
        ? props.filter(item => ['gap', 'row-gap', 'column-gap'].includes(item.property))
        : []
      if (spacing.length) {
        findings.push(`${relativeFile}:${block.line} 统一操作按钮间距只能由公共样式控制，业务页面不得重复定义 (${spacing.map(item => item.property).join(', ')})`)
      }
    }

    if (!isPublicLayout && !isColorSource && legacyButtonSelector.test(selectorPath)) {
      const forbidden = props.filter(item => visualProperties.has(item.property))
      if (forbidden.length) {
        findings.push(`${relativeFile}:${block.line} 旧版按钮视觉必须由全局规则控制 (${forbidden.map(item => item.property).join(', ')})`)
      }
    }

    tokenStart = index + 1
  }

  return findings
}

function auditFile(file) {
  const rawSource = readFileSync(file, 'utf8')
  const relativeFile = relative(root, file)
  const findings = styleSections(file, rawSource).flatMap(section => auditSection(relativeFile, section.source, section.lineOffset))
  if (file.endsWith('.vue')) {
    for (const finding of auditButtonSizeDeclarations(rawSource, { allowPreview: relativeFile === 'src/views/standards/StandardsAuditView.vue' })) {
      findings.push(`${relativeFile}:${finding.line} ${finding.message}`)
    }
    for (const finding of auditTableButtonUsage(rawSource)) {
      findings.push(`${relativeFile}:${finding.line} ${finding.message}`)
    }
  }

  // 业务页面的实际按钮无论叫什么 class，PC / 手机端都不得重写公共外观。
  if ((relativeFile.startsWith('src/views/') || relativeFile.startsWith('src/components/')) && !publicControlSources.has(file)) {
    for (const section of styleSections(file, rawSource)) {
      for (const finding of auditButtonContract(section.source, buttonClasses)) {
        findings.push(`${relativeFile}:${section.lineOffset + finding.line} 业务按钮外观必须由公共入口控制 (${finding.property}; ${finding.selectors.join(', ')})`)
      }
    }
    if (file.endsWith('.vue')) {
      for (const finding of auditButtonInlineStyles(rawSource)) {
        findings.push(`${relativeFile}:${finding.line} 按钮行内样式只能声明布局，外观必须引用公共规格 (${finding.property})`)
      }
    }
  }

  for (const match of rawSource.matchAll(/<(?:el-button|button)\b[^>]*(?:\bstyle|:style|v-bind:style)\s*=[^>]*(?:color|background|border|box-shadow)\s*:[^>]*(?:#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|\bwhite\b|\bblack\b)[^>]*>/gi)) {
    findings.push(`${relativeFile}:${lineNumber(rawSource, match.index)} 按钮行内样式不得定义颜色，必须使用公共语义类型`)
  }

  return findings
}

const sourceFiles = walk(sourceRoot)
const buttonClasses = collectButtonClasses(sourceFiles.filter(file => file.endsWith('.vue')).map(file => readFileSync(file, 'utf8')))
const findings = sourceFiles.flatMap(auditFile)
for (const file of sourceFiles.filter(path => path.endsWith('.vue'))) {
  const path = relative(sourceRoot, file)
  for (const { line, message } of auditRefreshButtonUsage(readFileSync(file, 'utf8'))) {
    findings.push(`src/${path}:${line} ${message}`)
  }
  if (path !== 'components/search/SearchActionButton.vue') {
    for (const { line, message } of auditAsyncSearchButtonUsage(readFileSync(file, 'utf8'))) {
      findings.push(`src/${path}:${line} ${message}`)
    }
  }
}
for (const path of [
  'components/PublishToH5Modal.vue',
  'views/H5-admin/page/banners.vue',
  'views/H5-admin/page/config.vue',
  'views/H5-admin/page/home-sections.vue',
  'views/H5-admin/page/templates.vue',
  'views/H5-admin/page/SoldProductsView.vue',
  'views/query/QueryView.vue',
  'views/repairs/RepairsView.vue',
  'views/subsidy/components/SubsidyApplyDialog.vue',
  'views/subsidy/components/SubsidyPhotoManageDialog.vue',
  'views/system/SystemView.vue'
]) {
  const { descriptor } = parse(readFileSync(join(sourceRoot, path), 'utf8'))
  if (!/<MediaThumbnailActions\b/.test(descriptor.template?.content ?? '')) {
    findings.push(`src/${path} 的缩略图操作必须接入 MediaThumbnailActions`)
  }
}
for (const file of sourceFiles.filter(path => path.endsWith('.vue'))) {
  const path = relative(sourceRoot, file)
  if (['components/MediaPreviewViewer.vue', 'components/ProfessionalScanner.vue'].includes(path)) continue
  for (const { line, message } of auditOverlayDangerUsage(readFileSync(file, 'utf8'))) {
    findings.push(`src/${path}:${line} ${message}`)
  }
}
const thumbnailActionSource = readFileSync(join(sourceRoot, 'components/MediaThumbnailActions.vue'), 'utf8')
if (/fa-(?:search-plus|magnifying-glass-plus)\b|\bpreviewable\b/.test(thumbnailActionSource)) {
  findings.push('缩略图查看入口由图片本身提供，公共操作组件不得重复显示放大镜')
}
findings.push(...auditCommandButtonSizes(buttonStyleSource).map(message => `src/styles/components/_buttons.scss ${message}`))

// :not() 会累加选择器优先级，基线筛选条件必须放入 :where()，避免盖住语义按钮。
const baseButtonSelectors = [
  ".el-button:where(:not([class*='el-button--']):not(.is-text):not(.is-link):not([link]))",
  '.el-button:where(:not(.is-circle):not(.is-text):not(.is-link))'
]
for (const selector of baseButtonSelectors) {
  if (!buttonStyleSource.includes(selector)) {
    findings.push('src/styles/components/_buttons.scss 默认按钮基线必须用 :where() 降低优先级，不能覆盖公共语义按钮的颜色和尺寸')
  }
}

for (const semantic of ['service-card', 'service-float']) {
  if (!buttonStyleSource.includes(`:not(.tf-button--${semantic})`)) {
    findings.push(`src/styles/components/_buttons.scss 客服 ${semantic} 必须排除普通按钮基线，避免固定高度和默认白底`)
  }
}

// 手机端操作、筛选胶囊和图标角标语义必须排除普通基线，并先在公共入口定义完整状态。
for (const semantic of ['h5-action', 'h5-action-icon', 'pill-filter']) {
  if (!buttonStyleSource.includes(`:not(.tf-button--${semantic})`)) {
    findings.push(`src/styles/components/_buttons.scss 手机端 ${semantic} 必须排除普通按钮基线，避免固定高度和字号覆盖公共规格`)
  }
}
if (!/\.el-button\.tf-button--h5-action\s*\{[^}]*height:\s*var\(--tf-h5-action-height\)/.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 手机端操作按钮必须使用公共 --tf-h5-action-height 规格令牌')
}
if (!/\.el-button\.tf-button--h5-header\s*\{[^}]*width:\s*var\(--tf-h5-action-icon-size\)[^}]*border-radius:\s*var\(--tf-radius-full\)/.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 商城页头图标按钮必须使用公共 32px 规格与圆形令牌')
}
if (!/\.el-button\.tf-button--pill-filter\.is-active/.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 筛选胶囊必须先定义选中状态再开放给页面使用')
}
if (!/\.el-button\.tf-button--content\.tf-button--media-tile\s*\{[^}]*aspect-ratio:\s*1\s*;[^}]*padding:\s*0\s*;/.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 媒体缩略图的方形比例和内边距必须在公共入口维护')
}
if (!/--tf-button-overlay-icon-size:\s*var\(--tf-type-scale-16\)/.test(buttonStyleSource)
  || !/\.el-button\.el-button\.tf-button--overlay-tool i\s*\{[^}]*font-size:\s*var\(--tf-button-overlay-icon-size\)/.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 媒体覆盖工具图标字号必须通过公共 --tf-button-overlay-icon-size 统一维护')
}
if (!buttonStyleSource.includes("tf-button--scanner-control[aria-pressed='true']")) {
  findings.push('src/styles/components/_buttons.scss 扫码器选中反馈必须由公共入口维护')
}
if (!/\.el-button\.tf-button--icon-badge\s*\{[^}]*width:\s*var\(--tf-button-badge-size\)/.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 图标删除角标必须使用公共 --tf-button-badge-size 规格')
}
if (!/body \.el-button\.el-button\.tf-button--tab-action i\s*\{[^}]*font-size:\s*var\(--tf-type-scale-12\)/.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 标签栏操作按钮图标字号必须由公共段维护，页面不得私自定义')
}
if (!/\.el-button\.tf-button--service-card\s*\{[^}]*height:\s*auto\s*;[^}]*min-height:\s*var\(--tf-service-card-min-height\)/.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 客服卡片必须按内容自适应高度并使用公共最小高度')
}
if (!/\.el-button\.tf-button--service-card\s*\+\s*\.el-button\.tf-button--service-card\s*\{\s*margin-left:\s*0/.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 客服卡片须清除相邻按钮左边距，防止手机端横向溢出')
}

const standardsButtonRequirements = [
  [/class="section-actions batch-actions-buttons"\s+data-size="small"/, '规范与审计标杆页必须提供显式小号批量操作预览'],
  [/class="section-actions batch-actions-buttons"/, '规范与审计标杆页必须预览复用公共批量操作按钮规格'],
  [/class=["'][^"']*table-inline-action/, '规范与审计标杆页必须提供表格内紧凑文字按钮预览'],
  [/card-actions\s+tf-actions--fit-row/, '规范与审计标杆页卡片操作必须使用 .card-actions.tf-actions--fit-row'],
  [/class=["'][^"']*tf-button--view/, '规范与审计标杆页查看按钮必须声明 tf-button--view 语义'],
  [/class=["'][^"']*tf-button--save/, '规范与审计标杆页主操作预览必须声明 tf-button--save 语义'],
  [/class=["'][^"']*tf-button--complete/, '规范与审计标杆页完成预览必须声明 tf-button--complete 语义'],
  [/class=["'][^"']*tf-button--delete/, '规范与审计标杆页删除预览必须声明 tf-button--delete 语义'],
  [/tf-button--h5-action/, '规范与审计标杆页手机端操作按钮预览必须声明 tf-button--h5-action 语义'],
  [/tf-button--h5-header/, '规范与审计标杆页应提供商城页头图标按钮预览'],
  [/tf-button--pill-filter/, '规范与审计标杆页筛选胶囊预览必须声明 tf-button--pill-filter 语义'],
  [/tf-button--icon-badge/, '规范与审计标杆页图标角标预览必须声明 tf-button--icon-badge 语义'],
  [/tf-button--cart/, '规范与审计标杆页必须提供公共橙色购物车按钮预览'],
  [/tf-button--media-tile/, '规范与审计标杆页媒体缩略图必须声明公共 tf-button--media-tile 规格'],
  [/tf-button--scanner-control/, '规范与审计标杆页扫码器必须预览公共控制按钮']
]
for (const [pattern, message] of standardsButtonRequirements) {
  if (!pattern.test(standardsViewSource)) findings.push(`src/views/standards/StandardsAuditView.vue ${message}`)
}
if (/standard-card-actions|mobile-card-actions/.test(standardsViewSource)) {
  findings.push('src/views/standards/StandardsAuditView.vue 不得新增重复的卡片操作布局 class')
}

if (!/--admin-data-table-action-gap:\s*8px/i.test(adminLayoutSource)) {
  findings.push('src/styles/admin-layout.css PC 表格操作按钮间距必须统一为 8px')
}
if (!/--admin-data-table-action-edge-space:\s*8px/i.test(adminLayoutSource)) {
  findings.push('src/styles/admin-layout.css PC 操作列左右安全间距必须统一为 8px')
}
for (const message of auditBatchButtonSizes(tableStyleSource)) {
  findings.push(`src/styles/components/_table.scss ${message}`)
}
if (!/gap:\s*var\(--admin-data-table-action-gap,\s*8px\)\s*!important/i.test(tableStyleSource)) {
  findings.push('src/styles/components/_table.scss 公共操作按钮容器必须强制读取全局按钮间距')
}
if (!/body\s+:is\([^)]*\.action-buttons[^)]*\)\s+\.el-button\.el-button\.el-button/i.test(tableStyleSource)) {
  findings.push('src/styles/components/_table.scss 表格操作按钮选择器优先级必须高于普通按钮基线，确保内边距与列宽计算一致')
}
if (!/padding-inline:\s*var\(--admin-data-table-action-edge-space,\s*8px\)\s*!important/i.test(tableStyleSource)) {
  findings.push('src/styles/components/_table.scss 公共操作列必须读取左右安全间距变量')
}
if (!/\.el-button\.table-action i\s*\{[\s\S]*?margin-inline:\s*0\s*!important/i.test(tableStyleSource)) {
  findings.push('src/styles/components/_table.scss 公共操作按钮图标必须清除页面历史外边距')
}
if (!/buttonGap\s*=\s*8[\s\S]*?horizontalPadding\s*=\s*16/i.test(tableLayoutSource)) {
  findings.push('src/utils/table-layout.ts 操作列宽度计算必须与 8px 按钮间距、左右各 8px 安全间距同步')
}
if (!/--tf-button-primary-soft-bg:\s*#eff6ff/i.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 必须集中定义实心、浅色和工具按钮语义颜色')
}
if (!/\.el-button\.is-circle:not\(\.is-text\):not\(\.is-link\)\s*(?:,[^{]+)?\{[\s\S]*?width:\s*var\(--tf-button-height\)\s*!important[\s\S]*?height:\s*var\(--tf-button-height\)\s*!important[\s\S]*?border-radius:\s*(?:50%|var\(--tf-radius-full\))\s*!important/i.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 圆形图标按钮必须使用全局按钮高度作为等宽直径')
}
if (!/\.el-button\.el-button--small\.is-circle:not\(\.is-text\):not\(\.is-link\)\s*(?:,[^{]+)?\{[\s\S]*?width:\s*var\(--tf-button-height-small\)\s*!important[\s\S]*?height:\s*var\(--tf-button-height-small\)\s*!important/i.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 小号圆形图标按钮必须跟随全局小按钮尺寸')
}
if (!/tf-button--dialog-close\s*\{[\s\S]*?--el-button-bg-color:\s*var\(--tf-dialog-close-bg\)\s*!important[\s\S]*?--el-button-text-color:\s*var\(--tf-dialog-header-text\)\s*!important/i.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 关闭按钮必须同步覆盖 Element Plus 按钮变量，避免手机端出现白色按钮底')
}
if (!/<el-button[\s\S]*?\btext\b[\s\S]*?\bcircle\b[\s\S]*?class="[^"]*mobile-dialog-sheet-close[^"]*tf-button--dialog-close[^"]*"/i.test(readFileSync(join(sourceRoot, 'components/MobileDialog.vue'), 'utf8'))) {
  findings.push('src/components/MobileDialog.vue 手机端关闭按钮必须使用 Element Plus text + circle 语义，避免普通白色矩形按钮')
}
if (!/tf-button--dialog-close svg\s*\{[\s\S]*?width:\s*var\(--tf-dialog-close-icon-size\)\s*!important[\s\S]*?height:\s*var\(--tf-dialog-close-icon-size\)\s*!important/i.test(buttonStyleSource)) {
  findings.push('src/styles/components/_buttons.scss 关闭按钮 SVG 必须使用统一图标尺寸')
}
if (/--admin-action-[\w-]+:\s*(?:#[0-9a-f]{3,8}\b|rgba?\(|hsla?\()/i.test(adminLayoutSource)) {
  findings.push('src/styles/admin-layout.css 表格操作颜色不得维护第二套色值，必须引用 --tf-button-* 公共变量')
}
if (!/if\s*\(\/退出登录\|退出\/\.test\(source\)\)[\s\S]*?customClass:\s*\['message-box-unified',\s*'message-box-danger'\]/i.test(messageBoxSource)) {
  findings.push('src/utils/message-box.ts 退出登录确认框必须使用 danger 危险语义')
}

if (findings.length) {
  console.error(`按钮统一审计失败，共 ${findings.length} 处：`)
  for (const finding of findings) console.error(`- ${finding}`)
  process.exit(1)
}

console.log('按钮统一审计通过：页面按钮颜色全部读取公共语义变量，未发现私有色值或统一操作区覆盖。')
