const { unzipSync, unzlibSync, strFromU8 } = require('./fflate')

const LIMIT = 100000
const BUDGET = 8 * 1024 * 1024
const LEGACY_EXTS = ['doc', 'xls', 'ppt']

function decodeXml(s) {
  return String(s || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      const cp = parseInt(h, 16)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : ''
    })
    .replace(/&#(\d+);/g, (_, d) => {
      const cp = parseInt(d, 10)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : ''
    })
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, k) => ({
      amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' '
    })[k])
}

function normalizeLines(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f]/g, '')
    .replace(/[ \u00a0\u3000]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, LIMIT)
}

function sheetOrder(a, b) {
  const na = Number((a.match(/(\d+)\.xml$/) || [])[1] || 0)
  const nb = Number((b.match(/(\d+)\.xml$/) || [])[1] || 0)
  return na - nb || a.localeCompare(b)
}

function office(bytes, ext) {
  const wanted = {
    docx: /^word\/document\.xml$/,
    pptx: /^ppt\/slides\/slide\d+\.xml$/,
    xlsx: /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/
  }[ext]
  if (!wanted) return ''
  let left = BUDGET
  let count = 0
  const files = unzipSync(bytes, {
    filter: f => wanted.test(f.name) && ++count <= 200 && (left -= f.originalSize) >= 0
  })
  let out = ''
  let strings = []
  const keys = Object.keys(files).sort((a, b) => {
    if (a === 'xl/sharedStrings.xml') return -1
    if (b === 'xl/sharedStrings.xml') return 1
    return sheetOrder(a, b)
  })
  for (const key of keys) {
    const xml = strFromU8(files[key])
    if (key === 'xl/sharedStrings.xml') {
      strings = (xml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) || []).map(si =>
        decodeXml(si.replace(/<rPh\b[^>]*>[\s\S]*?<\/rPh>/g, ''))
      )
      continue
    }
    if (ext === 'xlsx') {
      const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g
      let rm
      while (out.length < LIMIT && (rm = rowRe.exec(xml))) {
        const cellRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g
        const vals = []
        let cm
        while ((cm = cellRe.exec(rm[1]))) {
          const attrs = cm[1]
          const body = cm[2]
          let val = ''
          if (/\bt="s"/.test(attrs)) {
            const vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body)
            val = vm ? (strings[Number(vm[1].trim())] || '') : ''
          } else if (/\bt="inlineStr"/.test(attrs)) {
            val = decodeXml(body)
          } else {
            val = decodeXml(body.replace(/<f\b[^>]*>[\s\S]*?<\/f>/g, ''))
          }
          val = val.replace(/\s+/g, ' ').trim()
          if (val) vals.push(val)
        }
        if (vals.length) out += vals.join('\t') + '\n'
      }
    } else if (ext === 'docx') {
      const structured = xml
        .replace(/<w:tab\b[^>]*\/>/g, '\t')
        .replace(/<w:br\b[^>]*\/>/g, '\n')
        .replace(/<\/w:p>\s*<\/w:tc>/g, '\t')
        .replace(/<\/w:tc>/g, '\t')
        .replace(/<\/w:tr>/g, '\n')
        .replace(/<\/w:p>/g, '\n')
      out += decodeXml(structured).replace(/\t+\n/g, '\n') + '\n'
    } else {
      const structured = xml
        .replace(/<a:br\b[^>]*\/>/g, '\n')
        .replace(/<\/a:p>\s*<\/a:tc>/g, '\t')
        .replace(/<\/a:tc>/g, '\t')
        .replace(/<\/a:tr>/g, '\n')
        .replace(/<\/a:p>/g, '\n')
      out += decodeXml(structured).replace(/\t+\n/g, '\n') + '\n'
    }
    if (out.length >= LIMIT) break
  }
  return normalizeLines(out)
}

function hexToUtf16(hex) {
  const clean = hex.replace(/\s+/g, '')
  if (!clean.length) return ''
  if (clean.length <= 4) {
    const code = parseInt(clean, 16)
    return Number.isFinite(code) ? String.fromCharCode(code) : ''
  }
  let res = ''
  for (let i = 0; i + 4 <= clean.length; i += 4) {
    res += String.fromCharCode(parseInt(clean.slice(i, i + 4), 16))
  }
  return res
}

function cmap(s) {
  const map = new Map()
  const rows = /beginbf(char|range)([\s\S]*?)endbf\1/g
  let section
  while ((section = rows.exec(s))) {
    const isRange = section[1] === 'range'
    const tokens = section[2].match(/<[\da-f]+>|\[|\]/ig) || []
    let i = 0
    const nextHex = () => (tokens[i++] || '<0>').slice(1, -1)
    while (i < tokens.length) {
      const start = parseInt(nextHex(), 16)
      const end = isRange ? parseInt(nextHex(), 16) : start
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) break
      const isList = tokens[i] === '['
      if (isList) i++
      if (end - start + map.size > 65536) throw Error('cmap overflow')
      if (isList) {
        for (let n = start; n <= end && i < tokens.length && tokens[i] !== ']'; n++) {
          map.set(n, hexToUtf16(nextHex()))
        }
        if (tokens[i] === ']') i++
      } else {
        const baseHex = nextHex()
        if (baseHex.length > 4) {
          const prefix = baseHex.slice(0, -4)
          const lastBase = parseInt(baseHex.slice(-4), 16)
          for (let n = start; n <= end; n++) {
            const tail = (lastBase + (n - start)).toString(16).padStart(4, '0')
            map.set(n, hexToUtf16(prefix + tail))
          }
        } else {
          const base = parseInt(baseHex, 16)
          for (let n = start; n <= end; n++) {
            map.set(n, String.fromCharCode(base + (n - start)))
          }
        }
      }
    }
  }
  return map
}

function decodePdfTextChunk(raw, map) {
  if (!map && raw.length >= 2 && raw.charCodeAt(0) === 0xfe && raw.charCodeAt(1) === 0xff) {
    let u = ''
    for (let i = 2; i + 1 < raw.length; i += 2) {
      u += String.fromCharCode(raw.charCodeAt(i) * 256 + raw.charCodeAt(i + 1))
    }
    return u
  }
  let res = ''
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i)
    const hasNext = i + 1 < raw.length
    const pair = hasNext ? c * 256 + raw.charCodeAt(i + 1) : -1
    if (map && hasNext && map.has(pair)) {
      res += map.get(pair)
      i++
    } else if (map) {
      res += map.get(c) || ''
    } else {
      res += raw[i]
    }
  }
  return res
}

function pdfDetailed(b) {
  const latin = (a, z) => strFromU8(b.subarray(a, Math.min(b.length, z)), true)
  if (!latin(0, 16).includes('%PDF')) {
    return { text: '', status: 'error', notice: '文件不是有效的 PDF 格式，请核对原件后重试。' }
  }
  // 检测加密 PDF（头部与尾部）
  const headCheck = latin(0, Math.min(b.length, 65536))
  const tailCheck = b.length > 65536 ? latin(Math.max(0, b.length - 65536), b.length) : ''
  if (/\/Encrypt\b/.test(headCheck) || /\/Encrypt\b/.test(tailCheck)) {
    return { text: '', status: 'encrypted', notice: 'PDF 已加密，无法自动提取文字，请解除密码后重新导入或手动补录。' }
  }

  function find(word, p) {
    while ((p = b.indexOf(word.charCodeAt(0), p)) >= 0) {
      let j = 1
      while (j < word.length && b[p + j] === word.charCodeAt(j)) j++
      if (j === word.length) return p
      p++
    }
    return -1
  }

  let p = 0
  let left = BUDGET
  let headers = ''
  let scratch
  const streams = []
  const maps = {}
  const fonts = {}
  const refs = {}
  let out = ''
  let entries = 0
  let hasImage = false

  while (left > 0 && streams.length < 500 && ++entries < 5000) {
    const a = find('stream', p)
    if (a < 0) break
    const head = latin(Math.max(p, a - 65536), a)
    if (headers.length < 1500000) headers += head + '\n'
    const id = /(\d+)\s+\d+\s+obj\b/.exec(head.slice(head.lastIndexOf('endobj') + 1))
    const dict = head.slice(head.lastIndexOf(' obj') + 1)
    const start = a + 6 + (b[a + 6] === 13 ? 1 : 0) + (b[a + 6] === 10 || b[a + 7] === 10 ? 1 : 0)
    const end = find('endstream', start)
    if (end < 0) break
    p = end + 9
    if (/\/Image\b/.test(dict)) { hasImage = true; continue }
    if (/\/Length1\b/.test(dict) || (/\/Filter/.test(dict) && !dict.includes('FlateDecode'))) continue
    try {
      let data = b.subarray(start, end)
      if (dict.includes('FlateDecode')) {
        if (data[data.length - 1] === 10) data = data.subarray(0, data.length - 1)
        if (data[data.length - 1] === 13) data = data.subarray(0, data.length - 1)
        scratch = scratch || new Uint8Array(2097152)
        data = unzlibSync(data, { out: scratch })
      }
      left -= data.length
      if (left < 0) break
      const s = strFromU8(data, true)
      if (s.includes('beginbf')) maps[id ? id[1] : p] = cmap(s)
      else if (s.includes('BT')) streams.push(s)
    } catch (_) {}
  }

  headers += latin(p, p + 262144)
  headers.replace(/(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g, (_, id, h) => {
    const m = /\/ToUnicode\s+(\d+)/.exec(h)
    if (m) refs[id] = maps[m[1]]
    h.replace(/\/([\w.-]+)\s+(\d+)\s+\d+\s+R/g, (_, k, n) => { fonts[k] = n })
  })

  const mapKeys = Object.keys(maps)
  const fallback = mapKeys.length === 1 ? maps[mapKeys[0]] : null

  for (const s of streams) {
    if (out.length >= LIMIT) break
    if (out.length) out += '\n'
    let map = fallback
    let lastY = null
    let m
    const op = /\/([\w.-]+)\s+[.\d-]+\s+Tf|(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+T[dD]|-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?\s+(-?\d+(?:\.\d+)?)\s+Tm|\bT\*|(\((?:\\[\s\S]|[^\\)])*\)|<[\da-fA-F\s]+>|\[[^\]]*\])\s*(T[jJ]|'|")/g
    while ((m = op.exec(s))) {
      if (m[1]) {
        map = refs[fonts[m[1]]] || fallback
        continue
      }
      if (m[3] !== undefined) {
        const ty = Number(m[3])
        if (Math.abs(ty) > 1 && out.length && !out.endsWith('\n')) out += '\n'
        continue
      }
      if (m[4] !== undefined) {
        const curY = Number(m[4])
        if (lastY !== null && Math.abs(curY - lastY) > 2 && out.length && !out.endsWith('\n')) out += '\n'
        lastY = curY
        continue
      }
      if (m[0] === 'T*') {
        if (out.length && !out.endsWith('\n')) out += '\n'
        continue
      }
      if (m[6] === "'" || m[6] === '"') {
        if (out.length && !out.endsWith('\n')) out += '\n'
      }
      const payload = m[5]
      if (!payload) continue
      payload.replace(/\(((?:\\[\s\S]|[^\\)])*)\)|<([\da-f\s]+)>|(-?\d+(?:\.\d+)?)/ig, (_, literal, hex, kern) => {
        if (out.length >= LIMIT) return ''
        if (kern !== undefined) {
          if (Number(kern) <= -180 && out.length && !/[ \n\t]$/.test(out)) out += ' '
          return ''
        }
        const raw = hex
          ? hex.replace(/\s/g, '').replace(/../g, x => String.fromCharCode(parseInt(x, 16)))
          : literal.replace(/\\([0-7]{1,3}|[nrtbf\\()])/g, (_, x) => {
              if (/[0-7]/.test(x)) return String.fromCharCode(parseInt(x, 8))
              return ({ n: '\n', r: '\r', t: '\t', b: '', f: '', '\\': '\\', '(': '(', ')': ')' })[x] ?? x
            })
        out += decodePdfTextChunk(raw, map)
        return ''
      })
      if (out.length >= LIMIT) break
    }
    if (out.length && !out.endsWith('\n')) out += '\n'
  }

  const text = normalizeLines(out)
  if (!text) {
    return {
      text: '',
      status: hasImage || !streams.length ? 'scanned' : 'empty',
      notice: '未提取到可用文字，可能为扫描件或图片版 PDF，请先识别文字或手动补录。'
    }
  }
  return { text, status: 'ok', notice: '' }
}

function extractDetailed(bytes, ext) {
  const format = String(ext || '').toLowerCase()
  if (LEGACY_EXTS.includes(format)) {
    return {
      text: '',
      status: 'legacy',
      format,
      notice: '旧版格式（.' + format + '）暂不支持自动提取文字，请另存为 .' + format + 'x 或直接粘贴文字补录。'
    }
  }
  try {
    if (format === 'pdf') return { format, ...pdfDetailed(bytes) }
    const text = office(bytes, format)
    if (!text) {
      return {
        text: '',
        status: 'empty',
        format,
        notice: '未提取到可用文字，请检查文件内容或手动粘贴补录。'
      }
    }
    return { text, status: 'ok', format, notice: '' }
  } catch (_) {
    return {
      text: '',
      status: 'error',
      format,
      notice: '文件解析失败（可能损坏或受保护），请检查原件或手动粘贴补录。'
    }
  }
}

function extract(bytes, ext) {
  return extractDetailed(bytes, ext).text
}

module.exports = { extract, extractDetailed }
