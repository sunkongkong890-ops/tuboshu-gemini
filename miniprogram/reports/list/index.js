const imported=require('../imported')
const files=require('../local-files')
const share=require('../sharing')
const toast=title=>wx.showToast({title,icon:'none'})
function summarizeStatus(report){
 if(!report)return {hasReport:false,modeLabel:'待生成',statusTag:'待生成',statusTone:'muted'}
 const parsed=report.parsed||{}
 const routes=Array.isArray(report.routes)?report.routes:[]
 const scored=routes.length>=2&&routes.every(rt=>Array.isArray(rt?.scores)&&rt.scores.length===5&&rt.scores.every(n=>typeof n==='number'&&Number.isFinite(n)))
 const modeLabel=routes.length>=2?(scored?'多路线已评分':'多路线待评分'):'单路线可行性'
 const conflictCount=Array.isArray(parsed.conflicts)?parsed.conflicts.length:0
 const missingCount=Array.isArray(parsed.missing)?parsed.missing.length:0
 if(conflictCount)return {hasReport:true,modeLabel,statusTag:'冲突 '+conflictCount+' 项',statusTone:'warn'}
 if(missingCount)return {hasReport:true,modeLabel,statusTag:'待补 '+missingCount+' 项',statusTone:'warn'}
 return {hasReport:true,modeLabel,statusTag:'可直接查看',statusTone:'ok'}
}
function display(f){
 const date=new Date(f.createdAt)
 const pad=n=>String(n).padStart(2,'0')
 const stamp=[date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-')+' '+pad(date.getHours())+':'+pad(date.getMinutes())
 const size=f.size<1048576?Math.ceil(f.size/1024)+' KB':(f.size/1048576).toFixed(1)+' MB'
 const report=imported.read(f.id)
 const meta=summarizeStatus(report)
 return {id:f.id,name:f.name,reportTitle:report?.title||'',format:f.ext.toUpperCase(),stamp,size,...meta}
}
const reports=require('../data/index')
const nav=require('../../utils/nav')
const items=reports.map(({reportId,title,date,question})=>({reportId,title,date,question}))
const path=id=>'/reports/detail/index?reportId='+encodeURIComponent(id)
Page({
 data:{nativeShare:share.nativeShare,items,visible:items,query:'',local:[],matching:[],importing:false,readError:false},
 onLoad(){
  if(!share.nativeShare)wx.hideShareMenu()
 },
 onShow(){this.refreshFiles()},
 refreshFiles(){
  try{
   this.setData({local:files.list().map(display),readError:false})
  }catch(_){this.setData({readError:true})}
  this.search(this.data.query)
 },
 chooseFiles(){
  if(this.choosing||this.data.importing)return
  if(!wx.chooseMessageFile)return toast('请更新微信后再导入')
  this.choosing=true
  wx.chooseMessageFile({count:5,type:'file',
   success:res=>this.importFiles(res.tempFiles||[]),
   fail:err=>{if(!/cancel/i.test(err.errMsg||''))toast('未能选择文件，请在手机微信中重试')},
   complete:()=>{this.choosing=false}})
 },
 async importFiles(selected){
  if(!selected.length||this.data.importing)return
  this.setData({importing:true})
  let saved=0,unsupported=0,generated=[]
  try{
   for(const f of selected){
    if(!files.extension(f.name)){unsupported++;continue}
    try{
     const entry=await files.save(f)
     saved++
     try{await imported.generate(entry.id);generated.push(entry.id)}catch(_){}
    }catch(_){}
   }
   if(saved)this.setData({query:''})
   this.refreshFiles()
   if(saved===selected.length){
    if(generated.length!==saved)toast('文件已保存，请点生成报告重试')
    else if(saved===1)this.viewLocal(generated[0])
    else toast('已生成 '+saved+' 份报告草稿')
   }
   else{
    const failed=selected.length-saved-unsupported
    const reason=[unsupported?unsupported+' 份格式不支持。请选择 PDF、Word、Excel 或 PPT。':'',failed?failed+' 份保存失败。请确认原件可打开，且微信本地空间充足。':''].join('')
    wx.showModal({title:'已导入 '+saved+' 份文件',content:reason,showCancel:false})
   }
  }finally{this.setData({importing:false})}
 },
 viewLocal(id){nav.go('/reports/detail/index?localId='+encodeURIComponent(id))},
 async generateFile(e){
  if(this.data.importing)return
  const id=e.currentTarget.dataset.id
  const cached=this.data.local.find(x=>x.id===id)
  if(cached?.hasReport)return this.viewLocal(id)
  this.setData({importing:true})
  try{await imported.generate(id);this.refreshFiles();this.viewLocal(id)}
  catch(_){toast('请检查本机空间及原件后重试')}
  finally{this.setData({importing:false})}
 },
 openFile(e){
  try{files.open(e.currentTarget.dataset.id)}catch(_){this.refreshFiles();toast('本机文件已失效，请重新导入')}
 },
 removeFile(e){
  const f=this.data.local.find(x=>x.id===e.currentTarget.dataset.id)
  if(!f)return
  wx.showModal({title:'移除本机副本？',content:'《'+f.name+'》及其生成的报告和核验记录将从本机移除，微信聊天中的原件不受影响。',confirmText:'移除',confirmColor:'#C2410C',
   success:async res=>{
    if(!res.confirm)return
    try{await files.remove(f.id);imported.drop(f.id);toast('已移除')}catch(_){toast('移除失败，请重试')}
    this.refreshFiles()
   }})
 },
 shareImage(e){
  nav.go(path(e.currentTarget.dataset.id)+'&export=1')
 },
 filter(e){this.search(e.detail.value)},
 search(query){
  const key=query.trim().toLowerCase()
  this.setData({query,matching:this.data.local.filter(f=>(f.name+' '+f.reportTitle+' '+f.modeLabel+' '+f.statusTag).toLowerCase().includes(key)),visible:items.filter(x=>(x.reportId+' '+x.title).toLowerCase().includes(key))})
 },
 open(e){nav.go(path(e.currentTarget.dataset.id))},
 onShareAppMessage(e){
  const id=e?.target?.dataset?.id
  return items.some(x=>x.reportId===id)
   ?{title:'一家人的置业决策报告',path:path(id)}
   :{title:'上海二手房成交日历',path:'/pages/calendar/calendar'}
 }
})
