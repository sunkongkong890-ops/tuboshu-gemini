const {unzipSync,unzlibSync,strFromU8}=require('./fflate')
const limit=100000, budget=8*1024*1024
function office(bytes,ext){
 const wanted={
  docx:/^word\/document\.xml$/,
  pptx:/^ppt\/slides\/slide\d+\.xml$/,
  xlsx:/^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/
 }[ext]
 if(!wanted)return ''
 let left=budget,count=0
 const files=unzipSync(bytes,{filter:f=>wanted.test(f.name)&&++count<=200&&(left-=f.originalSize)>=0})
 let out='',strings=[]
 function clean(s){
  return s.replace(/<[^>]*>/g,'').replace(/&(amp|lt|gt|quot|apos);/g,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[k])
 }
 for(const key of Object.keys(files).sort((a,b)=>a.length-b.length||a.localeCompare(b))){
  const xml=strFromU8(files[key])
  if(key==='xl/sharedStrings.xml'){
   strings=(xml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g)||[]).map(clean)
   continue
  }
  if(ext==='xlsx'){
   const cell=/<c\b([^>]*)>([\s\S]*?)<\/c>/g
   let m
   while(out.length<limit&&(m=cell.exec(xml))){
    const value=clean(m[2].replace(/<f\b[^>]*>[\s\S]*?<\/f>/g,''))
    out+=(/\bt="s"/.test(m[1])?strings[Number(value)]||'':value)+' '
   }
  }else out+=clean(xml.replace(/<\/(w|a):p>/g,'\n'))
  out+='\n'
  if(out.length>=limit)break
 }
 return out
}
function cmap(s){
 const map=new Map()
 const rows=/beginbf(char|range)([\s\S]*?)endbf\1/g
 let section
 while((section=rows.exec(s))){
  const range=section[1]==='range'
  const tokens=section[2].match(/<[\da-f]+>|\[|\]/ig)||[]
  let i=0
  const next=()=>parseInt(tokens[i++].slice(1),16)
  while(i<tokens.length){
   const start=next(),end=range?next():start
   const list=tokens[i]==='['
   if(list)i++
   const base=list?0:next()
   if(end-start+map.size>65536)throw Error()
   for(let n=start;n<=end;n++)map.set(n,String.fromCharCode(list?next():base+n-start))
   if(list)i++
  }
 }
 return map
}
function pdf(b){
 const latin=(a,z)=>strFromU8(b.subarray(a,z),true)
 if(!latin(0,10).includes('%PDF'))return ''
 function find(word,p){
  while((p=b.indexOf(word.charCodeAt(0),p))>=0){
   let j=1
   while(j<word.length&&b[p+j]===word.charCodeAt(j))j++
   if(j===word.length)return p
   p++
  }
  return -1
 }
 let p=0,left=budget,headers='',scratch,streams=[],maps={},fonts={},refs={},out='',entries=0
 while(left>0&&streams.length<500&&++entries<5000){
  const a=find('stream',p)
  if(a<0)break
  const head=latin(Math.max(p,a-65536),a)
  if(headers.length<1500000)headers+=head+'\n'
  const id=/(\d+)\s+\d+\s+obj\b/.exec(head.slice(head.lastIndexOf('endobj')+1))
  const dict=head.slice(head.lastIndexOf(' obj')+1)
  const start=a+6+(b[a+6]===13?1:0)+(b[a+6]===10||b[a+7]===10?1:0)
  const end=find('endstream',start)
  if(end<0)break
  p=end+9
  if(/\/Image\b|\/Length1\b/.test(dict)||(/\/Filter/.test(dict)&&!dict.includes('FlateDecode')))continue
  try{
   let data=b.subarray(start,end)
   if(dict.includes('FlateDecode')){
    if(data[data.length-1]===10)data=data.subarray(0,data.length-1)
    if(data[data.length-1]===13)data=data.subarray(0,data.length-1)
    scratch=scratch||new Uint8Array(2097152)
    data=unzlibSync(data,{out:scratch})
   }
   left-=data.length
   if(left<0)break
   const s=strFromU8(data,true)
   if(s.includes('beginbf'))maps[id?id[1]:p]=cmap(s)
   else if(s.includes('BT'))streams.push(s)
  }catch(_){}
 }
 headers+=latin(p,p+262144)
 headers.replace(/(\d+)\s+\d+\s+obj\b([\s\S]*?)endobj/g,(_,id,h)=>{
  const m=/\/ToUnicode\s+(\d+)/.exec(h)
  if(m)refs[id]=maps[m[1]]
  h.replace(/\/([\w.-]+)\s+(\d+)\s+\d+\s+R/g,(_,k,n)=>{fonts[k]=n})
 })
 const fallback=Object.keys(maps).length===1?maps[Object.keys(maps)[0]]:null
 for(const s of streams){
  let map=fallback,m
  const op=/\/([\w.-]+)\s+[.\d-]+\s+Tf|(\((?:\\[\s\S]|[^\\)])*\)|<[\da-f\s]+>|\[[^\]]*\])\s*T[jJ]/ig
  while((m=op.exec(s))){
   if(m[1]){map=refs[fonts[m[1]]]||fallback;continue}
   m[2].replace(/\(((?:\\[\s\S]|[^\\)])*)\)|<([\da-f\s]+)>/ig,(_,literal,hex)=>{
    if(out.length>=limit)return ''
    const raw=hex?hex.replace(/\s/g,'').replace(/../g,x=>String.fromCharCode(parseInt(x,16))):literal.replace(/\\([0-7]{1,3}|.)/g,(_,x)=>/[0-7]/.test(x)?String.fromCharCode(parseInt(x,8)):x)
    for(let i=0;i<raw.length&&out.length<limit;i++){
     const c=raw.charCodeAt(i),pair=c*256+raw.charCodeAt(i+1)
     if(map&&map.has(pair)){out+=map.get(pair);i++}
     else out+=map?map.get(c)||'':raw[i]
    }
    return ''
   })
   if(out.length>=limit)return out
  }
  out+='\n'
 }
 return out
}
function extract(bytes,ext){
 try{return (ext==='pdf'?pdf(bytes):office(bytes,ext)).slice(0,limit).replace(/[\x00-\x08\x0b-\x1f]/g,'').trim()}catch(_){return ''}
}
module.exports={extract}
