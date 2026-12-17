const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'report-files-'))
const data = path.join(root, 'data')
const source = path.join(root, 'source')
const victim = path.join(data, 'victim.pdf')
const target = '../miniprogram/reports/local-files'
let opened
const done = o => err => err ? o.fail(err) : o.success({})
global.wx = {
  env: { USER_DATA_PATH: data },
  getFileSystemManager: () => ({
    ...fs,
    mkdirSync: (dir, recursive) => fs.mkdirSync(dir, { recursive: !!recursive }),
    copyFile: o => fs.copyFile(o.srcPath, o.destPath, done(o)),
    unlink: o => fs.unlink(o.filePath, done(o))
  }),
  openDocument(o) { opened = o; o.success?.({}) }
}

async function check() {
  fs.mkdirSync(data)
  fs.writeFileSync(victim, 'safe')
  const files = require(target)
  assert.deepEqual(files.list(), [])
  const names = ['周报.pdf', '周报.pdf', '明细.xlsx', '摘要.docx']
  for (const [i, name] of names.entries()) {
    fs.writeFileSync(source, String(i))
    await files.save({ name, path: source, size: 1 })
  }
  await assert.rejects(async () => files.save({ name: 'bad.exe', path: source, size: 1 }))
  await files.remove('../victim.pdf').catch(() => {})
  assert.equal(fs.readFileSync(victim, 'utf8'), 'safe')
  delete require.cache[require.resolve(target)]
  const fresh = require(target)
  const rows = fresh.list()
  assert.deepEqual(rows.map(r => r.name).sort(), names.sort())
  assert.equal(new Set(rows.map(r => r.id)).size, 4)
  const contents = []
  for (const row of rows) {
    opened = null
    await fresh.open(row.id)
    assert.equal(opened.showMenu, true)
    contents.push(fs.readFileSync(opened.filePath, 'utf8'))
  }
  assert.deepEqual(contents.sort(), ['0', '1', '2', '3'])
  const duplicates = rows.filter(r => r.name === '周报.pdf')
  await fresh.remove(duplicates[0].id)
  assert.deepEqual(fresh.list().map(r => r.id).sort(),
    rows.filter(r => r !== duplicates[0]).map(r => r.id).sort())
  await fresh.open(duplicates[1].id)
  assert.ok(fs.existsSync(opened.filePath))
  console.log('Report file checks passed')
}

check().finally(() => fs.rmSync(root, { recursive: true, force: true }))
