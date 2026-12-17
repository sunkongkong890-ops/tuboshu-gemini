const brief = require('../briefing')
const { documents } = require('../verification')
const share = require('../sharing')
const reports = require('../data/index')
const model = require('../engine')
const nav = require('../../utils/nav')
const prices = require('../../shared/report-reference')
const sandboxLink = require('../sandbox-link')

const toast = title => wx.showToast({ title, icon: 'none' })
const detailPath = id => '/reports/detail/index?reportId=' + encodeURIComponent(id)
const score = n => Math.min(100, Math.max(0, Math.round(Number(n) || 0)))
const amount = n => Math.min(99999, Math.max(0, Math.round(Number(n) || 0)))
const read = key => { try { return wx.getStorageSync(key) } catch (_) { return null } }

function builtinDecision(r, ranks, explainData) {
  const top = ranks[0]
  const topRoute = top ? r.routes[top.index] : null
  return {
    badge: top ? ('首选方向 · 路线 ' + top.id) : '家庭决策摘要',
    recommendation: top ? ('优先核验路线 ' + top.id + '「' + top.title + '」（' + top.scoreText + ' 分）') : r.question,
    basis: explainData ? explainData.reason : (topRoute?.pro || ''),
    risk: top?.alert || topRoute?.con || '签约前须复核产证门牌、贷款额度与实际通勤。',
    nextStep: r.checks?.[0]?.[1] || '先完成门牌与资金核验，再安排实地带看。'
  }
}

Page({
  ...require('../local-detail'),
  data: {
    outcomes: brief.outcomes,
    visitId: '',
    includeVisits: false,
    reserve: '',
    monthlyCap: '',
    nativeShare: share.nativeShare,
    ready: false,
    missing: false,
    local: false,
    editing: false,
    mode: 'multi-ranked',
    canRank: false,
    showScores: false,
    showJudgments: false,
    dimensions: model.dimensions,
    active: 0,
    option: 0,
    checks: [],
    checked: 0,
    booking: null
  },
  onLoad(query = {}) {
    if (query.localId !== undefined) return this.loadLocal(query.localId)
    const id = query.reportId === undefined ? reports[0]?.reportId : query.reportId
    const r = reports.find(item => item.reportId === id)
    if (!r) {
      this.setData({ missing: true })
      wx.hideShareMenu()
      return
    }
    if (!share.nativeShare) wx.hideShareMenu()
    this.exportOnReady = query.export === '1'
    this.report = r
    this.key = 'decision-checks-v1-' + id
    const saved = read(this.key)
    const checks = r.checks.map(([key, label]) => ({ key, label, done: Array.isArray(saved) && saved.includes(key) }))
    const weights = r.weights.slice()
    const { rent, income } = r.finance
    this.visitsKey = 'decision-visits-v1-' + id + '-' + r.date
    const visits = brief.visits(r, read(this.visitsKey))
    const ranked = model.rank(r, weights)
    const explainData = ranked.canRank ? brief.explain(r, ranked.ranks, weights) : null
    const sensitivityList = ranked.canRank ? brief.sensitivity(r, ranked.ranks) : []
    const auditData = brief.audit(r, 0, rent, income)
    this.path = detailPath(id)
    const docs = documents(r)
    this.setData({
      ready: true,
      local: false,
      editing: false,
      mode: ranked.canRank ? 'multi-ranked' : (r.routes.length >= 2 ? 'multi-unscored' : 'single'),
      r,
      weights,
      checks,
      checked: checks.filter(x => x.done).length,
      ...ranked,
      explain: explainData,
      sensitivity: sensitivityList,
      caliber: "挂牌价与近 3 月成交参考分列，学区以入学当年属地教育部门公示及产证门牌为准。本报告不构成价格承诺、投资建议或入学依据。",
      decision: builtinDecision(r, ranked.ranks, explainData),
      financeView: {
        canCalculateMonthly: true,
        cashText: r.finance.cash + ' 万',
        budgetCapText: r.finance.live.price + ' 万',
        gapText: '',
        gapNote: '',
        loanText: '按审批为准',
        monthlyCapText: '未设置',
        ratesText: r.finance.years + ' 年等额本息 · 公积金 ' + r.finance.fundRate + '% · 商贷 ' + r.finance.bankRate + '%',
        missingTasks: [],
        conflicts: []
      },
      schoolView: {
        year: (r.date || '').slice(0, 4) + ' 年公示参考',
        status: docs.length ? '可核对官方公示，须按产证门牌复核' : '须按入学当年属地公示核验',
        detail: '',
        areas: r.district || '',
        tasks: []
      },
      rent,
      income,
      visits,
      docs,
      audit: auditData,
      budget: model.calculate(r.finance, 0, rent, income),
      periodStart: prices.startOfWindow(r.date),
      path: this.path,
      homes: sandboxLink.attachListings(r.listings.map(h => ({ ...h, listingPriceText: h.price + ' 万', priceText: '查询中', sample: '' })), { reportId: r.reportId })
    })
    this.loadReferences()
  },
  onReady() {
    if (this.report && this.exportOnReady) this.shareImage()
  },
  onUnload() { this.disposed = true },
  async shareImage() {
    if (!this.report || this.data.exporting || this.data.booking) return
    const s = share.snapshot(this.data)
    this.setData({ exporting: true, poster: '', exportText: share.plain(s), imageError: false, copyError: false, saveError: false })
    if (!this.posterTask || this.posterKey !== this.data.exportText) {
      this.posterKey = this.data.exportText
      this.posterTask = share.image(this, s)
    }
    const task = this.posterTask
    try {
      const poster = await task
      if (!this.disposed && this.data.exporting && this.posterTask === task) this.setData({ poster })
    } catch (_) {
      if (this.posterTask === task) {
        this.posterTask = null
        if (!this.disposed) this.setData({ imageError: true })
      }
    }
  },
  async exportPdf() {
    if (this.data.pdfBusy || !this.report) return
    this.setData({ pdfBusy: true })
    try {
      const filePath = await require('../pdf').create(this, { ...this.data })
      if (this.disposed) return
      wx.openDocument({
        filePath, fileType: 'pdf', showMenu: true,
        fail: () => toast('无法打开 PDF，请重试或保存分享图')
      })
    } catch (_) {
      if (!this.disposed) toast('PDF 生成失败，请检查可用空间后重试')
    } finally {
      if (!this.disposed) this.setData({ pdfBusy: false })
    }
  },
  closeExport() { this.setData({ exporting: false, includeVisits: false }) },
  previewPoster() {
    wx.previewImage({ urls: [this.data.poster], fail: () => toast('请保存图片或复制摘要') })
  },
  copySummary() {
    wx.setClipboardData({
      data: this.data.exportText,
      success: () => toast('已复制，可粘贴到微信对话'),
      fail: () => this.setData({ copyError: true })
    })
  },
  savePoster() {
    if (!this.data.poster || this.data.saving) return
    this.setData({ saving: true, saveError: false })
    wx.saveImageToPhotosAlbum({
      filePath: this.data.poster,
      success: () => toast('已保存，请在微信对话中从相册发送'),
      fail: () => { if (!this.disposed) this.setData({ saveError: true }) },
      complete: () => { if (!this.disposed) this.setData({ saving: false }) }
    })
  },
  toWeights() { wx.pageScrollTo({ selector: '#weights', duration: 220 }) },
  toggleScores() { this.setData({ showScores: !this.data.showScores }) },
  toggleJudgments() { this.setData({ showJudgments: !this.data.showJudgments }) },
  copyPolicy(e) {
    const doc = this.data.docs[e.currentTarget.dataset.i]
    if (doc) wx.setClipboardData({ data: doc.url, success: () => toast('已复制，可在浏览器查看原文') })
  },
  goList() { nav.go('/reports/list/index') },
  weight(e) {
    const i = Number(e.currentTarget.dataset.i)
    const weights = this.data.weights.slice()
    if (!Number.isInteger(i) || i < 0 || i >= weights.length) return
    const value = score(e.detail.value)
    if (weights[i] === value) return
    weights[i] = value
    if (this.data.local) {
      if (!weights.some(Boolean)) return
      this.persistLocal({ ...this.report, weights })
      return
    }
    this.rerank(weights)
  },
  rerank(weights) {
    const ranked = model.rank(this.report, weights)
    const explainData = ranked.canRank ? brief.explain(this.report, ranked.ranks, weights) : null
    this.setData({
      weights,
      ...ranked,
      explain: explainData,
      sensitivity: ranked.canRank ? brief.sensitivity(this.report, ranked.ranks) : [],
      decision: builtinDecision(this.report, ranked.ranks, explainData)
    })
  },
  reset() {
    const weights = this.data.local ? [20, 20, 20, 20, 20] : this.report.weights.slice()
    if (this.data.local) {
      this.persistLocal({ ...this.report, weights })
      return
    }
    this.rerank(weights)
  },
  chooseRoute(e) {
    const active = Number(e.currentTarget.dataset.i)
    if (!this.report.routes[active]) return
    this.setData({ active })
    if (e.currentTarget.dataset.jump) wx.pageScrollTo({ selector: '#routes', duration: 250 })
  },
  adjust(e) {
    const { key, step } = e.currentTarget.dataset
    if (!['rent', 'income', 'reserve', 'monthlyCap'].includes(key)) return
    const value = step != null ? Number(this.data[key]) + Number(step) : e.detail.value
    this.reprice({ [key]: value === '' && (e.type === 'input' || key === 'reserve' || key === 'monthlyCap') ? '' : amount(value) })
  },
  setPlan(e) { this.reprice({ option: Number(e.currentTarget.dataset.i) }) },
  reprice(patch) {
    const { option, rent, income, reserve, monthlyCap } = { ...this.data, ...patch }
    const f = this.report.finance
    if (!f || !f.buyRent[option]) return
    this.setData({
      ...patch,
      audit: brief.audit(this.report, option, rent, income, reserve, monthlyCap),
      budget: model.calculate(f, option, amount(rent), amount(income))
    })
  },
  showVisit(e) {
    const id = e.currentTarget.dataset.id
    this.setData({ visitId: this.data.visitId === id ? '' : id })
  },
  updateVisit(e) {
    const { i, key, status } = e.currentTarget.dataset
    const row = this.data.visits[i]
    if (!row || !['status', 'quote', 'first', 'second'].includes(key)) return
    const value = key === 'status' ? status : String(e.detail.value)
    const valid = key === 'status' ? brief.outcomes.includes(value) : key === 'quote' ? /^(?:\d{1,5}(?:\.\d{0,2})?)?$/.test(value) : /^\d{0,3}$/.test(value)
    if (!valid) return row[key]
    const visits = this.data.visits.slice()
    visits[i] = { ...row, [key]: value }
    this.setData({ visits })
    const saved = {}
    for (const { id, first, second, quote, status } of visits) saved[id] = { first, second, quote, status }
    try { wx.setStorageSync(this.visitsKey, saved) } catch (_) { toast('记录仅本次有效，请检查可用空间') }
  },
  toggleVisits(e) { this.setData({ includeVisits: e.detail.value }) },
  copyRequest(e) {
    const i = e.currentTarget.dataset.i, h = this.data.homes[i]
    if (!h) return
    const ask = this.data.visits?.[i]?.ask || '请核对产证门牌、对口学区与近三个月同户型真实成交凭证。'
    const data = '您好，想先核对' + h.name + '这套房。请确认实际报价、面积和户型，提供隐去业主个人信息的产证门牌，以及同户型近期成交依据。' + ask
    wx.setClipboardData({ data, success: () => toast('已复制核验问题，可发给选房师') })
  },
  openCommunity(e) {
    const options = this.report.matches?.[e.currentTarget.dataset.name] || []
    if (!options.length) return toast('暂未匹配该小区，请核对门牌')
    const open = name => {
      if (!name) return
      const url = '/property/pages/community/index?community=' + encodeURIComponent(name) + '&district=' + encodeURIComponent(this.report.district) + '&reportDate=' + this.report.date
      nav.go(url, { fail: () => toast('小区详情暂时无法打开') })
    }
    if (options.length === 1) return open(options[0])
    wx.showActionSheet({ itemList: options, success: ({ tapIndex }) => open(options[tapIndex]) })
  },
  async loadReferences() {
    if (this.pending || this.data.local) return
    this.pending = true
    const { date, district, listings } = this.report
    const requests = new Map()
    for (const h of listings) {
      if (!requests.has(h.name)) requests.set(h.name, prices.history(district, h.name, date))
    }
    const homes = sandboxLink.attachListings(await Promise.all(listings.map(async h => ({ ...h, listingPriceText: h.price + ' 万', ...await requests.get(h.name) }))), { reportId: this.report?.reportId || '' })
    this.pending = false
    if (!this.disposed) this.setData({ homes })
  },
  toggle(e) {
    const key = e.currentTarget.dataset.key
    const checks = this.data.checks.map(x => x.key === key ? { ...x, done: !x.done } : x)
    const done = checks.filter(x => x.done).map(x => x.key)
    this.setData({ checks, checked: done.length })
    try { wx.setStorageSync(this.key, done) } catch (_) { toast('空间不足，本次勾选仅当前页有效') }
  },
  openBooking(e) {
    const { r, active } = this.data
    const home = r.listings.find(h => h.id === e.currentTarget.dataset.home)
    const route = home ? r.routes.find(t => t.id === home.route) : r.routes[active]
    const quote = this.data.visits?.find(v => v.id === home?.id)?.quote
    const title = home ? home.name + ' · ' + (Number(quote) > 0 ? '记录报价 ' + quote : home.verifiedOn ? home.price : '示例 ' + home.price) + ' 万' : route.title
    const text = '您好，我想预约' + (home ? '看房「' + title + '」，请先核实在售情况和实际报价' : '路线 ' + route.id + '「' + title + '」的带看') + '，请和我确认时间。'
    this.setData({ booking: { title, text, route: route.id, home: home?.id || '', phone: r.advisor?.phone || '' } })
  },
  openSandbox(e) {
    const i = e?.currentTarget?.dataset?.i
    const home = this.data.homes?.[i]
    const link = home?.sandbox
    if (!link || !link.enabled || !link.path) {
      return toast(link?.reason || '该小区暂未接入 3D 沙盘')
    }
    nav.go(link.path)
  },
  closeBooking() { this.setData({ booking: null }) },
  preventScroll() {},
  copyBooking() {
    wx.setClipboardData({ data: this.data.booking.text, success: () => toast('已复制，请发给选房师'), fail: () => toast('请长按文字复制') })
  },
  callAdvisor() {
    const phoneNumber = this.data.booking?.phone
    if (phoneNumber) wx.makePhoneCall({ phoneNumber })
  },
  onShareAppMessage() {
    return { title: '一起看这份家庭置业决策报告', path: this.path || '/pages/calendar/calendar' }
  }
})
