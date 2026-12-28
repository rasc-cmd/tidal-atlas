(function () {
  "use strict";

  const mission = T.missions["19"];
  const seed = 3967;
  const tolerance = 1e-8;
  const fresh = () => T.createMission("19", seed);
  function check(value, explanation) {
    if (!value) throw new Error("旧件再上岗：" + explanation);
  }

  const state = fresh();
  const original = JSON.stringify(state);
  const work = T.step(state, "project", 0);
  check(work.hour === 1 && work.budget === state.budget - 9, "收件应推进一小时并扣款一次");
  check(work.m.queue[0] > state.m.queue[0], "有效的回收批次应进入所选工棚");
  check(JSON.stringify(state) === original, "收件改变了分支起点");
  const poor = fresh();
  poor.budget = 8;
  check(JSON.stringify(T.step(poor, "project", 0)) === JSON.stringify(poor), "差一点预算时不应收件或推进时间");
  check(mission.reading(poor).includes("还差 1 点预算"), "预算不足时仍然提示立即出队");

  const batch = fresh();
  batch.m.scrap[2] = 11.9;
  batch.m.queue[2] = 10.5;
  const total = batch.m.scrap[2] + batch.m.queue[2];
  check(mission.act(batch, 2), "尚有整件库位时应当受理");
  check(batch.m.queue[2] === 11.5 && Math.abs(total - batch.m.scrap[2] - batch.m.queue[2]) < tolerance,
    "单次收件应为整件并守恒，不能超过工棚上限");
  const full = JSON.stringify(batch);
  check(!mission.act(batch, 2) && !mission.act(batch, -1) && JSON.stringify(batch) === full,
    "剩余半个库位或目标无效时不得改动记录");
  batch.m.scrap[1] = 0.5;
  const empty = JSON.stringify(batch);
  check(!mission.act(batch, 1) && JSON.stringify(batch) === empty, "没有完整旧件时应拒收");

  const slow = fresh();
  slow.m.queue[1] = 8;
  slow.districts[1].power = 0;
  slow.districts[1].road = 0;
  slow.districts[1].flood = 90;
  const fast = T.clone(slow);
  fast.districts[1].power = 100;
  fast.districts[1].road = 100;
  fast.districts[1].flood = 0;
  const pump = slow.districts[1].pump;
  mission.hourly(slow);
  mission.hourly(fast);
  check(fast.m.fixed[1] > slow.m.fixed[1] && fast.m.scrap[1] > slow.m.scrap[1],
    "供电和道路应影响产出，洪水应损耗露天旧件");
  check(slow.districts[1].pump > pump && fast.districts[1].pump > slow.districts[1].pump,
    "实际完工的零件应当改善本区设施");
  const filled = fresh();
  filled.m.fixed[0] = filled.m.quota[0];
  const reached = T.progress(filled);
  filled.m.fixed[0] += 100;
  check(Math.abs(reached - T.progress(filled)) < tolerance, "超额完工必须实际运达才能抵扣邻区订单");

  function rackFixture(hour, road) {
    const s = fresh();
    s.hour = hour;
    s.edges = [[0, 2], [2, 4]];
    s.m.spares[0] = 4;
    s.m.fixed[0] = s.m.quota[0] + 4;
    s.m.queue.fill(0);
    s.districts.forEach(d => { d.road = road; });
    return s;
  }

  const betweenTrucks = rackFixture(5, 80);
  mission.hourly(betweenTrucks);
  check(T.sum(betweenTrucks.m.received) === 0, "非发车时刻不得运送货架余件");
  const forecast = mission.reading(betweenTrucks);
  check(forecast.includes("第 6 小时") && forecast.includes(betweenTrucks.districts[2].name) &&
    forecast.includes("送 3 件"), "面板应按当前道路和订单预告下个班次、邻区和运量");
  const nearlyFull = rackFixture(5, 80);
  nearlyFull.m.spares[0] = 4.9;
  nearlyFull.m.queue[0] = 9;
  mission.hourly(nearlyFull);
  check(nearlyFull.m.spares[0] === 5, "超额件填满货架后只能留存五件");
  const closed = rackFixture(6, 59);
  mission.hourly(closed);
  check(T.sum(closed.m.received) === 0, "通行不足的路段不能发送互助件");
  check(mission.reading(closed).includes("暂时没有通路"), "路段关闭时不能预告车辆发往邻区");
  const open = rackFixture(6, 80);
  mission.hourly(open);
  check(open.m.received[2] === 3 && open.m.received[4] === 0, "余件应按道路载量送往直接邻区");
  check(Math.abs(betweenTrucks.m.spares[0] - open.m.spares[0] - 3) < tolerance, "发车前后货架扣件与签收不符");
  open.hour = 12;
  open.m.spares[0] = 5;
  mission.hourly(open);
  check(open.m.received[2] === Math.floor(open.m.quota[2] / 4), "援件累计量不能超过本区订单四分之一");
  check(open.log.filter(row => row.text.includes("首批互助件")).length === 1,
    "实际运达的首批互助件只应记入日志一次");
  const planned = rackFixture(6, 80);
  planned.edges = [[0, 1], [0, 2]];
  planned.m.fixed[1] = planned.m.quota[1] - 4;
  planned.m.queue[1] = 5;
  const reversed = T.clone(planned);
  reversed.edges.reverse();
  mission.hourly(planned);
  mission.hourly(reversed);
  check(planned.m.received[2] === 3 && planned.m.received[1] === 0,
    "在修件已能填满订单时，车队应支援另一邻区");
  check(JSON.stringify(planned.m.received) === JSON.stringify(reversed.m.received),
    "调换道路记录顺序不应改变同一批物资的去向");
  const legacy = fresh();
  delete legacy.m.spares;
  delete legacy.m.received;
  const resumed = T.step(legacy);
  check(resumed.hour === 1 && resumed.m.spares.length === 6 && resumed.m.received.length === 6,
    "旧存档应从空互助货架继续");

  function simulate(genes) {
    let s = fresh();
    let discarded = 0;
    for (let h = 0; h < 72; h++) {
      const next = T.policyStep(s, genes).state;
      check(next.hour === h + 1, "情景时钟异常");
      for (let i = 0; i < 6; i++) {
        check(next.m.queue[i] >= -tolerance && next.m.queue[i] <= 12 + tolerance, "工棚容量越界");
        check(next.m.fixed[i] >= s.m.fixed[i], "完工记录倒退");
        check(next.m.spares[i] >= -tolerance && next.m.spares[i] <= 5 + tolerance,
          "互助货架超出容量");
        check(Number.isInteger(next.m.received[i]) && next.m.received[i] >= s.m.received[i] &&
          next.m.received[i] <= next.m.quota[i] / 4, "邻区签收件数越界");
      }
      const delivered = T.progress(next) * T.sum(next.m.quota) / 100;
      const overflow = T.sum(next.m.fixed) - delivered - T.sum(next.m.spares);
      check(overflow + tolerance >= discarded, "已交付、架存、架满损耗三项必须与完工总量守恒");
      discarded = overflow;
      s = next;
    }
    return s;
  }

  const wait = simulate(Array(12).fill(0));
  const port = simulate(Array(12).fill(84));
  const tourGenes = Array.from({ length: 12 }, (_, i) => i < 6 ? 84 + i : 0);
  const tour = simulate(tourGenes);
  check(T.progress(wait) < T.progress(port) && T.progress(port) < 70,
    "单区收件应能改善本区，但无法包揽六区订单");
  check(T.progress(tour) >= 70, "参考种子的六区巡收未能交付七成订单");
  check(tour.log.filter(row => row.text.includes("翻修完成度已达七成")).length === 1, "七成里程碑应只通知一次");
  check(JSON.stringify(tour) === JSON.stringify(simulate(tourGenes)), "相同调度未能复现");
  check(mission.reading(tour).includes("截止"), "终场提示仍在安排新任务");
  const late = fresh();
  late.hour = 71;
  late.m.queue.fill(3);
  check(mission.reading(late).includes("先等"), "现有订单已占满最后一小时，不能再推荐送修");
  const covered = fresh();
  covered.hour = 16;
  covered.m.fixed = covered.m.quota.map(value => value - 2);
  covered.m.queue.fill(0);
  check(mission.reading(covered).includes("先等"), "居民自行送件已能完成订单，不宜再派付费车队");
})();
