const files = require('./local-files')
const { dimensions, rank, hasCompleteScores, calculate } = require('./engine')
const brief = require('./briefing')

const store = id => 'local-decision-v1-' + id

function read(id) {
  try {
    return wx.getStorageSync(store(id)) || null
  } catch (_) {
    return null
  }
}

const clean = s => String(s || '')
  .replace(/[\u0000-\u0008\u200b-\u200f\u202a-\u202e]/g, '')
  .replace(/[ \u00a0\u3000]+/g, ' ')
  .trim()

const fields = [
  ['family', '家庭与资格', '家庭结构|家庭情况|家庭成员|客户背景|家庭背景|购房资格'],
  ['budget', '总价上限', '总价上限|预算上限|总价预算|购房预算|总预算|预算'],
  ['cash', '可用现金', '可用现金|手头现金|自有资金|首付资金|首付预算|现金'],
  ['monthlyCap', '月供上限', '月供上限|每月支出上限|月支出上限|月供预算|月供不超过'],
  ['loan', '贷款情况', '贷款情况|贷款额度|贷款能力|公积金贷款|商贷额度|贷款'],
  ['commute', '双人通勤', '双人通勤|通勤需求|通勤|工作地点|上班地点|工作区域'],
  ['product', '产品门槛', '产品门槛|户型要求|户型需求|购房需求|核心需求|购房目的|置业需求|主要需求'],
  ['school', '学区要求', '学区要求|学校需求|教育需求|学区需求|入学需求|对口学校'],
  ['areas', '意向板块', '意向板块|推荐板块|目标板块|意向区域|推荐区域|关注板块'],
  ['routes', '候选路线', '候选路线|对比路线|候选方案|置业路线'],
  ['homes', '候选小区', '备选小区|候选小区|推荐小区|意向小区|推荐楼盘|小区名称|推荐房源'],
  ['assumptions', '算账假设', '算账假设|贷款假设|测算假设|现金流假设'],
  ['summary', '顾问结论', '核心结论|购房建议|置业建议|综合建议|顾问结论|方案总结|核心建议']
]

const specs = [['title', '报告标题'], ...fields]

function round2(n) {
  return Math.round(n * 100) / 100
}

function fmtWan(n) {
  return Number.isFinite(n) ? round2(n) + '万' : ''
}

function fmtYuan(n) {
  return Number.isFinite(n) ? Math.round(n) + '元' : ''
}

function addEvidence(evidence, key, line) {
  const s = clean(line)
  if (!s) return
  if (!evidence[key]) evidence[key] = []
  if (!evidence[key].includes(s) && evidence[key].length < 4) evidence[key].push(s)
}

function addUniqueNum(arr, n) {
  if (!Number.isFinite(n)) return
  const r = round2(n)
  if (!arr.some(x => Math.abs(x - r) < 0.01)) arr.push(r)
}

function parseWanAmount(raw, unit) {
  const n = Number(raw)
  if (!Number.isFinite(n)) return null
  if (/元/.test(unit || '') && !/万|w/i.test(unit || '') && n >= 10000) return round2(n / 10000)
  return round2(n)
}

function parseYuanAmount(raw, unit) {
  const n = Number(raw)
  if (!Number.isFinite(n)) return null
  if (/万|w/i.test(unit || '')) return Math.round(n * 10000)
  return Math.round(n)
}

function extractRouteLine(line) {
  const m = line.match(/^(?:[-•●▪\d.]*\s*)?(?:路线|方案|路径)\s*([A-E1-5一二三四五])\s*[、.：:·\-｜|]?\s*(.+)$/)
  if (!m) return null
  const idMap = { '1': 'A', '2': 'B', '3': 'C', '4': 'D', '5': 'E', '一': 'A', '二': 'B', '三': 'C', '四': 'D', '五': 'E' }
  const id = idMap[m[1]] || m[1].toUpperCase()
  const rest = clean(m[2])
  if (!rest) return null
  const parts = rest.split(/[｜|]/).map(clean).filter(Boolean)
  const title = parts[0]
  const item = {
    id,
    title,
    short: title.length > 10 ? title.slice(0, 10) : title,
    band: '',
    priceWan: null,
    downWan: null,
    fundWan: null,
    bankWan: null,
    summary: '',
    pro: '',
    con: '',
    alert: '',
    reversal: '',
    school: '',
    scores: dimensions.map(() => null),
    evidence: line
  }
  for (const seg of parts.slice(1)) {
    const pm = seg.match(/^(?:总价|预算|价格带?)\s*[：:]?\s*(\d+(?:\.\d+)?(?:\s*[-–~至]\s*\d+(?:\.\d+)?)?)\s*[万wW]?/)
    if (pm) {
      item.band = pm[1].includes('-') || pm[1].includes('–') || pm[1].includes('~') || pm[1].includes('至')
        ? pm[1].replace(/\s+/g, '') + ' 万'
        : '约 ' + pm[1] + ' 万'
      const single = Number(pm[1])
      if (Number.isFinite(single)) item.priceWan = single
      continue
    }
    const dm = seg.match(/^首付\s*[：:]?\s*(\d+(?:\.\d+)?)\s*[万wW]?/)
    if (dm) { item.downWan = Number(dm[1]); continue }
    const fm = seg.match(/^公积金(?:贷款)?\s*[：:]?\s*(\d+(?:\.\d+)?)\s*[万wW]?/)
    if (fm) { item.fundWan = Number(fm[1]); continue }
    const bm = seg.match(/^商贷\s*[：:]?\s*(\d+(?:\.\d+)?)\s*[万wW]?/)
    if (bm) { item.bankWan = Number(bm[1]); continue }
    const proM = seg.match(/^优势\s*[：:]\s*(.+)$/)
    if (proM) { item.pro = proM[1].trim(); continue }
    const conM = seg.match(/^(?:需权衡|缺点|劣势|风险)\s*[：:]\s*(.+)$/)
    if (conM) { item.con = conM[1].trim(); continue }
    const revM = seg.match(/^反转条件\s*[：:]\s*(.+)$/)
    if (revM) { item.reversal = revM[1].trim(); continue }
    const alertM = seg.match(/^(?:风险提示|关注|提示)\s*[：:]\s*(.+)$/)
    if (alertM) { item.alert = alertM[1].trim(); continue }
    const schM = seg.match(/^(?:学区|学校)\s*[：:]\s*(.+)$/)
    if (schM) { item.school = schM[1].trim(); continue }
    const scM = seg.match(/^评分\s*[：:]\s*([\d.,，\s]+)$/)
    if (scM) {
      const nums = scM[1].split(/[,，\s]+/).map(x => x.trim()).filter(Boolean).map(Number)
      if (nums.length === dimensions.length && nums.every(n => Number.isFinite(n) && n >= 0 && n <= 100)) {
        item.scores = nums
      }
      continue
    }
    if (!item.summary) item.summary = seg
  }
  return item
}

function extractListingItems(rawHomes) {
  const items = []
  const chunks = String(rawHomes || '').split(/[、\n；;]/).map(clean).filter(Boolean)
  for (const chunk of chunks) {
    const m = chunk.match(/^([^（(]{2,24}?)(?:[（(]([^）)]+)[）)])?$/)
    if (!m) continue
    const name = clean(m[1])
    if (!name || items.some(x => x.name === name)) continue
    const meta = clean(m[2] || '')
    const listM = meta.match(/挂牌(?:价)?\s*[：:]?\s*(\d+(?:\.\d+)?)\s*[万wW]?/)
    const dealM = meta.match(/(?:近3月)?成交(?:参考(?:价)?)?\s*[：:]?\s*(\d+(?:\.\d+)?)\s*[万wW]?/)
    const noDeal = /暂无成交|无成交/.test(meta)
    const layoutM = meta.match(/([一二三四五]\s*房(?:[一二三]卫)?|\d{2,3}\s*(?:㎡|平(?:方米)?))/)
    items.push({
      id: 'H' + (items.length + 1),
      name,
      price: listM ? Number(listM[1]) : null,
      dealRef: dealM ? Number(dealM[1]) : null,
      noDeal,
      layout: layoutM ? layoutM[1] : '户型待核',
      meta
    })
  }
  return items
}

function parse(input, name = '') {
  const rawStr = String(input || '').replace(/\r\n?/g, '\n')
  const rawLines = rawStr.split('\n').map(l => {
    const t = l.replace(/[\u0000-\u0008\u200b-\u200f\u202a-\u202e]/g, '').trim()
    // 表格行：两列 "字段\t内容" 转成 "字段：内容"
    if (t.includes('\t')) {
      const cols = t.split(/\t+/).map(clean).filter(Boolean)
      if (cols.length === 2 && cols[0].length <= 12 && !/[：:]$/.test(cols[0])) {
        return cols[0] + '：' + cols[1]
      }
      return cols.join(' ')
    }
    return clean(t).replace(/^[•●▪]\s*/, "")
  }).filter(Boolean)

  const fullText = rawLines.join('\n')
  const person = (fullText.slice(0, 350) + ' ' + String(name || ''))
    .match(/(?:SVIP(?:客户)?|客户|姓名|委托人)\s*[：:]?\s*([\u4e00-\u9fa5]{1,5}?(?:先生|女士))/i)
  const fallbackTitle = String(name || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[（(]\d+[)）]$/, '')
    .slice(0, 50)
  const values = {
    title: person ? person[1] + '家庭' : (fallbackTitle || '未命名家庭'),
    family: '',
    budget: '',
    cash: '',
    monthlyCap: '',
    loan: '',
    commute: '',
    product: '',
    school: '',
    areas: '',
    routes: '',
    homes: '',
    assumptions: '',
    summary: ''
  }

  const evidence = {}
  const cashVals = []
  const capVals = []
  const monthlyVals = []
  const schoolYears = []
  let cashRange = null
  let budgetRange = null
  let fundLoanWan = null
  let bankLoanWan = null
  let explicitLoanUnknown = false
  let fundRate = null
  let bankRate = null
  let years = null
  let rentYuan = null
  let incomeYuan = null
  let reserveWan = null
  let district = ''
  const routeItems = []
  const targetAreas = []

  const areaDist = fullText.match(/(浦东新区|浦东|闵行区?|杨浦区?|徐汇区?|静安区?|普陀区?|长宁区?|宝山区?|嘉定区?|青浦区?|虹口区?|黄浦区?|松江区?|奉贤区?|金山区?|崇明区?)/)
  if (areaDist) district = areaDist[1]

  // 逐行精准抽取
  for (const line of rawLines) {
    // 1. 优先识别显式路线行（路线A/B/C、方案一/二/三、路径1/2/3）
    const route = extractRouteLine(line)
    if (route) {
      if (!routeItems.some(x => x.title === route.title)) routeItems.push(route)
      addEvidence(evidence, 'routes', line)
      continue
    }

    // 2. 匹配键值行
    const kv = line.match(/^([^：:]{2,10})[：:]\s*(.+)$/)
    const keyLabel = kv ? clean(kv[1]) : ''
    const body = kv ? clean(kv[2]) : line

    if (/^(?:家庭结构|家庭情况|家庭成员|客户背景|家庭背景|购房资格)$/.test(keyLabel)) {
      values.family = values.family ? values.family + '；' + body : body
      addEvidence(evidence, 'family', line)
    } else if (/^(?:双人通勤|通勤需求|通勤|工作地点|上班地点|工作区域)$/.test(keyLabel)) {
      values.commute = values.commute ? values.commute + '；' + body : body
      addEvidence(evidence, 'commute', line)
    } else if (/^(?:产品门槛|户型要求|户型需求|购房需求|核心需求|购房目的|置业需求|主要需求|房产需求)$/.test(keyLabel)) {
      values.product = values.product ? values.product + '；' + body : body
      addEvidence(evidence, 'product', line)
    } else if (/^(?:学区要求|学校需求|教育需求|学区需求|入学需求|对口学校)$/.test(keyLabel)) {
      values.school = values.school ? values.school + '；' + body : body
      addEvidence(evidence, 'school', line)
    } else if (/^(?:意向板块|推荐板块|目标板块|意向区域|推荐区域|关注板块)$/.test(keyLabel)) {
      for (const a of body.split(/[、,，；;\/]/).map(clean).filter(Boolean)) {
        if (!targetAreas.includes(a)) targetAreas.push(a)
      }
      addEvidence(evidence, 'areas', line)
    } else if (/^(?:备选小区|候选小区|推荐小区|意向小区|推荐楼盘|小区名称|推荐房源)$/.test(keyLabel)) {
      values.homes = values.homes ? values.homes + '、' + body : body
      addEvidence(evidence, 'homes', line)
    } else if (/^(?:核心结论|购房建议|置业建议|综合建议|顾问结论|方案总结|核心建议)$/.test(keyLabel)) {
      values.summary = values.summary ? values.summary + '\n' + body : body
      addEvidence(evidence, 'summary', line)
    } else if (/^(?:算账假设|贷款假设|测算假设|现金流假设)$/.test(keyLabel)) {
      values.assumptions = values.assumptions ? values.assumptions + '；' + body : body
      addEvidence(evidence, 'assumptions', line)
    } else if (/^(?:候选路线|对比路线|候选方案|置业路线)$/.test(keyLabel)) {
      const segs = body.split(/[、;；\n]/).map(clean).filter(Boolean)
      if (segs.length >= 2) {
        segs.forEach((t, idx) => {
          if (!routeItems.some(x => x.title === t)) {
            routeItems.push({
              id: 'ABCDE'[routeItems.length] || String(idx + 1),
              title: t,
              short: t.length > 10 ? t.slice(0, 10) : t,
              band: '', priceWan: null, downWan: null, fundWan: null, bankWan: null,
              summary: '', pro: '', con: '', alert: '', reversal: '', school: '',
              scores: dimensions.map(() => null),
              evidence: line
            })
          }
        })
        addEvidence(evidence, 'routes', line)
      } else if (segs.length === 1) {
        if (!targetAreas.includes(segs[0])) targetAreas.push(segs[0])
        addEvidence(evidence, 'areas', line)
      }
    }

    // 3. 资金拆解（支持单行混合："预算：现金430万，贷款额度待核，月供上限1.8万，总价不超过680万" 及分项行）
    const isBudgetContext = /^(?:预算|总价预算|购房预算|总预算|总价上限|预算上限|资金预算|可用现金|现金|自有资金|首付资金|首付预算|月供上限|贷款情况|贷款额度|算账假设|客户补充说明|另一处预算上限)$/.test(keyLabel) ||
      /(?:现金|自有资金|首付资金|总价|预算上限|月供|贷款|公积金|商贷|租房预算|收租预期|保留现金|利率|年限|贷款\d+年)/.test(line)

    if (isBudgetContext) {
      // 可用现金（范围与单值）
      const cashRangeM = line.match(/(?:可用现金|手头现金|自有资金|首付资金|现金)\s*[：:约为]?\s*(\d+(?:\.\d+)?)\s*[-–—~至]\s*(\d+(?:\.\d+)?)\s*([万wW]元?)/)
      if (cashRangeM) {
        cashRange = [Number(cashRangeM[1]), Number(cashRangeM[2])]
        addUniqueNum(cashVals, Number(cashRangeM[2]))
        addEvidence(evidence, 'cash', line)
      } else {
        for (const cm of line.matchAll(/(?:可用现金|手头现金|自有资金|首付资金|首付预算|现金)\s*[：:约为]?\s*(\d+(?:\.\d+)?)\s*([万wW]元?|元)?/g)) {
          if (/保留现金|预留现金/.test(line.slice(Math.max(0, cm.index - 4), cm.index + 4))) continue
          const val = parseWanAmount(cm[1], cm[2] || '万')
          if (val !== null) {
            addUniqueNum(cashVals, val)
            addEvidence(evidence, 'cash', line)
          }
        }
      }

      // 总价上限 / 预算范围
      const capRangeM = line.match(/(?:总价|购房预算|总价预算|预算)\s*[：:约为]?\s*(\d+(?:\.\d+)?)\s*[-–—~至]\s*(\d+(?:\.\d+)?)\s*([万wW]元?)/)
      if (capRangeM) {
        budgetRange = [Number(capRangeM[1]), Number(capRangeM[2])]
        addUniqueNum(capVals, Number(capRangeM[2]))
        addEvidence(evidence, 'budget', line)
      } else {
        for (const bm of line.matchAll(/(?:总价不超过|总价上限|总价控制在|总价预算|预算上限|总预算|购房预算|总价最多|总价≤|总价<=)\s*[：:约为]?\s*(\d+(?:\.\d+)?)\s*([万wW]元?)?/g)) {
          const val = parseWanAmount(bm[1], bm[2] || '万')
          if (val !== null) {
            addUniqueNum(capVals, val)
            addEvidence(evidence, 'budget', line)
          }
        }
        // 纯 "预算：680万"（不含现金/月供/贷款子句）
        if (/^(?:总价预算|购房预算|总预算|预算|总价上限|预算上限)$/.test(keyLabel) && !/现金|月供|贷款/.test(body)) {
          const pureM = body.match(/^(\d+(?:\.\d+)?)\s*([万wW]元?)$/)
          if (pureM) {
            addUniqueNum(capVals, parseWanAmount(pureM[1], pureM[2]))
            addEvidence(evidence, 'budget', line)
          }
        }
      }

      // 月供上限
      for (const mm of line.matchAll(/(?:月供上限|每月支出上限|月支出上限|月供不超过|月供预算|月供≤|月供<=)\s*[：:约为]?\s*(\d+(?:\.\d+)?)\s*([万wW]元?|元(?:\/月)?)?/g)) {
        const val = parseYuanAmount(mm[1], mm[2] || (Number(mm[1]) < 100 ? '万' : '元'))
        if (val !== null) {
          addUniqueNum(monthlyVals, val)
          addEvidence(evidence, 'monthlyCap', line)
        }
      }

      // 贷款情况（绝不以 总价-现金 推算）
      if (/(?:贷款(?:额度|能力)?\s*[：:]?\s*(?:待核|待定|未知|未定|暂未核实|待批|不确定))/.test(line)) {
        explicitLoanUnknown = true
        addEvidence(evidence, 'loan', line)
      }
      const fundM = line.match(/公积金(?:贷款)?(?:额度)?\s*[：:约为暂按]?\s*(\d+(?:\.\d+)?)\s*[万wW]/)
      if (fundM) {
        fundLoanWan = Number(fundM[1])
        addEvidence(evidence, 'loan', line)
      }
      const bankM = line.match(/商(?:业)?贷(?:款)?(?:额度)?\s*[：:约为暂按]?\s*(\d+(?:\.\d+)?)\s*[万wW]/)
      if (bankM) {
        bankLoanWan = Number(bankM[1])
        addEvidence(evidence, 'loan', line)
      }

      // 利率、年限、租金、留存现金
      const yrM = line.match(/(?:贷款|期限|按)\s*(\d{1,2})\s*年/)
      if (yrM && Number(yrM[1]) >= 5 && Number(yrM[1]) <= 30) years = Number(yrM[1])
      const frM = line.match(/公积金(?:年)?利率\s*[：:]?\s*(\d+(?:\.\d+)?)\s*%/)
      if (frM) fundRate = Number(frM[1])
      const brM = line.match(/商(?:业)?贷(?:年)?利率\s*[：:]?\s*(\d+(?:\.\d+)?)\s*%/)
      if (brM) bankRate = Number(brM[1])
      const rentM = line.match(/租房(?:预算|支出)\s*[：:]?\s*(\d+(?:\.\d+)?)\s*([万wW]?元?)/)
      if (rentM) rentYuan = parseYuanAmount(rentM[1], rentM[2] || '元')
      const incM = line.match(/收租(?:预期|收入)?\s*[：:]?\s*(\d+(?:\.\d+)?)\s*([万wW]?元?)/)
      if (incM) incomeYuan = parseYuanAmount(incM[1], incM[2] || '元')
      const resM = line.match(/(?:计划)?(?:保留|预留)现金\s*[：:]?\s*(\d+(?:\.\d+)?)\s*[万wW]/)
      if (resM) reserveWan = Number(resM[1])
    }

    // 4. 入学年份抽取
    for (const ym of line.matchAll(/(20[2-4]\d)\s*年(?:\d{1,2}月)?(?:小学|初中)?入学/g)) {
      if (!schoolYears.includes(ym[1])) schoolYears.push(ym[1])
    }
  }

  // 兼容方案书单行“需求归纳/家庭需求”格式
  const sections = rawStr.split(/\n\n+/).map(section => section.replace(/\n/g, '').trim())
  const needs = sections.find(x => /需求归纳|家庭需求/.test(x) && /资金预算|购房资格/.test(x)) || rawLines.find(x => /需求归纳|家庭需求/.test(x) && /资金预算|购房资格/.test(x))
  if (needs) {
    const parts = {}
    for (const part of needs.split(/[•●▪]/)) {
      const m = part.match(/^\s*([^：:]{2,9})[：:]\s*(.+)$/)
      if (m) parts[m[1].trim()] = m[2].trim()
    }
    const join = (...keys) => keys.map(k => parts[k]).filter(Boolean).join(' · ')
    if (!values.product) values.product = join('主要需求', '房产需求', '户型要求')
    if (!values.school) values.school = join('学校需求', '学区需求')
    if (!values.commute) values.commute = join('通勤需求', '通勤')
    if (!values.family) values.family = join('家庭情况', '家庭结构', '购房资格')
    if (!values.summary) values.summary = join('顾问结论', '购房建议')
    if (!values.homes && sections.length > 1) {
      const candidates = sections.filter(s => /^[一-龥A-Za-z0-9]{2,10}(公寓|小区|花园|新苑|家园|星城|园|苑|新村)([（(][^）)]{1,5}[）)])?$/.test(s))
      values.homes = [...new Set(candidates)].join('、')
    }
    if (!targetAreas.length) {
      const areasList = ['浦东', '闵行', '杨浦', '徐汇', '静安', '普陀', '长宁', '宝山', '嘉定', '青浦', '虹口', '黄浦', '松江', '奉贤', '金山', '崇明']
      const tables = sections.filter(x => x.includes('区域板块') && x.includes('对口初中'))
      const rx = new RegExp('(?:小学部?|学校)(' + areasList.join('|') + ')([\\u4e00-\\u9fff]{2,7}?)(?=进才|建平|上实|莘城|复旦|华师|交大|实验|市北|同济|上海市)', 'g')
      for (const tbl of tables) {
        for (const match of tbl.matchAll(rx)) {
          const nm = match[1] + ' · ' + match[2]
          if (!targetAreas.includes(nm)) targetAreas.push(nm)
        }
      }
    }
  }

  if (!values.family) {
    values.family = (fullText.match(/(?:[一二三四五六]口之家|一家[三四五六]口|[三四五六]口家庭)/) || [])[0] || ''
  }

  const cashWan = cashVals.length ? cashVals[0] : null
  const totalCapWan = capVals.length ? capVals[0] : null
  const monthlyCapYuan = monthlyVals.length ? monthlyVals[0] : null
  const hasKnownLoan = fundLoanWan !== null || bankLoanWan !== null
  const loanWan = hasKnownLoan ? round2((fundLoanWan || 0) + (bankLoanWan || 0)) : null
  const loanStatus = hasKnownLoan ? 'known' : 'unknown'

  values.cash = cashRange
    ? cashRange[0] + '-' + cashRange[1] + '万'
    : (cashWan !== null ? fmtWan(cashWan) : '')
  values.budget = budgetRange
    ? budgetRange[0] + '-' + budgetRange[1] + '万'
    : (totalCapWan !== null ? fmtWan(totalCapWan) : '')
  values.monthlyCap = monthlyCapYuan !== null ? fmtYuan(monthlyCapYuan) : ''
  if (hasKnownLoan) {
    const lp = []
    if (fundLoanWan !== null) lp.push('公积金' + fmtWan(fundLoanWan))
    if (bankLoanWan !== null) lp.push('商贷' + fmtWan(bankLoanWan))
    if (explicitLoanUnknown) lp.push('其余额度待核')
    values.loan = lp.join('，')
  } else if (explicitLoanUnknown) {
    values.loan = '待核'
  }
  values.areas = targetAreas.join('、')
  values.routes = routeItems.map(r => '路线' + r.id + '：' + r.title).join('\n')
  if (!values.assumptions && (years || fundRate !== null || bankRate !== null)) {
    const ap = []
    if (years) ap.push('贷款' + years + '年')
    if (fundRate !== null) ap.push('公积金利率' + fundRate + '%')
    if (bankRate !== null) ap.push('商贷利率' + bankRate + '%')
    if (rentYuan !== null) ap.push('租房预算' + rentYuan + '元')
    if (incomeYuan !== null) ap.push('收租预期' + incomeYuan + '元')
    if (reserveWan !== null) ap.push('保留现金' + reserveWan + '万')
    values.assumptions = ap.join('，')
  }

  // 冲突检测
  const conflicts = []
  if (cashVals.length > 1) {
    conflicts.push({
      field: 'cash',
      label: '可用现金',
      values: cashVals.map(fmtWan),
      note: '原稿出现多处不同可用现金口径（' + cashVals.map(fmtWan).join(' vs ') + '），需先与客户确认准确现金。'
    })
  }
  if (capVals.length > 1) {
    conflicts.push({
      field: 'budget',
      label: '总价上限',
      values: capVals.map(fmtWan),
      note: '原稿出现多处不同总价上限口径（' + capVals.map(fmtWan).join(' vs ') + '），需确认最终预算红线。'
    })
  }
  if (monthlyVals.length > 1) {
    conflicts.push({
      field: 'monthlyCap',
      label: '月供上限',
      values: monthlyVals.map(fmtYuan),
      note: '原稿出现多处不同月供上限（' + monthlyVals.map(fmtYuan).join(' vs ') + '），需核对家庭月现金流承受力。'
    })
  }
  if (schoolYears.length > 1) {
    conflicts.push({
      field: 'school',
      label: '入学年份',
      values: schoolYears.map(y => y + '年'),
      note: '原稿出现多个入学年份（' + schoolYears.join(' / ') + '），须确认倒排落户节点。'
    })
  }

  const listingItems = extractListingItems(values.homes)
  const schoolYear = schoolYears[0] || ''
  const schoolStatus = !values.school
    ? '未提供，待核'
    : (/待核|待定|未定|暂未/.test(values.school) ? '待核' : '已列需求，须按产证门牌核验')

  const missing = []
  if (cashWan === null) missing.push('cash')
  if (totalCapWan === null) missing.push('budget')
  if (loanStatus === 'unknown') missing.push('loan')
  if (years === null || (fundRate === null && bankRate === null)) missing.push('rates')
  if (!values.school || schoolStatus === '待核') missing.push('school')
  if (!listingItems.length) missing.push('homes')
  if (!routeItems.length) missing.push('routes')

  values.parsed = {
    cashWan,
    cashRange,
    totalCapWan,
    budgetRangeWan: budgetRange,
    monthlyCapYuan,
    loanStatus,
    loanWan,
    fundLoanWan,
    bankLoanWan,
    fundRate,
    bankRate,
    years,
    rentYuan,
    incomeYuan,
    reserveWan,
    district,
    schoolYear,
    schoolStatus,
    targetAreas,
    routeItems,
    listingItems,
    evidence,
    conflicts,
    missing
  }

  return values
}

function hydrateParsed(values) {
  // 若从编辑表单保存，重新合成文本解析以保持结构化数据与人工编辑一致
  if (values && values.parsed && !values._edited) return values.parsed
  const synthetic = [
    values.family ? '家庭结构：' + values.family : '',
    values.budget ? '总价上限：' + values.budget : '',
    values.cash ? '可用现金：' + values.cash : '',
    values.monthlyCap ? '月供上限：' + values.monthlyCap : '',
    values.loan ? '贷款情况：' + values.loan : '',
    values.commute ? '通勤：' + values.commute : '',
    values.product ? '产品门槛：' + values.product : '',
    values.school ? '学区要求：' + values.school : '',
    values.areas ? '意向板块：' + values.areas : '',
    values.routes || '',
    values.homes ? '候选小区：' + values.homes : '',
    values.assumptions ? '算账假设：' + values.assumptions : '',
    values.summary ? '顾问结论：' + values.summary : ''
  ].filter(Boolean).join('\n')
  const reparsed = parse(synthetic, values.title || '')
  // 保留原件的证据与冲突
  if (values.parsed?.evidence) {
    reparsed.parsed.evidence = { ...values.parsed.evidence, ...reparsed.parsed.evidence }
  }
  return reparsed.parsed
}

function defaultRouteDetails(item, parsed) {
  const t = item.title || ''
  const isRentBuy = /租住|租购|挂户|小户型/.test(t)
  const isDelay = /延后|暂缓|观望|一年后|再买/.test(t)
  const isLive = /一步|三房|自住|近单位/.test(t)
  const pro = item.pro || (
    isRentBuy ? '优先锁定入学或低总价门槛，首付后保留更高现金弹性。'
      : isDelay ? '避免信息不全时仓促决策，可先完成贷款预审与学区核验。'
        : isLive ? '一步解决家庭居住与通勤，省去租房搬家与二次置换成本。'
          : '贴合家庭已提出的核心置业方向，可作为并行核验选项。'
  )
  const con = item.con || (
    isRentBuy ? '需承受租住与产权分离成本，并核实人户一致及实际居住要求。'
      : isDelay ? '需评估入学落户倒排时间窗及未来一年房价与利率波动风险。'
        : isLive ? '资金占用较高，需先核准贷款额度并留足税费、装修与应急现金。'
          : '关键价格、通勤和学区条件尚待实地核实。'
  )
  const reversal = item.reversal || (
    isRentBuy ? '若目标学校要求实际居住导致人户一致受限，或租金高于预期，则转向自住路线。'
      : isDelay ? '若入学落户年限要求提前（需早于拟定时间落户），则须提前启动购房。'
        : isLive ? '若贷款预审额度不足、月供超上限或首付后现金过紧，则转向低总价或租购路线。'
          : '若贷款额度、门牌学区或实测通勤不达预期，则切换至备选方案。'
  )
  const alert = item.alert || (
    parsed.loanStatus === 'unknown' ? '贷款额度待核'
      : parsed.schoolStatus === '待核' ? '学区门牌待核'
        : '须按产证门牌实地核验'
  )
  const summary = item.summary || (pro + con)
  return { pro, con, reversal, alert, summary }
}

function buildFinanceModel(parsed, routes) {
  if (parsed.cashWan === null || parsed.years === null) return null
  if (parsed.fundRate === null && parsed.bankRate === null) return null
  const priced = routes.filter(r => Number.isFinite(r.priceWan) && r.priceWan > 0)
  if (priced.length < 2) return null

  const buyRent = []
  let live = null
  for (const r of priced) {
    const down = Number.isFinite(r.downWan) ? r.downWan : Math.min(parsed.cashWan, r.priceWan)
    const fund = Number.isFinite(r.fundWan) ? r.fundWan : Math.min(parsed.fundLoanWan || 0, Math.max(0, r.priceWan - down))
    const plan = { id: r.id, name: r.short || r.title, price: r.priceWan, down, fund }
    if (/租|小户型|挂户/.test(r.title)) buyRent.push(plan)
    else if (!live || r.priceWan > live.price) {
      if (live) buyRent.push(live)
      live = plan
    } else {
      buyRent.push(plan)
    }
  }
  if (!live || !buyRent.length) return null
  return {
    cash: parsed.cashWan,
    fundRate: parsed.fundRate ?? 0,
    bankRate: parsed.bankRate ?? parsed.fundRate ?? 0,
    years: parsed.years,
    rent: parsed.rentYuan ?? 0,
    income: parsed.incomeYuan ?? 0,
    buyRent,
    live
  }
}

function build(id, rawValues, source, date, previous) {
  const values = { ...rawValues }
  const parsed = hydrateParsed(values)
  values.parsed = parsed

  // 构建路线（单个地名绝不伪造路线A；仅保留真实策略路线）
  const prevRoutes = Array.isArray(previous?.routes) ? previous.routes : []
  const routes = parsed.routeItems.slice(0, 5).map((item, i) => {
    const prev = prevRoutes.find(x => x.title === item.title || x.id === item.id)
    const filled = defaultRouteDetails(item, parsed)
    const scores = hasCompleteScores(item)
      ? item.scores
      : (prev && Array.isArray(prev.scores) && prev.scores.length === dimensions.length
          ? prev.scores
          : dimensions.map(() => null))
    return {
      id: item.id || 'ABCDE'[i],
      title: item.title,
      short: item.short || item.title,
      band: item.band || (parsed.totalCapWan ? '预算上限 ' + fmtWan(parsed.totalCapWan) : '总价待核'),
      priceWan: item.priceWan,
      downWan: item.downWan,
      fundWan: item.fundWan,
      summary: prev?.summary || filled.summary,
      alert: prev?.alert || filled.alert,
      scores,
      school: item.school || (values.school ? values.school : '学区与门牌待核'),
      tier: '须按属地教育部门当年公示核实',
      rate: '暂无可核实公开数据',
      residence: parsed.schoolYear ? '目标 ' + parsed.schoolYear + ' 年入学，须按门牌倒排落户年限' : '入学年份与落户年限待核',
      quota: '须按产证门牌核查五年一户占用情况',
      pro: prev?.pro || filled.pro,
      con: prev?.con || filled.con,
      reversal: prev?.reversal || filled.reversal,
      communities: []
    }
  })

  const finance = buildFinanceModel(parsed, routes)

  const cashStr = parsed.cashRange
    ? parsed.cashRange[0] + '–' + parsed.cashRange[1] + '万'
    : (parsed.cashWan !== null ? fmtWan(parsed.cashWan) : '待补充')
  const budgetStr = parsed.budgetRangeWan
    ? parsed.budgetRangeWan[0] + '–' + parsed.budgetRangeWan[1] + '万'
    : (parsed.totalCapWan !== null ? '总价上限 ' + fmtWan(parsed.totalCapWan) : (values.budget || '待补充'))

  const moneyDetailParts = ['现金 ' + cashStr]
  moneyDetailParts.push(parsed.loanStatus === 'known' ? '贷款 ' + values.loan : '贷款待核')
  if (parsed.monthlyCapYuan !== null) moneyDetailParts.push('月供上限 ' + parsed.monthlyCapYuan.toLocaleString('en-US') + ' 元')

  const family = [
    {
      label: '家庭结构',
      value: values.family || '待补充',
      detail: parsed.schoolYear ? '目标 ' + parsed.schoolYear + ' 年入学' : (values.school ? '学区要求见下文' : '入学年份待补充')
    },
    {
      label: '资金边界',
      value: budgetStr,
      detail: moneyDetailParts.join(' · ')
    },
    {
      label: '双人通勤',
      value: values.commute || '待补充',
      detail: values.commute ? '须实测工作日早高峰单程时间' : '补充双方工作地以评估通勤'
    },
    {
      label: '产品门槛',
      value: values.product || '待补充',
      detail: parsed.targetAreas.length ? '意向板块：' + parsed.targetAreas.join('、') : '意向板块待补充'
    }
  ]

  // 构造挂牌与成交分列的房源列表（严禁虚构价格）
  const listings = parsed.listingItems.map((h, idx) => ({
    id: h.id || ('H' + (idx + 1)),
    route: routes[idx % Math.max(1, routes.length)]?.id || '',
    name: h.name,
    area: parsed.targetAreas[0] || '意向板块',
    price: h.price,
    layout: h.layout || '户型待核',
    verifiedOn: '',
    dealRef: h.dealRef,
    priceText: h.dealRef ? h.dealRef.toFixed(1) + ' 万' : '暂无已核验成交',
    sample: h.dealRef ? '来源：导入资料（待核验真实凭证）' : '须补充同小区近3月同户型成交凭证',
    count: h.dealRef ? 1 : 0
  }))

  // 针对缺失项生成具体核验清单
  const checks = []
  if (parsed.loanStatus === 'unknown') {
    checks.push(['loan', '向银行与公积金中心核准可贷额度、利率及年限（预算上限减现金不等于获批贷款）'])
  } else {
    checks.push(['money', '复核首付、税费、装修及首付后应急留存现金'])
  }
  if (parsed.conflicts.length) {
    checks.push(['conflict', '与家人核对原稿中的口径冲突：' + parsed.conflicts.map(c => c.label).join('、')])
  }
  checks.push(['school', parsed.schoolYear
    ? '按产证门牌核验 ' + parsed.schoolYear + ' 年入学对口小学/初中、入户年限与五年一户'
    : '明确入学年份并按产证门牌核验对口学校与招生条件'])
  checks.push(['commute', values.commute
    ? '按「' + values.commute + '」实测工作日早高峰门到门通勤'
    : '工作日实测双方通勤时间'])
  checks.push(['deals', listings.length
    ? '逐套核实候选小区的在售报价、产证门牌及近3月同户型真实成交凭证'
    : '筛选符合门槛的候选小区，分别收集挂牌价与近3月同户型真实成交价'])

  const judgments = []
  if (parsed.totalCapWan !== null && parsed.cashWan !== null) {
    const gap = round2(parsed.totalCapWan - parsed.cashWan)
    judgments.push({
      label: gap > 0 ? '先核贷款额度，再定总价红线' : '现金覆盖预算，优先核验产品与学区',
      value: gap > 0
        ? '总价上限 ' + fmtWan(parsed.totalCapWan) + ' 与现金 ' + fmtWan(parsed.cashWan) + ' 之间存在 ' + fmtWan(gap) + ' 资金差额，不代表贷款已获批，且须另留税费与装修款。'
        : '可用现金 ' + fmtWan(parsed.cashWan) + ' 可覆盖目标总价，仍须留足税费、装修和家庭应急金。'
    })
  } else {
    judgments.push({
      label: '先补齐现金与预算上限',
      value: '明确可用现金、总价上限和月供承受力后，再收敛板块与户型。'
    })
  }
  judgments.push({
    label: routes.length >= 2 ? '先做路线取舍，再看具体房源' : '先验板块可行性，再补候选房源',
    value: routes.length >= 2
      ? '当前已明确 ' + routes.length + ' 条策略路线，建议先用贷款预审和学区底线淘汰不可行路线。'
      : (parsed.targetAreas.length ? '当前仅明确意向板块「' + parsed.targetAreas.join('、') + '」，建议核验该板块在预算内的真实可选户型。' : '建议补充 2–3 条候选策略以便横向对比。')
  })
  judgments.push({
    label: '挂牌与成交分列，门牌逐套核验',
    value: '学区以入学当年属地教育部门公示及产证门牌为准，报价须对照同小区近 3 月同户型真实成交凭证。'
  })

  const weights = Array.isArray(previous?.weights) && previous.weights.length === dimensions.length
    ? previous.weights.slice()
    : [20, 20, 20, 20, 20]

  const sections = [
    ['一页结论', values.summary || judgments.map(j => j.label + '：' + j.value).join('\n')],
    ['预算与资金', '总价上限 ' + budgetStr + '，可用现金 ' + cashStr + '。'],
    ['板块与学区', '意向板块：' + (values.areas || '待补充') + '\n学区要求：' + (values.school || '待补充')],
    ['逐套核验与带看', listings.length ? listings.map(h => h.name).join('、') : '暂无候选房源，待补充']
  ]

  return {
    version: 7,
    reportId: 'LOCAL-' + id,
    title: values.title || '未命名家庭',
    question: routes.length >= 2
      ? '如何在 ' + routes.length + ' 条候选路线中选出最匹配家庭约束的方案？'
      : (values.product ? '围绕「' + values.product + '」，当前预算与学区是否可行？' : '当前家庭约束下，先核验什么、怎么推进下一步？'),
    date,
    district: parsed.district || '',
    values,
    parsed,
    source: source || { hasText: false, sample: '', name: '' },
    family,
    judgments,
    checks,
    routes,
    listings,
    finance,
    weights,
    sections,
    manualNotes: previous?.manualNotes || null
  }
}

function normalize(r) {
  if (!r) return r
  if (r.version === 7 && r.parsed && r.judgments) return r
  // 兼容旧版 V6 缓存：从 r.values 重新构建并保留人工权重与评分
  const id = String(r.reportId || '').replace(/^LOCAL-/, '') || 'legacy'
  const rawVals = r.values || {}
  const synth = [
    rawVals.family ? '家庭结构：' + rawVals.family : '',
    rawVals.budget ? '预算：' + rawVals.budget : '',
    rawVals.cash && (!rawVals.budget || !rawVals.budget.includes(rawVals.cash)) ? '可用现金：' + rawVals.cash : '',
    rawVals.commute ? '通勤：' + rawVals.commute : '',
    rawVals.product ? '产品门槛：' + rawVals.product : '',
    rawVals.school ? '学区要求：' + rawVals.school : '',
    rawVals.routes ? (/[路线方案路径][A-E1-5一二三]/.test(rawVals.routes) ? rawVals.routes : '意向板块：' + rawVals.routes) : '',
    rawVals.homes ? '候选小区：' + rawVals.homes : '',
    rawVals.summary ? '顾问结论：' + rawVals.summary : ''
  ].filter(Boolean).join('\n')
  const parsedVals = parse(synth, r.title || rawVals.title || '')
  parsedVals.title = r.title || rawVals.title || parsedVals.title
  return build(id, parsedVals, r.source, r.date || '', r)
}

function buildFinanceView(r, parsed, auditData) {
  const cashWan = parsed.cashWan
  const totalCapWan = parsed.totalCapWan
  const gapWan = cashWan !== null && totalCapWan !== null ? round2(totalCapWan - cashWan) : null
  const canCalculateMonthly = Boolean(r.finance && auditData)

  let gapNote = ''
  if (gapWan === null) {
    gapNote = '请补齐总价上限与可用现金后再测算资金缺口，税费、装修与应急金需另计。'
  } else if (gapWan > 0) {
    gapNote = '总价上限与可用现金差额 ' + fmtWan(gapWan) + '，不代表贷款已获批，须先向银行与公积金中心核准可贷额度。'
  } else {
    gapNote = '可用现金可覆盖总价上限，首付后余约 ' + fmtWan(-gapWan) + '（未计税费、装修与应急预留）。'
  }

  const missingTasks = []
  if (parsed.loanStatus === 'unknown') missingTasks.push('核准公积金及商业贷款可贷额度（不以总价减现金代替审批额度）')
  if (!canCalculateMonthly) missingTasks.push('补充贷款利率与年限（如 30 年）后方可测算准确月供与五年现金流')
  if (parsed.reserveWan === null) missingTasks.push('明确税费、装修及家庭最低应急留存现金')

  return {
    canCalculateMonthly,
    cashText: parsed.cashRange ? parsed.cashRange[0] + '–' + parsed.cashRange[1] + ' 万' : (cashWan !== null ? fmtWan(cashWan) : '待补充'),
    budgetCapText: parsed.budgetRangeWan ? parsed.budgetRangeWan[0] + '–' + parsed.budgetRangeWan[1] + ' 万' : (totalCapWan !== null ? fmtWan(totalCapWan) : '待补充'),
    gapWan,
    gapText: gapWan === null ? '待核' : (gapWan > 0 ? '差额 ' + fmtWan(gapWan) + '（待核贷款）' : '余 ' + fmtWan(-gapWan)),
    gapNote,
    loanText: parsed.loanStatus === 'known' ? r.values.loan : '未知 / 待核',
    monthlyCapText: parsed.monthlyCapYuan !== null ? parsed.monthlyCapYuan.toLocaleString('en-US') + ' 元/月' : '未设置',
    ratesText: canCalculateMonthly
      ? r.finance.years + ' 年等额本息 · 公积金 ' + r.finance.fundRate + '% · 商贷 ' + r.finance.bankRate + '%'
      : '利率与期限未提供，暂不编造月供',
    missingTasks,
    conflicts: parsed.conflicts || []
  }
}

function buildDecisionHero(r, parsed, mode, ranks, explainData, financeView) {
  if (mode === 'multi-ranked' && ranks.length) {
    const top = ranks[0]
    const topRoute = r.routes[top.index]
    return {
      badge: '首选方向 · 路线 ' + top.id,
      recommendation: '优先核验路线 ' + top.id + '「' + top.title + '」（' + top.scoreText + ' 分）',
      basis: explainData ? explainData.reason : (topRoute.pro || '按当前家庭偏好权重综合得分最高。'),
      risk: top.alert || topRoute.con || financeView.gapNote,
      nextStep: r.checks[0]?.[1] || '先完成贷款预审与产证门牌核验，再安排实地带看。'
    }
  }
  if (mode === 'multi-unscored') {
    const names = r.routes.map(t => t.id + ' ' + t.short).join('、')
    return {
      badge: '多路线待比选 · ' + r.routes.length + ' 条策略',
      recommendation: '先并行核验 ' + r.routes.length + ' 条候选路线（' + names + '），补齐关键核验项后再定首选',
      basis: '总价上限 ' + financeView.budgetCapText + '，可用现金 ' + financeView.cashText + (parsed.monthlyCapYuan ? '，月供上限 ' + financeView.monthlyCapText : '') + '。当前尚未录入完整顾问评分，暂不强行排名。',
      risk: parsed.conflicts.length
        ? parsed.conflicts[0].note
        : (parsed.loanStatus === 'unknown' ? financeView.gapNote : '各路线在通勤、学区与现金流上存在明显权衡，须先验证反转条件。'),
      nextStep: r.checks[0]?.[1] || '先核准贷款额度与产证门牌，再按家庭优先级收敛至 1–2 条路线。'
    }
  }
  // 单方案 / 单意向板块模式
  const areaLabel = parsed.targetAreas.length ? '「' + parsed.targetAreas.join('、') + '」' : '目标置业方向'
  return {
    badge: '单方向可行性评估',
    recommendation: r.values.summary
      ? r.values.summary.slice(0, 120)
      : '先围绕' + areaLabel + '完成贷款预审与学区核验，暂不急于定房',
    basis: '可用现金 ' + financeView.cashText + '，总价上限 ' + financeView.budgetCapText + (parsed.monthlyCapYuan ? '，月供上限 ' + financeView.monthlyCapText : '') + (r.values.product ? '，产品门槛 ' + r.values.product : '') + '。',
    risk: parsed.conflicts.length
      ? parsed.conflicts[0].note
      : financeView.gapNote,
    nextStep: r.checks[0]?.[1] || '先核准贷款额度、确认入学门牌并筛选 3 套可比房源。'
  }
}

function present(rawReport, options = {}) {
  const r = normalize(rawReport)
  const parsed = r.parsed
  const weights = Array.isArray(options.weights) ? options.weights : r.weights
  const ranked = rank(r, weights)
  const mode = r.routes.length >= 2
    ? (ranked.canRank ? 'multi-ranked' : 'multi-unscored')
    : 'single'
  const explainData = ranked.canRank ? brief.explain(r, ranked.ranks, weights) : null
  const sensitivityList = ranked.canRank ? brief.sensitivity(r, ranked.ranks) : []

  const optIdx = options.option || 0
  const rent = options.rent !== undefined ? options.rent : (r.finance?.rent ?? 0)
  const income = options.income !== undefined ? options.income : (r.finance?.income ?? 0)
  const reserve = options.reserve !== undefined ? options.reserve : (parsed.reserveWan ?? '')
  const monthlyCap = options.monthlyCap !== undefined ? options.monthlyCap : (parsed.monthlyCapYuan ?? '')

  const auditData = r.finance ? brief.audit(r, optIdx, rent, income, reserve, monthlyCap) : null
  const budgetData = r.finance ? calculate(r.finance, optIdx, Number(rent) || 0, Number(income) || 0) : null
  const financeView = buildFinanceView(r, parsed, auditData)
  const decision = buildDecisionHero(r, parsed, mode, ranked.ranks, explainData, financeView)

  const schoolView = {
    year: parsed.schoolYear ? parsed.schoolYear + ' 年入学' : '入学年度待核',
    status: parsed.schoolStatus || '待核',
    detail: r.values.school || '原稿未提供具体学校与对口信息',
    areas: parsed.targetAreas.length ? parsed.targetAreas.join('、') : '意向板块待补充',
    tasks: [
      '索取拟购房屋产证门牌（隐去业主隐私），向属地教育部门或学校核验当年对口地段',
      '核查近五年同校学额使用情况及入户年限倒排时间窗',
      '若涉及租购分离，提前确认人户一致与实际居住认定口径'
    ]
  }

  const sandboxLink = require('./sandbox-link')
  const homes = sandboxLink.attachListings((r.listings || []).map(h => ({
    ...h,
    listingPriceText: Number.isFinite(h.price) ? h.price + ' 万' : '挂牌价待核',
    priceText: h.priceText || '暂无已核验成交'
  })), { reportId: r.reportId || '' })

  const localFields = specs.map(([key, label]) => ({
    key,
    label,
    value: r.values?.[key] || ''
  }))
  const identified = fields.filter(([k]) => Boolean(r.values?.[k])).length

  return {
    r,
    mode,
    canRank: ranked.canRank,
    weightSum: ranked.weightSum,
    weights,
    ranks: ranked.ranks,
    explain: explainData,
    sensitivity: sensitivityList,
    caliber: "本报告基于导入资料与已核口径整理，挂牌价与成交价分列，不构成价格承诺、投资建议或入学依据；签约前须核验产证门牌、贷款审批与当年招生公示。",
    decision,
    financeView,
    audit: auditData,
    budget: budgetData,
    rent,
    income,
    reserve,
    monthlyCap,
    schoolView,
    homes,
    localFields,
    identified,
    totalFields: fields.length
  }
}

function save(id, r) {
  wx.setStorageSync(store(id), r)
  return r
}

async function generate(id, forceRegenerate = false) {
  const old = read(id)
  if (old && !forceRegenerate) return normalize(old)
  const f = files.list().find(x => x.id === id)
  if (!f) throw Error('原件不存在')
  let extracted = { text: '', status: 'error', notice: '文件读取失败，请检查原件或手动补录。' }
  try {
    const buf = await files.bytes(id)
    extracted = require('./extract-file').extractDetailed(new Uint8Array(buf), f.ext)
  } catch (_) {}
  const values = parse(extracted.text, f.name)
  const source = {
    hasText: Boolean(extracted.text && extracted.text.trim()),
    status: extracted.status,
    notice: extracted.notice || '',
    sample: clean(extracted.text).slice(0, 4500),
    name: f.name
  }
  const date = new Date(Date.now() + 28800000).toISOString().slice(0, 10)
  return save(id, build(id, values, source, date, old ? normalize(old) : null))
}

function drop(id) {
  for (const key of [store(id), 'decision-checks-v1-LOCAL-' + id, 'decision-visits-v1-LOCAL-' + id]) {
    try { wx.removeStorageSync(key) } catch (_) {}
  }
}

module.exports = { generate, build, parse, read, save, drop, present, normalize }
