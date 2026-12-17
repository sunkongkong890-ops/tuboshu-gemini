const {parse,build}=require('../miniprogram/reports/imported')
const input = [
 '家庭结构：三口之家，首次置业',
 '预算：现金430万，贷款额度待核，月供上限1.8万，总价不超过680万',
 '通勤：甲在东区，乙在北区',
 '产品门槛：三房，90平方米以上',
 '学区要求：2030年入学，学校待核',
 '意向板块：东区示范板块'
].join('\n')
for(const text of [input,input+'\n路线A：近学校买小户型后租住\n路线B：近单位购三房\n路线C：延后一年再买']){
 const v=parse(text,'示例家庭.pdf')
 const r=build('fixture',v,'示例家庭.pdf','2026-12-17')
 console.log(JSON.stringify({v,routes:r.routes},null,2))
}
