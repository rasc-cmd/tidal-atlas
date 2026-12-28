(function () {
  "use strict";
  const id = "13";
  const seed = 3361;
  const mission = T.missions[id];
  function check(value, message) {
    if (!value) throw Error("群岛测绘队：" + message);
  }
  const start = T.createMission(id, seed);
  const startText = JSON.stringify(start);
  const work = T.step(start, "project", 0);
  check(JSON.stringify(start) === startText, "重设航标改变了上一步的状态");
  check(work.hour === 1 && work.budget === start.budget - mission.award.cost, "重设航标的耗时或收费错误");
  check(work.m.beacons[0] > 85, "修复后的航标未投入使用");
  const fitted = JSON.stringify(work);
  check(mission.act(work, 0) === false && JSON.stringify(work) === fitted, "重复重设应失败且不能改变状态");
  check(mission.act(work, -1) === false && JSON.stringify(work) === fitted, "无效地区不应改变状态");
  const atThreshold = T.clone(start);
  atThreshold.m.beacons.fill(85.01);
  check(mission.reading(atThreshold).includes("已就绪") && !mission.act(atThreshold, 0),
    "刚超过重设界限时，读数提示与行动许可不一致");
  atThreshold.m.beacons.fill(85);
  check(mission.reading(atThreshold).includes("可重设") && mission.act(atThreshold, 0),
    "恰好处于重设界限时，读数提示与行动许可不一致");

  const single = T.clone(start);
  const paired = T.clone(start);
  const [a, b] = start.edges[0];
  mission.act(single, a);
  mission.act(paired, a);
  mission.act(paired, b);
  single.weather.tide = paired.weather.tide = start.weather.tide + 2;
  mission.hourly(single);
  mission.hourly(paired);
  check(paired.m.charts[0] > single.m.charts[0], "配对航标未改善本航段的测绘");
  const far = start.edges.findIndex(edge => !edge.includes(b));
  check(far >= 0 && paired.m.charts[far] === single.m.charts[far], "重设航标影响了不相连的航段");
  check(paired.districts[b].road > single.districts[b].road, "航段改善未反馈至当地通行");
  const rising = paired.m.rising[0];
  check(rising > start.m.rising[0] && paired.m.falling[0] === start.m.falling[0],
    "涨潮观测应只更新涨潮测线");
  paired.weather.tide -= 4;
  mission.hourly(paired);
  check(paired.m.rising[0] === rising && paired.m.falling[0] > start.m.falling[0],
    "换潮后应转到落潮测线");
  const exactChart = paired.m.charts[0];
  mission.hourly(paired);
  check(paired.m.charts[0] === exactChart, "平潮不应凭空取得测线");

  const uneven = T.clone(start);
  uneven.m.rising.fill(90);
  uneven.m.falling.fill(30);
  uneven.m.beacons.fill(99);
  mission.hourly(uneven);
  check(Math.abs(uneven.m.charts[0] - 46.8) < 1e-9, "较弱测线的72%权重错误");
  check(mission.reading(uneven).includes("待落潮补测"), "强航标应提示低读数所缺的潮相");
  const slowRise = T.clone(start);
  const fastRise = T.clone(start);
  slowRise.m.beacons.fill(100);
  fastRise.m.beacons.fill(100);
  slowRise.m.previousTide = slowRise.weather.tide - 0.25;
  fastRise.m.previousTide = fastRise.weather.tide - 2.5;
  mission.hourly(slowRise);
  mission.hourly(fastRise);
  const gain = slowRise.m.rising[0] - start.m.rising[0];
  check(gain > 0 && Math.abs(10 * gain - (fastRise.m.rising[0] - start.m.rising[0])) < 1e-8,
    "临近转潮的观测应该渐弱");

  const rough = T.clone(start);
  const calm = T.clone(start);
  rough.weather.wind = rough.weather.tide = 95;
  calm.weather.wind = calm.weather.tide = 5;
  mission.hourly(rough);
  mission.hourly(calm);
  check(rough.m.beacons[a] < calm.m.beacons[a] && rough.m.charts[0] < calm.m.charts[0],
    "风潮未造成可观测的航标磨损及测绘损失");
  const powered = T.clone(start);
  const outage = T.clone(start);
  powered.districts[a].power = powered.districts[b].power = 100;
  outage.districts[a].power = 0;
  powered.weather.tide = outage.weather.tide = start.weather.tide - 2;
  mission.hourly(powered);
  mission.hourly(outage);
  check(powered.m.charts[0] > outage.m.charts[0], "两岸供电未参与测绘");

  const recovered = T.clone(start);
  recovered.m.charts.fill(90);
  recovered.m.rising.fill(90);
  recovered.m.falling.fill(90);
  recovered.m.beacons.fill(100);
  const beforeNotes = recovered.log.length;
  for (const hour of [11, 12, 13]) {
    recovered.hour = hour;
    mission.hourly(recovered);
  }
  check(recovered.log.length === beforeNotes + 1 && recovered.log.at(-1).h === 11,
    "全网复核的通告应在首次达标时出现一次");

  function sail(rotate) {
    let s = T.createMission(id, seed);
    let observedShifts = 0;
    for (let h = 0; h < 72; h++) {
      let next = s;
      if (rotate && h % 6 === 0) next = T.step(s, "project", Math.floor(h / 6) % s.districts.length);
      if (next.hour === s.hour) next = T.step(s);
      if (next.hour % 6 === 0) observedShifts += next.m.charts.filter(x => x >= 65).length;
      check(next.m.chartShifts === observedShifts, "达标航段班次记账错误");
      const readings = [...next.m.beacons, ...next.m.charts, ...next.m.rising, ...next.m.falling, T.progress(next)];
      check(readings.every(x => Number.isFinite(x) && x >= 0 && x <= 100), "状态读数越界");
      s = next;
    }
    return s;
  }
  const baseline = sail(false);
  const rotation = sail(true);
  check(T.progress(rotation) >= 70 && T.progress(baseline) < 70, "参考种子的轮巡与等待应产生不同结局");
  check(rotation.m.chartShifts > baseline.m.chartShifts, "轮巡没有增加达标航段班次");
  check(JSON.stringify(T.step(rotation)) === JSON.stringify(rotation), "终局后重复计入了班次");
  check(mission.reading(rotation).includes("已交班"), "终局读数仍在要求玩家调度");
  const underBudget = T.clone(start);
  underBudget.budget = mission.award.cost - 1;
  check(mission.reading(underBudget).includes("还缺1点预算"), "重设差额未出现在读数中");
  const legacy = T.clone(start);
  delete legacy.m.rising;
  delete legacy.m.falling;
  delete legacy.m.previousTide;
  const resumed = T.step(legacy);
  const fresh = T.step(start);
  for (const field of ["rising", "falling", "charts", "beacons"]) {
    check(JSON.stringify(resumed.m[field]) === JSON.stringify(fresh.m[field]), "旧版海图恢复后读数有误：" + field);
  }
}());
