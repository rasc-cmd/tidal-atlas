(function (T) {
  "use strict";
  const mission = T.missions["11"];
  function verify(condition, message) {
    if (!condition) throw Error("梯田留春水：" + message);
  }
  const close = (a, b) => Math.abs(a - b) < 1e-8;
  const initial = T.createMission("11", 3159);
  const byKind = Object.fromEntries(initial.districts.map(d => [d.kind, d.id]));
  const {farm, civic, hill, port} = byKind;

  const training = T.clone(initial);
  const unchanged = JSON.stringify(training);
  verify(!mission.act(training, port), "港区不应有梯池扩建");
  verify(!mission.act(training, 6), "无效地区不应有梯池扩建");
  verify(JSON.stringify(training) === unchanged, "失败的扩建改变了状态");
  for (let i = 0; i < 3; i++) verify(mission.act(training, farm), "三级内扩建失败");
  const finished = JSON.stringify(training);
  verify(!mission.act(training, farm) && JSON.stringify(training) === finished, "三级上限失效");
  verify(training.budget === initial.budget, "预算应由核心统一扣除");
  verify(training.m.irrigated === 0 && training.m.detained === 0, "工程本身被计成实际供水");

  // 单独测试一次晴天放水。初始渠池有水，地表无水，不会发生回灌。
  const dry = T.clone(initial);
  dry.weather.rain = 0;
  for (const d of dry.districts) {
    d.flood = 0;
    d.road = 50;
  }
  dry.districts[farm].water = 20;
  dry.districts[farm].food = 30;
  const before = dry.m.pool.slice();
  mission.hourly(dry);
  const drawn = i => before[i] - dry.m.pool[i];
  const received = drawn(farm) + (drawn(civic) + drawn(hill)) * 0.70;
  verify(received > 0 && close(dry.m.irrigated, received), "送达量未扣除跨区输水损耗");
  verify(close(dry.districts[farm].water, 20 + received * 0.5), "农区供水增量失真");
  verify(close(dry.districts[farm].food, 30 + received * 0.18), "农区粮食增量失真");
  verify(dry.m.detained === 0, "晴天误计汛中拦蓄");

  // 饱和池没有余量可截流；只有真正从地表分过来的水才降低积涝。
  const storm = T.clone(initial);
  storm.weather.rain = 55;
  storm.m.pool[farm] = 5;
  storm.m.pool[civic] = 0;
  storm.districts[farm].flood = 12;
  storm.districts[civic].flood = 12;
  const closeNeighbour = T.clone(storm);
  closeNeighbour.districts[civic].flood = 0;
  mission.hourly(storm);
  mission.hourly(closeNeighbour);
  verify(storm.m.pool[farm] === 5 && storm.districts[farm].flood === 12, "满池仍然消除积涝");
  const diverted = 12 - storm.districts[civic].flood;
  verify(diverted > 0 && close(diverted, storm.m.pool[civic] - closeNeighbour.m.pool[civic]),
    "地表分洪与池内增量不守恒");
  verify(storm.m.irrigated === 0 && storm.m.detained > 0, "汛中拦蓄与旱时送田混计");

  // 三处正池全满后，只有上游溢水可以转入田边塘。转入不等于送田。
  const spill = T.clone(initial);
  mission.act(spill, farm);
  spill.weather.rain = 80;
  for (const i of [farm, civic, hill]) spill.m.pool[i] = 5 + 8 * spill.m.level[i];
  for (const d of spill.districts) d.flood = 0;
  const saturated = T.clone(spill);
  saturated.m.fieldPool = 4;
  const localOnly = T.clone(spill);
  localOnly.m.pool[hill] = 0;
  localOnly.m.pool[civic] = 0;
  mission.hourly(saturated);
  mission.hourly(localOnly);
  mission.hourly(spill);
  verify(close(spill.m.fieldPool, 0.55) && close(spill.m.relayed, spill.m.fieldPool), "一级跨池引水速率失效");
  verify(close(spill.m.detained, spill.m.relayed) && spill.m.irrigated === 0, "溢水重复计入拦蓄或送田");
  verify(saturated.m.fieldPool === 4 && saturated.m.relayed === 0, "田边塘满水仍接入溢流");
  verify(localOnly.m.relayed === 0, "农区本地溢水被误算成上游来水");
  const withoutTail = T.clone(spill);
  withoutTail.m.fieldPool = 0;
  withoutTail.weather.rain = spill.weather.rain = 0;
  mission.hourly(withoutTail);
  mission.hourly(spill);
  verify(spill.m.fieldPool === 0 && close(spill.m.irrigated - withoutTail.m.irrigated, 0.55), "旱时田边塘放水与送田量不符");

  const resumed = T.clone(initial);
  delete resumed.m.fieldPool;
  delete resumed.m.relayed;
  verify(!mission.reading(resumed).includes("NaN"), "旧场景读数出现空值");
  const resumedStep = T.step(resumed);
  const freshStep = T.step(initial);
  verify(Object.keys(freshStep.m).every(k => JSON.stringify(resumedStep.m[k]) === JSON.stringify(freshStep.m[k])),
    "旧场景续玩后田边塘状态不一致");

  for (const [scenario, floodQuota, waterQuota] of [["spring", 55, 67], ["gale", 62, 60], ["surge", 75, 39]]) {
    const contract = T.clone(initial);
    contract.scenarioId = scenario;
    contract.m.detained = floodQuota;
    contract.m.irrigated = waterQuota;
    const reading = mission.reading(contract);
    verify(close(mission.progress(contract), 100) && reading.includes("/" + floodQuota + " 格") &&
      reading.includes("/" + waterQuota + " 格"), "联约的任务量和读数不一致");
  }

  function season(turns) {
    let s = T.clone(initial);
    for (let h = 0; h < 72; h++) {
      const id = turns[h / 6];
      s = id === undefined || id === null ? T.step(s) : T.step(s, "project", id);
      verify(s.hour === h + 1, "试跑时钟停滞");
      verify(s.m.fieldPool >= -1e-8 && s.m.fieldPool <= 4 * s.m.level[farm] + 1e-8, "田边塘容量越界");
      for (const d of s.districts) {
        const stored = s.m.pool[d.id];
        verify(stored >= -1e-8 && stored <= 5 + 8 * s.m.level[d.id] + 1e-8, "池容越界");
      }
    }
    verify(s.log.filter(entry => entry.text.startsWith("梯")).length <= 2, "梯池事件重复");
    return s;
  }
  const early = [hill, farm, civic, hill, farm, civic];
  const wait = season([]);
  const split = season(early);
  const late = season([null, null, null, null, null, ...early]);
  const frugal = season([civic, farm, farm, farm, hill]);
  verify(T.progress(split) >= 70 && T.progress(wait) < 70, "参考种子的预算取舍失效");
  verify(T.progress(split) > T.progress(late) && split.budget === late.budget, "同额工程跨雨带调度失效");
  verify(T.progress(frugal) >= 70 && frugal.budget === split.budget + mission.award.cost,
    "简报的五班节支方案未达到交付条件");
  for (const site of [farm, civic, hill]) {
    verify(T.progress(season([site, site, site])) < 70, "单区连续扩满绕过了跨区调度");
  }
  verify(JSON.stringify(season(early)) === JSON.stringify(split), "同种子同策略不再可复现");
})(T);
