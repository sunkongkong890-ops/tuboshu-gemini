const assert=require('node:assert/strict')
const {rank,calculate,payment}=require('../miniprogram/reports/engine')
const {reference,startOfWindow}=require('../miniprogram/shared/report-reference')
const {build}=require('./build-decision-reports')
const reports=require('../miniprogram/reports/data/index')
const demo=require('../miniprogram/reports/data/demo')[0]
const asOf='2026-12-14'
const order=w=>rank(demo,w).ranks.map(x=>x.id).join('')
assert.equal(order(demo.weights),'ABC')
assert.equal(order([0,0,0,0,0]),'ABC')
assert.equal(order([0,0,90,0,0])[0],'C')
assert.equal(order([0,90,0,0,0])[0],'B')
assert.equal(order(demo.weights.map(v=>v*2)),'ABC')
const f=demo.finance,a=calculate(f,0,8000,4000)
assert.equal(a.b.bank,50)
assert.equal(a.a.liquid,430)
assert.equal(a.b.liquid,0)
assert.equal(payment(36,0,30),1000)
assert.equal(calculate(f,0,8500,4000).delta,a.delta-30000)
assert.equal(calculate(f,0,8000,4500).delta,a.delta+30000)
assert.equal(calculate(f,1,8000,4000).a.loan,150)
assert.equal(startOfWindow(asOf),'2026-09-15')
assert.equal(startOfWindow('2024-05-31'),'2024-03-01')
const row=(date,value,n=2)=>({date,priceAvailable:true,pricedDeals:n,dealCount:n,avgDealTotalWan:value})
const ref=reference([row('2026-09-14',400),row('2026-09-15',300),row(asOf,330,4),
 row('2026-12-15',200),row(asOf,999),{...row('2026-10-10',999),sourceConflict:true},
 {...row('2026-11-10',900),priceAvailable:false}],asOf)
assert.equal(ref.priceText,'320.0 万')
assert.equal(ref.count,6)
assert.equal(reference([],asOf).count,0)
assert.deepEqual(JSON.parse(JSON.stringify(build())),reports,'请先运行 node scripts/build-decision-reports.js')
let def,link,toast,call
const cache=new Map()
global.Page=p=>{def=p}
global.wx={navigateTo:({url})=>{link=url},showToast:({title})=>{toast=title},
 getStorageSync:key=>cache.get(key),setStorageSync:(k,v)=>cache.set(k,v),hideShareMenu(){},
 cloud:{async callFunction({name,data}){call=name;return {result:{...data,days:[]}}}}}
const make=()=>({...def,data:structuredClone(def.data),setData(x){Object.assign(this.data,x)}})
const tap=dataset=>({currentTarget:{dataset}})
require('../miniprogram/reports/detail/index')
const second={...demo,reportId:'OTHER-TEST',matches:{},title:'测试报告'}
reports.push(second)
const p=make()
p.onLoad({})
const id=reports[0].reportId
assert.equal(p.data.r.reportId,id)
assert.equal(call,'communityDeals')
assert.equal(p.onShareAppMessage().path,'/reports/detail/index?reportId='+id)
p.toggle(tap({key:p.data.checks[0].key}))
const fresh=make()
fresh.onLoad({reportId:id})
assert.equal(fresh.data.checked,1)
const other=make()
other.onLoad({reportId:second.reportId})
assert.equal(other.data.checked,0)
assert.equal(other.data.r.title,second.title)
other.openCommunity(tap({name:'未收录'}))
assert.match(toast,/未匹配/)
other.openBooking(tap({home:'MEI'}))
assert.match(other.data.booking.text,/梅园四街坊/)
other.chooseRoute(tap({i:2}))
other.openBooking(tap({}))
assert.equal(other.data.booking.route,'C')
const invalid=make()
invalid.onLoad({reportId:'../other'})
assert.equal(invalid.data.missing,true)
assert.equal(invalid.data.r,undefined)
if(id===demo.reportId){
 fresh.openCommunity(tap({name:'梅园四街坊'}))
 assert.ok(decodeURIComponent(link).includes('community=梅园四街坊&district=浦东新区'))
}
reports.pop()
require('../miniprogram/reports/list/index')
const list=make()
list.open(tap({id}))
assert.equal(link,p.onShareAppMessage().path)
assert.equal(list.onShareAppMessage({target:{dataset:{id}}}).path,link)
console.log('PASS reports · registry, sliders, finance, transactions, selection, sharing, checklist, appointments')

// 未认证时两个页面都走本地导出。榜单和租金跟随当前试算，不能带出家庭卡和本机记录。
const sharing=require('../miniprogram/reports/sharing')
async function checkExport(){
 let hidden=0,copy=''
 wx.hideShareMenu=()=>hidden++
 const page={...other,disposed:false,report:second,data:{...other.data,booking:null}}
 list.onLoad()
 list.shareImage(tap({id}))
 assert.equal(link,p.onShareAppMessage().path+'&export=1')
 page.onLoad({reportId:second.reportId,export:'1'})
 if(!sharing.nativeShare)assert.equal(hidden,2)
 page.data.r={...second,title:'PRIVATE_NAME',family:[{label:'PRIVATE_FAMILY'}],advisor:{phone:'PRIVATE_PHONE'}}
 page.data.checks=[{label:'PRIVATE_CHECK',done:true}]
 page.reprice({rent:9500,option:1})
 page.weight(tapWithValue(0,0))
 page.weight(tapWithValue(2,100))
 function tapWithValue(i,value){return {...tap({i}),detail:{value}}}
 const output=sharing.snapshot(page.data)
 assert.doesNotMatch(JSON.stringify(output),/PRIVATE_|OTHER-TEST/)
 assert.match(sharing.plain(output),/首选 · 唐镇/)
 assert.match(sharing.plain(output),/张江租购/)
 assert.match(sharing.plain(output),/9500 元/)
 assert.ok(sharing.plain(output).includes(page.data.budget.amount))
 const render=sharing.image
 try{
  sharing.image=async()=>{throw Error('no canvas')}
  await page.shareImage()
  assert.equal(page.data.imageError,true)
  page.closeExport()
  sharing.image=async()=>'/tmp/test.png'
  await page.shareImage()
  assert.equal(page.data.poster,'/tmp/test.png')
  wx.saveImageToPhotosAlbum=o=>{o.fail({errMsg:'auth deny'});o.complete()}
  page.savePoster()
  assert.equal(page.data.saveError,true)
  assert.equal(page.data.saving,false)
  wx.setClipboardData=o=>{copy=o.data;o.success()}
  page.copySummary()
  assert.equal(copy,sharing.plain(output))
  wx.setClipboardData=o=>o.fail()
  page.copySummary()
  assert.equal(page.data.copyError,true)
  console.log('PASS reports · export path, privacy, ranking, budget, canvas failure, album denial, copy fallback')
 }finally{sharing.image=render}
}
checkExport().catch(e=>{console.error(e);process.exitCode=1})
