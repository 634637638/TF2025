const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')

test('报价页在库密码接口不使用应用层限流，前端只阻止并发重复提交', () => {
  const limiter = read('backend/src/middleware/rate-limit.js')
  const route = read('backend/src/routes/screen-lock.js')
  const controller = read('backend/src/controllers/screen-lock.controller.js')
  const frontend = read('frontend/src/views/price-list/page/PublicPriceQuery.vue')

  assert.doesNotMatch(limiter, /inventoryQueryPasswordRateLimit/)
  assert.match(route, /router\.post\('\/verify-inventory-query', screenLockController\.verifyInventoryQueryPassword\.bind/)
  assert.match(controller, /async verifyInventoryQueryPassword\(req, res\)/)
  assert.doesNotMatch(route, /verify-inventory-query',\s*(?:authRateLimit|\w*RateLimit)/)
  assert.match(frontend, /if \(searchSubmitting\.value \|\| loading\.value\) return/)
})

test('在库查询密码错误是预期业务拒绝，不触发员工登录态恢复或 API 故障日志', () => {
  const api = read('frontend/src/utils/unified-api.ts')

  const handler = api.slice(api.indexOf('private async handleResponseError('))
  const rejection = handler.indexOf("'/screen-lock/verify-inventory-query'")
  const exit = handler.indexOf('throw error', rejection)
  assert.ok(rejection > 0 && exit > rejection)
  assert.match(handler.slice(0, rejection), /normalizeApiPath\([\s\S]*?status === 401/)
  assert.match(handler.slice(rejection, exit), /recordPerformance\(/)
  for (const operation of ['this.tryRecoverAuthError(', 'this.logApiError(']) {
    assert.ok(handler.indexOf(operation) > exit)
  }
})
