const { scenario, yuan, dimensions } = require('./engine')
const { guidance } = require('./verification')

const outcomes = ['待核实', '约复看', '暂不看']
const wan = n => String(Number(n.toFixed(2))) + ' 万'
const money = n => yuan(n) + ' 元'
const limit = v => Math.max(0, Math.min(99999, Math.round(Number(v) || 0)))

// 逐期剥离本金，展示五年内实际偿债和支付给银行的利息。
function principal(total, rate, payment, years) {
  let balance = total * 10000
  for (let i = 0; i < Math.min(60, years * 12); i++) {
    balance = Math.max(0, balance * (1 + rate / 1200) - payment)
  }
  return total * 10000 - balance
}

function audit(r, option, rent, income, reserve, monthlyCap) {
  const f = r.finance, idx = f.buyRent[option] ? option : 0
  const a = f.buyRent[idx], b = f.live
  const keep = limit(reserve), cap = limit(monthlyCap)
  const build = (plan, leasing) => {
    const v = scenario(f, plan, leasing ? limit(rent) : 0, leasing ? limit(income) : 0)
    const paid = principal(v.fund, f.fundRate, v.fundPayment, f.years) + principal(v.bank, f.bankRate, v.bankPayment, f.years)
    const gap = Math.max(0, keep - v.liquid), over = cap ? Math.max(0, Math.round(-v.net) - cap) : 0
    const flags = []
    if (gap) flags.push('现金还差 ' + wan(gap))
    else if (v.liquid === 0) flags.push('首付用尽现金')
    if (over) flags.push('每月超出 ' + money(over))
    return {
      ...v, plan, ref: plan.id + '-' + plan.name,
      rentNet: leasing ? (limit(rent) - limit(income)) * 60 : 0,
      paid, interest: v.mortgage * 60 - paid, gap, over, flags,
      out: money(-v.net), balance: wan(v.liquid),
      tip: flags.join('，') || '首付后余 ' + wan(v.liquid)
    }
  }
  const plans = f.buyRent.map(x => build(x, true))
  const live = build(b, false), lease = plans[idx]
  const threshold = Math.round(live.mortgage - lease.mortgage + limit(income))
  const spread = Math.round((live.net - lease.net) * 60)
  const breakEven = threshold >= 0
    ? '月租约 ' + money(threshold) + ' 时，' + a.name + '与' + b.name + '月支出相同。'
    : '即使免租，' + a.name + '方案的月支出仍较高。'
  const vacant = limit(income) * 5
  const compared = plans.length === 2 ? [...plans, live] : [lease, live]
  const rows = [
    ['购房总价', 'price', wan], ['首付', 'down', wan], ['公积金贷款', 'fund', wan], ['商业贷款', 'bank', wan],
    ['首付后余款', 'liquid', wan], ['每月还贷', 'mortgage', money], ['每月净支出', 'out'],
    ['五年净支出', 'expense', money], ['其中偿还本金', 'paid', money], ['其中利息', 'interest', money], ['其中租金净支出', 'rentNet', money]
  ].map(([name, k, fmt]) => [name, ...compared.map(v => fmt ? fmt(v[k]) : v[k])])
  const note = spread === 0 ? '五年净支出相同' : a.name + '比' + b.name + '五年' + (spread > 0 ? '多' : '少') + '支出 ' + money(Math.abs(spread))
  const test = vacant ? '如果每年空置 1 个月，五年将少收 ' + money(vacant) + '。' : '收租按零计算。'
  const within = [...plans, live].filter(v => !v.gap && !v.over && v.liquid > 0).map(v => v.plan.name)
  const verdict = !keep && !cap
    ? '先设定最低留存现金和每月住房支出上限，再看哪些方案能同时满足。'
    : within.length ? within.join('、') + '符合已填预算条件，首付后仍有余款。' : '各方案均超出已填预算条件或首付后没有余款。'
  return {
    live, lease, verdict, compared: compared.map(x => x.plan.name), plans: [...plans, live],
    keep, cap, threshold, breakEven, spread, rows, note, test,
    cash: wan(f.cash), keepLabel: keep ? wan(keep) : '未设置', capLabel: cap ? money(cap) : '未设置'
  }
}

function explain(r, ranks, weights) {
  const [lead, second] = ranks
  const w = weights.some(Boolean) ? weights : r.weights
  const sum = w.reduce((a, b) => a + b, 0)
  const rows = w.map((v, i) => ({
    name: dimensions[i],
    ratio: v / sum,
    gap: (r.routes[lead.index].scores[i] - r.routes[second.index].scores[i]) * v / sum
  }))
  const sorted = rows.slice().sort((a, b) => b.gap - a.gap)
  const plus = sorted[0], minus = sorted[sorted.length - 1]
  const diff = (lead.score - second.score).toFixed(1)
  const reason = (diff === '0.0' ? '前两条路线评分接近。' : lead.short + '领先' + second.short + ' ' + diff + ' 分。') +
    (plus.gap > 0 ? plus.name.replace(' / ', '与') + '贡献了 ' + plus.gap.toFixed(1) + ' 分优势。' : '') +
    (minus.gap < 0 ? minus.name.replace(' / ', '与') + '落后 ' + Math.abs(minus.gap).toFixed(1) + ' 分。' : '')
  return { rows, reason }
}

// 基于实际五维底分计算“换个权重，结论怎么变”，直接回答什么情况会反转首选。
function sensitivity(r, ranks) {
  if (!Array.isArray(ranks) || ranks.length < 2 || !Array.isArray(r?.routes)) return []
  const currentLead = ranks[0].id
  const focuses = [
    [0, '最看重学区确定性'],
    [1, '最看重现金流与性价比'],
    [2, '最看重居住体验与房龄'],
    [3, '最看重双人通勤效率'],
    [4, '最看重抗跌与增量']
  ]
  return focuses.map(([dimIdx, label]) => {
    const ordered = r.routes
      .map((rt, idx) => ({ id: rt.id, short: rt.short || rt.title, val: rt.scores?.[dimIdx], idx }))
      .filter(x => typeof x.val === 'number' && Number.isFinite(x.val))
      .sort((a, b) => b.val - a.val || a.idx - b.idx)
    if (!ordered.length) return null
    const winner = ordered[0]
    const flipped = winner.id !== currentLead
    return {
      label,
      winnerId: winner.id,
      winnerShort: winner.short,
      flipped,
      orderText: ordered.map(x => x.id + ' ' + x.short).join(' > '),
      note: flipped ? '首选反转为路线 ' + winner.id + '（' + winner.short + '）' : '仍保持路线 ' + winner.id + '（' + winner.short + '）领先'
    }
  }).filter(Boolean)
}

function visits(r, saved = {}) {
  return r.listings.map(h => {
    const row = saved?.[h.id]
    const minute = x => /^\d{1,3}$/.test(String(x)) ? String(x) : ''
    return {
      id: h.id,
      status: outcomes.includes(row?.status) ? row.status : outcomes[0],
      first: minute(row?.first),
      second: minute(row?.second),
      quote: /^\d{1,5}(\.\d{0,2})?$/.test(String(row?.quote)) ? String(row.quote) : '',
      ...guidance(r, h)
    }
  })
}

module.exports = { audit, explain, sensitivity, visits, outcomes, wan, money }
