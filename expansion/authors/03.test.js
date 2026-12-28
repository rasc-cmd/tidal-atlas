(function (T) {
  "use strict";

  const mission = T.missions["03"];
  const seed = 2351;
  const reaches = [0, 1, 3];
  function check(ok, description) {
    if (!ok) throw new Error("河口蓄洪湿地 · " + description);
  }
  const near = (a, b) => Math.abs(a - b) < 1e-8;
  const initial = T.createMission("03", seed);
  const standing = T.clone(initial);
  standing.weather.tide = 100;
  standing.m.storage[0] = 6;
  standing.districts[0].flood += 9;
  const riseBefore = standing.m.rise[0];
  mission.hourly(standing);
  check(near(standing.m.rise[0] - riseBefore, 9), "港区新增水量应进入分洪目标");
  mission.hourly(standing);
  check(near(standing.m.rise[0] - riseBefore, 9), "滞留水位不得重复抬高目标");
  standing.districts[0].flood -= 2;
  mission.hourly(standing);
  check(near(standing.m.rise[0] - riseBefore, 9), "落水时不应冲销此前的来水");
  const quotas = T.clone(initial);
  [0, 50, 100].forEach((rise, i) => { quotas.m.rise[reaches[i]] = rise; });
  check(mission.reading(quotas).includes("0.0/22.0、0.0/27.5、0.0/32.0"),
    "分洪目标应按各区来水独立折算，并夹在 22 至 32 格之间");
  const legacy = T.clone(initial);
  delete legacy.m.rise;
  delete legacy.m.lastFlood;
  delete legacy.m.sideFlow;
  let saved = legacy;
  while (saved.hour < 72) saved = T.step(saved);
  const fixedTargets = T.clone(saved);
  fixedTargets.m.rise = saved.districts.map(() => 100);
  check(near(T.progress(saved), T.progress(fixedTargets)) && Number.isFinite(T.progress(saved)),
    "旧存档应按固定的 32 格分洪目标继续计分");
  const invalid = T.clone(initial);
  for (const target of [-1, 2, 4, 5, 6, "1"]) {
    check(!mission.act(invalid, target), "内陆及无效目标应拒绝施工");
  }
  check(JSON.stringify(initial) === JSON.stringify(invalid), "施工失败须保留原状态");

  const branch = T.step(initial, "project", 1);
  check(initial.hour === 0 && initial.m.level[1] === 0, "项目必须保持分支隔离");
  check(branch.m.level[1] === 1 && branch.budget === initial.budget - mission.award.cost,
    "圩区闸口应提升一级且只扣一次费用");
  const maxed = T.step(branch, "project", 1);
  check(maxed.m.level[1] === 2, "第二级应可施工");
  check(JSON.stringify(T.step(maxed, "project", 1)) === JSON.stringify(maxed),
    "同一处闸口施工须有上限");

  const canal = T.clone(initial);
  canal.weather.tide = 100;
  for (const id of reaches) {
    canal.m.level[id] = 1;
    canal.districts[id].flood = 0;
  }
  canal.m.storage[0] = 17;
  canal.districts[0].flood = 20;
  const closed = T.clone(canal);
  closed.m.level[1] = closed.m.level[3] = 0;
  mission.hourly(closed);
  check(closed.m.sideFlow === 0 && closed.districts[0].flood === 20, "未修通的两翼不能接水");
  const reserved = T.clone(canal);
  reserved.m.level[3] = 0;
  reserved.m.storage[1] = 13;
  reserved.districts[1].flood = 30;
  mission.hourly(reserved);
  check(reserved.m.sideFlow === 0 && reserved.m.storage[1] < 17, "有本地涝情时应保留支汊的自用库容");
  mission.hourly(canal);
  check(near(canal.m.sideFlow, 1.2) && near(canal.m.diverted[0], 1.2) &&
    near(canal.districts[0].flood, 18.8), "港区支汊应按实过水量扣减积水");
  check(near(canal.m.storage[1], 0.6) && near(canal.m.storage[3], 0.6) &&
    canal.m.diverted[1] === 0 && canal.m.diverted[3] === 0, "两翼对分余水，不得重复记分");
  mission.hourly(canal);
  check(canal.log.filter(e => e.text.includes("港汊累计分洪")).length === 1,
    "支汊开始接水后应只记录一次阶段事件");

  // 高潮封住出口，流入的每一格水应能在区内和湿地两端对账。
  const crest = T.clone(branch);
  crest.weather.tide = 100;
  for (const d of crest.districts) d.flood = 18;
  const before = T.clone(crest);
  mission.hourly(crest);
  for (const id of reaches) {
    const gain = crest.m.storage[id] - before.m.storage[id];
    check(gain > 0 && near(gain, before.districts[id].flood - crest.districts[id].flood)
      && near(gain, crest.m.diverted[id] - before.m.diverted[id]), "分洪两端水量应相等");
  }
  for (const id of [2, 4, 5]) {
    check(crest.districts[id].flood === before.districts[id].flood, "内陆地区不应直接获得湿地分洪");
  }
  for (let i = 0; i < 100; i++) {
    for (const d of crest.districts) d.flood = 50;
    mission.hourly(crest);
  }
  const full = T.clone(crest);
  mission.hourly(crest);
  check(near(crest.m.diverted[1], full.m.diverted[1]), "满库高潮不应再分洪");
  check(crest.m.peakFlood[1] === full.m.peakFlood[1] &&
    near(crest.m.floodLoad[1] - full.m.floodLoad[1], crest.districts[1].flood - 10) &&
    mission.progress(crest) < mission.progress(full), "相同洪峰下长期积水应损失防护分");
  check(crest.log.filter(event => event.text.includes("湿地已经满库")).length === 1, "满库只通告一次");
  const falling = T.clone(full);
  falling.weather.tide = 50;
  mission.hourly(falling);
  check(near(falling.m.storage[1], full.m.storage[1]) && falling.m.diverted[1] > full.m.diverted[1],
    "满库低潮遇到来水时，退水腾出的格数仍可接纳新水");
  crest.weather.tide = 0;
  for (const d of crest.districts) d.flood = 0;
  mission.hourly(crest);
  check(crest.m.storage[1] < full.m.storage[1] && near(crest.m.diverted[1], full.m.diverted[1]),
    "低潮退库不计入分洪绩效");

  function run(targets, reloadAt = -1) {
    let s = T.createMission("03", seed);
    for (let hour = 0; hour < 72; hour++) {
      const target = hour % 6 === 0 ? targets[hour / 6] : undefined;
      s = target === undefined ? T.step(s) : T.step(s, "project", target);
      check(s.hour === hour + 1, "可用调度的时钟应前进");
      if (s.hour === reloadAt) s = JSON.parse(JSON.stringify(s));
      check(reaches.every(id => s.m.storage[id] >= 0 && s.m.storage[id] <= 6 + 11 * s.m.level[id]),
        "各河段不得超蓄");
    }
    return T.progress(s);
  }
  const wait = run([]);
  const port = run([0, 0]);
  const spread = run([0, 1, 3, 0, 1, 3]);
  check(wait < port && port < 70 && spread >= 70 && spread <= 100, "调度分布应影响达成情况");
  check(near(run([0, 1, 3, 0, 1, 3], 37), spread), "潮中读档并重演相同调度必须可重现");
})(globalThis.T);
