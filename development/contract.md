# 潮汐群岛 · 协作约定

制作完全离线可运行的原创中文互动模拟游戏。每一位只写 work/tide/modules/NN.js。文件为 UTF-8 原生 JS，直接以严格模式 IIFE 注册到全局对象 T（已存在），不导入模块，不访问网络，不使用 Math.random、Date 或异步。纯计算模块不依赖 DOM。所有数值为虚构游戏尺度。每小时一步，72小时终局。计算保持简洁，中文文案有可读性。

## 核心数据与函数

基础工具 T.clamp(x,min=0,max=100)；T.noise(seed,hour,index,salt=0) 返回确定的 [0,1)；T.avg(array) 对数值数组取均值；T.sum(array)；T.clone(obj)。T.create(seed,scenarioId), T.step(s,action='wait') => 完全独立的新状态，T.score(s) => 0..100。主程序实现这些函数。s = {seed,scenarioId,hour,budget,score,weather,districts,edges,log,history,flags}；hour 初始0，结束为72；budget 初始约70，每6小时补给8，上限120；s.flags={} 可保存可序列化私有子系统字段。s.log 数组对象 {h,text}；history 每时刻 {h,score,power,water,food,road,flood,pop,budget} 其中资源为六区简单均值、pop总人数。

6 个地区，顺序固定。d={id:0..5,name,x,y,pop,initialPop,elev,coast,kind,power,water,food,road,flood,health,levee,generator,pump,stores,shelter}。x,y 是0..100地图坐标；elev 约 0.1..0.9，coast 0..1；kind 为 port/farm/civic/works/homes/hill 各一；pop 和 initialPop 为 100..2000 的虚构人数；power/water/food/road/health/levee/generator/pump/stores/shelter/flood 全部 0..100，其中 flood 越低越好，其他越高越好。s.edges=[[0,1],...] 无向图。weather={rain,wind,tide} 均0..100。事件日志可 T.note(s,text)。

## 分工（文件名前两位须对应任务号）

01 T.atlas(seed) => {districts,edges}，确保连通，地区和地形分布各有风格；初始化全部字段；不使用DOM。
02 T.weatherAt(seed,hour,scenarioId) => {rain,wind,tide}，连续演变可重现，不同情景的风暴差异显著。
03 T.hydrology(s) 就地更新六区 flood，由气候、地形、堤防、供电泵站、交通邻居水位联动；量级可在72小时内恢复。更新读取快照避免顺序偏差。
04 T.grid(s) 更新 power，发电机、工业核心、道路邻接、风和洪水影响，避免必然归零。
05 T.aquifer(s) 更新 water，供电、洪水、泵、邻区公共设施等，合理的供应与恢复。
06 T.harvest(s) 更新 food，农场、港口、stores、通行影响配送及消耗。stores 不做无上限积累。
07 T.mobility(s) 更新 road 并提供 T.route(s,a,b) => 地区 id 路径数组，基于实际道路状况做带权最短路径（风险惩罚）。可以返回空数组表示断开。
08 T.welfare(s) 更新 health、pop，低健康会引起离岛人口损失，人数单调不增加；shelter 缓冲，避免灾难性必然死亡叙事。防止加人口。
09 T.events(s) 在少量确定时刻产生可视事件影响（非每步刷屏），用 T.note。可见收益和代价，最多约8次，不能凭空改变时间/人口/score。
10 T.actions 为 [{id,label,cost,hint}]，第一个 wait 不干预 cost0，其余具体动作含堤防、泵站、发电机、配送、修路、安置，约6种；T.apply(s,id,target) 原地付费并实施（资金不足或未知指令不扣钱），返回 bool；以目标地区为单位，有实际影响，数值受限。T.step(s,action,target=0) 调用。简体中文。
11 T.scenarios 为正好3个不同情景 [{id,name,desc}]，id 分别 spring,gale,surge；T.configure(s) 按情景调整初始资源等，可查看 s.scenarioId。只在初始化执行。
12 T.assess(s) => 0..100 多维评分；T.debrief(s) => {title,text}，根据最脆弱指标、离岛人口等给具体总结。s.score 由主程序计算。实现简明。
13 T.drawMap(canvas,s,selected) 渲染精美的深海海图，基于6个地区坐标、道路、风暴与选中点，标签、洪水态可辨。T.hitMap(canvas,event,s) 由 clientX/Y 返回最近地区 id 或 -1。使用 canvas.width/height 内部分辨率；CSS显示可不等比；避免剪裁。地名由 DOM 辅助选项同样可选择。图内不要绘制图例/顶栏，界面已有。
14 T.drawTrend(canvas,history,compareHistory=null) 在浅纸底画清晰时间线，原方案深绿，比较方案橙色虚线，纵轴0-100，横轴0..72，绘制score；小屏清晰，首帧也显示标记。T.drawWeather(canvas,s) 用未来12h wind/tide 的确定性数据在深色面板绘两线（风橙、潮青），内含简洁图例。无 DOM 创建。
15 T.forecast(s,hours=12) => {low,mid,high,runs}，低中高为最终评分分位数、runs实际预测数量，不低于9个。克隆状态，在多个可能天气扰动（可改变 clone.seed，仅前瞻内）上以 wait 运行 T.step；包含真实基线；保证 low<=mid<=high，不改原状态，限制开销。T.step本身从不调用预测。
16 T.advise(s) => {id,target,label,reason,gain}；用 T.step(s,id,target) 和 wait 真正模拟预算允许的选项，未来6至12小时同一气候比较，以分数和其他风险选择；gain如实报告相对等待的预测分差，可为0。限制计算，T.step不会递归调用 advise。选项不能包含不存在 id 或地区。
17 T.compare(a,b) => {score,pop,budget,rows:[{label,a,b,unit}]}，b减a，有解释力的6-8行。T.compareText(a,b) => 一句中文，准确说明同一检验时刻下差异。输入为同一时刻的两个状态。
18 T.explain(s,i) => {headline,lines:[str,str,str]}，基于实际区数据解释风险和关联，具体易懂、面向游戏玩家；T.alerts(s) => string[] 最多三条简洁游戏提示。不要给现实防灾建议。
19 T.audit() => {passed,failed,details:[string,...]}。独立验证关键不变量，如三情景确定性、72小时范围、输入不变、道路路径、预算不足、无免费重复、分支公平。可信的测试，失败给细节，不要篡改其他模块。主程序实现 T.step(s,id,target=0) 每次步进1h。不要在载入模块时调用 audit。
20 负责玩家可读的科学说明与复盘功能：T.guide 为四条 {title,text}，分别说明反馈回路、预算、预测、对照；T.report(s) => 离线导出的中文纯文本回顾，含种子、情景、步数、关键指标/地区、事件。使用真实字段和数据。避免现实科学预测数值承诺。

协作采用同时开工。先等待全部20人接到任务，即 work/tide/crew/release.txt 出现，再在各自线程实作上面分配给你的模块。收到 release 是开始实现的信号。如果你先前已完成初稿，release 后请立即实测并改进你的模块，以真实的工作重叠来共同完成。每人写完模块后均需运行 node work/tide/stress.cjs NN（NN 替换成自己的两位任务号），该脚本在全部20个测试参与者和主引擎就绪后，会让大家同时运行互不重复的城市演化压力测试。脚本尚在制作时可先检查本模块、准备测试，必要时等待文件出现。脚本执行完毕后向主持人报告自己的测试结果。禁止代跑其他人的编号。请勿派生子智能体。
