const dimensions = ['学区确定性', '现金流 / 性价比', '居住体验', '通勤效率', '抗跌与增量']
const labels = ['首选', '次选', '备选']
const pad = n => String(n).padStart(2, '0')

function hasCompleteScores(route) {
  return Boolean(
    route &&
    Array.isArray(route.scores) &&
    route.scores.length === dimensions.length &&
    route.scores.every(s => typeof s === 'number' && Number.isFinite(s))
  )
}

function rank(report, weights) {
  const w = Array.isArray(weights) && weights.length === dimensions.length ? weights : (report?.weights || [20, 20, 20, 20, 20])
  const sum = w.reduce((a, b) => a + (Number(b) || 0), 0)
  const fallbackWeights = Array.isArray(report?.weights) && report.weights.some(Boolean) ? report.weights : [20, 20, 20, 20, 20]
  const active = sum ? w : fallbackWeights
  const scale = active.reduce((a, b) => a + (Number(b) || 0), 0) || 1
  const routes = Array.isArray(report?.routes) ? report.routes : []
  const canRank = routes.length >= 2 && routes.every(hasCompleteScores)
  if (!canRank) {
    return { weightSum: sum, canRank: false, ranks: [] }
  }
  const live = report.finance?.live
  const bank = live ? live.price - live.down - live.fund : 0
  const scored = routes.map((route, i) => ({
    id: route.id,
    title: route.title,
    short: route.short || route.title,
    summary: route.summary || '',
    band: route.band || '',
    alert: live && route.id === live.id && bank > 0
      ? '拟用商贷 ' + Number(bank.toFixed(2)) + ' 万，额度待批'
      : (route.alert || ''),
    index: i,
    score: route.scores.reduce((n, s, j) => n + s * (Number(active[j]) || 0), 0) / scale
  }))
  scored.sort((a, b) => b.score - a.score || a.index - b.index)
  return {
    weightSum: sum,
    canRank: true,
    ranks: scored.map((x, i) => ({
      ...x,
      rank: pad(i + 1),
      label: labels[i] || ('第' + (i + 1) + '名'),
      scoreText: x.score.toFixed(1)
    }))
  }
}

function yuan(value) {
  return (value < 0 ? '−' : '') + Math.round(Math.abs(value)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

function payment(wan, annualRate, years) {
  const p = wan * 10000
  const r = annualRate / 1200
  const n = years * 12
  return r ? p * r / (1 - Math.pow(1 + r, -n)) : p / n
}

function scenario(f, option, rent, income) {
  const { price, down, fund } = option
  const bank = price - down - fund
  const fundPayment = payment(fund, f.fundRate, f.years)
  const bankPayment = payment(bank, f.bankRate, f.years)
  const mortgage = fundPayment + bankPayment
  const net = income - rent - mortgage
  return {
    price, down, fund, bank, fundPayment, bankPayment,
    loan: fund + bank, mortgage, net,
    liquid: f.cash - down,
    expense: -net * 60
  }
}

function calculate(f, which, rent, income) {
  const a = scenario(f, f.buyRent[which], rent, income)
  const b = scenario(f, f.live, 0, 0)
  const delta = Math.round(b.expense - a.expense)
  const lines = [
    ['购房总价', 'price', '万'],
    ['首付占用', 'down', '万'],
    ['贷款总额', 'loan', '万'],
    ['其中商贷', 'bank', '万'],
    ['每月还贷', 'mortgage', '元'],
    ['月净现金流', 'net', '元'],
    ['剩余活钱', 'liquid', '万'],
    ['5 年净支出', 'expense', '元']
  ].map(([label, field, unit]) => {
    const fmt = n => (unit === '万' ? String(Number(n.toFixed(2))) : yuan(n)) + ' ' + unit
    const diff = a[field] - b[field]
    return { label, first: fmt(a[field]), second: fmt(b[field]), diff: (diff > 0 ? '+' : '') + fmt(diff) }
  })
  return {
    a, b, delta, lines,
    amount: yuan(Math.abs(delta)),
    direction: delta === 0 ? '两种方式月支出相同' : '租购组合 5 年' + (delta > 0 ? '少' : '多') + '支出',
    difference: Math.abs(a.liquid - b.liquid),
    reserveLabel: a.liquid >= b.liquid ? '租购组合' : '一步自住'
  }
}

module.exports = { dimensions, hasCompleteScores, rank, calculate, payment, scenario, yuan }
