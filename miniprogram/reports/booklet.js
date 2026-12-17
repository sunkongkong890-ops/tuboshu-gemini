// 每页保留页眉、页脚和水印。按文本宽度测量、整组或逐行换页，避免溢出或拆分关键核验项。
const { documents } = require('./verification')
const { wan, money } = require('./briefing')

const W = 1200, H = 1698, brand = '土拨鼠 · 置业咨询'
const navy = '#1B365D', ink = '#1F2429', gray = '#606B78', rust = '#C2410C', white = '#FFFFFF'
const paper = '#FAF8F5', line = '#E2DFDA', blue = '#EAF0F6', pale = '#FFF0E7', gold = '#D3B686'
const L = 72, R = 1128, B = 1056, end = 1558
const two = i => String(i).padStart(2, '0')

function book(ctx, date) {
  const pages = []
  let page, meta, y

  function rect(x, t, w, h, color) {
    page.ops.push(() => { ctx.fillStyle = color; ctx.fillRect(x, t, w, h) })
  }
  function font(size, bold) { return (bold ? 'bold ' : '') + size + 'px sans-serif' }
  function measure(s, size, bold) {
    ctx.font = font(size, bold)
    return ctx.measureText(String(s)).width
  }
  function text(s, x, t, size, color = ink, bold = false, width = 1056, align = 'left') {
    const v = String(s)
    const f = font(Math.min(size, size * width / Math.max(1, measure(v, size, bold))), bold)
    page.ops.push(() => {
      ctx.font = f
      ctx.fillStyle = color
      ctx.textAlign = align
      ctx.fillText(v, x, t)
    })
  }
  function right(s, x, t, size, c, b, w) { text(s, x, t, size, c, b, w, 'right') }
  function lines(s, size, width, bold = false) {
    const result = []
    for (const part of String(s || '').split('\n')) {
      if (!part) { result.push(''); continue }
      const tokens = part.match(/[A-Za-z0-9]+(?:[.,–-][0-9]+)*[%万年月日号弄元]?|./gu) || []
      let row = ''
      const limit = width
      for (const c of tokens) {
        if (row && measure(row + c, size, bold) > limit) {
          if (/^[，。：；、）？！]/.test(c) && measure(row + c, size, bold) <= width) { row += c; continue }
          if (/^[，。：；、）？！]/.test(c) && row.length > 1) {
            result.push(row.slice(0, -1)); row = row.slice(-1)
          } else { result.push(row.trim()); row = '' }
        }
        row += c
      }
      if (row) result.push(row.trim())
    }
    return result.length ? result : ['']
  }
  function block(rows, x, t, size, color, width, step, bold = false) {
    rows.forEach((s, i) => text(s, x, t + i * step, size, color, bold, width))
  }
  function begin(tag, title, subtitle, continued = false) {
    meta = [tag, title, subtitle]
    page = { ops: [], links: [], checks: [], inputs: [] }
    pages.push(page)
    rect(0, 0, W, H, paper)
    rect(0, 0, W, 10, navy)
    for (const [i, h] of [26, 43, 34].entries()) rect(L + i * 15, 93 - h, 8, h, navy)
    text(brand, L + 62, 57, 32, navy, true)
    right(tag + '     /     ' + date, R, 59, 27, gray)
    rect(L, 127, B, 2, line)
    text(title + (continued ? '  ·  续' : ''), L, 163, 54, ink, true, B)
    text(subtitle, L, 246, 29, gray, false, B)
    y = 320
  }
  function fit(h) {
    if (y + h > end) begin(...meta, true)
    if (y + h > end) begin(...meta, true)
  }
  function flowLines(s, x, size, color, width, step, bold = false) {
    const rows = lines(s, size, width, bold)
    for (const row of rows) {
      if (y + step > end) begin(...meta, true)
      text(row, x, y, size, color, bold, width)
      y += step
    }
  }
  function rule(t) { rect(L, t, B, 2, line) }
  function heading(s, hint = '') {
    fit(96)
    rect(L, y + 5, 7, 33, navy)
    text(s, L + 25, y, 36, navy, true, 550)
    right(hint, R, y + 5, 25, gray, false, 474)
    y += 68
  }
  function table(rows, cols, height, accent = []) {
    if (!rows.length) return
    const totalH = height * rows.length
    if (totalH <= end - 320) {
      fit(totalH)
      rows.forEach((row, i) => {
        const hi = accent.includes(i), bg = !i ? navy : hi ? blue : i % 2 ? white : '#F3F1EC'
        rect(L, y, B, height, bg)
        row.forEach((label, j) => {
          const w = cols[j] - (cols[j - 1] || L) - 36
          const sz = i ? 30 : 27, c = i ? (hi ? navy : ink) : white
          const t = y + (height - sz) / 2 - 1
          if (!j) text(label, L + 22, t, sz, c, hi, w)
          else right(label, cols[j] - 20, t, sz, c, hi || !i, w)
        })
        y += height
      })
      return
    }
    // 超长表格按页重复表头分页，杜绝单块溢出
    const headerRow = rows[0]
    const drawRow = (row, i, isHead) => {
      const hi = !isHead && accent.includes(i)
      const bg = isHead ? navy : hi ? blue : i % 2 ? white : '#F3F1EC'
      rect(L, y, B, height, bg)
      row.forEach((label, j) => {
        const w = cols[j] - (cols[j - 1] || L) - 36
        const sz = isHead ? 27 : 30, c = isHead ? white : (hi ? navy : ink)
        const t = y + (height - sz) / 2 - 1
        if (!j) text(label, L + 22, t, sz, c, hi, w)
        else right(label, cols[j] - 20, t, sz, c, hi || isHead, w)
      })
      y += height
    }
    fit(height * 2)
    drawRow(headerRow, 0, true)
    for (let i = 1; i < rows.length; i++) {
      if (y + height > end) {
        begin(...meta, true)
        drawRow(headerRow, 0, true)
      }
      drawRow(rows[i], i, false)
    }
  }
  function finish() {
    return pages.map((p, i) => ({
      ...p,
      draw() {
        ctx.textBaseline = 'top'
        p.ops.forEach(fn => fn())
        for (const top of [510, 1220]) {
          ctx.save()
          ctx.textAlign = 'center'
          ctx.font = font(58, true)
          ctx.globalAlpha = 0.064
          ctx.fillStyle = navy
          ctx.translate(620, top)
          ctx.rotate(-0.39)
          ctx.fillText(brand, 0, 0)
          ctx.restore()
        }
        ctx.fillStyle = line
        ctx.fillRect(L, 1586, B, 2)
        ctx.fillStyle = gray
        ctx.font = font(25, false)
        ctx.textAlign = 'left'
        ctx.fillText('家庭置业决策报告    /    家庭讨论用', L, 1620)
        ctx.textAlign = 'right'
        ctx.fillText(two(i + 1) + '   /   ' + two(pages.length), R, 1620)
      }
    }))
  }
  return {
    rect, text, right, lines, block, flowLines, begin, fit, rule, heading, table, finish,
    get y() { return y }, set y(v) { y = v }, get page() { return page }
  }
}

function overview(b, d) {
  const { ranks, audit, explain } = d
  const { rect, text, right, lines, block, heading, rule } = b
  const first = ranks[0]
  b.begin('01    家庭决策', '家庭置业决策报告', '按家庭偏好选择核验顺序，签约前另核门牌、贷款和实际通勤。')
  const plan = audit?.plans?.find(v => v.plan.id === first.id)
  rect(L, 314, B, 294, navy)
  rect(L, 314, 9, 294, gold)
  const leadLabel = plan?.flags?.length ? '先复核预算' : '优先核验'
  text(leadLabel + '    /    路线 ' + first.id, 116, 352, 29, '#E1C597', true)
  text(first.title, 114, 411, 49, white, true, 780)
  const hero = plan ? plan.plan.name + '方案   ·   ' + plan.tip + '   ·   月净支出 ' + plan.out : first.band
  text(hero, 116, 523, 30, '#ECF2FB', false, 947)
  for (const [x, w, h] of [[907, 57, 72], [968, 57, 139], [1029, 48, 100]]) {
    rect(x, 490 - h, 3, h, '#7792B4'); rect(x + w, 490 - h, 3, h, '#7792B4')
    for (let t = 490 - h; t <= 490; t += 16) rect(x, t, w, 2, '#7792B4')
  }
  b.y = 669
  heading('候选路线怎么选', '分数按当前权重计算，满分 100')
  ranks.forEach((row, i) => {
    const copy = lines(row.summary, 29, 953)
    b.fit(148 + copy.length * 42)
    const y = b.y
    rule(y)
    text('0' + (i + 1), L, y + 29, 31, gray, true)
    text(row.short, 155, y + 23, 36, navy, true, 250)
    text(row.band, 416, y + 28, 29, ink, true, 260)
    rect(725, y + 42, 245, 11, '#E0E3E7')
    rect(725, y + 42, 245 * row.score / 100, 11, i ? '#8298B3' : navy)
    right(row.scoreText + ' 分', R, y + 22, 34, navy, true, 140)
    block(copy, 155, y + 83, 29, ink, 953, 42)
    text(row.alert, 155, y + 93 + copy.length * 42, 26, rust, true, 948)
    b.y += 146 + copy.length * 42
  })
  if (explain) {
    const reasons = lines(explain.reason, 29, B)
    b.fit(146 + 42 * reasons.length)
    rule(b.y)
    b.y += 30
    heading('首选与次选的差距', '各维度底分为顾问假设')
    block(reasons, L, b.y, 29, ink, B, 42)
    b.y += 42 * reasons.length + 17
    explain.rows.forEach(({ ratio }, i) => {
      const x = L + i * 214
      text(['学区', '现金流', '居住', '通勤', '抗跌与增量'][i] + ' ' + Number((ratio * 100).toFixed(1)) + '%', x, b.y, 24, gray, true, 198)
    })
    if (Array.isArray(d.sensitivity) && d.sensitivity.length) {
      b.y += 42
      const flips = d.sensitivity.filter(s => s.flipped).slice(0, 2)
      for (const s of flips) {
        b.flowLines('反转情景 · ' + s.label + '：' + s.note, L, 24, rust, B, 34, true)
      }
    }
  }
}

function finances(b, d) {
  const { r, audit: a } = d
  const { lease, live } = a
  const { rect, text, lines, block } = b
  const f = r.finance
  b.begin('02    预算复核', '五年的钱花在哪里', '月租 ' + money(Number(d.rent || 0)) + '，预计收租 ' + money(Number(d.income || 0)) + '。按满租比较，单独测算空置影响。')
  const delta = lease.liquid - live.liquid
  rect(L, 312, B, 182, blue)
  text(a.note, 104, 343, 40, navy, true, 989)
  text('首付后，' + lease.plan.name + '比' + live.plan.name + (delta >= 0 ? '多' : '少') + '留 ' + wan(Math.abs(delta)) + ' 现金。支出包含还本，不能直接当作成本。', 104, 423, 28, ink, false, 984)
  b.y = 529
  const labels = a.compared.map((name, i) => name + (i === a.compared.length - 1 ? '自住' : '租购'))
  b.table([['项目', ...labels], ...a.rows], labels.length === 3 ? [358, 614, 870, R] : [442, 784, R], 53, [5, 8])
  b.y += 33
  b.heading('签约前先确认', '现金 ' + a.cash + '   /   计划保留 ' + a.keepLabel)
  const tests = [
    [live.plan.name + '首付', live.tip + '。' + (live.bank > 0 ? '另需 ' + wan(live.bank) + ' 商贷，先核额度。' : '先核贷款额度。')],
    ['租金变化', a.breakEven + a.test],
    ['预算核对', '月支出上限 ' + a.capLabel + '。' + (a.cap || a.keep ? a.verdict : '预留税费、装修和应急金后再定首付。')]
  ]
  for (const [label, detail] of tests) {
    const copy = lines(detail, 28, 870)
    b.fit(copy.length * 38 + 14)
    text(label, L, b.y, 28, rust, true, 158)
    block(copy, 250, b.y, 28, ink, 870, 38)
    b.y += copy.length * 38 + 14
  }
  const rates = f.years + ' 年等额本息，公积金年利率 ' + f.fundRate + '%，商业贷款 ' + f.bankRate + '%。试算不含税费、装修及房价变动，贷款条件以审批为准。'
  b.fit(6 + lines(rates, 24, B).length * 33)
  block(lines(rates, 24, B), L, b.y + 6, 24, gray, B, 33)
}

function schools(b, d) {
  const docs = documents(d.r)
  const { rect, text, right, block, lines } = b
  b.begin('03    入学核验', '先核门牌，再安排带看', docs.length ? '参照浦东新区 2026 年招生文件。未来入学按当年政策与实际门牌复核。' : '请以入学当年属地教育部门公布的地段及招生条件为准。')
  d.homes.forEach((h, i) => {
    const v = d.visits[i]
    const fact = lines(v.fact, 30, 987)
    const asks = lines(v.ask, 28, 985, true)
    const height = 113 + fact.length * 42 + asks.length * 38
    b.fit(height)
    const y = b.y
    rect(L, y, B, height, white)
    rect(L, y, 5, height, i ? line : navy)
    text(h.route + '   /   ' + h.name, L + 33, y + 24, 36, navy, true, 765)
    right(v.verification, R - 28, y + 31, 26, rust, true, 221)
    block(fact, L + 33, y + 83, 30, ink, 987, 42)
    block(asks, L + 33, y + 94 + fact.length * 42, 28, navy, 985, 38, true)
    b.y += height + 20
  })
  if (docs.length) {
    b.fit(202)
    text('核对原文', L, b.y + 4, 32, navy, true)
    right('浦东新区教育局    /    点击下方条目查看原文', R, b.y + 8, 25, gray)
    b.y += 63
    docs.forEach((doc, i) => {
      const x = L + i * 267, t = b.y
      rect(x, t, 253, 65, blue)
      text(doc.label + '  ↗', x + 126, t + 17, 28, navy, true, 217, 'center')
      b.page.links.push({ x, t, w: 253, h: 65, url: doc.url })
    })
    b.y += 91
    block(lines('五年名单按学校及居住户核对。入户满三年仅为规划假设，租购分开还需问清实际居住要求。', 26, B), L, b.y, 26, gray, B, 35)
  }
}

function fieldwork(b, d) {
  const { text, lines, block, rect } = b
  const visits = d.includeVisits
  b.begin('04    实地看房', '带看记录单', '挂牌和成交参考分列。静态表单支持填写与勾选，不自动重算。')
  const header = ['候选小区', '挂牌 / 万', '实报 / 万', '甲 / 乙', '复看意向']
  const rows = d.homes.map((h, i) => [h.name, (h.verifiedOn ? '' : '例 ') + h.price, '', '', visits ? d.visits[i].status : '________'])
  b.table([header, ...rows], [405, 573, 753, 941, R], 74)
  d.homes.forEach((_, i) => {
    const t = b.y - 74 * (rows.length - i) + 10
    const v = d.visits[i]
    const cell = (key, x, w, value, len) => {
      if (visits && value) text(value, x + w / 2, t + 12, 29, navy, true, w, 'center')
      else {
        rect(x, t + 48, w, 2, '#99A6B6')
        b.page.inputs.push({ key: key + (i + 1), x, t, w, h: 48, len })
      }
    }
    cell('quoteWan', 601, 125, Number(v.quote) > 0 ? v.quote : '', 8)
    cell('minutesA', 768, 61, v.first, 3)
    text('/', 842, t + 12, 27, gray)
    cell('minutesB', 865, 61, v.second, 3)
  })
  b.y += 25
  const stats = d.homes.map((h, i) => ({ h, i })).filter(item => item.h.count)
  const note = (d.homes.some(h => !h.verifiedOn) ? '“例”为示例价，须先确认在售。' : '') +
    (visits ? '实报和意向来自本机记录，未用于贷款测算。' : '支持表单的阅读器可填写实报与通勤，静态表单不自动重算。')
  text(note, L, b.y, 26, gray, false, B)
  b.y += 62
  b.heading('近三月成交依据', d.periodStart + '  至  ' + d.r.date)
  const refs = stats.map(({ h }) => h.name + '   ' + h.priceText + '   ' + h.sample)
  if (stats.length) {
    const missing = d.homes.filter(h => !h.count)
    if (missing.length) refs.push(missing.map(h => h.name).join('、') + '暂无可用参考价。')
    refs.push('同小区套均总价，未校正面积、楼层和户型。')
  } else {
    refs.push(d.homes.some(h => ['查询中', '暂未取得'].includes(h.priceText))
      ? '部分成交资料尚未取得。请刷新参考价，或请选房师补充可比房源的成交日期、面积和总价。'
      : '本期没有可核验样本。请选房师提供同小区、相似户型的成交日期、面积、楼层和总价，再比较报价。')
  }
  for (const ref of refs) {
    b.flowLines(ref, L, 28, ink, B, 39)
    b.y += 10
  }
  b.y += 25
  const checks = d.r.checks.map(([, label]) => lines(label, 29, 995))
  b.fit(Math.min(1180, checks.reduce((n, l) => n + l.length * 40 + 21, 84)))
  b.heading('到场逐项核实', '勾选后再决定是否复看')
  checks.forEach((rows, i) => {
    b.fit(rows.length * 40 + 21)
    b.page.checks.push({ x: L + 1, t: b.y, w: 34, h: 34, key: 'visit' + i })
    rect(L + 1, b.y, 34, 34, navy)
    rect(L + 4, b.y + 3, 28, 28, white)
    block(rows, L + 58, b.y, 29, ink, 995, 40)
    b.y += rows.length * 40 + 21
  })
  if (b.y + 73 < end) {
    text('下次复看', L, b.y + 22, 26, gray, true)
    rect(224, b.y + 51, 904, 2, line)
  }
}

function localExecutive(b, data) {
  const { r, mode, ranks, explain, decision, financeView, audit, schoolView, homes = [] } = data
  const { rect, text, right, lines, block } = b

  // ── 第 1 页：首页决策摘要（隐藏客户隐私文件名/内部备注/编辑进度） ──
  b.begin('01    家庭决策', '家庭置业决策报告', '依据核对资料整理 · 贷款额度、门牌学区与成交价均以实核为准')

  if (decision) {
    const recLines = lines(decision.recommendation, 36, 970, true).slice(0, 3)
    const basisLines = lines('依据：' + decision.basis, 25, 970).slice(0, 3)
    const riskLines = lines('风险：' + decision.risk, 25, 970, true).slice(0, 2)
    const nextLines = lines('下一步：' + decision.nextStep, 25, 970).slice(0, 2)
    const cardH = 88 + recLines.length * 48 + basisLines.length * 34 + riskLines.length * 34 + nextLines.length * 34 + 34
    b.fit(cardH)
    const topY = b.y
    rect(L, topY, B, cardH, navy)
    rect(L, topY, 9, cardH, gold)
    text(decision.badge, L + 34, topY + 26, 26, '#E1C597', true, 960)
    let cy = topY + 72
    block(recLines, L + 34, cy, 36, white, 970, 48, true)
    cy += recLines.length * 48 + 10
    block(basisLines, L + 34, cy, 25, '#DFE7F1', 970, 34)
    cy += basisLines.length * 34 + 8
    block(riskLines, L + 34, cy, 25, '#FFD6BC', 970, 34, true)
    cy += riskLines.length * 34 + 8
    block(nextLines, L + 34, cy, 25, '#ECF2FB', 970, 34)
    b.y = topY + cardH + 34
  }

  // 家庭约束摘要表
  if (Array.isArray(r.family) && r.family.length) {
    b.heading('家庭核心约束', '已拆解口径，缺失项标待核')
    const famRows = r.family.map(f => [f.label, f.value + (f.detail ? '（' + f.detail + '）' : '')])
    b.table([['约束项', '核对内容'], ...famRows], [290, R], 56)
    b.y += 28
  }

  // 路线对比 / 单方案可行性
  if (mode === 'multi-ranked' && ranks.length) {
    b.heading('多路线评分排序', '按当前家庭偏好权重计算，满分 100')
    ranks.forEach((row, i) => {
      const route = r.routes[row.index] || {}
      const copy = lines(route.summary || row.summary || '', 27, 945)
      const rev = lines('反转条件：' + (route.reversal || '待核'), 25, 945)
      const h = 112 + copy.length * 38 + rev.length * 34
      b.fit(h)
      const y = b.y
      b.rule(y)
      text('0' + (i + 1), L, y + 26, 30, gray, true)
      text('路线 ' + row.id + ' · ' + row.short, 148, y + 22, 33, navy, true, 360)
      text(row.band || '', 520, y + 26, 26, ink, true, 200)
      rect(735, y + 38, 225, 11, '#E0E3E7')
      rect(735, y + 38, 225 * row.score / 100, 11, i ? '#8298B3' : navy)
      right(row.scoreText + ' 分', R, y + 20, 32, navy, true, 140)
      block(copy, 148, y + 74, 27, ink, 945, 38)
      block(rev, 148, y + 80 + copy.length * 38, 25, rust, 945, 34, true)
      b.y += h + 12
    })
    if (explain) {
      b.heading('首选与次选差距', '顾问底分为咨询假设')
      b.flowLines(explain.reason, L, 27, ink, B, 38)
      if (Array.isArray(data.sensitivity) && data.sensitivity.length) {
        b.y += 8
        for (const s of data.sensitivity.slice(0, 3)) {
          b.flowLines('· ' + s.label + '：' + s.orderText + '（' + s.note + '）', L, 24, s.flipped ? rust : gray, B, 34, s.flipped)
        }
      }
      b.y += 18
    }
  } else if (mode === 'multi-unscored' && r.routes.length) {
    b.heading('多路线策略对照', '尚未录入完整评分，暂不强行排名')
    r.routes.forEach((rt, idx) => {
      b.fit(160)
      const y = b.y
      b.rule(y)
      text('路线 ' + rt.id + '  ·  ' + rt.title, L, y + 20, 32, navy, true, 760)
      right(rt.band || '总价待核', R, y + 24, 26, rust, true, 260)
      b.y = y + 70
      b.flowLines('优势：' + (rt.pro || '待补充'), L, 26, ink, B, 36)
      b.flowLines('权衡：' + (rt.con || '待补充'), L, 26, gray, B, 36)
      b.flowLines('反转条件：' + (rt.reversal || '待补充'), L, 26, rust, B, 36, true)
      b.y += idx === r.routes.length - 1 ? 14 : 20
    })
  } else {
    b.heading('单方向可行性与缺口', '单个板块/方向不做无意义排名')
    b.flowLines('当前意向板块：' + (schoolView?.areas || '待补充'), L, 28, navy, B, 40, true)
    b.flowLines('资金可行性：' + (financeView?.gapNote || '待补充现金与预算上限'), L, 27, ink, B, 38)
    b.y += 16
  }

  // 若有长顾问结论，安全分页流式排版，绝不溢出
  if (r.values?.summary) {
    b.heading('顾问综合建议', '依据已核对资料整理')
    b.flowLines(r.values.summary, L, 27, ink, B, 39)
    b.y += 18
  }

  // ── 第 2 页：资金与现金流 ──
  if (financeView?.canCalculateMonthly && audit && r.finance) {
    finances(b, data)
  } else if (financeView) {
    b.begin('02    资金核验', '预算、现金与缺口拆解', '预算上限减现金不代表贷款获批；缺利率期限时不编造月供。')
    const fRows = [
      ['可用现金', financeView.cashText],
      ['总价上限', financeView.budgetCapText],
      ['资金差额', financeView.gapText],
      ['贷款情况', financeView.loanText],
      ['月供上限', financeView.monthlyCapText],
      ['利率与期限', financeView.ratesText]
    ]
    b.table([['资金项目', '当前核对口径'], ...fRows], [320, R], 56, [3, 6])
    b.y += 28
    b.flowLines(financeView.gapNote, L, 27, navy, B, 38, true)
    b.y += 18
    if (financeView.conflicts?.length) {
      b.heading('口径冲突提醒', '须先与家人确认一致')
      for (const c of financeView.conflicts) {
        b.flowLines('· ' + c.note, L, 27, rust, B, 38, true)
      }
      b.y += 16
    }
    if (financeView.missingTasks?.length) {
      b.heading('资金待核任务', '补齐后可自动测算月供与五年现金流')
      for (const t of financeView.missingTasks) {
        b.flowLines('· ' + t, L, 27, ink, B, 38)
      }
    }
  }

  if (data.caliber) {
    b.y += 12
    b.flowLines('数据口径与免责：' + data.caliber, L, 23, gray, B, 32)
  }
  // ── 第 3 页：学区、房源与带看核验清单 ──
  b.begin('03    学区与带看', '学区核验与实地记录', '挂牌与成交分列。静态表单支持填写与勾选，不自动重算。')
  if (schoolView) {
    b.heading('学区与板块核验', schoolView.year + '  ·  ' + schoolView.status)
    b.flowLines('意向板块：' + schoolView.areas, L, 27, navy, B, 38, true)
    b.flowLines('学区口径：' + schoolView.detail, L, 27, ink, B, 38)
    for (const task of schoolView.tasks || []) {
      b.flowLines('· ' + task, L, 25, gray, B, 35)
    }
    b.y += 22
  }

  if (homes.length) {
    b.heading('候选小区挂牌与成交对照', '实报与通勤可手填，静态表单不自动重算')
    const hRows = homes.map(h => [h.name, h.listingPriceText || '挂牌待核', h.priceText || '暂无成交', ''])
    b.table([['候选小区', '挂牌价', '近3月成交参考', '实报 / 备注'], ...hRows], [390, 580, 840, R], 62)
    homes.forEach((_, i) => {
      const t = b.y - 62 * (homes.length - i) + 8
      if (t >= 320 && t + 44 <= end) {
        rect(852, t + 42, R - 864, 2, '#99A6B6')
        b.page.inputs.push({ key: 'localHome' + (i + 1), x: 852, t, w: R - 864, h: 42, len: 10 })
      }
    })
    b.y += 24
  } else {
    b.heading('房源与成交待核任务', '当前尚未提供候选房源')
    b.flowLines('· 按预算与产品门槛筛选 3–5 套在售房源，分别记录挂牌价与近 3 月同户型真实成交价。', L, 26, ink, B, 38)
    b.flowLines('· 索取隐去业主隐私的产证门牌，先核对学区与五年一户，再安排实地带看。', L, 26, ink, B, 38)
    b.y += 20
  }

  const checkItems = data.checks || r.checks.map(([key, label]) => ({ key, label, done: false }))
  b.heading('看房核验清单', '静态表单勾选，不自动重算')
  checkItems.forEach((c, i) => {
    const rows = lines(c.label, 27, 995)
    b.fit(rows.length * 38 + 20)
    b.page.checks.push({ x: L + 1, t: b.y, w: 32, h: 32, key: 'local' + i })
    rect(L + 1, b.y, 32, 32, navy)
    rect(L + 4, b.y + 3, 26, 26, white)
    block(rows, L + 54, b.y, 27, ink, 995, 38)
    b.y += rows.length * 38 + 20
  })

}

function layout(ctx, data) {
  const b = book(ctx, data.r.date)
  if (data.local) {
    localExecutive(b, data)
    return b.finish()
  }
  for (const section of [overview, finances, schools, fieldwork]) section(b, data)
  return b.finish()
}

module.exports = { layout, W, H }
