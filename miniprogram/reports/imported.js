const files=require('./local-files')
const {dimensions,rank}=require('./engine')
const store=id=>'local-decision-v1-'+id
const read=id=>{try{return wx.getStorageSync(store(id))||null}catch(_){return null}}
const clean=s=>String(s||'').replace(/[\u0000-\u0008\u200b-\u200f\u202a-\u202e]/g,'').replace(/[ \t　]+/g,' ').trim()
const fields=[
 ['family','家庭与资格','家庭结构|家庭情况|家庭成员|客户背景|家庭背景'],
 ['budget','总价预算','购房预算|总价预算|总价上限|预算上限|预算|总预算'],
 ['cash','可用现金','可用现金|现金|首付预算|自有资金|首付资金'],
 ['commute','双人通勤','双人通勤|通勤|工作地点|上班地点|工作区域'],
 ['product','产品门槛','产品门槛|户型要求|户型需求|购房需求|核心需求|购房目的|置业需求'],
 ['school','学区要求','学区要求|教育需求|学区需求|入学需求|对口学校'],
 ['routes','候选路线','候选路线|推荐板块|意向板块|目标板块|意向区域|推荐区域'],
 ['homes','候选小区','备选小区|候选小区|推荐小区|意向小区|推荐楼盘|小区名称|推荐房源'],
 ['summary','顾问结论','核心结论|购房建议|置业建议|综合建议|顾问结论|方案总结|核心建议']
]
const labels=fields.map(x=>x[2]).join('|')
function parse(input,name){
 const text=clean(input).replace(/\r/g,'\n').replace(/，(?=[^，。]{1,8}[：:])/g,'\n').replace(/([\u3400-\u9fff]) +(?=[\u3400-\u9fff])/g,'$1')
 const person=(text.slice(0,300)+' '+name).match(/(?:SVIP(?:客户)?|客户|姓名|委托人)\s*[：:]?\s*([\u4e00-\u9fa5]{1,5}?(?:先生|女士))/i)
 const values={title:person?person[1]+'家庭':name.replace(/\.[^.]+$/,'').replace(/[（(]\d+[)）]$/,'').slice(0,50)}
 for(const [key,,aliases] of fields){
  const re=new RegExp('(?:'+aliases+')\\s*(?:[：:丨|]\\s*|(?=\\d))([^\\n；;]{1,120})','g')
  const results=[]
  for(const m of text.matchAll(re)){
   let v=m[1].split(new RegExp('(?:'+labels+')\\s*[：:]'))[0].trim()
   if(v&&!results.includes(v))results.push(v)
   if(results.length===5)break
  }
  values[key]=results.join('、')
 }
 if(!values.routes)values.routes=Array.from(text.matchAll(/(?:路线|方案|路径)\s*[ABC一二三123]\s*[、.：:·\-]?\s*([^\n，。；]{2,32})/g)).slice(0,5).map(m=>m[1]).join('、')
 if(!values.family)values.family=(text.match(/(?:[一二三四五六]口之家|一家[三四五六]口|[三四五六]口家庭)/)||[])[0]||''
 if(!values.budget)values.budget=(text.match(/\d{2,5}\s*[万wW]元?\s*(?:以内|左右|上下)?(?:的)?(?:预算|总价上限)/)||[])[0]||''
 // 方案书常把整页的分项连在同一行。只从家庭需求页读预算，跳过行情示例和免责声明。
 const rows=clean(input).split('\n').map(x=>x.trim())
 const needs=rows.find(x=>/需求归纳|家庭需求/.test(x)&&/资金预算|购房资格/.test(x))
 if(needs){
  const parts={}
  for(const part of needs.split(/[•●▪]/)){
   const m=part.match(/^\s*([^：:]{2,9})[：:]\s*(.+)$/)
   if(m)parts[m[1].trim()]=m[2].trim()
  }
  const join=(...keys)=>keys.map(k=>parts[k]).filter(Boolean).join(' · ')
  values.budget=join('资金预算','总价预算','购房预算').replace(/^预算/,'')
  values.product=join('主要需求','房产需求','户型要求')
  values.school=join('学校需求','学区需求')
  values.commute=join('通勤需求','通勤')
  values.family=join('家庭情况','家庭结构','购房资格')
  values.cash=join('可用现金','自有资金')
  values.summary=join('顾问结论','购房建议')
  const areas=['浦东','闵行','杨浦','徐汇','静安','普陀','长宁','宝山','嘉定','青浦','虹口','黄浦','松江','奉贤','金山','崇明']
  const tables=rows.filter(x=>x.includes('区域板块')&&x.includes('对口初中'))
  const names=[]
  const rx=new RegExp('(?:小学部?|学校)('+areas.join('|')+')([\\u4e00-\\u9fff]{2,7}?)(?=进才|建平|上实|莘城|复旦|华师|交大|实验|市北|同济|上海市)','g')
  for(const table of tables)for(const match of table.matchAll(rx))names.push(match[1]+' · '+match[2])
  values.routes=[...new Set(names)].join('、')||join('意向板块','推荐板块')
  const homes=rows.filter(x=>/^[\u4e00-\u9fffA-Za-z0-9]{2,10}(公寓|小区|花园|新苑|家园|星城|园|苑|新村)([（(][^）)]{1,5}[）)])?$/.test(x))
  values.homes=[...new Set(homes)].join('、')||join('意向小区')
 }
 return values
}
const specs=[['title','报告标题'],...fields]
const split=s=>[...new Set((s||'').split(/[、,，；;\n]/).map(clean).filter(Boolean))]
function build(id,values,source,date,previous){
 const candidates=split(values.routes||values.homes).slice(0,5)
 const routes=candidates.map((title,i)=>({id:'ABCDE'[i],title,short:title,scores:previous?.routes.find(x=>x.title===title)?.scores||dimensions.map(()=>null)}))
 const value=k=>values[k]||'待补充'
 const family=['family','budget','commute','product'].map(k=>({label:fields.find(x=>x[0]===k)[1],value:value(k),detail:''}))
 const money=s=>{
  const m=/^(\d{1,5}(?:\.\d+)?)\s*(?:万(?:元)?|[Ww])$/.exec((s||'').trim())
  return m?Number(m[1]):null
 }
 const price=money(values.budget),cash=money(values.cash)
 const gap=price&&cash!=null?Math.round((price-cash)*100)/100:null
 const range=/^(\d+(?:\.\d+)?)万?\s*[-至~—–]\s*(\d+(?:\.\d+)?)万(?:元)?$/.exec(values.budget||'')
 const finance=range?(cash==null?'请先核实首付款和可用现金，再分别测算预算上下限。':'按预算上下限，需筹措约 '+[range[1],range[2]].map(x=>Math.max(0,Math.round((Number(x)-cash)*100)/100)).join(' 至 ')+' 万元，未计税费及装修。'):gap==null?'补齐总价预算与可用现金后可计算差额，金额请填成“500万”。':(gap>0?'按预算购房还需筹措 '+gap+' 万元。':'按预算购房可余 '+(-gap)+' 万元。')+'未计税费、装修和预留资金。'
 const checks=[['money','确认现金、贷款额度及首付后的应急资金'],['commute','工作日实测通勤，分别核对当前与未来工作地点'],['school',values.school?.includes('转学')?'分开核实初中转学、对口入学与学额，保留学校答复':'按产证门牌核对入学当年的招生条件'],['house','复核报价、楼层、采光和周边噪声']]
 return {reportId:'LOCAL-'+id,title:values.title,question:values.product||'哪些方案符合家庭的预算和生活需求？',date,values,source,family,checks,routes,weights:previous?.weights||[20,20,20,20,20],
  sections:[['一页结论',values.summary||[values.budget?'将购房总价控制在 '+values.budget+'，先核对可用现金与贷款差额。':'先确认总价上限与可用现金。',candidates.length?'先比较'+candidates.join('、')+'，再安排同一时段的实地带看。':'补充候选板块后比较通勤和实际居住条件。',values.school?'签约前须按拟购房屋的门牌核验入学条件。':''].join('')],['预算与资金', '总价预算 '+value('budget')+'，可用现金 '+value('cash')+'。'+finance],['板块与学区','候选路线　'+value('routes')+'\n学区要求　'+value('school')],['逐套核验与带看',values.homes?values.homes+'。请核对是否属于推荐房源，并复核具体门牌、户型及当前报价。':'待补充']]}
}
function save(id,r){wx.setStorageSync(store(id),r);return r}
async function generate(id){
 const old=read(id)
 if(old)return old
 const f=files.list().find(x=>x.id===id)
 if(!f)throw Error('原件不存在')
 let text=''
 try{
  const buf=await files.bytes(id)
  text=require('./extract-file').extract(new Uint8Array(buf),f.ext)||''
 }catch(_){}
 const values=parse(text,f.name)
 const source={hasText:!!text.trim(),sample:clean(text).slice(0,4500),name:f.name}
 const date=new Date(Date.now()+28800000).toISOString().slice(0,10)
 return save(id,build(id,values,source,date))
}
function present(r){
 const scored=r.routes.length&&r.routes.every(t=>t.scores.every(Number.isFinite))
 return {r,weights:r.weights,ranks:scored?rank(r,r.weights).ranks:[],localFields:specs.map(([key,label])=>({key,label,value:r.values[key]||''})),identified:fields.filter(([k])=>!!r.values[k]).length}
}
function drop(id){
 for(const key of [store(id),'decision-checks-v1-LOCAL-'+id])wx.removeStorageSync(key)
}
module.exports={generate,build,parse,read,save,drop,present}
