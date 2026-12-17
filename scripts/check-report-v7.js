const assert = require('node:assert/strict')
const { zipSync, zlibSync, strToU8 } = require('../miniprogram/reports/fflate')
const extractor = require('../miniprogram/reports/extract-file')
const imported = require('../miniprogram/reports/imported')
const model = require('../miniprogram/reports/engine')
const { layout } = require('../miniprogram/reports/booklet')
const { pack } = require('../miniprogram/reports/pdf')

// ── 1. 复现样例一 & 样例二 ──────────────────────────────────────────────
const sample1Text = [
  '家庭结构：三口之家，首次置业',
  '预算：现金430万，贷款额度待核，月供上限1.8万，总价不超过680万',
  '通勤：甲在东区，乙在北区',
  '产品门槛：三房，90平方米以上',
  '学区要求：2030年入学，学校待核',
  '意向板块：东区示范板块'
].join('\n')

const sample2Text = sample1Text + '\n路线A：近学校买小户型后租住\n路线B：近单位购三房\n路线C：延后一年再买'

const v1 = imported.parse(sample1Text, '示例家庭.pdf')
assert.equal(v1.parsed.cashWan, 430, '样例一应拆出现金 430 万')
assert.equal(v1.parsed.totalCapWan, 680, '样例一应拆出总价上限 680 万')
assert.equal(v1.parsed.monthlyCapYuan, 18000, '样例一应拆出月供上限 18000 元')
assert.equal(v1.parsed.loanStatus, 'unknown', '样例一贷款额度应为未知/待核')
assert.equal(v1.parsed.loanWan, null, '预算上限减现金不得直接当作已获批贷款')
assert.doesNotMatch(v1.cash, /680|月供|贷款/, '可用现金字段不得混入总价、月供或贷款文本')
assert.doesNotMatch(v1.budget, /430|现金/, '总价预算字段不得混入可用现金')
assert.ok(v1.parsed.evidence.cash.length > 0, '应保留现金原文证据')
assert.ok(v1.parsed.evidence.budget.length > 0, '应保留预算原文证据')
assert.ok(v1.parsed.targetAreas.includes('东区示范板块'), '意向板块应归入目标板块')
assert.equal(v1.parsed.routeItems.length, 0, '单个地名不是候选路线')

const r1 = imported.build('sample1', v1, { hasText: true, sample: sample1Text, name: '示例家庭.pdf' }, '2026-12-17')
assert.equal(r1.routes.length, 0, '单地名不应生成伪路线A')
const p1 = imported.present(r1)
assert.equal(p1.mode, 'single', '样例一应进入单方案/可行性模式')
assert.equal(p1.canRank, false, '单方案不可生成排名')
assert.equal(p1.ranks.length, 0, '单方案不应返回排名列表')
assert.equal(p1.financeView.canCalculateMonthly, false, '缺利率期限时不得编造月供')
assert.match(p1.financeView.gapNote, /不代表贷款已获批|待核/, '资金缺口须声明不代表贷款获批')
assert.ok(p1.decision.recommendation && p1.decision.basis && p1.decision.risk && p1.decision.nextStep, '首屏须回答建议、依据、风险、下一步')
assert.doesNotMatch(JSON.stringify(p1), /梅园四街坊|潍坊九村|DEMO000001|大名城紫金九号/, '绝不可将演示数据填入本机报告')

const v2 = imported.parse(sample2Text, '示例家庭-多路线.pdf')
assert.equal(v2.parsed.routeItems.length, 3, '样例二必须完整识别 3 条策略，不能丢项')
assert.deepEqual(
  v2.parsed.routeItems.map(x => x.title),
  ['近学校买小户型后租住', '近单位购三房', '延后一年再买']
)
const r2 = imported.build('sample2', v2, { hasText: true, sample: sample2Text, name: '示例家庭-多路线.pdf' }, '2026-12-17')
assert.equal(r2.routes.length, 3)
const p2 = imported.present(r2)
assert.equal(p2.mode, 'multi-unscored', '未补齐评分时多方案不应强行排序')
assert.equal(p2.canRank, false)
assert.equal(p2.ranks.length, 0)
assert.ok(r2.routes.every(t => t.pro && t.con && t.reversal), '多方案应具备优缺点与反转条件说明')

// 缺失分不得按零分计算
const partialScored = {
  ...r2,
  routes: r2.routes.map((t, i) => ({
    ...t,
    scores: i === 0 ? [80, 70, 60, 75, 65] : [80, null, 60, 75, 65]
  }))
}
assert.equal(imported.present(partialScored).canRank, false, '存在缺失分时不得按 0 分排序')
assert.equal(model.rank(partialScored, [20, 20, 20, 20, 20]).canRank, false, 'engine.rank 应识别缺失分')

// ── 2. 文件提取准确性（DOCX / XLSX / PDF / 异常文件） ───────────────────
function makeDocx(xmlBody) {
  const xml = `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${xmlBody}</w:body></w:document>`
  return zipSync({ 'word/document.xml': strToU8(xml) })
}
const docxBytes = makeDocx(
  '<w:tbl>' +
  '<w:tr><w:tc><w:p><w:r><w:t>可用现金</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>430万</w:t></w:r></w:p></w:tc></w:tr>' +
  '<w:tr><w:tc><w:p><w:r><w:t>总价上限</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>680万</w:t></w:r></w:p></w:tc></w:tr>' +
  '<w:tr><w:tc><w:p><w:r><w:t>月供上限</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>18000元</w:t></w:r></w:p></w:tc></w:tr>' +
  '</w:tbl>'
)
const docxText = extractor.extract(docxBytes, 'docx')
assert.match(docxText, /可用现金[\t ：:]+430万/, 'DOCX 表格单元必须保留分隔')
const docxParsed = imported.parse(docxText, '需求表.docx')
assert.equal(docxParsed.parsed.cashWan, 430)
assert.equal(docxParsed.parsed.totalCapWan, 680)
assert.equal(docxParsed.parsed.monthlyCapYuan, 18000)

function makeXlsx(rows) {
  const shared = []
  const idx = s => {
    let i = shared.indexOf(s)
    if (i < 0) { i = shared.length; shared.push(s) }
    return i
  }
  const sheetRows = rows.map((row, rIdx) => {
    const cells = row.map((cell, cIdx) => {
      const ref = String.fromCharCode(65 + cIdx) + (rIdx + 1)
      if (typeof cell === 'number') return `<c r="${ref}"><v>${cell}</v></c>`
      return `<c r="${ref}" t="s"><v>${idx(String(cell))}</v></c>`
    }).join('')
    return `<row r="${rIdx + 1}">${cells}</row>`
  }).join('')
  const ssXml = `<?xml version="1.0" encoding="UTF-8"?><sst>${shared.map(s => `<si><t>${s}</t></si>`).join('')}</sst>`
  const shXml = `<?xml version="1.0" encoding="UTF-8"?><worksheet><sheetData>${sheetRows}</sheetData></worksheet>`
  return zipSync({
    'xl/sharedStrings.xml': strToU8(ssXml),
    'xl/worksheets/sheet1.xml': strToU8(shXml)
  })
}
const xlsxBytes = makeXlsx([
  ['项目', '内容'],
  ['家庭结构', '三口之家'],
  ['可用现金', '430万'],
  ['总价上限', '680万'],
  ['路线A', '近学校买小户型后租住'],
  ['路线B', '近单位购三房']
])
const xlsxText = extractor.extract(xlsxBytes, 'xlsx')
assert.ok(xlsxText.split('\n').length >= 5, 'XLSX 必须按行保留换行')
const xlsxParsed = imported.parse(xlsxText, '置业对比.xlsx')
assert.equal(xlsxParsed.parsed.cashWan, 430)
assert.equal(xlsxParsed.parsed.totalCapWan, 680)
assert.equal(xlsxParsed.parsed.routeItems.length, 2)

// 构造含 FlateDecode + ToUnicode CMap + 换行的最小 PDF
function makeChinesePdf(linesList) {
  const chars = [...new Set(linesList.join(''))]
  const cmapEntries = chars.map((ch, i) => {
    const code = (i + 1).toString(16).padStart(4, '0').toUpperCase()
    const uni = ch.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase()
    return `<${code}> <${uni}>`
  }).join('\n')
  const cmapStr = `/CIDInit /ProcSet findresource begin\n1 beginbfchar\n${cmapEntries}\nendbfchar\nend`
  const encodeLine = s => '<' + [...s].map(ch => (chars.indexOf(ch) + 1).toString(16).padStart(4, '0').toUpperCase()).join('') + '>'
  const contentStr = 'BT\n/F1 12 Tf\n' + linesList.map((ln, i) => `${i === 0 ? '50 750 Td' : '0 -20 Td'}\n${encodeLine(ln)} Tj`).join('\n') + '\nET'
  const zCmap = zlibSync(strToU8(cmapStr))
  const zContent = zlibSync(strToU8(contentStr))
  const chunks = []
  const pushStr = s => chunks.push(Buffer.from(s, 'latin1'))
  pushStr('%PDF-1.4\n')
  pushStr('1 0 obj\n<< /Type /Font /Subtype /Type0 /ToUnicode 2 0 R >>\nendobj\n')
  pushStr(`2 0 obj\n<< /Filter /FlateDecode /Length ${zCmap.length} >>\nstream\n`)
  chunks.push(Buffer.from(zCmap))
  pushStr('\nendstream\nendobj\n')
  pushStr('3 0 obj\n<< /Resources << /Font << /F1 1 0 R >> >> >>\nendobj\n')
  pushStr(`4 0 obj\n<< /Filter /FlateDecode /Length ${zContent.length} >>\nstream\n`)
  chunks.push(Buffer.from(zContent))
  pushStr('\nendstream\nendobj\n%%EOF\n')
  return new Uint8Array(Buffer.concat(chunks))
}
const pdfBytes = makeChinesePdf(['可用现金：430万', '总价上限：680万', '月供上限：1.8万'])
const pdfText = extractor.extract(pdfBytes, 'pdf')
assert.ok(pdfText.split('\n').length >= 3, 'PDF 提取应保留行间换行')
const pdfParsed = imported.parse(pdfText, '方案.pdf')
assert.equal(pdfParsed.parsed.cashWan, 430)
assert.equal(pdfParsed.parsed.totalCapWan, 680)
assert.equal(pdfParsed.parsed.monthlyCapYuan, 18000)

// 异常文件状态检测
const encPdf = strToU8('%PDF-1.4\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj\n%%EOF')
assert.equal(extractor.extractDetailed(encPdf, 'pdf').status, 'encrypted')
const scanPdf = strToU8('%PDF-1.4\n1 0 obj\n<< /Subtype /Image >>\nstream\nabc\nendstream\nendobj\n%%EOF')
assert.equal(extractor.extractDetailed(scanPdf, 'pdf').status, 'scanned')
assert.equal(extractor.extractDetailed(strToU8('old binary'), 'doc').status, 'legacy')

// ── 3. 新增虚构多路线完整样例 ────────────────────────────────────────────
const fullMultiFixture = [
  '客户：林溪女士',
  '家庭结构：三口之家，首套资格，2029年9月小学入学',
  '预算：现金520万，总价上限780万，公积金贷款160万，月供上限2.2万',
  '算账假设：贷款30年，公积金利率2.6%，商贷利率3.15%，租房预算8500元，收租预期4200元，计划保留现金60万',
  '通勤：甲在张江科学城，乙在陆家嘴',
  '产品门槛：三房两卫，95平方米以上，次新电梯房优先',
  '学区要求：2029年入学，关注对口小学与初中，须按产证门牌核验五年一户',
  '意向板块：花木北、唐镇东、金桥南',
  '路线A：花木北租购组合｜总价340万｜首付180万｜公积金160万｜优势：学区路径成熟且首付后活钱充裕｜需权衡：异地租住需确认人户一致｜反转条件：若实测通勤超60分钟或人户一致不满足则转向路线B｜评分：90,84,70,74,80',
  '路线B：唐镇东一步三房｜总价760万｜首付460万｜公积金160万｜优势：一步到位自住免搬家｜需权衡：需补商贷140万且首付后留存现金偏紧｜反转条件：若商贷审批未达140万或月供超上限则放弃｜评分：72,56,94,85,82',
  '路线C：金桥南过渡三房｜总价620万｜首付380万｜公积金160万｜优势：总价与通勤均衡，留存现金充足｜需权衡：学区确定性弱于花木北｜反转条件：若2029年学区招生细则收紧则回退路线A｜评分：68,82,84,88,75',
  '候选小区：星河雅苑（挂牌755万，近3月成交参考732万）、青桐名邸（挂牌338万，暂无成交参考）、锦绣华庭（挂牌615万，近3月成交参考598万）',
  '顾问结论：建议先并行核验路线A与路线C的产证门牌及商贷预审，再决定是否上探路线B。'
].join('\n')

const vFull = imported.parse(fullMultiFixture, '林溪家庭置业方案.docx')
assert.equal(vFull.parsed.cashWan, 520)
assert.equal(vFull.parsed.totalCapWan, 780)
assert.equal(vFull.parsed.monthlyCapYuan, 22000)
assert.equal(vFull.parsed.fundLoanWan, 160)
assert.equal(vFull.parsed.routeItems.length, 3)
assert.equal(vFull.parsed.listingItems.length, 3)

const rFull = imported.build('full1', vFull, { hasText: true, sample: fullMultiFixture, name: '林溪家庭置业方案.docx' }, '2026-12-17')
const pFull = imported.present(rFull)
assert.equal(pFull.mode, 'multi-ranked', '完整多路线样例应进入多方案排序模式')
assert.equal(pFull.canRank, true)
assert.equal(pFull.ranks.length, 3)
assert.equal(pFull.financeView.canCalculateMonthly, true, '利率期限齐全时应正常计算月供与五年现金流')
assert.ok(pFull.audit && pFull.budget, '完整多路线样例应复用 briefing.audit 和 engine.calculate')
assert.ok(pFull.homes.some(h => h.name === '星河雅苑' && h.price === 755 && h.priceText.includes('732')))
assert.ok(pFull.homes.some(h => h.name === '青桐名邸' && h.price === 338 && /暂无/.test(h.priceText)))

// ── 4. 冲突检测、重算保留人工修订、旧缓存兼容、跨客户隔离 ─────────────────
const conflictText = [
  '可用现金：430万',
  '客户补充说明：自有资金500万',
  '总价上限：680万',
  '另一处预算上限：720万'
].join('\n')
const vConflict = imported.parse(conflictText, '冲突样例.pdf')
assert.ok(vConflict.parsed.conflicts.length >= 2, '应检测到现金与预算冲突')

// 重算保留人工修订
const manualEdit = {
  ...r2,
  weights: [45, 25, 10, 10, 10],
  routes: r2.routes.map((t, i) => ({ ...t, scores: [85 - i * 5, 80, 75, 70, 65] })),
  manualNotes: { advisorNote: '内部备注不应导出' }
}
const rebuilt = imported.build('sample2', v2, r2.source, '2026-12-17', manualEdit)
assert.deepEqual(rebuilt.weights, [45, 25, 10, 10, 10], '重算须保留人工权重')
assert.deepEqual(rebuilt.routes[0].scores, [85, 80, 75, 70, 65], '重算须保留人工评分')

// 旧缓存兼容（V6 格式）
const v6Cached = {
  reportId: 'LOCAL-1700000000000-abc123',
  title: '旧版家庭',
  question: '三房',
  date: '2026-12-10',
  values: {
    title: '旧版家庭',
    family: '三口之家',
    budget: '现金430万，总价不超过680万',
    cash: '430万',
    commute: '东区',
    product: '三房',
    school: '2030年入学',
    routes: '东区示范板块',
    homes: '',
    summary: ''
  },
  source: { hasText: true, sample: '原件路径 /tmp/secret.pdf', name: 'old.pdf' },
  family: [{ label: '家庭与资格', value: '三口之家', detail: '' }],
  checks: [['money', '确认现金']],
  routes: [{ id: 'A', title: '东区示范板块', short: '东区示范板块', scores: [null, null, null, null, null] }],
  weights: [20, 20, 20, 20, 20],
  sections: [['一页结论', '旧结论']]
}
const pV6 = imported.present(v6Cached)
assert.ok(pV6.r && pV6.decision && pV6.financeView, '旧版 V6 缓存必须无缝兼容')
assert.equal(pV6.canRank, false)

// 跨客户隔离
const clientA = imported.build('clientA', imported.parse('客户：张先生\n可用现金：300万\n总价上限：500万', 'a.pdf'), { hasText: true, sample: '', name: 'a.pdf' }, '2026-12-17')
const clientB = imported.build('clientB', imported.parse('客户：李女士\n可用现金：900万\n总价上限：1200万', 'b.pdf'), { hasText: true, sample: '', name: 'b.pdf' }, '2026-12-17')
assert.notEqual(clientA.title, clientB.title)
assert.equal(clientA.values.parsed.cashWan, 300)
assert.equal(clientB.values.parsed.cashWan, 900)

// ── 5. 长文本与 PDF 溢出回归、脱敏与静态表单声明 ─────────────────────────
const longSummary = '核验建议：'.repeat(300) + '务必先核实产证门牌与贷款审批额度。'
const vLong = imported.parse(sample2Text + '\n顾问结论：' + longSummary, 'PRIVATE_CLIENT_超长报告.pdf')
const rLong = imported.build('long1', vLong, { hasText: true, sample: 'PRIVATE_RAW_EXCERPT /Users/secret/file.pdf', name: 'PRIVATE_CLIENT_超长报告.pdf' }, '2026-12-17')
const pLong = imported.present(rLong)

function makeMockCtx() {
  return {
    words: [],
    measureText(s) { return { width: [...String(s)].length * parseFloat(this.font.replace('bold ', '')) } },
    fillText(t, x, y) {
      assert.ok(Number.isFinite(x) && y >= 0 && y < 1698, `PDF 坐标越界: x=${x}, y=${y}, text=${t}`)
      this.words.push(String(t))
    },
    fillRect() {}, save() {}, restore() {}, translate() {}, rotate() {}
  }
}

for (const [label, pres] of [['单方案', p1], ['多方案未评分', p2], ['完整多路线', pFull], ['超长文本', pLong]]) {
  const ctx = makeMockCtx()
  const data = {
    ...pres,
    local: true,
    checks: pres.r.checks.map(([key, lbl]) => ({ key, label: lbl, done: false })),
    rent: pres.r.finance?.rent || 0,
    income: pres.r.finance?.income || 0,
    periodStart: '2026-09-18',
    includeVisits: false
  }
  const pages = layout(ctx, data)
  assert.ok(pages.length >= 2, `${label} PDF 应合理分页`)
  pages.forEach(p => p.draw())
  const allText = ctx.words.join(' ')
  assert.doesNotMatch(allText, /PRIVATE_|\/Users\/|已填写|undefined|NaN/, `${label} PDF 不得泄露内部备注、原件路径或异常值`)
  assert.ok(allText.includes('土拨鼠'), `${label} PDF 须含水印品牌`)
  assert.match(allText, /不自动重算/, `${label} PDF 须声明静态表单不自动重算`)
  const pdfBuf = Buffer.from(pack(pages.map(() => new Uint8Array([1, 2, 3])), pages)).toString('latin1')
  const xref = Number(pdfBuf.split('startxref\n')[1].split('\n')[0])
  assert.equal(pdfBuf.slice(xref, xref + 4), 'xref', `${label} PDF xref 必须有效`)
}

console.log('PASS v7 · extraction, parsing, single/multi-route, full fixture, conflicts, cache compat, isolation & PDF overflow')

// ── 6. 页面级生命周期、缺失 localId 不回退演示、顾问编辑与客户阅读分离 ──
const fs = require('node:fs')
const path = require('node:path')
const indexWxml = fs.readFileSync(path.join(__dirname, '../miniprogram/reports/detail/index.wxml'), 'utf8')
const localWxml = fs.readFileSync(path.join(__dirname, '../miniprogram/reports/detail/local.wxml'), 'utf8')
assert.ok(!indexWxml.includes('已识别') && !indexWxml.includes('已填写'), '客户阅读模板不得显示编辑进度')
assert.ok(localWxml.includes('顾问核对 · 已识别'), '编辑进度仅应出现在顾问编辑模板中')
assert.ok(indexWxml.includes('hero-decision'), '统一阅读页应包含首屏决策卡')
assert.ok(indexWxml.includes('wx:if="{{canRank}}"'), '权重滑块仅在可排名时展示')

let pageDef
const storage = new Map()
global.Page = def => { pageDef = def }
global.wx = {
  hideShareMenu() {},
  showToast() {},
  pageScrollTo() {},
  getStorageSync: k => storage.get(k),
  setStorageSync: (k, v) => storage.set(k, v),
  removeStorageSync: k => storage.delete(k),
  cloud: { async callFunction({ data }) { return { result: { ...data, days: [] } } } }
}
delete require.cache[require.resolve('../miniprogram/reports/detail/index')]
require('../miniprogram/reports/detail/index')
const makePage = () => ({ ...pageDef, data: structuredClone(pageDef.data), setData(x) { Object.assign(this.data, x) } })

// localId 不存在时绝不回退演示报告
const missingLocal = makePage()
missingLocal.onLoad({ localId: '1700000000000-notexist' })
assert.equal(missingLocal.data.missing, true, '不存在的 localId 必须显示未找到')
assert.equal(missingLocal.data.r, undefined, '不存在的 localId 绝不可回退 DEMO000001')

// 保存两份不同客户本机报告并验证页面加载、编辑与跨客户隔离
const idA = '1700000000001-clienta'
const idB = '1700000000002-clientb'
imported.save(idA, imported.build(idA, v1, { hasText: true, sample: sample1Text, name: 'a.pdf' }, '2026-12-17'))
imported.save(idB, imported.build(idB, vFull, { hasText: true, sample: fullMultiFixture, name: 'b.docx' }, '2026-12-17'))

const pageA = makePage()
pageA.onLoad({ localId: idA })
assert.equal(pageA.data.local, true)
assert.equal(pageA.data.editing, false, '已识别资料时默认进入客户阅读模式')
assert.equal(pageA.data.mode, 'single')
assert.equal(pageA.data.canRank, false)

const pageB = makePage()
pageB.onLoad({ localId: idB })
assert.equal(pageB.data.local, true)
assert.equal(pageB.data.mode, 'multi-ranked')
assert.equal(pageB.data.canRank, true)
assert.equal(pageB.data.ranks.length, 3)
assert.notEqual(pageA.data.r.title, pageB.data.r.title)

// 顾问编辑保存后重开保持数据与权重
pageB.editLocal()
assert.equal(pageB.data.editing, true)
pageB.saveLocal()
assert.equal(pageB.data.editing, false)
const reopenB = makePage()
reopenB.onLoad({ localId: idB })
assert.equal(reopenB.data.mode, 'multi-ranked')
assert.equal(reopenB.data.ranks.length, 3)

console.log('PASS v7 · page lifecycle, advisor/client separation, missing-localId guard & cross-client isolation')

// ── 7. 权重反转情景与破折号区间/全角竖线解析 ──
assert.ok(Array.isArray(pFull.sensitivity) && pFull.sensitivity.length >= 3, "完整多路线样例应自动计算换个权重结论怎么变")
assert.ok(pFull.sensitivity.some(s => s.flipped), "权重切换应识别出反转情景")
const vPipe = imported.parse("总价：400—450万\n路线A｜确定性优先\n路线B｜位置与房龄优先", "三盘对比.pdf")
assert.deepEqual(vPipe.parsed.budgetRangeWan, [400, 450], "应支持破折号总价区间")
assert.equal(vPipe.parsed.routeItems.length, 2, "应支持全角竖线路线分隔")
console.log("PASS v7 · sensitivity reversal scenarios & em-dash/pipe parsing")

// ── 8. 五维敏感度完整性 & 报告列表状态标签与秒开逻辑 ──
assert.equal(pFull.sensitivity.length, 5, "敏感度分析应完整覆盖全部 5 个评分维度")
assert.ok(pFull.sensitivity.some(s => s.label === '最看重抗跌与增量'), "应包含抗跌与增量维度")

let listPageDef = null
const prevPage = global.Page
global.Page = def => { listPageDef = def }
let navTarget = ''
const prevNav = require.cache[require.resolve('../miniprogram/utils/nav')]
require.cache[require.resolve('../miniprogram/utils/nav')] = { exports: { go: url => { navTarget = url } } }
let generateCalls = 0
const origGenerate = imported.generate
imported.generate = async id => { generateCalls++; return origGenerate(id) }
const listFiles = require('../miniprogram/reports/local-files')
const origList = listFiles.list
listFiles.list = () => [
  { id: idA, name: '客户A.pdf', ext: 'pdf', size: 2048, createdAt: Date.now() },
  { id: idB, name: '客户B.docx', ext: 'docx', size: 4096, createdAt: Date.now() - 1000 }
]
delete require.cache[require.resolve('../miniprogram/reports/list/index')]
require('../miniprogram/reports/list/index')
const listInst = Object.assign({}, listPageDef, {
  data: JSON.parse(JSON.stringify(listPageDef.data)),
  setData(patch) { Object.assign(this.data, patch) }
})
listInst.refreshFiles()
assert.equal(listInst.data.local.length, 2, '列表应展示本机两份报告')
const cardA = listInst.data.local.find(x => x.id === idA)
const cardB = listInst.data.local.find(x => x.id === idB)
assert.equal(cardA.hasReport, true)
assert.equal(cardB.hasReport, true)
assert.equal(cardA.modeLabel, '单路线可行性')
assert.equal(cardB.modeLabel, '多路线已评分')
// 按状态标签搜索
listInst.search('多路线已评分')
assert.equal(listInst.data.matching.length, 1)
assert.equal(listInst.data.matching[0].id, idB)
// 已生成报告点击直接打开，不重复触发 PDF 解析
listInst.generateFile({ currentTarget: { dataset: { id: idB } } })
assert.equal(generateCalls, 0, '已生成报告点击应秒开，不得重复解析')
assert.ok(navTarget.includes(encodeURIComponent(idB)), '应直接跳转对应 localId 详情页')
// 恢复现场
listFiles.list = origList
imported.generate = origGenerate
if (prevNav) require.cache[require.resolve('../miniprogram/utils/nav')] = prevNav
global.Page = prevPage
console.log("PASS v7 · 5-dim sensitivity, list status badges, status search & cached fast-open")

// ── 9. 报告与 3D 沙盘纯软件对接协议校验 ──
const sandboxLink = require('../miniprogram/reports/sandbox-link')
assert.equal(sandboxLink.normalizeCode('6'), '06')
assert.equal(sandboxLink.normalizeCode('16号楼'), '16')
assert.equal(sandboxLink.normalizeCode('16 栋'), '16')
assert.equal(sandboxLink.normalizeCode('待核'), '')

// 缺 communityId -> 诚实降级为待接入，不生成死链
const missingLink = sandboxLink.buildLink({ name: '未知小区' }, { reportId: 'R1' })
assert.equal(missingLink.enabled, false)
assert.equal(missingLink.path, '')
assert.equal(missingLink.label, '沙盘待接入')
assert.equal(missingLink.params.schoolStatus, 'pending')
assert.equal(missingLink.params.marketRefStatus, 'pending')

// 有 communityId 但未注册 -> 建设中，不跳 404
const pendingReg = sandboxLink.buildLink({ name: '天安花园', communityId: 'tianan-garden', buildingCode: '16号' }, { reportId: 'R2', registry: {} })
assert.equal(pendingReg.enabled, false)
assert.equal(pendingReg.path, '')
assert.equal(pendingReg.label, '沙盘建设中')

// 注册后可正常拼出带 buildingCode 与来源参数的跳转路径
const readyLink = sandboxLink.buildLink(
  { name: '天安花园', communityId: 'tianan-garden', buildingCode: '16号楼', doorplateVerified: true, count: 3 },
  { reportId: 'R3', registry: { 'tianan-garden': { enabled: true } } }
)
assert.equal(readyLink.enabled, true)
assert.equal(readyLink.label, '查看 16 号楼沙盘')
assert.equal(readyLink.path, '/property/pages/sandbox/index?site=tianan-garden&buildingCode=16&source=report&reportId=R3')
assert.equal(readyLink.daylightPath, '/property/pages/sandbox/daylight?site=tianan-garden&buildingCode=16&source=report&reportId=R3')
assert.equal(readyLink.params.doorplateStatus, 'verified')
assert.equal(readyLink.params.marketRefStatus, 'verified')

// attachListings 不修改原对象
const sampleList = [{ id: 'H1', name: '示例小区' }]
const attached = sandboxLink.attachListings(sampleList, { reportId: 'R4' })
assert.equal(sampleList[0].sandbox, undefined)
assert.equal(attached[0].sandbox.label, '沙盘待接入')
console.log("PASS v7 · sandbox-link contract, normalization, registry guard & immutability")

const links = sandboxLink.attachListings(['吉云公寓','嘉誉湾','天安花园'].map(name=>({name})))
assert.ok(links[0].sandbox.path.includes('site=jiyun&'))
assert.ok(links[1].sandbox.path.includes('site=jiayuwan&'))
assert.equal(links[2].sandbox.enabled,false)
assert.equal(sandboxLink.isAvailable('constructor',{}),false)
const multiLine=imported.parse('需求归纳\n•购房资格：首套\n•资金预算：预算300-600万\n•通勤需求：双人通勤\n\n示范花园')
assert.equal(multiLine.budget,'300-600万')
assert.equal(multiLine.commute,'双人通勤')
assert.equal(multiLine.homes,'示范花园')
