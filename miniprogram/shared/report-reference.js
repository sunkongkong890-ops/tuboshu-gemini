// Use three calendar months through the issue date, excluding the prior boundary.
function startOfWindow(date){
 const [y,m,d]=date.split('-').map(Number)
 const last=new Date(Date.UTC(y,m-3,0)).getUTCDate()
 return new Date(Date.UTC(y,m-4,Math.min(d,last)+1)).toISOString().slice(0,10)
}
function reference(days,asOf,partial=false){
 const start=startOfWindow(asOf)
 let count=0,amount=0
 const seen=new Set()
 for(const row of days){
  if(!row||!/^\d{4}-\d\d-\d\d$/.test(row.date)||row.date<start||row.date>asOf||
     !row.priceAvailable||row.sourceConflict||row.pricedDeals!==row.dealCount||
     !Number.isSafeInteger(row.pricedDeals)||row.pricedDeals<2||
     !(Number.isFinite(row.avgDealTotalWan)&&row.avgDealTotalWan>0)||seen.has(row.date))continue
  count+=row.pricedDeals
  amount+=row.avgDealTotalWan*row.pricedDeals
  seen.add(row.date)
 }
 const limited=partial||days.length>=30||days.some(d=>d?.partial)
 return {count,priceText:count?(amount/count).toFixed(1)+' 万':'暂无核验样本',
  sample:count?'同小区 '+count+' 套样本均价'+(limited?' · 部分记录':''):''}
}

async function history(district,community,date){
 try{
  const {result}=await wx.cloud.callFunction({name:'communityDeals',config:{env:require('../config').cloudEnv},data:{action:'history',district,community}})
  if(result?.error||result?.district!==district||result?.community!==community||!Array.isArray(result.days))throw Error('无有效返回')
  return reference(result.days,date,result.hasMore)
 }catch(_){return {priceText:'暂未取得',sample:''}}
}
module.exports={startOfWindow,reference,history}
