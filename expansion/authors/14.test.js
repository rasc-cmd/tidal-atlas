(function (T) {
  "use strict";

  const mission = T.missions["14"];
  const seed = 3462;
  function check(ok, label) {
    if (!ok) throw Error("群岛联合观测：" + label);
  }
  function run(stations) {
    let s = T.createMission("14", seed);
    let spent = 0;
    for (let h = 0; h < 72; h++) {
      const before = T.progress(s);
      let next = s;
      if (h % 6 === 0 && stations.length) {
        const target = stations[(h / 6) % stations.length];
        next = T.step(s, "project", target);
      }
      if (next.hour === h) next = T.step(s);
      else spent += mission.award.cost;
      check(next.hour === h + 1, "每回合应推进一小时");
      check(T.progress(next) >= before && T.progress(next) <= (h + 1) * 100 / 72 + 1e-8,
        "入档分须单调，且不能提前透支后续时段");
      check(next.m.precision.every(p => Number.isFinite(p) && p >= 0 && p <= 100),
        "仪器精度超出范围");
      s = next;
    }
    return {s, spent};
  }

  const start = T.createMission("14", seed);
  const target = 3;
  const local = T.clone(start);
  local.m.precision[target] = 40;
  check(mission.act(local, target), "精度偏低时可校准");
  check(local.m.precision[target] === 85 && local.budget === start.budget, "校准增量及统一扣费");
  check(local.m.precision.every((p, i) => i === target || p === start.m.precision[i]), "误校了邻站");
  for (const invalid of [-1, 6, 1.5, "length"]) {
    const before = JSON.stringify(local);
    check(mission.act(local, invalid) === false && before === JSON.stringify(local), "无效站号应无副作用");
  }
  for (const cause of ["road", "precision"]) {
    const blocked = T.clone(start);
    if (cause === "road") blocked.districts[target].road = 24;
    else blocked.m.precision[target] = 92;
    const original = JSON.stringify(blocked);
    check(mission.act(blocked, target) === false, "路断或仪器已准时应拒绝作业");
    check(original === JSON.stringify(blocked), "拒绝作业有副作用");
    check(original === JSON.stringify(T.step(blocked, "project", target)), "拒绝后推进时钟或扣费");
  }

  const sound = T.clone(start);
  const blind = T.clone(start);
  for (const s of [sound, blind]) {
    s.weather = {wind: 74, rain: 28, tide: 41};
    s.m.precision.fill(98);
    for (const d of s.districts) d.power = 100;
  }
  blind.m.precision[0] = blind.m.precision[3] = 0;
  const outage = T.clone(sound);
  outage.districts[0].power = outage.districts[3].power = 0;
  mission.hourly(sound);
  mission.hourly(blind);
  mission.hourly(outage);
  check(sound.m.stormSamples === 1 && blind.m.stormSamples === 0, "缺失整条海岸带时误报强风");
  check(sound.districts.every((d, i) => d.road > blind.districts[i].road), "风报未改善巡检");
  check(mission.progress(sound) > mission.progress(blind), "缺测未影响入档分");
  check(mission.progress(sound) > mission.progress(outage), "断电未削弱上报信号");
  check(sound.m.precision[0] < sound.m.precision[5], "同风况下海岸高暴露站应更快失准");
  const display = T.clone(start);
  display.m.precision.fill(90);
  display.m.precision[0] = 40;
  display.m.precision[3] = 10;
  for (const d of display.districts) d.power = 100;
  const hint = mission.reading(display);
  check(hint.includes("海岸带") && hint.includes(display.districts[0].name + "约增36")
    && hint.includes(display.districts[3].name + "约增18"), "单站校准信号增幅提示不准");

  function sample(wind, hour, coastVisit, worksVisit) {
    const s = T.clone(display);
    s.hour = hour;
    s.weather.wind = wind;
    s.m.precision[0] = s.m.precision[3] = 45;
    s.m.calibratedAt[0] = coastVisit;
    s.m.calibratedAt[3] = worksVisit;
    mission.hourly(s);
    return T.progress(s);
  }
  const oldStamp = -100;
  const pairedSample = sample(50, 30, 6, 18);
  const unpairedSample = sample(50, 30, oldStamp, 18);
  const liftInGale = pairedSample - unpairedSample;
  const liftInCalm = sample(49, 30, 6, 18) - sample(49, 30, oldStamp, 18);
  check(liftInGale > 10 * liftInCalm && liftInCalm > 0, "强风双站核读应比平风增益更大");
  check(sample(50, 31, 6, 18) === sample(50, 31, oldStamp, 18), "较早校准过期后仍得双站增益");
  check(unpairedSample === sample(50, 30, oldStamp, oldStamp), "单站校准误触发核读");
  const preview = T.clone(display);
  preview.hour = 18;
  preview.m.calibratedAt[0] = 12;
  const previous = JSON.stringify(preview);
  check(mission.reading(preview).includes("核读可至第36小时") && JSON.stringify(preview) === previous,
    "核读窗口预览误报、或提前写入校准记录");
  preview.hour = 36;
  preview.weather.wind = 70;
  check(mission.reading(preview).includes(preview.districts[3].name + "约增18")
    && !mission.reading(preview).includes("核读可至"), "下一小时将过期的核读被计入校准增幅");
  preview.hour = 70;
  preview.m.calibratedAt[0] = 64;
  check(mission.reading(preview).includes("核读可至第72小时"), "核读预览超过游戏终局");
  const legacy = T.clone(start);
  delete legacy.m.calibratedAt;
  delete legacy.m.pairedSamples;
  mission.hourly(legacy);
  check(Number.isFinite(mission.progress(legacy)) && mission.act(legacy, 0)
    && legacy.m.calibratedAt[0] === legacy.hour, "历史存档不能恢复校准记录");

  const idle = run([]);
  const port = run([0]);
  const tour = run([3, 4, 5]);
  check(T.progress(tour.s) >= 70, "跨带轮校未达到参考种子目标");
  check(T.progress(idle.s) < T.progress(port.s) && T.progress(port.s) < T.progress(tour.s),
    "单站与跨带策略缺少差异");
  check(tour.spent === 120 && tour.s.budget === 46, "轮校费用和余款不符");
  check(tour.s.m.stormSamples > idle.s.m.stormSamples, "轮校没有支撑强风合格报");
  const double = run([2, 4, 3, 0, 4, 2, 3, 0, 4, 2, 3, 0]);
  check(double.s.m.pairedSamples > 0 && double.s.m.pairedSamples <= double.s.m.stormSamples,
    "带双站记录的强风报数量不符");
  check(double.s.log.filter(row => row.text.includes("第一份带双站记录")).length === 1,
    "首次双站强风报应仅记一次");
  check(tour.s.m.pairedSamples === 0, "分带轮校未访问第二站，不应出现双站记录");
  const close = T.clone(tour.s);
  close.m.archive = 69.999;
  check(mission.reading(close).includes("69.99") && mission.reading(close).includes("低于"),
    "不足70分被四舍五入为达标");
})(T);
