// 一份文件一个目录，保留原始文件名，避免重名覆盖。文件列表由本机目录重建。
const kinds=['pdf','doc','docx','xls','xlsx','ppt','pptx']
const root=()=>wx.env.USER_DATA_PATH+'/decision-files-v1'
const fs=()=>wx.getFileSystemManager()
const validId=id=>typeof id==='string'&&/^\d{13}-[a-z0-9]{1,12}$/.test(id)
function extension(name){
 if(typeof name!=='string'||/[\\/\x00-\x1f]/.test(name))return ''
 const ext=name.slice(name.lastIndexOf('.')+1).toLowerCase()
 return name.lastIndexOf('.')>0&&kinds.includes(ext)?ext:''
}
function directory(){
 const base=root()
 try{fs().accessSync(base)}catch(_){fs().mkdirSync(base,true)}
 return base
}
function read(id){
 if(!validId(id))throw Error('文件编号无效')
 const dir=root()+'/'+id
 const names=fs().readdirSync(dir).filter(extension)
 if(names.length!==1)throw Error('文件已失效')
 const name=names[0],stat=fs().statSync(dir+'/'+name)
 if(!stat.isFile()||!stat.size)throw Error('文件内容为空')
 return {id,name,ext:extension(name),size:stat.size,createdAt:Number(id.split('-')[0])}
}
function list(){
 return fs().readdirSync(directory()).filter(validId).map(id=>{
  try{return read(id)}catch(_){return null}
 }).filter(Boolean).sort((a,b)=>b.createdAt-a.createdAt)
}
function operation(method,options){
 return new Promise((resolve,reject)=>fs()[method]({...options,success:resolve,fail:reject}))
}
async function save(file){
 if(!extension(file?.name)||!file.path)throw Error('不支持该文件格式')
 const id=Date.now()+'-'+Math.random().toString(36).slice(2,10)
 const dir=directory()+'/'+id
 fs().mkdirSync(dir)
 const destPath=dir+'/'+file.name
 try{
  await operation('copyFile',{srcPath:file.path,destPath})
  const entry=read(id)
  if(file.size>0&&entry.size!==file.size)throw Error('文件复制不完整')
  return entry
 }catch(e){
  try{await operation('unlink',{filePath:destPath})}catch(_){}
  try{fs().rmdirSync(dir)}catch(_){}
  throw e
 }
}
function open(id){
 const f=read(id)
 wx.openDocument({filePath:root()+'/'+id+'/'+f.name,fileType:f.ext,showMenu:true,
  fail:()=>wx.showToast({title:'打开失败，请检查文件或重新导入',icon:'none'})})
}
async function remove(id){
 const f=read(id),dir=root()+'/'+id
 await operation('unlink',{filePath:dir+'/'+f.name})
 try{fs().rmdirSync(dir)}catch(_){}
}
module.exports={list,save,open,remove,extension}
module.exports.bytes=function(id){
 const f=read(id)
 if(f.size>40*1024*1024)return Promise.reject(Error('文件过大'))
 return operation('readFile',{filePath:root()+'/'+f.id+'/'+f.name}).then(res=>res.data)
}
