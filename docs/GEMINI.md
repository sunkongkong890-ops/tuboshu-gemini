# Gemini 云端任务｜把导入稿做成能帮助家庭选择的报告

本仓库是公开的 V6 报告开发子集。以 main 为基线，本地新建 gemini/report-v7 分支。无需访问其他仓库。先复现，再按下方要求实施。地图、学校查询和云配置均为测试桩，演示内容为模拟资料。交付时遵循根目录 README.md，无需远端写权限。

## 复现
原生微信小程序，CommonJS、WXML、WXSS。仓库根目录 Node 20+，以下纯 JS 测试无需安装或凭据。
```sh
git rev-parse HEAD
node scripts/check-decision-reports.js
node scripts/check-report-files.js
node scripts/check-report-booklet.js
node scripts/repro-report.cjs
```
最后一条打印两组虚构输入的实际输出。另有浏览器脚本依赖 playwright-core，与以上测试分开。微信开发者工具在 Mac 验收，云端没有 wx 环境时用现有测试桩，明确未测项。不要将 Node 测试当真机结果。

## 两张截图的等价参考
第一张是视觉与决策功能基准，直接读 reports/detail/index.wxml 和 data/demo.js。首屏家庭约束后直接出现深蓝首选卡、价格带、分数、风险标签，再比较次选备选；下接核心判断、五维权重、两路径算账、学校与小区、房源、带看核验和固定操作栏。可改善之处是页面过长，细节按需展开。
第二张是导入后实际问题，见 detail/local.wxml。显示已填6/9，预算和现金混在一起，结论重复原文，只有一个板块却标路线A，房源为空，客户还要手打五项分数。没有回答先看哪套、差多少钱、什么情况会改变结论。客户截图及原始文件不随仓库传播。

## 链路与边界
miniprogram/app.json 注册 reports 分包，pages/calendar/calendar.wxml → /reports/list/index。以下相对 miniprogram/reports/。
- list/index.js → local-files.js 保存微信选择的原件 → extract-file.js 读取文字型 PDF、DOCX/XLSX/PPTX（fflate.js 及许可证保留）→ imported.js 的 parse/build/present → local-detail.js 编辑持久化 → detail/index.js?localId。扫描、加密、旧格式或提取失败时明确提示补录。保留旧文件重生成、删除、取消、失败恢复。
- 内置 /reports/detail/index?reportId=DEMO000001 → data/index.js → demo.js。绝不将示例的学校、金额、成交或姓名填入本机报告。localId 不存在时不可回退演示。未认证分享受限，本机 ID 不可给他人打开。
- engine.js、briefing.js、verification.js、../shared/report-reference.js 负责已有计算与核验；sharing.js 处理分享；booklet.js 排版 → pdf.js 导出水印 PDF，保留可填写域。当前手机和 PDF 都有本地专用分支，需共同改进。

## 按顺序交付
1. 首先增加断言测试。虚构样例一应拆为现金430万、总价上限680万、月供上限18000元、贷款未知。保留原文证据、单位、范围、冲突和缺失值。单个地名不是方案。样例二明确列出三种策略，不能丢项。多文件不可串户，重算保留人工修订，旧缓存兼容。
2. 将两条入口适配为同一展示模型，复用卡片与计算。顾问编辑、客户阅读分开。单方案展示可行性、缺口和下一步，隐藏无意义排名及空滑块；多方案证据足够时才排序，说明优缺点和反转条件。区分客户权重和顾问评分，缺失不按零分。预算上限减现金不代表贷款获批。缺利率期限时不编月供，现金流列出假设、首付、月净支出、五年差额。学区注明年度与核验状态，挂牌与成交分列，缺数据就列具体核验任务。
3. 首屏直接回答建议、依据、风险、下一步。暖白 #FAF8F5、藏青 #1B365D、砖红 #C2410C，手机 375/390 宽，首列固定横滑对比，底栏不挡内容。编辑进度仅顾问可见。PDF 首页决策摘要，后页方案对照、资金、带看核验，按实际内容分页，水印、勾选、数字与手机一致，隐藏内部备注和原件路径。静态表单不承诺重算。
4. 新增一份虚构多路线完整样例及缺项、冲突、长文本、重开、跨客户、PDF 溢出回归。交付变更清单、测试命令与结果、前后对照、脱敏样张、未测项和回滚方式。不要提交真实客户资料、catalog.js、密钥或日志。仅改报告及相关测试，不改首页、沙盘、成交、云函数、部署或主分支。不新购服务、不上传客户数据、不引入无关功能。
