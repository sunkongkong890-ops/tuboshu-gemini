const lib=require('./imported')
const files=require('./local-files')
const toast=title=>wx.showToast({title,icon:'none'})
function setReport(page,r){
 const state=lib.present(r)
 page.report=r
 page.setData({...state,ready:true,local:true,editing:false,paste:'',sourceOpen:false})
}
module.exports={
 loadLocal(id){
  wx.hideShareMenu()
  const r=/^\d{13}-[a-z0-9]{1,12}$/.test(id)?lib.read(id):null
  if(!r||r.reportId!=='LOCAL-'+id)return this.setData({missing:true})
  this.localId=id
  this.key='decision-checks-v1-'+r.reportId
  let saved=[]
  try{saved=wx.getStorageSync(this.key)||[]}catch(_){}
  this.setData({checks:r.checks.map(([key,label])=>({key,label,done:saved.includes(key)})),checked:r.checks.filter(([k])=>saved.includes(k)).length})
  setReport(this,r)
  if(!this.data.identified)this.editLocal()
 },
 original(){try{files.open(this.localId)}catch(_){toast('本机原件已失效')}},
 editLocal(){
  this.setData({editing:true,localFields:lib.present(this.report).localFields,paste:''})
  wx.pageScrollTo({scrollTop:0,duration:0})
 },
 cancelEdit(){this.setData({editing:false,paste:''})},
 showSource(){this.setData({sourceOpen:!this.data.sourceOpen})},
 updateField(e){
  const i=e.currentTarget.dataset.i
  this.setData({['localFields['+i+'].value']:e.detail.value})
 },
 pasteInput(e){this.setData({paste:e.detail.value})},
 applyPaste(){
  const v=lib.parse(this.data.paste,'')
  let count=0
  const localFields=this.data.localFields.map(x=>{
   if(!v[x.key]||x.value)return x
   count++
   return {...x,value:v[x.key]}
  })
  this.setData({localFields})
  toast(count?'已补充 '+count+' 项，请核对':'未识别到可补充的字段')
 },
 saveLocal(){
  const v={}
  for(const field of this.data.localFields)v[field.key]=field.value.trim()
  if(!v.title)return toast('请填写报告标题')
  if(!this.data.localFields.slice(1).some(f=>f.value.trim()))return toast('请至少补充一项家庭资料')
  const r=this.report
  if(this.persistLocal(lib.build(this.localId,v,r.source,r.date,r))){
   wx.pageScrollTo({scrollTop:0,duration:0})
   toast('报告已更新')
  }
 },
 persistLocal(r){
  try{lib.save(this.localId,r)}catch(_){toast('本机保存失败，请检查空间');return false}
  setReport(this,r)
  return true
 },
 scoreLocal(e){
  const {i,j}=e.currentTarget.dataset
  const n=e.detail.value.trim()
  if(n&&!/^([0-9]{1,2}|100)$/.test(n)){toast('请输入 0 至 100 的整数');return this.report.routes[i].scores[j]??''}
  const routes=this.report.routes.map((t,k)=>k===i?{...t,scores:t.scores.map((s,l)=>l===j?(n?Number(n):null):s)}:t)
  this.persistLocal({...this.report,routes})
 },
 weightLocal(e){
  const weights=this.report.weights.slice()
  weights[e.currentTarget.dataset.i]=Number(e.detail.value)
  if(!weights.some(Boolean)){toast('至少保留一项权重');return this.setData({weights:this.report.weights})}
  this.persistLocal({...this.report,weights})
 },
 exportLocal(){
  if(!this.data.identified)return this.editLocal()
  wx.showModal({title:'确认导出这份报告？',content:this.report.title+'\nPDF 包含家庭资料、预算及顾问结论。请确认内容和收件人。',confirmText:'导出',success:r=>{if(r.confirm)this.exportPdf()}})
 }
}
