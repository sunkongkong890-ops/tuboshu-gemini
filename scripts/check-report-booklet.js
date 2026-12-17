const assert=require('node:assert/strict')
const root='../miniprogram/reports/'
const r=require(root+'data/demo')[0]
const model=require(root+'engine')
const {audit,explain,visits}=require(root+'briefing')
const {layout}=require(root+'booklet')
const {pack}=require(root+'pdf')
const {documents}=require(root+'verification')
const a=audit(r,0,8000,4000,50,11000)
assert.equal(a.threshold,6162)
assert.equal(a.live.gap,50)
assert.equal(a.lease.over,1007)
assert.equal(a.spread,110260)
assert.equal(a.live.bank,50)
assert.equal(a.live.liquid,0)
assert.ok(a.verdict.startsWith('张江'))
assert.equal(a.rows[0].length,4)
assert.equal(audit(r,1,8000,4000).spread,a.spread-Math.round((a.lease.mortgage-a.plans[1].mortgage)*60))
assert.equal(audit(r,0,9000,4000).spread,a.spread+60000)
for(const p of a.plans)assert.ok(Math.abs(p.paid+p.interest+p.rentNet-p.expense)<0.01)
const zero={...r,finance:{...r.finance,fundRate:0,bankRate:0,years:5}}
const live=audit(zero,0,0,0).live
assert.ok(Math.abs(live.paid-live.loan*10000)<0.01)
assert.equal(documents({...r,date:'2030-01-01'}).length,0)
const weights=r.weights,ranks=model.rank(r,weights).ranks
const why=explain(r,ranks,weights)
assert.ok(Math.abs(why.rows.reduce((s,t)=>s+t.gap,0)-(ranks[0].score-ranks[1].score))<1e-8)
assert.match(ranks[2].alert,/拟用商贷/)
assert.deepEqual(explain(r,ranks,[0,0,0,0,0]),why)
const fields=visits(r,{MEI:{first:'45',second:'60',status:'约复看',quote:'321.5'}})
assert.match(fields[0].fact,/1–17/)
assert.equal(visits(r,{MEI:{quote:'123xx'}})[0].quote,'')
const ctx={
 measureText(s){return {width:[...s].length*parseFloat(this.font.replace('bold ',''))}},
 fillText(t,x,y){assert.ok(Number.isFinite(x)&&y>=0&&y<1698);this.words.push(t)},
 fillRect(){},save(){},restore(){},translate(){},rotate(){}
}
function render(includeVisits){
 ctx.words=[]
 const data={r:{...r,title:'PRIVATE_NAME',reportId:'PRIVATE_NUMBER'},periodStart:'2026-09-15',
  homes:r.listings,ranks,visits:fields,includeVisits,explain:why,audit:a,rent:8000,income:4000}
 const pages=layout(ctx,data)
 pages.forEach(p=>p.draw())
 const str=ctx.words.join(' ')
 assert.doesNotMatch(str,/PRIVATE_|undefined|NaN/)
 assert.equal(str.includes('321.5'),includeVisits)
 assert.equal(str.includes('约复看'),includeVisits)
 assert.equal(pages.reduce((n,p)=>n+p.links.length,0),4)
 assert.equal(pages.reduce((n,p)=>n+p.checks.length,0),7)
 const pdf=Buffer.from(pack(pages.map(()=>new Uint8Array([1,2,3])),pages)).toString('latin1')
 assert.ok(pdf.includes('/AcroForm'))
 assert.equal((pdf.match(/\/FT \/Tx /g)||[]).length,includeVisits?9:12)
 assert.equal((pdf.match(/\/FT \/Btn /g)||[]).length,7)
 assert.equal((pdf.match(/\/Subtype \/Link/g)||[]).length,4)
 const xref=Number(pdf.split('startxref\n')[1].split('\n')[0])
 assert.equal(pdf.slice(xref,xref+4),'xref')
}
render(false)
render(true)
console.log('PASS · monthly cap, cash reserve, principal, weighted factors, address checks, private fields, PDF forms & links')
