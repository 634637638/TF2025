const test = require('node:test')
const assert = require('node:assert/strict')
const { planStores, changeStores, changeColumns } = require('../scripts/migrate-access-consistency')

const state = {
  stores: [{ id: 1, status: 0 }, { id: 2, status: 1 }, { id: 3, status: 1 }],
  rows: [[1, 3], [1, 1], [1, 2], [2, 4], [3, 3]].map(([user_id, store_id], id) =>
    ({ id, user_id, store_id, is_primary: user_id === 3 ? 0 : 1 }))
}

test('保留首个有效主店、停用绑定和无主绑定，不补授权，重复执行无变化', () => {
  const rows = planStores(state)
  assert.deepEqual(rows.map(row => [row.store_id, row.is_primary]), [[3, 0], [1, 0], [2, 1], [3, 0]])
  assert.deepEqual(planStores({ ...state, rows }), rows)
})

test('恢复预检拒绝门店状态变化，备份失败不能写入', async () => {
  const rows = planStores(state)
  const current = { ...state, rows }
  assert.deepEqual(await changeStores(null, current, state, false), { remove: 0, insert: 1, update: 2, retained: 5 })
  await assert.rejects(changeStores(null, { rows, stores: [] }, state, true), /拒绝覆盖/)
  await assert.rejects(changeStores(null, state, null, true, async () => { throw new Error('备份失败') }), /备份失败/)
})

test('DDL 部分完成可单列恢复，菜单行变化拒绝恢复', async () => {
  const column = { rows: [], ready: false }
  const saved = { menus: column, role_permissions: column }
  const current = { ...saved, role_permissions: { ...column, ready: true } }
  assert.deepEqual(await changeColumns(null, current, saved, false), { changes: ['role_permissions'] })
  current.menus = { rows: [{}], ready: false }
  await assert.rejects(changeColumns(null, current, saved, true), /拒绝覆盖/)
})
