const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs').promises
const os = require('os')
const path = require('path')
const {
  buildPhoneMediaDirectoryName,
  archivePhoneMediaUpload
} = require('../src/utils/phone-media-storage')

test('used phone media is archived by serial number and inventory date', async () => {
  const previousUploadPath = process.env.UPLOAD_PATH
  const uploadsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tf2025-phone-media-'))
  process.env.UPLOAD_PATH = uploadsRoot

  try {
    const sourceDirectory = path.join(uploadsRoot, 'phones')
    const sourcePath = path.join(sourceDirectory, 'phone-test.jpg')
    await fs.mkdir(sourceDirectory, { recursive: true })
    await fs.writeFile(sourcePath, 'test image')

    const file = {
      path: sourcePath,
      filename: 'phone-test.jpg'
    }
    const database = {
      query: async () => [[{
        serial_number: 'FFMXNCF9JC6G',
        inventory_time: '2026-04-25 12:30:00',
        is_new: 0
      }]]
    }

    const fileUrl = await archivePhoneMediaUpload({
      phoneId: 1,
      file,
      mediaRoot: 'phones',
      database
    })

    const expectedDirectory = path.join(uploadsRoot, 'phones', 'FFMXNCF9JC6G-20260425')
    assert.equal(
      buildPhoneMediaDirectoryName({
        serialNumber: 'FFMXNCF9JC6G',
        inventoryTime: '2026-04-25 12:30:00'
      }),
      'FFMXNCF9JC6G-20260425'
    )
    assert.equal(fileUrl, '/uploads/phones/FFMXNCF9JC6G-20260425/phone-test.jpg')
    assert.equal(file.path, path.join(expectedDirectory, 'phone-test.jpg'))
    await fs.access(file.path)
    await assert.rejects(fs.access(sourcePath))
  } finally {
    if (previousUploadPath === undefined) delete process.env.UPLOAD_PATH
    else process.env.UPLOAD_PATH = previousUploadPath
    await fs.rm(uploadsRoot, { recursive: true, force: true })
  }
})

test('new phone media uses the same archive layout with a NEW directory prefix', async () => {
  const previousUploadPath = process.env.UPLOAD_PATH
  const uploadsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'tf2025-new-phone-media-'))
  process.env.UPLOAD_PATH = uploadsRoot

  try {
    const sourceDirectory = path.join(uploadsRoot, 'phones')
    const sourcePath = path.join(sourceDirectory, 'phone-new.jpg')
    await fs.mkdir(sourceDirectory, { recursive: true })
    await fs.writeFile(sourcePath, 'test image')

    const file = {
      path: sourcePath,
      filename: 'phone-new.jpg'
    }
    const database = {
      query: async () => [[{
        serial_number: 'FG1G212K0DYQ',
        inventory_time: '2026-05-15 12:30:00',
        is_new: 1
      }]]
    }

    const fileUrl = await archivePhoneMediaUpload({
      phoneId: 2,
      file,
      mediaRoot: 'phones',
      database
    })

    const expectedDirectory = path.join(uploadsRoot, 'phones', 'NEW-FG1G212K0DYQ-20260515')
    assert.equal(
      buildPhoneMediaDirectoryName({
        serialNumber: 'FG1G212K0DYQ',
        inventoryTime: '2026-05-15 12:30:00',
        isNew: 1
      }),
      'NEW-FG1G212K0DYQ-20260515'
    )
    assert.equal(fileUrl, '/uploads/phones/NEW-FG1G212K0DYQ-20260515/phone-new.jpg')
    assert.equal(file.path, path.join(expectedDirectory, 'phone-new.jpg'))
    await fs.access(file.path)
    await assert.rejects(fs.access(sourcePath))
  } finally {
    if (previousUploadPath === undefined) delete process.env.UPLOAD_PATH
    else process.env.UPLOAD_PATH = previousUploadPath
    await fs.rm(uploadsRoot, { recursive: true, force: true })
  }
})

const { DatabaseSync } = require('node:sqlite')
const InventoryService = require('../src/services/inventory.service')
const QueryMutationService = require('../src/services/query-mutation.service')
const QueryRepository = require('../src/repositories/query.repository')

async function removalFixture(t, { failCommit = false } = {}) {
  const previous = process.env.UPLOAD_PATH
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tf2025-media-delete-'))
  process.env.UPLOAD_PATH = root
  const db = new DatabaseSync(':memory:')
  t.after(async () => {
    db.close()
    if (previous === undefined) delete process.env.UPLOAD_PATH
    else process.env.UPLOAD_PATH = previous
    await fs.rm(root, { recursive: true, force: true })
  })
  db.function('NOW', () => '2026-12-18 12:00:00')
  db.function('JSON_UNQUOTE', value => value)
  db.exec(`
    CREATE TABLE phones(id PRIMARY KEY, is_new, status, store_id, is_preordered, imei, serial_number,
      supplier_id, purchase_cost, inventory_time, brand_id, model_id, color_id);
    INSERT INTO phones(id, is_new, status, store_id, brand_id, model_id, color_id) VALUES
      (1, 0, 'in_stock', 9, 1, 2, 3), (2, 1, 'in_stock', 9, 1, 2, 3), (3, 1, 'in_stock', 9, 1, 2, 3);
    CREATE TABLE H5_images(id PRIMARY KEY, phone_id, image_url, is_primary);
    INSERT INTO H5_images VALUES
      (1, 1, '/uploads/phones/S/main.jpg', 1), (2, 1, '/uploads/phones/S/extra.jpg', 0),
      (3, 1, '/uploads/videos/S/file.mp4', 0), (4, 1, '/uploads/phones/S/shared.jpg', 0),
      (5, 3, '/uploads/phones/S/shared.jpg', 1), (6, 2, '/uploads/phones/NEW-A/extra.jpg', 1),
      (7, 2, '/uploads/videos/NEW-A/file.mp4', 0), (8, 2, '/uploads/phones/S/template.jpg', 0),
      (9, 1, '/uploads/phones/S/old.jpg', 0);
    CREATE TABLE H5_product(phone_id);
    INSERT INTO H5_product VALUES (1), (2), (3);
    CREATE TABLE H5_newtemplates(id, brand_id, model_id, color_id);
    INSERT INTO H5_newtemplates VALUES (7, 1, 2, 3);
    CREATE TABLE H5_newimages(template_id, image_url, is_primary, sort_order);
    INSERT INTO H5_newimages VALUES (7, '/uploads/phones/S/template.jpg', 1, 0);
    CREATE TABLE H5_orders(id, status, expires_at);
    INSERT INTO H5_orders VALUES (4, 'cancelled', NULL);
    CREATE TABLE H5_order_items(id, phone_id, phone_info, order_id DEFAULT 4);
    INSERT INTO H5_order_items(id, phone_id, phone_info) VALUES (10, 1, '{"brand":"test"}'),
      (11, 1, '{"image_url":"/uploads/phones/S/old.jpg"}'), (12, 2, '{}');
    CREATE TABLE sales(id, phone_id);
    CREATE TABLE sales_order_items(id, sale_id, order_id, phone_id);
    CREATE TABLE sale_reversal_logs(phone_id);
    CREATE TABLE rentals(phone_id);
    CREATE TABLE repairs(phone_id);
  `)
  const file = url => path.join(root, url.slice('/uploads/'.length))
  for (const { image_url } of db.prepare('SELECT DISTINCT image_url FROM H5_images').all()) {
    await fs.mkdir(path.dirname(file(image_url)), { recursive: true })
    await fs.writeFile(file(image_url), 'media')
  }
  db.exec("ALTER TABLE H5_images ADD COLUMN image_type DEFAULT 'other'; ALTER TABLE H5_images ADD COLUMN sort_order DEFAULT 0")
  const connection = {
    async beginTransaction() { db.exec('BEGIN') },
    async rollback() { db.exec('ROLLBACK') },
    async commit() {
      if (failCommit) throw new Error('提交失败')
      db.exec('COMMIT')
    },
    async query(sql, params) { return this.execute(sql, params) },
    async execute(sql, params) {
      const statement = db.prepare(sql.replace(/ FOR UPDATE/g, ''))
      if (/^\s*SELECT/.test(sql)) return [statement.all(...params)]
      return [{ affectedRows: statement.run(...params).changes }]
    },
    release() {}
  }
  const database = () => ({ async getConnection() { return connection } })
  const access = { async authorize() {} }
  const repository = new QueryRepository()
  repository.getConnection = database
  const ShopService = require('../src/services/shop.service')
  const shop = new ShopService({ phoneProducts: { database } })
  const query = new QueryMutationService({ repository, access })
  const inventory = new InventoryService({ database, access })
  return {
    db, file, shop,
    removeInventory: id => inventory.remove(id, {}),
    removeQuery: (id, store = 9) => query.deletePhoneRecord(id, { storeIds: [store] })
  }
}

test('库存删除未售二手机只清理专属图片和视频，保留订单信息和其他设备引用', async t => {
  const { db, file, removeInventory } = await removalFixture(t)
  await removeInventory(1)
  for (const table of ['H5_images', 'H5_product']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE phone_id = 1`).get().n, 0)
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM H5_product').get().n, 2)
  assert.deepEqual(db.prepare('SELECT phone_info FROM H5_order_items WHERE phone_id=1 ORDER BY id').all()
    .map(row => JSON.parse(row.phone_info)), [
    { brand: 'test', is_new: 0 }, { is_new: 0 }
  ])
  await fs.access(file('/uploads/phones/S/shared.jpg'))
  for (const name of ['main', 'old']) await assert.rejects(fs.access(file('/uploads/phones/S/' + name + '.jpg')), { code: 'ENOENT' })
  await assert.rejects(fs.access(file('/uploads/phones/S/extra.jpg')), { code: 'ENOENT' })
  await assert.rejects(fs.access(file('/uploads/videos/S')), { code: 'ENOENT' })
})

test('销售与综合查询删除全新机只清理单机媒体，保留同款设备及共用模板', async t => {
  const { db, file, removeQuery } = await removalFixture(t)
  await assert.rejects(removeQuery(2, 8), /无权/)
  await fs.access(file('/uploads/phones/NEW-A/extra.jpg'))
  await removeQuery(2)
  await assert.rejects(fs.access(file('/uploads/phones/NEW-A')), { code: 'ENOENT' })
  await assert.rejects(fs.access(file('/uploads/videos/NEW-A')), { code: 'ENOENT' })
  await fs.access(file('/uploads/phones/S/template.jpg'))
  assert.equal(db.prepare('SELECT count(*) AS n FROM H5_newimages').get().n, 1)
  assert.equal(db.prepare('SELECT count(*) AS n FROM H5_images WHERE phone_id=2').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM H5_images WHERE phone_id=3').get().n, 1)
  assert.deepEqual(JSON.parse(db.prepare('SELECT phone_info FROM H5_order_items WHERE id=12').get().phone_info),
    { is_new: 1, brand_id: 1, model_id: 2, color_id: 3 })
})

test('提交失败时回滚手机、验机、订单快照与媒体，保留原始文件', async t => {
  const { db, file, removeQuery } = await removalFixture(t, { failCommit: true })
  await assert.rejects(removeQuery(1), /提交失败/)
  await fs.access(file('/uploads/phones/S/extra.jpg'))
  await fs.access(file('/uploads/videos/S/file.mp4'))
  assert.equal(db.prepare('SELECT count(*) AS n FROM H5_images WHERE phone_id=1').get().n, 5)
  assert.equal(db.prepare('SELECT count(*) AS n FROM H5_product WHERE phone_id=1').get().n, 1)
  assert.equal(db.prepare('SELECT phone_info FROM H5_order_items WHERE id=10').get().phone_info, '{"brand":"test"}')
  assert.equal(db.prepare('SELECT id FROM phones WHERE id=1').get().id, 1)
})

test('允许删除的已售手机同步清理专属媒体并保留订单', async t => {
  const { db, file, removeQuery } = await removalFixture(t)
  db.exec("UPDATE phones SET status='sold' WHERE id=1; UPDATE H5_orders SET status='completed'")
  await removeQuery(1)
  await assert.rejects(fs.access(file('/uploads/phones/S/extra.jpg')), { code: 'ENOENT' })
  assert.equal(db.prepare('SELECT count(*) AS n FROM H5_images WHERE phone_id=1').get().n, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM H5_order_items WHERE phone_id=1').get().n, 2)
})

test('有效订单阻止库存、综合查询、销售及单个和批量媒体删除，超时释放', async t => {
  const { db, file, removeInventory, removeQuery, shop } = await removalFixture(t)
  for (const status of ['pending', 'paid', 'confirmed', 'shipped']) {
    db.prepare('UPDATE H5_orders SET status=?').run(status)
    for (const remove of [removeInventory, removeQuery, id => shop.deletePhoneImages(id, 1), id => shop.deletePhoneImages(id)]) {
      await assert.rejects(remove(1), { statusCode: 409, code: 'SHOP_ORDER_IN_PROGRESS' })
    }
  }
  db.exec("UPDATE H5_orders SET status='pending', expires_at='2026-12-18 12:00:01'")
  await assert.rejects(removeInventory(1), { statusCode: 409 })
  await fs.access(file('/uploads/phones/S/main.jpg'))
  assert.equal(db.prepare('SELECT count(*) AS n FROM H5_images WHERE phone_id=1').get().n, 5)
  db.exec("UPDATE H5_orders SET expires_at='2026-12-18 12:00:00'")
  await removeInventory(1)
  await assert.rejects(fs.access(file('/uploads/phones/S/main.jpg')), { code: 'ENOENT' })
})

test('单删和批量清理保留其他设备、模板和进行中订单的共用文件', async t => {
  const { db, file, shop } = await removalFixture(t)
  db.exec(`INSERT INTO H5_orders VALUES (5,'paid',NULL);
    INSERT INTO H5_order_items VALUES (13,3,'{"image_url":"/uploads/phones/S/extra.jpg"}',5)`)
  await shop.deletePhoneImages(1, 4)
  await fs.access(file('/uploads/phones/S/shared.jpg'))
  await shop.deletePhoneImages(1, 1)
  await assert.rejects(fs.access(file('/uploads/phones/S/main.jpg')), { code: 'ENOENT' })
  assert.equal(db.prepare('SELECT count(*) AS n FROM H5_images WHERE phone_id=1 AND is_primary=1').get().n, 1)
  await shop.deletePhoneImages(1)
  await fs.access(file('/uploads/phones/S/extra.jpg'))
  await shop.deletePhoneImages(2)
  await fs.access(file('/uploads/phones/S/template.jpg'))
  assert.equal(db.prepare('SELECT count(*) AS n FROM phones').get().n, 3)
})
