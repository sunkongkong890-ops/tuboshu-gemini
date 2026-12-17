// 仅在当前小程序完成认证、真机验证分享权限之后开启卡片转发。
const nativeShare=false

// 两种导出共用白名单。避免将家庭卡、编号、预约信息和本机核验状态带入对外内容。
function snapshot({r,ranks,option,rent,income,budget}){
 const f=r.finance
 const routes=ranks.map(({label,title,band,summary,alert,scoreText})=>
  ({label,title,band,summary,alert,scoreText}))
 const a=f.buyRent[option],b=f.live
 const plans=a.name+'租购 '+a.price+' 万  /  '+b.name+'自住 '+b.price+' 万'
 const monthly='每月租房 '+Number(rent)+' 元，预计收租 '+Number(income)+' 元'
 const result=budget.delta===0?'两种方案 5 年净支出相同':budget.direction+' '+budget.amount+' 元'
 const assumption=f.years+' 年等额本息，公积金 '+f.fundRate+'%，商贷 '+f.bankRate+'%。'
 const note='仅比较月供和租金收支，未计首付、税费、装修、空置和房价变化。入学条件以当年招生细则为准。'
 return {date:r.date,routes,plans,monthly,result,assumption,note}
}

function plain(s){
 const lines=s.routes.map(x=>x.label+' · '+x.title+'（'+x.scoreText+' 分，'+x.band+'）\n'+x.summary+(x.alert?'\n关注事项  '+x.alert:''))
 return ['家庭置业决策摘要  '+s.date,...lines,[s.plans,s.monthly,s.result].join('\n'),s.assumption+s.note].join('\n\n')
}

function draw(canvas,s){
 const ctx=canvas.getContext('2d')
 const navy='#1B365D',ink='#1F2429',muted='#6B7280',rust='#C2410C',line='#EAE6DF'
 const ops=[]
 function box(x,y,w,h,color,round=0){
  ops.push(()=>{
   ctx.fillStyle=color
   if(!round)return ctx.fillRect(x,y,w,h)
   ctx.beginPath()
   ctx.moveTo(x+round,y)
   ctx.arcTo(x+w,y,x+w,y+h,round)
   ctx.arcTo(x+w,y+h,x,y+h,round)
   ctx.arcTo(x,y+h,x,y,round)
   ctx.arcTo(x,y,x+w,y,round)
   ctx.closePath()
   ctx.fill()
  })
 }
 function text(value,x,y,size,color,bold=false,width=0,right=false){
  const font=(bold?'bold ':'')+size+'px sans-serif'
  ctx.font=font
  const rows=[]
  let row=''
  for(const c of String(value)){
   if(c==='\n'||(width&&row&&ctx.measureText(row+c).width>width)){
    rows.push(row)
    row=''
   }
   if(c!=='\n')row+=c
  }
  if(row)rows.push(row)
  const height=Math.round(size*1.46)
  ops.push(()=>{
   ctx.font=font
   ctx.fillStyle=color
   ctx.textAlign=right?'right':'left'
   rows.forEach((str,i)=>ctx.fillText(str,x,y+i*height))
  })
  return y+height*rows.length
 }
 // 先量字排版，再设画布尺寸。新客户的长路线名或较长说明可以自动增高。
 box(48,49,6,26,navy)
 box(61,37,6,38,navy)
 box(74,44,6,31,navy)
 text('土拨鼠  ·  置业咨询',98,42,28,navy,true)
 text(s.date,852,43,27,muted,false,0,true)
 box(48,107,804,2,line)
 text('家庭置业决策摘要',48,144,53,ink,true)
 text('按当前偏好排序   /   满分 100 分',50,229,28,muted)
 let y=300
 for(const [i,r] of s.routes.entries()){
  const start=y,index=ops.length,primary=i===0
  const main=primary?'#FFFFFF':ink,detail=primary?'#E4EDF9':muted
  text(r.label+'   /   0'+(i+1),82,y+30,28,primary?'#D2E3F7':navy,true)
  text(r.scoreText+' 分',818,y+28,34,primary?'#FFFFFF':navy,true,0,true)
  y=text(r.title,82,y+91,40,main,true,730)
  y=text(r.band,82,y+4,32,main,true,730)
  y=text(r.summary,82,y+13,30,detail,false,730)
  if(r.alert)y=text('关注  ·  '+r.alert,82,y+16,27,primary?'#FFD6BC':rust,true,730)
  y+=26
  const content=ops.splice(index)
  box(48,start,804,y-start,primary?navy:line,24)
  if(!primary)box(50,start+2,800,y-start-4,'#FFFFFF',22)
  ops.push(...content)
  y+=20
 }
 y=text('五年现金流试算',48,y+27,39,ink,true)
 y=text(s.plans,48,y+16,30,navy,true,804)
 y=text(s.monthly,48,y+5,29,muted,false,804)
 y=text(s.result,48,y+24,41,rust,true,804)
 box(48,y+22,804,2,line)
 y=text(s.assumption+s.note,48,y+52,25,muted,false,804)
 if(y>4050)throw new Error('summary too long')
 canvas.width=900
 canvas.height=y+46
 ctx.fillStyle='#FAF8F5'
 ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.textBaseline='top'
 ops.forEach(paint=>paint())
}

async function image(page,s){
 const canvas=await new Promise(resolve=>page.createSelectorQuery().select('#decisionPoster').node(r=>resolve(r&&r.node)).exec())
 if(!canvas||page.disposed)throw new Error('canvas unavailable')
 draw(canvas,s)
 return new Promise((resolve,reject)=>wx.canvasToTempFilePath({
  canvas,fileType:'png',success:res=>resolve(res.tempFilePath),fail:reject
 },page))
}

module.exports={nativeShare,snapshot,plain,image}
