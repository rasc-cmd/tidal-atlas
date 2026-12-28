(function (T) {
  "use strict";
  const check = (condition, message) => { if (!condition) throw Error("02 潮流储能班：" + message); };
  const near = (x, y) => Math.abs(x - y) < 1e-7;
  const start = T.createMission("02", 2250);
  const spec = T.missionOf(start);
  const first = T.step(start, "project", 4);
  check(first.hour === 1 && first.m.until === 8 && first.m.feeder === 4, "馈线未按八小时派班");
  check(first.budget === start.budget - spec.award.cost, "支出与挂牌价格不符");
  const before = JSON.stringify(first);
  check(!spec.act(first, 4) && JSON.stringify(first) === before, "同一馈线过早续班改变了状态");
  check(!spec.act(first, 6) && JSON.stringify(first) === before, "无效地区改变了状态");
  let lastShift = first;
  while (lastShift.hour < 6) lastShift = T.step(lastShift);
  const renewed = T.step(lastShift, "project", 4);
  check(renewed.hour === 7 && renewed.m.until === 14, "最后两小时不能按报价续班");
  while (lastShift.hour < 8) lastShift = T.step(lastShift);
  const nextShift = T.step(lastShift);
  check(near(lastShift.m.delivered[4], nextShift.m.delivered[4]) &&
    nextShift.m.delivered[0] > lastShift.m.delivered[0], "到期后馈线没有切回本港");
  const empty = T.clone(start);
  empty.budget = spec.award.cost - 1;
  check(JSON.stringify(T.step(empty, "project", 1)) === JSON.stringify(empty), "未付足成本也能派班");

  function singleTideStep(change, flood, battery, power) {
    const sample = T.clone(start);
    const district = sample.districts.find(d => d.kind === "port");
    district.flood = flood;
    district.power = power;
    sample.m.battery = battery;
    sample.weather.tide = sample.m.previousTide + change;
    spec.hourly(sample);
    return sample;
  }
  const slack = singleTideStep(0, 0, 0, 50);
  const rising = singleTideStep(6, 0, 0, 50);
  const falling = singleTideStep(-6, 0, 0, 50);
  const flooded = singleTideStep(6, 90, 0, 50);
  const full = singleTideStep(6, 0, 22, 100);
  check(slack.m.generated === 0 && T.sum(slack.m.delivered) === 0, "空电池在平潮凭空送电");
  check(rising.m.generated > 0 && near(rising.m.generated, falling.m.generated), "涨落潮不能双向供能");
  check(flooded.m.generated < rising.m.generated, "港区洪水没有削弱机组");
  check(full.m.battery === 22 && near(full.m.curtailed, full.m.generated), "电满且无需求时弃电有误");
  check(rising.districts[0].power > slack.districts[0].power, "交付的电未进入地区电网");

  function firstDelivery(road, power, hour = 0, target = 1) {
    const state = T.clone(start);
    state.hour = hour;
    spec.act(state, target);
    state.districts[target].road = road;
    state.districts[target].power = power;
    spec.hourly(state);
    return state.m.delivered[target];
  }
  check(firstDelivery(0, 25) < firstDelivery(100, 25), "维修车无法通行却仍可满负荷供电");
  check(firstDelivery(100, 95) === 0, "没有缺口的地区仍在消耗储能");
  check(firstDelivery(100, 86, 5, 1) > firstDelivery(100, 86, 17, 1), "农区晨峰未体现");
  check(firstDelivery(100, 86, 20, 4) > firstDelivery(100, 86, 8, 4), "住宅晚峰未体现");
  check(near(firstDelivery(100, 86, 5, 1), firstDelivery(100, 86, 29, 1)), "次日的同一时段需求漂移");

  function simulate(targets) {
    let s = start;
    for (let h = 0; h < 72; h++) {
      const dispatch = targets.length && h % 8 === 0;
      const target = dispatch ? targets[(h / 8) % targets.length] : 0;
      const n = T.step(s, dispatch ? "project" : "wait", target);
      const sent = T.sum(n.m.delivered) - T.sum(s.m.delivered);
      check(n.hour === h + 1 && near(n.m.battery + sent + n.m.curtailed - s.m.curtailed,
        s.m.battery + n.m.generated), "第 " + h + " 小时电量账不平");
      check(sent >= 0 && n.m.generated >= 0 && n.m.battery >= 0 && n.m.battery <= 22, "电池或送电越界");
      s = n;
    }
    return s;
  }
  const idle = simulate([]);
  const port = simulate([0]);
  const circuit = simulate([0, 1, 4, 2]);
  check(T.progress(idle) < T.progress(port) && T.progress(port) < 70, "守在单港可绕过跨区交付");
  check(port.budget === circuit.budget, "两套九班方案的开支不一致");
  check(T.progress(circuit) >= 70 && T.progress(circuit) > T.progress(port), "轮换未能兑现覆盖收益");
  check(circuit.m.curtailed < idle.m.curtailed, "有效调度未能减少弃电");
  check(spec.reading(circuit).includes("值班结束"), "终局仍展示未来班次");
  const schedule = new Map([[0, 1], [12, 5], [42, 4], [54, 2]]);
  let frugal = start;
  for (let hour = 0; hour < 72; hour++) {
    const target = schedule.get(hour);
    frugal = target === undefined ? T.step(frugal) : T.step(frugal, "project", target);
  }
  check(T.progress(frugal) >= 70 && frugal.m.delivered.filter(x => x >= 12).length === 5,
    "简报中的四班调度未达到五区覆盖或合约门槛");
  const nearGoal = T.clone(start);
  nearGoal.m.delivered[1] = 11.99;
  check(spec.reading(nearGoal).includes(nearGoal.districts[1].name + "还差 0.1 格"),
    "接近门槛时提示误报达标或遗漏地区");
  const handover = T.clone(start);
  handover.hour = 70;
  const unchanged = JSON.stringify(handover);
  check(spec.reading(handover).includes("未来 2 小时") && JSON.stringify(handover) === unchanged,
    "末班估算越过终局或改写了游戏");
  handover.districts.forEach(d => { d.power = 100; });
  check(spec.reading(handover).includes("当前供电已足"), "各区满电时仍建议购班");
  check(start.hour === 0 && T.sum(start.m.delivered) === 0, "分支试跑污染初始状态");
})(T);
