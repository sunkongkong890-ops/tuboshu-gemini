// 由微信 Canvas 绘制中文，再把每页 JPEG 原样封装进 A4 PDF。无需上传或安装字体。
const {layout,W,H}=require('./booklet')
function coords({x,t,w,h}){
 return [595*x/W,842*(1-(t+h)/H),595*(x+w)/W,842*(1-t/H)].map(n=>n.toFixed(2)).join(' ')
}
function pack(images,pages=[]){
 const parts=[],offsets=[0]
 let length=0
 function write(s){
  const bytes=typeof s==='string'?Uint8Array.from(s,c=>c.charCodeAt(0)):new Uint8Array(s)
  parts.push(bytes)
  length+=bytes.length
 }
 function obj(body,bytes){
  offsets.push(length)
  write((offsets.length-1)+' 0 obj\n'+body)
  if(bytes){
   write('\nstream\n')
   write(bytes)
   write('\nendstream')
  }
  write('\nendobj\n')
 }
 write('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
 // 链接使用标准 PDF 批注。勾选框提供独立的开关外观，支持表单的阅读器可直接打钩。
 const fields=[]
 const annotations=images.map((_,i)=>{
  const p=pages[i]||{}
  const links=(p.links||[]).filter(v=>/^https:\/\/www\.pudong\.gov\.cn\/[a-z0-9./-]+$/.test(v.url)).map(v=>
   '<< /Type /Annot /Subtype /Link /Rect ['+coords(v)+'] /Border [0 0 0] /A << /S /URI /URI ('+v.url+') >> >>')
  for(const check of [...(p.checks||[]),...(p.inputs||[])]){
   const id=7+3*images.length+fields.length
   fields.push({check,parent:3+i*3,id})
   links.push(id+' 0 R')
  }
  return links.length?' /Annots ['+links.join(' ')+']':''
 })
 const helvetica=5+3*images.length
 const form=fields.length?' /AcroForm << /DR << /Font << /Helv '+helvetica+' 0 R >> >> /DA (/Helv 12 Tf 0 g) /Fields ['+fields.map(f=>f.id+' 0 R').join(' ')+'] >>':''
 obj('<< /Type /Catalog /Pages 2 0 R'+form+' >>')
 obj('<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>')
 images.forEach((jpg,i)=>{
  const id=3+i*3
  obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Img '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R'+annotations[i]+' >>')
  obj('<< /Type /XObject /Subtype /Image /Width '+W+' /Height '+H+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpg.byteLength+' >>',jpg)
  const draw='q 595 0 0 842 0 0 cm /Img Do Q'
  obj('<< /Length '+draw.length+' >>',draw)
 })
 if(fields.length){
  const empty=offsets.length
  for(const checked of [false,true]){
   const draw='q 1 1 1 rg 0 0 20 20 re f 0.106 0.212 0.365 RG 1.4 w 1 1 18 18 re S '+
    (checked?'2.4 w 4 10 m 8 5 l 16 15 l S ':'')+'Q'
   obj('<< /Type /XObject /Subtype /Form /BBox [0 0 20 20] /Resources << >> /Length '+draw.length+' >>',draw)
  }
  obj('<< /Type /Font /Subtype /Type1 /Name /Helv /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  obj('<< /Type /XObject /Subtype /Form /BBox [0 0 1 1] /Resources << >> /Length 3 >>','q Q')
  for(const {check,parent,id} of fields){
   if(check.len){
    obj('<< /Type /Annot /Subtype /Widget /FT /Tx /T ('+check.key+') /F 4 /P '+parent+' 0 R /Rect ['+coords(check)+
     '] /V () /Q 1 /MaxLen '+check.len+' /DA (/Helv 12 Tf 0.106 0.212 0.365 rg) /AP << /N '+(helvetica+1)+' 0 R >> >>')
    continue
   }
   obj('<< /Type /Annot /Subtype /Widget /FT /Btn /T (check'+id+') /F 4 /P '+parent+' 0 R /Rect ['+coords(check)+
    '] /V /Off /AS /Off /AP << /N << /Off '+empty+' 0 R /Yes '+(empty+1)+' 0 R >> >> >>')
  }
 }
 const start=length
 write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
 offsets.slice(1).forEach(n=>write(String(n).padStart(10,'0')+' 00000 n \n'))
 write('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n')
 const out=new Uint8Array(length)
 let pos=0
 for(const part of parts){out.set(part,pos);pos+=part.length}
 return out.buffer
}

async function create(page,data=page.data){
 const canvas=await new Promise(resolve=>page.createSelectorQuery().select('#pdfCanvas').node(r=>resolve(r&&r.node)).exec())
 if(!canvas)throw Error('canvas')
 canvas.width=W
 canvas.height=H
 const fs=wx.getFileSystemManager(),images=[]
 try{
  const pages=layout(canvas.getContext('2d'),data)
  for(const {draw} of pages){
   if(page.disposed)throw Error('closed')
   draw()
   const tmp=await new Promise((resolve,fail)=>wx.canvasToTempFilePath({
    canvas,fileType:'jpg',quality:.94,destWidth:W,destHeight:H,success:r=>resolve(r.tempFilePath),fail
   },page))
   try{images.push(fs.readFileSync(tmp))}finally{try{fs.unlinkSync(tmp)}catch(_){}}
  }
  const file=wx.env.USER_DATA_PATH+'/置业决策报告-'+String(page.report.date).replace(/[^0-9-]/g,'')+'-'+Date.now().toString(36)+'-水印版.pdf'
  fs.writeFileSync(file,pack(images,pages))
  return file
 }finally{canvas.width=1;canvas.height=1}
}
module.exports={create,pack}
