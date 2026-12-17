// WeChat bundles static modules. Resolve names at build time instead of importing
// a different subpackage's map and school files from the report page.
const fs=require('node:fs')
const path=require('node:path')
const root=path.resolve(__dirname,'..')
const dir=path.join(root,'data/reports')
const catalog=path.join(root,'miniprogram/reports/data/catalog.js')
const atlas=require('../miniprogram/property/pages/sandbox/shanghai-atlas')
const schools=require('../miniprogram/school/data/official-school-lookup')
const norm=s=>s.replace(/浦东新区$/,'浦东').replace(/区$/,'')
const known=new Set()
const key=(district,name)=>norm(district)+'|'+name
for(const [name,d] of atlas.ROWS)known.add(key(atlas.DISTRICTS[d],name))
for(const [,name,d] of schools.communities)known.add(key(d,name))
const snapshots=path.join(root,'data/listings')
if(fs.existsSync(snapshots)){
 const latest=fs.readdirSync(snapshots).filter(f=>/^w5j-\d{4}-\d\d-\d\d\.json$/.test(f)).sort().pop()
 if(latest)for(const row of require(path.join(snapshots,latest)).rows)known.add(key(row.district,row.name))
}
function validate(r,file) {
 const ensure=(ok,field)=>{if(!ok)throw Error(file+' 请检查 '+field)}
 ensure(r.reportId===file.slice(0,-3)&&/^[a-zA-Z0-9_-]{1,48}$/.test(r.reportId),'reportId')
 ensure(r.title&&r.question&&r.district&&/^\d{4}-\d\d-\d\d$/.test(r.date)&&r.family.length===4,'封面')
 const vector=v=>v.length===5&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=100)
 ensure(vector(r.weights)&&r.weights.some(Boolean),'默认权重')
 const ids=r.routes.map(t=>t.id)
 ensure(ids.length===3&&new Set(ids).size===3&&r.routes.every(t=>vector(t.scores)),'路线')
 ensure(r.judgments.length===3&&r.listings.length>=3&&r.listings.length<=5&&
   r.listings.every(x=>ids.includes(x.route)&&x.price>0)&&new Set(r.listings.map(x=>x.id)).size===r.listings.length,'房源')
 ensure(r.checks.length&&new Set(r.checks.map(x=>x[0])).size===r.checks.length,'核验项')
 const f=r.finance
 ensure(f.years>=5&&f.buyRent.length&&[f.fundRate,f.bankRate,f.rent,f.income,f.cash].every(n=>Number.isFinite(n)&&n>=0)
   &&[...f.buyRent,f.live].every(x=>ids.includes(x.id)&&x.price>0&&x.down>=0&&x.fund>=0&&x.down+x.fund<=x.price),'算账假设')
}
function build(){
 const files=fs.readdirSync(dir).filter(f=>/^[a-zA-Z0-9_-]+\.js$/.test(f))
 if(!files.length)return require('../miniprogram/reports/data/demo')
 const reports=files.map(file=>{
  const report=require(path.join(dir,file))
  validate(report,file)
  const matches={}
  for(const route of report.routes)for(const tag of route.communities){
   const options=tag.choices||[tag.alias||tag.name]
   matches[tag.name]=options.filter(n=>known.has(key(report.district,n)))
  }
  const labelled=([label,value,detail])=>({label,value,detail})
  return {...report,family:report.family.map(labelled),judgments:report.judgments.map(labelled),matches}
 }).sort((a,b)=>b.date.localeCompare(a.date)||a.reportId.localeCompare(b.reportId))
 if(!reports.length)throw Error('没有可编译的客户报告')
 return reports
}
if(require.main===module){
 const create=process.argv.find(arg=>arg.startsWith('--new='))
 if(create){
  const id=create.slice(6)
  if(!/^[a-zA-Z0-9_-]{1,48}$/.test(id))throw Error('编号只允许字母、数字、下划线和短横线')
  const {matches,...template}=require('../miniprogram/reports/data/demo')[0]
  template.reportId=id
  template.family=template.family.map(x=>[x.label,x.value,x.detail])
  template.judgments=template.judgments.map(x=>[x.label,x.value])
  const file=path.join(dir,id+'.js')
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(file,'// 客户资料仅供本机生成，确认示例数据后再使用。\nmodule.exports = '+JSON.stringify(template,null,2)+'\n',{flag:'wx'})
  console.log('已创建 '+file+'，填写完毕后请运行 npm run build:reports')
  return
 }
 const reports=build()
 fs.mkdirSync(path.dirname(catalog),{recursive:true})
 const local=fs.readdirSync(dir).some(f=>/^[a-zA-Z0-9_-]+\.js$/.test(f))
 if(local)fs.writeFileSync(catalog,'// Generated locally. Do not publish customer data.\nmodule.exports = '+JSON.stringify(reports,null,2)+'\n')
 fs.writeFileSync(path.join(path.dirname(catalog),'index.js'),"module.exports = require('./"+(local?'catalog':'demo')+"')\n")
 console.log('报告索引已更新，共 '+reports.length+' 份')
}
module.exports={build,validate}
