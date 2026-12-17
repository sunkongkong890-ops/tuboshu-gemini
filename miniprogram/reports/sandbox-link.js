// 置业决策报告与 3D 沙盘模块的纯软件对接协议。
// 不包含任何图形渲染逻辑，也不预置未核实的坐标、学区或成交数据。
const DEFAULT_SANDBOX_PAGE = '/property/pages/sandbox/index'
const DEFAULT_DAYLIGHT_PAGE = '/property/pages/sandbox/daylight'

function normalizeId(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  return /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(trimmed) ? trimmed : ''
}

function normalizeCode(value) {
  if (value === null || value === undefined) return ''
  const match = String(value).trim().match(/^(\d{1,3})\s*(?:号(?:楼)?|栋|幢)?$/)
  if (!match) return ''
  return match[1].padStart(2, '0')
}

function isAvailable(communityId, registry) {
  const id = normalizeId(communityId)
  if (!id || !registry || typeof registry !== 'object') return false
  if (registry instanceof Set) return registry.has(id)
  if (Array.isArray(registry)) return registry.includes(id)
  if (!Object.prototype.hasOwnProperty.call(registry, id)) return false
  const entry = registry[id]
  return Boolean(entry && entry !== false && entry.enabled !== false)
}

function buildQuery(params) {
  return Object.entries(params)
    .filter(([, v]) => v !== '' && v !== null && v !== undefined)
    .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v)))
    .join('&')
}

function buildLink(listing, options = {}) {
  const src = listing || {}
  const page = typeof options.page === 'string' && options.page.startsWith('/')
    ? options.page
    : DEFAULT_SANDBOX_PAGE
  const communityId = normalizeId(src.communityId || src.sandboxId)
  const communityName = typeof src.name === 'string' ? src.name.trim() : ''
  const buildingCode = normalizeCode(src.buildingCode || src.building)
  const reportId = typeof options.reportId === 'string' ? options.reportId.trim() : ''
  const source = typeof options.source === 'string' && options.source.trim() ? options.source.trim() : 'report'
  const schoolStatus = src.schoolStatus === 'verified' ? 'verified' : 'pending'
  const marketRefStatus = src.count > 0 || src.marketRefStatus === 'verified' ? 'verified' : 'pending'
  const doorplateStatus = src.doorplateVerified === true ? 'verified' : 'pending'

  const params = {
    communityId,
    buildingCode,
    source,
    reportId,
    schoolStatus,
    marketRefStatus,
    doorplateStatus
  }

  if (!communityId) {
    return {
      enabled: false,
      label: '沙盘待接入',
      reason: '该候选房源尚未关联沙盘编号',
      communityName,
      path: '',
      params
    }
  }

  if (!isAvailable(communityId, options.registry)) {
    return {
      enabled: false,
      label: '沙盘建设中',
      reason: '该小区 3D 沙盘尚未就绪',
      communityName,
      path: '',
      params
    }
  }

  const daylightPage = typeof options.daylightPage === 'string' && options.daylightPage.startsWith('/')
    ? options.daylightPage
    : DEFAULT_DAYLIGHT_PAGE
  const site = normalizeId(src.site || communityId)
  const query = buildQuery({
    site,
    buildingCode,
    source,
    reportId
  })
  return {
    enabled: true,
    label: buildingCode ? '查看 ' + buildingCode + ' 号楼沙盘' : '查看小区沙盘',
    reason: '',
    communityName,
    path: page + (query ? '?' + query : ''),
    daylightPath: daylightPage + (query ? '?' + query : ''),
    params: { ...params, site }
  }
}

function attachListings(listings, options = {}) {
  if (!Array.isArray(listings)) return []
  const names = new Map([['吉云公寓', 'jiyun'], ['嘉誉湾', 'jiayuwan'], ['天安花园', 'tianan-garden']])
  return listings.map(item => {
    if (options.registry) return { ...item, sandbox: buildLink(item, options) }
    const communityId = item.communityId || item.sandboxId || names.get(String(item.name || '').trim())
    const sandbox = buildLink({ name: item.name, communityId }, { registry: ['jiyun', 'jiayuwan'] })
    return { ...item, sandbox }
  })
}

module.exports = {
  DEFAULT_SANDBOX_PAGE,
  DEFAULT_DAYLIGHT_PAGE,
  normalizeId,
  normalizeCode,
  isAvailable,
  buildLink,
  attachListings
}
