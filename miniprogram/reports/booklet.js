// 每页保留页眉、页脚和水印。按文本宽度测量、整组换页，避免把问题与对应房源拆开。
const {documents}=require('./verification')
const {wan,money}=require('./briefing')
const W=1200,H=1698,brand='土拨鼠 · 置业咨询'
const navy='#1B365D',ink='#1F2429',gray='#606B78',rust='#C2410C',white='#FFFFFF'
const paper='#FAF8F5',line='#E2DFDA',blue='#EAF0F6',pale='#FFF0E7',gold='#D3B686'
const L=72,R=1128,B=1056,end=1558
const two=i=>String(i).padStart(2,'0')
function book(ctx,date){
 const pages=[]
 let page,meta,y
 function rect(x,t,w,h,color){
  page.ops.push(()=>{ctx.fillStyle=color;ctx.fillRect(x,t,w,h)})
 }
 function font(size,bold){return (bold?'bold ':'')+size+'px sans-serif'}
 function measure(s,size,bold){
  ctx.font=font(size,bold)
  return ctx.measureText(String(s)).width
 }
 function text(s,x,t,size,color=ink,bold=false,width=1056,align='left'){
  const v=String(s)
  const f=font(Math.min(size,size*width/Math.max(1,measure(v,size,bold))),bold)
  page.ops.push(()=>{
   ctx.font=f
   ctx.fillStyle=color
   ctx.textAlign=align
   ctx.fillText(v,x,t)
  })
 }
 function right(s,x,t,size,c,b,w){text(s,x,t,size,c,b,w,'right')}
 function lines(s,size,width,bold=false){
  const result=[]
  for(const part of String(s).split('\n')){
   const tokens=part.match(/[A-Za-z0-9]+(?:[.,–-][0-9]+)*[%万年月日号弄元]?|./gu)||[]
   let row=''
   const n=Math.max(1,Math.ceil(measure(part,size,bold)/width))
   const limit=n===1?width:Math.min(width,measure(part,size,bold)/n+size)
   for(const c of tokens){
    if(row&&measure(row+c,size,bold)>limit){
     if(/^[，。：；、）？！]/.test(c)&&measure(row+c,size,bold)<=width){row+=c;continue}
     if(/^[，。：；、）？！]/.test(c)&&row.length>1){
      result.push(row.slice(0,-1));row=row.slice(-1)
     }else{result.push(row.trim());row=''}
    }
    row+=c
   }
   if(row)result.push(row.trim())
  }
  return result
 }
 function block(rows,x,t,size,color,width,step,bold=false){
  rows.forEach((s,i)=>text(s,x,t+i*step,size,color,bold,width))
 }
 function begin(tag,title,subtitle,continued=false){
  meta=[tag,title,subtitle]
  page={ops:[],links:[],checks:[],inputs:[]}
  pages.push(page)
  rect(0,0,W,H,paper)
  rect(0,0,W,10,navy)
  for(const [i,h] of [26,43,34].entries())rect(L+i*15,93-h,8,h,navy)
  text(brand,L+62,57,32,navy,true)
  right(tag+'     /     '+date,R,59,27,gray)
  rect(L,127,B,2,line)
  text(title+(continued?'  ·  续':''),L,163,54,ink,true,B)
  text(subtitle,L,246,29,gray,false,B)
  y=320
 }
 function fit(h){
  if(y+h>end)begin(...meta,true)
  if(y+h>end)throw Error('报告单项内容过长，请拆分')
 }
 function rule(t){rect(L,t,B,2,line)}
 function heading(s,hint=''){
  rect(L,y+5,7,33,navy)
  text(s,L+25,y,36,navy,true,550)
  right(hint,R,y+5,25,gray,false,474)
  y+=68
 }
 function table(rows,cols,height,accent=[]){
  fit(height*rows.length)
  rows.forEach((row,i)=>{
   const hi=accent.includes(i),bg=!i?navy:hi?blue:i%2?white:'#F3F1EC'
   rect(L,y,B,height,bg)
   row.forEach((label,j)=>{
    const w=cols[j]-(cols[j-1]||L)-36
    const sz=i?30:27,c=i?(hi?navy:ink):white
    const t=y+(height-sz)/2-1
    if(!j)text(label,L+22,t,sz,c,hi,w)
    else right(label,cols[j]-20,t,sz,c,hi||!i,w)
   })
   y+=height
  })
 }
 function finish(){
  return pages.map((p,i)=>({...p,draw(){
   ctx.textBaseline='top'
   p.ops.forEach(fn=>fn())
   for(const top of [510,1220]){
    ctx.save()
    ctx.textAlign='center'
    ctx.font=font(58,true)
    ctx.globalAlpha=.064
    ctx.fillStyle=navy
    ctx.translate(620,top)
    ctx.rotate(-.39)
    ctx.fillText(brand,0,0)
    ctx.restore()
   }
   ctx.fillStyle=line
   ctx.fillRect(L,1586,B,2)
   ctx.fillStyle=gray
   ctx.font=font(25,false)
   ctx.textAlign='left'
   ctx.fillText('家庭置业决策报告    /    家庭讨论用',L,1620)
   ctx.textAlign='right'
   ctx.fillText(two(i+1)+'   /   '+two(pages.length),R,1620)
  }}))
 }
 return {rect,text,right,lines,block,begin,fit,rule,heading,table,finish,
  get y(){return y},set y(v){y=v},get page(){return page}}
}

function overview(b,d){
 const {r,ranks,audit,explain}=d
 const {rect,text,right,lines,block,heading,rule}=b
 const first=ranks[0]
 b.begin('01    家庭决策','家庭置业决策报告','按家庭偏好选择核验顺序，签约前另核门牌、贷款和实际通勤。')
 const plan=audit.plans.find(v=>v.plan.id===first.id)
 rect(L,314,B,294,navy)
 rect(L,314,9,294,gold)
 const leadLabel=plan?.flags.length?'先复核预算':'优先核验'
 text(leadLabel+'    /    路线 '+first.id,116,352,29,'#E1C597',true)
 text(first.title,114,411,49,white,true,780)
 const hero=plan?plan.plan.name+'方案   ·   '+plan.tip+'   ·   月净支出 '+plan.out:first.band
 text(hero,116,523,30,'#ECF2FB',false,947)
 // 建筑轮廓置于页眉右侧，与小程序封面呼应。
 for(const [x,w,h] of [[907,57,72],[968,57,139],[1029,48,100]]){
  rect(x,490-h,3,h,'#7792B4');rect(x+w,490-h,3,h,'#7792B4')
  for(let t=490-h;t<=490;t+=16)rect(x,t,w,2,'#7792B4')
 }
 b.y=669
 heading('三条路线怎么选','分数按当前权重计算，满分 100')
 ranks.forEach((row,i)=>{
  const copy=lines(row.summary,29,953)
  b.fit(148+copy.length*42)
  const y=b.y
  rule(y)
  text('0'+(i+1),L,y+29,31,gray,true)
  text(row.short,155,y+23,36,navy,true,250)
  text(row.band,416,y+28,29,ink,true,260)
  rect(725,y+42,245,11,'#E0E3E7')
  rect(725,y+42,245*row.score/100,11,i? '#8298B3':navy)
  right(row.scoreText+' 分',R,y+22,34,navy,true,140)
  block(copy,155,y+83,29,ink,953,42)
  text(row.alert,155,y+93+copy.length*42,26,rust,true,948)
  b.y+=146+copy.length*42
 })
 const reasons=lines(explain.reason,29,B)
 b.fit(146+42*reasons.length)
 rule(b.y)
 b.y+=30
 heading('首选与次选的差距','各维度底分为顾问假设')
 block(reasons,L,b.y,29,ink,B,42)
 b.y+=42*reasons.length+17
 explain.rows.forEach(({ratio},i)=>{
  const x=L+i*214
  text(['学区','现金流','居住','通勤','抗跌与增量'][i]+' '+Number((ratio*100).toFixed(1))+'%',x,b.y,24,gray,true,198)
 })
}

function finances(b,d){
 const {r,audit:a}=d
 const {lease,live}=a
 const {rect,text,right,lines,block}=b
 const f=r.finance
 b.begin('02    预算复核','五年的钱花在哪里','月租 '+money(Number(d.rent))+'，预计收租 '+money(Number(d.income))+'。按满租比较，单独测算空置影响。')
 const delta=lease.liquid-live.liquid
 rect(L,312,B,182,blue)
 text(a.note,104,343,40,navy,true,989)
 text('首付后，'+lease.plan.name+'比'+live.plan.name+(delta>=0?'多':'少')+'留 '+wan(Math.abs(delta))+' 现金。支出包含还本，不能直接当作成本。',104,423,28,ink,false,984)
 b.y=529
 const labels=a.compared.map((name,i)=>name+(i===a.compared.length-1?'自住':'租购'))
 b.table([['项目',...labels],...a.rows],labels.length===3?[358,614,870,R]:[442,784,R],53,[5,8])
 b.y+=33
 b.heading('签约前先确认','现金 '+a.cash+'   /   计划保留 '+a.keepLabel)
 const tests=[
  [live.plan.name+'首付',live.tip+'。'+(live.bank>0?'另需 '+wan(live.bank)+' 商贷，先核额度。':'先核贷款额度。')],
  ['租金变化',a.breakEven+a.test],
  ['预算核对','月支出上限 '+a.capLabel+'。'+(a.cap||a.keep?a.verdict:'预留税费、装修和应急金后再定首付。')]
 ]
 for(const [label,detail] of tests){
  const copy=lines(detail,28,870)
  b.fit(copy.length*38+14)
  text(label,L,b.y,28,rust,true,158)
  block(copy,250,b.y,28,ink,870,38)
  b.y+=copy.length*38+14
 }
 const rates=f.years+' 年等额本息，公积金年利率 '+f.fundRate+'%，商业贷款 '+f.bankRate+'%。试算不含税费、装修及房价变动，贷款条件以审批为准。'
 b.fit(6+lines(rates,24,B).length*33)
 block(lines(rates,24,B),L,b.y+6,24,gray,B,33)
}

function schools(b,d){
 const docs=documents(d.r)
 const {rect,text,right,block,lines}=b
 b.begin('03    入学核验','先核门牌，再安排带看',docs.length?'参照浦东新区 2026 年招生文件。未来入学按当年政策与实际门牌复核。':'请以入学当年属地教育部门公布的地段及招生条件为准。')
 d.homes.forEach((h,i)=>{
  const v=d.visits[i]
  const fact=lines(v.fact,30,987)
  const asks=lines(v.ask,28,985,true)
  const height=113+fact.length*42+asks.length*38
  b.fit(height)
  const y=b.y
  rect(L,y,B,height,white)
  rect(L,y,5,height,i?line:navy)
  text(h.route+'   /   '+h.name,L+33,y+24,36,navy,true,765)
  right(v.verification,R-28,y+31,26,rust,true,221)
  block(fact,L+33,y+83,30,ink,987,42)
  block(asks,L+33,y+94+fact.length*42,28,navy,985,38,true)
  b.y+=height+20
 })
 if(docs.length){
  b.fit(202)
  text('核对原文',L,b.y+4,32,navy,true)
  right('浦东新区教育局    /    点击下方条目查看原文',R,b.y+8,25,gray)
  b.y+=63
  docs.forEach((doc,i)=>{
   const x=L+i*267,t=b.y
   rect(x,t,253,65,blue)
   text(doc.label+'  ↗',x+126,t+17,28,navy,true,217,'center')
   b.page.links.push({x,t,w:253,h:65,url:doc.url})
  })
  b.y+=91
  block(lines('五年名单按学校及居住户核对。入户满三年仅为规划假设，租购分开还需问清实际居住要求。',26,B),L,b.y,26,gray,B,35)
 }
}

function fieldwork(b,d){
 const {text,right,lines,block,rect}=b
 const visits=d.includeVisits
 b.begin('04    实地看房','带看记录单','挂牌和成交参考分列。通勤按实际住处至工作地的早高峰单程分钟数填写。')
 const header=['候选小区','挂牌 / 万','实报 / 万','甲 / 乙','复看意向']
 const rows=d.homes.map((h,i)=>[h.name,(h.verifiedOn?'':'例 ')+h.price,'','',visits?d.visits[i].status:'________'])
 b.table([header,...rows],[405,573,753,941,R],74)
 d.homes.forEach((_,i)=>{
  const t=b.y-74*(rows.length-i)+10
  const v=d.visits[i]
  const cell=(key,x,w,value,len)=>{
   if(visits&&value)text(value,x+w/2,t+12,29,navy,true,w,'center')
   else{
    rect(x,t+48,w,2,'#99A6B6')
    b.page.inputs.push({key:key+(i+1),x,t,w,h:48,len})
   }
  }
  cell('quoteWan',601,125,Number(v.quote)>0?v.quote:'',8)
  cell('minutesA',768,61,v.first,3)
  text('/',842,t+12,27,gray)
  cell('minutesB',865,61,v.second,3)
 })
 b.y+=25
 const stats=d.homes.map((h,i)=>({h,i})).filter(item=>item.h.count)
 const note=(d.homes.some(h=>!h.verifiedOn)?'“例”为示例价，须先确认在售。':'')+
  (visits?'实报和意向来自本机记录，未用于贷款测算。':'支持表单的阅读器可填写实报与通勤，填写后另存。')
 text(note,L,b.y,26,gray,false,B)
 b.y+=62
 b.heading('近三月成交依据',d.periodStart+'  至  '+d.r.date)
 const refs=stats.map(({h})=>h.name+'   '+h.priceText+'   '+h.sample)
 if(stats.length){
  const missing=d.homes.filter(h=>!h.count)
  if(missing.length)refs.push(missing.map(h=>h.name).join('、')+'暂无可用参考价。')
  refs.push('同小区套均总价，未校正面积、楼层和户型。')
 }
 else refs.push(d.homes.some(h=>['查询中','暂未取得'].includes(h.priceText))?'部分成交资料尚未取得。请刷新参考价，或请选房师补充可比房源的成交日期、面积和总价。':'本期没有可核验样本。请选房师提供同小区、相似户型的成交日期、面积、楼层和总价，再比较报价。')
 for(const ref of refs){
  const copy=lines(ref,28,B)
  b.fit(copy.length*39+10)
  block(copy,L,b.y,28,ink,B,39)
  b.y+=copy.length*39+10
 }
 b.y+=25
 const checks=d.r.checks.map(([,label])=>lines(label,29,995))
 b.fit(Math.min(1180,checks.reduce((n,l)=>n+l.length*40+21,84)))
 b.heading('到场逐项核实','勾选后再决定是否复看')
 checks.forEach((rows,i)=>{
  b.fit(rows.length*40+21)
  b.page.checks.push({x:L+1,t:b.y,w:34,h:34,key:'visit'+i})
  rect(L+1,b.y,34,34,navy)
  rect(L+4,b.y+3,28,28,white)
  block(rows,L+58,b.y,29,ink,995,40)
  b.y+=rows.length*40+21
 })
 if(b.y+73<end){
  text('下次复看',L,b.y+22,26,gray,true)
  rect(224,b.y+51,904,2,line)
 }
}

function layout(ctx,data){
 const b=book(ctx,data.r.date)
 if(data.local){
  const r=data.r
  b.begin('置业决策',r.title,'家庭讨论稿 · 依据所填资料整理，金额及入学条件需复核')
  const groups=[['家庭约束',r.family.map(x=>x.label+'　'+x.value).join('\n')],...r.sections]
  for(const [title,body] of groups){
   b.fit(130);b.heading(title)
   for(const part of body.split('\n'))for(const row of b.lines(part,30,B)){
    b.fit(48);b.text(row,L,b.y,30,ink,false,B);b.y+=48
   }
   b.y+=32
  }
  b.begin('带看记录','路线与实地核验','按 0–100 分评价各路线。空白项可填写，手填 PDF 不自动重算。')
  function form(title,headers,rows,cols,key){
   if(!rows.length)return
   b.fit(95+(rows.length+1)*59)
   b.heading(title,key==='score'?'分数越高越符合需求':'实看记录，不代表成交价')
   b.table([headers,...rows],cols,59)
   rows.forEach((row,i)=>row.forEach((v,j)=>{
    if(j&&v===''){
     const x=cols[j-1]+12,t=b.y-(rows.length-i)*59+6,w=cols[j]-x-12
     b.rect(x,t+44,w,2,'#A6B3C4')
     b.page.inputs.push({key:key+i+'_'+j,x,t,w,h:43,len:key==='score'?3:8})
    }
   }))
   b.y+=24
  }
  form('路线评分',['候选路线','学区','性价比','居住','通勤','抗跌'],r.routes.map(t=>[t.title,...t.scores.map(v=>v==null?'':String(v))]),[428,568,708,848,988,R],'score')
  if(data.ranks.length){
   b.fit(60);b.text(data.ranks.map(t=>t.title+' '+t.scoreText+' 分').join('　'),L,b.y,27,navy,true,B);b.y+=60
  }
  const homes=r.values.homes.split(/[、,，；;\n]/).map(x=>x.trim()).filter(Boolean)
  for(let i=0;i<homes.length;i+=10)form('房源带看',['候选小区','报价 / 万','面积 / ㎡','通勤 / 分'],homes.slice(i,i+10).map(name=>[name,'','','']),[495,710,920,R],'home'+i+'x')
  b.fit(68+data.checks.length*50);b.heading('看房核验清单','现场逐项确认')
  data.checks.forEach((c,i)=>{
   b.page.checks.push({x:L,t:b.y,w:32,h:32,key:'local'+i})
   b.text(c.label,L+48,b.y,28,ink,false,B-48);b.y+=50
  })
  return b.finish()
 }
 for(const section of [overview,finances,schools,fieldwork])section(b,data)
 return b.finish()
}
module.exports={layout,W,H}
