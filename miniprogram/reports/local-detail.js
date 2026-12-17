const lib = require('./imported')
const files = require('./local-files')

const toast = title => wx.showToast({ title, icon: 'none' })

function setReport(page, r, extra = {}) {
  const state = lib.present(r, {
    option: extra.option ?? page.data.option ?? 0,
    rent: extra.rent ?? page.data.rent,
    income: extra.income ?? page.data.income,
    reserve: extra.reserve ?? page.data.reserve,
    monthlyCap: extra.monthlyCap ?? page.data.monthlyCap
  })
  page.report = state.r
  page.setData({
    ...state,
    ready: true,
    local: true,
    editing: false,
    paste: '',
    sourceOpen: false,
    active: Math.min(page.data.active || 0, Math.max(0, state.r.routes.length - 1)),
    ...extra
  })
}

module.exports = {
  loadLocal(id) {
    wx.hideShareMenu()
    const raw = /^\d{13}-[a-z0-9]{1,12}$/.test(id) ? lib.read(id) : null
    if (!raw || raw.reportId !== 'LOCAL-' + id) return this.setData({ missing: true })
    const r = lib.normalize(raw)
    this.localId = id
    this.key = 'decision-checks-v1-' + r.reportId
    let saved = []
    try { saved = wx.getStorageSync(this.key) || [] } catch (_) {}
    this.setData({
      checks: r.checks.map(([key, label]) => ({ key, label, done: Array.isArray(saved) && saved.includes(key) })),
      checked: r.checks.filter(([k]) => Array.isArray(saved) && saved.includes(k)).length,
      docs: []
    })
    setReport(this, r)
    if (!this.data.identified) this.editLocal()
  },
  original() {
    try { files.open(this.localId) } catch (_) { toast('本机原件已失效') }
  },
  editLocal() {
    this.setData({
      editing: true,
      localFields: lib.present(this.report).localFields,
      paste: ''
    })
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  cancelEdit() {
    this.setData({ editing: false, paste: '' })
  },
  showSource() {
    this.setData({ sourceOpen: !this.data.sourceOpen })
  },
  updateField(e) {
    const i = e.currentTarget.dataset.i
    this.setData({ ['localFields[' + i + '].value']: e.detail.value })
  },
  pasteInput(e) {
    this.setData({ paste: e.detail.value })
  },
  applyPaste() {
    const v = lib.parse(this.data.paste, '')
    let count = 0
    const localFields = this.data.localFields.map(x => {
      if (!v[x.key] || x.value) return x
      count++
      return { ...x, value: v[x.key] }
    })
    this.setData({ localFields })
    toast(count ? '已补充 ' + count + ' 项，请核对' : '未识别到可补充的字段')
  },
  saveLocal() {
    const v = { _edited: true, parsed: this.report?.values?.parsed }
    for (const field of this.data.localFields) v[field.key] = String(field.value || '').trim()
    if (!v.title) return toast('请填写报告标题')
    if (!this.data.localFields.slice(1).some(f => String(f.value || '').trim())) {
      return toast('请至少补充一项家庭资料')
    }
    const r = this.report
    const rebuilt = lib.build(this.localId, v, r.source, r.date, r)
    if (this.persistLocal(rebuilt)) {
      let saved = []
      try { saved = wx.getStorageSync(this.key) || [] } catch (_) {}
      this.setData({
        checks: rebuilt.checks.map(([key, label]) => ({ key, label, done: Array.isArray(saved) && saved.includes(key) })),
        checked: rebuilt.checks.filter(([k]) => Array.isArray(saved) && saved.includes(k)).length
      })
      wx.pageScrollTo({ scrollTop: 0, duration: 0 })
      toast('报告已更新')
    }
  },
  async regenerateLocal() {
    if (!this.localId) return
    try {
      const rebuilt = await lib.generate(this.localId, true)
      setReport(this, rebuilt, { editing: true, localFields: lib.present(rebuilt).localFields })
      toast('已从原件重新提取并保留人工评分')
    } catch (_) {
      toast('原件读取失败，请检查文件')
    }
  },
  persistLocal(r, extra = {}) {
    try { lib.save(this.localId, r) } catch (_) { toast('本机保存失败，请检查空间'); return false }
    setReport(this, r, extra)
    return true
  },
  scoreLocal(e) {
    const { i, j } = e.currentTarget.dataset
    const n = String(e.detail.value || '').trim()
    if (n && !/^([0-9]{1,2}|100)$/.test(n)) {
      toast('请输入 0 至 100 的整数')
      return this.report.routes[i].scores[j] ?? ''
    }
    const routes = this.report.routes.map((t, k) =>
      k === i ? { ...t, scores: t.scores.map((s, l) => l === j ? (n === '' ? null : Number(n)) : s) } : t
    )
    this.persistLocal({ ...this.report, routes }, { editing: true })
  },
  weightLocal(e) {
    const weights = this.report.weights.slice()
    weights[e.currentTarget.dataset.i] = Number(e.detail.value)
    if (!weights.some(Boolean)) {
      toast('至少保留一项权重')
      return this.setData({ weights: this.report.weights })
    }
    this.persistLocal({ ...this.report, weights })
  },
  exportLocal() {
    if (!this.data.identified) return this.editLocal()
    wx.showModal({
      title: '确认导出水印 PDF？',
      content: 'PDF 含首页决策摘要、资金拆解与带看核验清单，已隐藏内部备注和原件路径。请确认收件人。',
      confirmText: '导出',
      success: r => { if (r.confirm) this.exportPdf() }
    })
  }
}
