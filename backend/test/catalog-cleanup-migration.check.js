'use strict'

const assert = require('node:assert/strict')
const test = require('node:test')
const { planCatalog, schemaChanges, changeCatalog, changeSchema } = require('../scripts/migrate-catalog-cleanup')

const state = {
  ddl: {},
  h5_product: Array.from({ length: 6 }, (_, phone_id) => ({ phone_id })),
  h5_images: Array.from({ length: 9 }, (_, i) => ({ phone_id: 1, is_primary: Number(!i), image_url: '/uploads/phones/test.jpg' })),
  h5_order_items: [{ phone_id: 1, quantity: 1, phone_info: { model: 'test' } }]
}

test('清理仅给原快照增加主图，恢复预览拒绝覆盖后续订单改动', async () => {
  const after = planCatalog(state)
  assert.deepEqual(after.h5_order_items, [{ phone_id: 1, quantity: 1, phone_info: { model: 'test', image_url: '/uploads/phones/test.jpg' } }])
  assert.equal(planCatalog(after), after)
  assert.deepEqual(await changeCatalog(null, after, state, false), { images: 9, products: 6, snapshots: 1 })
  after.h5_order_items[0].quantity++
  await assert.rejects(changeCatalog(null, after, state, true), /拒绝恢复/)
  await assert.rejects(changeCatalog(null, state, null, true, async () => { throw new Error('备份失败') }), /备份失败/)
})

test('主图不唯一或跨设备时中止', () => {
  for (const change of [{ phone_id: 2 }, { is_primary: 1 }]) {
    const copy = structuredClone(state)
    Object.assign(copy.h5_images[2], change)
    assert.throws(() => planCatalog(copy), /预检范围/)
  }
})

test('只允许移除等价索引，权限变化拒绝恢复，部分执行可单项恢复', async () => {
  const ddl = { phones: '  KEY `idx_status` (`status`),\n  KEY `idx_phones_status_type` (`status`)',
    preorders: '  KEY `idx_customer_id` (`customer_id`),\n  KEY `idx_customer` (`customer_id`)',
    role_permissions: '  `module_id` int DEFAULT NULL,\n' }
  assert.equal(schemaChanges(ddl).length, 3)
  assert.throws(() => schemaChanges({ ...ddl, phones: ddl.phones.replace('idx_status', 'other') }), /定义已变化/)
  const partial = { ...ddl, role_permissions: '' }
  assert.deepEqual(schemaChanges(partial, { ddl }).map(([table]) => table), ['role_permissions'])
  await assert.rejects(changeSchema(null, { ddl: partial, permissions: [] }, { ddl, permissions: [{ id: 1 }] }, true), /权限数据已变化/)
})
