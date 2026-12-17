// 索引来自 2026 年浦东区教育局公示。候选门牌只供索取产证时核对，不把小区等同于地段。
const sources=[
 ['小学地段','ywjy/2026/97/354039.html'],['初中地段','ywjy/2026/97/354040.html'],
 ['招生细则','ywjy-jyjzdgz/2026/97/354041.html'],['五年名单','ywjy-jyjzdgz/2026/97/354056.html']
].map(([label,path])=>({label,url:'https://www.pudong.gov.cn/zwgk/'+path}))
const pudong={
 '梅园四街坊':[
  '先取产证门牌',
  '若产证为福山路 102 弄，小学表列福山外国语小学。初中表列建平中学西校华城校区，限 1–17 号。',
  '先拍清楼号。再问另租住房是否影响人户一致认定。'
 ],
 '潍坊九村':[
  '核对小区异名',
  '崂山路 638、644 弄和浦电路 330 弄列入明珠小学 B 区、洋泾中学东校。初中表把浦电路 330 弄列作潍坊十村。',
  '按产证门牌查两个学段，核实五年内同校学额使用情况。'
 ],
 '杨镇新村':[
  '名称相近，待核',
  '名录采用“杨镇小区”。龙三路 136 弄、杨镇路 60 弄列入复旦大学附属浦东实验学校。须确认本套门牌。',
  '先查小学地段，再问初中招生条件。入户年限需逐校确认。'
 ],
 '大名城紫金九号':[
  '分期核对',
  '德淳路 99 弄列入福山唐城外国语小学培德校区、建平培德实验中学唐龙校区。其他期数另查。',
  '核实具体期数、门牌和迁户时间，确认交房前能否迁出原户籍。'
 ]
}
function documents(r){
 return /^浦东(新区)?$/.test(r.district)&&r.date.startsWith('2026-')?sources:[]
}
function guidance(r,h){
 const route=r.routes.find(t=>t.id===h.route)
 const entry=documents(r).length&&Object.prototype.hasOwnProperty.call(pudong,h.name)&&pudong[h.name]
 const [status,fact,ask]=entry||['门牌待核',route?.school||'暂未取得学校资料','索取产证门牌，分别核对两个学段、迁户日期和实际居住条件。']
 return {verification:status,fact,ask}
}
module.exports={documents,guidance}
