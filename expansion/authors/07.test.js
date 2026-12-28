(function () {
  "use strict";

  const m = T.missions["07"];
  const seed = 2755;
  function check(condition, message) {
    if (!condition) throw Error("桥头分流班 · " + message);
  }

  const atPort = T.createMission("07", seed);
  const initialState = JSON.stringify(atPort);
  const initialReading = m.reading(atPort);
  const borderline = T.clone(atPort);
  borderline.hour = 72;
  borderline.m.arrivals = 3888;
  borderline.m.onTime = 2721;
  check(T.progress(borderline) < 70, "差一辆才达标时须使用原始准点率判定");
  check(m.reading(borderline).includes("距验收还差 1 车"), "临界终局应显示准确的车辆缺口");
  borderline.m.onTime++;
  check(T.progress(borderline) >= 70, "多一辆准点车跨过七成后须能过关");
  check(m.reading(borderline).includes("已达到 2722 车的验收线"), "恰好达标时应显示整数验收线");
  check(initialReading.includes(atPort.districts[0].name) &&
    JSON.stringify(atPort) === initialState, "开局预告应指出接班桥区且保留模拟状态");
  const funded = T.step(atPort, "project", 0);
  check(JSON.stringify(atPort) === initialState && funded.budget === atPort.budget - m.award.cost &&
    funded.m.permit[0] === 17, "首次签牌只扣一次预算，且保留分支起点");
  const unfunded = T.clone(atPort);
  unfunded.budget = m.award.cost - 1;
  check(JSON.stringify(T.step(unfunded, "project", 0)) === JSON.stringify(unfunded),
    "预算差一点时不能发牌或前进时钟");
  check(!m.act(atPort, 6), "无效桥区不能签发");
  check(!m.act(atPort, "0"), "字符串不能充当桥区编号");
  check(m.act(atPort, 0), "首次签发应可用");
  const before = JSON.stringify(atPort);
  check(!m.act(atPort, 0) && JSON.stringify(atPort) === before, "重复签发应无副作用");

  // 单小时封闭路网。仅远端有空位时，牌照也不能将车直接送过去。
  const probe = T.clone(atPort);
  probe.hour = 1;
  probe.m.queue[0] = 23;
  for (const d of probe.districts) {
    d.road = 100;
    d.elev = 0.9;
    d.flood = 0;
    d.initialPop = 230;
  }
  probe.districts[1].road = 5;
  const preview = T.clone(probe);
  preview.hour = 0;
  preview.edges = [[0, 2]];
  preview.m.queue[0] = 0;
  check(m.reading(preview).includes("预计积压 0 车，邻桥最多可分担 0 车"),
    "本桥能全数准点通过时，不应把邻桥闲位报成可疏导的车流");
  preview.m.fullHours[0] = 4;
  check(m.reading(preview).includes("预计积压 1 车，邻桥最多可分担 1 车"),
    "本桥将轮检时应把短缺计入预告，分担量受实际车流限制");
  Object.assign(preview.districts[2], {road: 60, elev: 0.1, initialPop: 1150});
  preview.m.fullHours[2] = 4;
  check(m.reading(preview).includes("预计积压 1 车，邻桥最多可分担 0 车"),
    "邻桥将轮检时，应先从可外借桥位扣除检查占用");
  const sealed = T.clone(probe);
  sealed.edges = [[1, 2]];
  const exhausted = T.clone(probe);
  exhausted.edges = [[0, 1]];
  exhausted.m.queue[1] = 20;
  const open = T.clone(probe);
  open.edges = [[2, 0]];
  const broken = T.clone(open);
  broken.districts[2].road = 5;
  const flooded = T.clone(open);
  flooded.districts[0].flood = 56;
  flooded.districts[0].road = 84;
  for (const s of [sealed, exhausted, open, broken, flooded]) m.hourly(s);
  check(sealed.m.rerouted === 0 && exhausted.m.rerouted === 0, "无邻桥或邻桥满载不应分流");
  check(open.m.rerouted === 3, "互通的邻桥每小时最多接驳三车");
  check(open.m.lastDispatch.district === 0 && open.m.lastDispatch.trucks === 3 &&
    m.reading(open).includes("实际绕行 3 车"), "签牌后读数应能核对接班桥区的实绩");
  check(broken.m.rerouted === 0, "关闭引道应阻断通往邻桥的绕行");
  check(flooded.m.rerouted === 2, "淹水引道应降低接驳量");
  check(sealed.m.queue[0] - open.m.queue[0] === 3, "每辆绕行车只应消耗一次队列");
  check(open.m.onTime === sealed.m.onTime, "先到先行，积压车辆不能冒充准点");
  check(open.districts[0].road > sealed.districts[0].road, "队列缩短应减轻路面损耗");

  // 两处桥头同时借用同一邻桥；该邻桥本班可用的两个空位只能分配一次。
  const shared = T.clone(probe);
  shared.edges = [[0, 2], [2, 3]];
  shared.m.queue[3] = 50;
  shared.m.permit[3] = 1;
  shared.districts[2].road = 60;
  shared.districts[2].elev = 0.1;
  shared.districts[2].initialPop = 1150;
  const control = T.clone(shared);
  control.edges = [];
  m.hourly(shared);
  m.hourly(control);
  check(shared.m.rerouted === 2 && shared.m.queue[0] === control.m.queue[0] &&
    shared.m.queue[3] === control.m.queue[3] - 2, "共享余量应先分给积压更多的桥区");
  check(shared.m.lastDispatch.trucks === 0 && shared.m.rerouted > 0,
    "其他桥区绕行的车辆不可列入当前接班桥区实绩");
  check(shared.m.permit[3] === 0 && m.act(shared, 3), "最后一个持牌班次结束后应可续签");
  check(shared.m.fullHours[2] === 1 && control.m.fullHours[2] === 0,
    "借出的两个末班桥位应计入承载桥区的连续满载时数");

  const busy = T.clone(probe);
  busy.edges = [];
  busy.m.queue[0] = 200;
  // 旧存档进入新规则时，从当前时刻开始累计。
  delete busy.m.fullHours;
  delete busy.m.inspections;
  for (let hour = 1; hour <= 4; hour++) {
    busy.hour = hour;
    m.hourly(busy);
    check(busy.m.fullHours[0] === hour && busy.m.inspections === 0,
      "四个满载小时内应保持当班运力");
  }
  check(m.reading(busy).includes(busy.districts[0].name + "下小时轮检"),
    "预计轮检应提前一小时公开");
  const unchecked = T.clone(busy);
  unchecked.m.fullHours[0] = 0;
  busy.hour = unchecked.hour = 5;
  m.hourly(busy);
  m.hourly(unchecked);
  check(busy.m.queue[0] === unchecked.m.queue[0] + 3 &&
    busy.m.fullHours[0] === 0 && busy.m.inspections === 1,
    "轮检只占当小时三个桥位，结束后重新累计");
  busy.m.fullHours[0] = 3;
  busy.m.queue[0] = 0;
  busy.hour = 7;
  m.hourly(busy);
  check(busy.m.fullHours[0] === 0 && busy.m.inspections === 1, "有空位应打断连续满载");
  const closedForFlood = T.clone(probe);
  closedForFlood.districts[0].road = 0;
  closedForFlood.m.fullHours[0] = 4;
  m.hourly(closedForFlood);
  check(closedForFlood.m.rerouted === 0 && closedForFlood.m.inspections === 1 &&
    closedForFlood.log.some(entry => entry.text.includes("实际占用 0 个桥位")),
    "封桥时照常完成轮检，日志不应虚报实际容量损失");

  function run(dispatch) {
    let s = T.createMission("07", seed);
    const shifts = [0, 2, 4, 0, 3, 1];
    while (s.hour < 72) {
      const beforeHour = s.hour;
      const completed = s.m.inspections;
      const due = s.m.fullHours.filter(n => n === 4).length;
      const target = shifts[Math.floor(beforeHour / 6) % 6];
      const act = dispatch && beforeHour % 6 === 0;
      s = act ? T.step(s, "project", target) : T.step(s);
      check(s.hour === beforeHour + 1, "参考种子每个班次应能支付调度");
      check(s.m.onTime + T.sum(s.m.queue) <= s.m.arrivals, "准点车与尚未过桥的车不可重复记账");
      check(s.m.queue.every(n => Number.isInteger(n) && n >= 0), "排队车辆必须是非负整数");
      check(s.m.inspections === completed + due &&
        s.m.fullHours.every(n => Number.isInteger(n) && n >= 0 && n <= 4),
        "实际每小时轮检次数应与上一小时预告的桥区数一致");
    }
    return s;
  }
  const idle = run(false);
  const managed = run(true);
  const queueNotices = idle.log.filter(entry => entry.text.includes("候车场"));
  check(queueNotices.length === 1 && idle.m.longestQueue >= Math.max(...idle.m.queue),
    "首次积压应仅提醒一次，历史峰值应覆盖终局各桥队列");
  check(m.reading(managed).includes(managed.m.onTime + "/" + managed.m.arrivals),
    "终局读数应能对照车辆登记数");
  check(idle.m.arrivals === managed.m.arrivals, "同种子两种策略的货运需求须相同");
  check(managed.m.rerouted > 0 && idle.m.rerouted === 0, "干预应改变绕行量");
  check(T.progress(idle) < 70 && T.progress(managed) >= 70, "按班次调度应能达到合约门槛");
})();
