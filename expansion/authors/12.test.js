(() => {
  "use strict";

  const mission = T.missions["12"];
  const initial = T.createMission("12", 3260);
  function check(ok, message) {
    if (!ok) throw Error("六区同一本账：" + message);
  }

  const before = JSON.stringify(initial);
  const booked = T.step(initial, "project", 4);
  check(JSON.stringify(initial) === before, "排班更改了原始状态");
  check(booked.hour === 1 && booked.budget === initial.budget - mission.award.cost, "排班费用或时点有误");
  check(booked.m.shifts[4] === 11, "首小时未计入班次");
  const rejected = T.step(booked, "project", 4);
  check(JSON.stringify(rejected) === JSON.stringify(booked), "重叠班次没有原样退回");
  const invalid = T.clone(initial);
  check(!mission.act(invalid, 6) && !mission.act(invalid, "1") && JSON.stringify(invalid) === before,
    "无效目标改变了排班");

  const isolated = T.clone(initial);
  const supplied = T.clone(initial);
  for (const s of [isolated, supplied]) {
    s.districts.forEach(d => { d.stores = 0; d.road = 100; });
    s.districts[0].water = 30;
    mission.act(s, 0);
  }
  supplied.districts[3].stores = 80;
  const disconnected = T.clone(supplied);
  disconnected.edges = disconnected.edges.filter(([a, b]) => a !== 0 && b !== 0);
  const closed = T.clone(supplied);
  closed.districts[3].road = 0;
  const display = T.clone(disconnected);
  display.m.debt[0] = 60;
  display.m.shifts[0] = 0;
  const displayBefore = JSON.stringify(display);
  check(mission.reading(display).includes("无法送货") && JSON.stringify(display) === displayBefore,
    "读数应标出欠账区的断供且保持原状态");
  mission.hourly(isolated);
  mission.hourly(supplied);
  mission.hourly(disconnected);
  mission.hourly(closed);
  check(supplied.districts[3].stores < 80 && supplied.districts[0].water > isolated.districts[0].water,
    "援助没有跨区出库并送达最低的一项供给");
  check(supplied.m.debt[0] < isolated.m.debt[0], "物资送达后欠账没有改善");
  check(disconnected.districts[3].stores === 80 && closed.districts[3].stores === 80,
    "断路或断连时仍把邻区物资运走");

  const competing = T.clone(initial);
  competing.edges = [[2, 0], [2, 1]];
  competing.districts.forEach(d => { d.stores = 0; d.road = 100; });
  competing.districts[2].stores = 18;
  competing.m.debt[0] = 0;
  competing.m.debt[1] = 40;
  mission.act(competing, 0);
  mission.act(competing, 1);
  const soloLow = T.clone(competing);
  soloLow.m.shifts[1] = 0;
  const soloHigh = T.clone(competing);
  soloHigh.m.shifts[0] = 0;
  for (const s of [competing, soloLow, soloHigh]) mission.hourly(s);
  check(competing.districts[2].stores >= 15 && competing.m.debt[1] === soloHigh.m.debt[1],
    "多个班次争用仓库时未按欠账次序发货");
  check(competing.districts[2].stores < soloLow.districts[2].stores, "后续班次未分得剩余物资");

  const hub = T.clone(initial);
  hub.edges = [[0, 1], [0, 2]];
  hub.districts.forEach(d => { d.stores = 0; d.road = 100; d.water = 30; });
  hub.districts[1].stores = 80;
  hub.m.debt = [4, 40, 30, 8, 8, 8];
  mission.act(hub, 0);
  const busier = T.clone(hub);
  busier.m.debt[0] = 4.01;
  const isolatedLane = T.clone(hub);
  isolatedLane.districts[2].road = 0;
  const atThreshold = T.clone(hub);
  atThreshold.m.debt[2] = 10;
  for (const s of [hub, busier, isolatedLane, atThreshold]) mission.hourly(s);
  const cargo = 80 - hub.districts[1].stores;
  const received = (hub.districts[0].water + hub.districts[2].water - 60) / 1.2;
  check(hub.m.relayTotal > 0 && hub.districts[2].water > 30 && hub.districts[1].water === 30,
    "跨区转送应抵达有欠账的空班邻区，不能把货退送给发货仓");
  check(Math.abs(cargo - received) < 1e-9 && Math.abs(cargo - 1.8) < 1e-9,
    "转送前后到货总量须与本次出库一致");
  check([busier, isolatedLane, atThreshold].every(s => s.m.relayTotal === 0 && s.districts[2].water === 30),
    "本区积欠、断路或邻区欠账不足时不应转送");
  const symmetric = T.clone(initial);
  symmetric.edges = [[2, 0], [1, 0], [0, 3]];
  symmetric.districts.forEach(d => { d.stores = 0; d.road = 100; });
  symmetric.districts[1].stores = 65;
  symmetric.districts[2].stores = 80;
  symmetric.m.debt = [0, 35, 35, 35, 0, 0];
  symmetric.m.unservedHours[1] = 15;
  mission.act(symmetric, 0);
  const reversed = T.clone(symmetric);
  reversed.edges = reversed.edges.reverse().map(([a, b]) => [b, a]);
  for (const s of [symmetric, reversed]) mission.hourly(s);
  check(JSON.stringify(symmetric.districts) === JSON.stringify(reversed.districts) &&
    JSON.stringify(symmetric.m) === JSON.stringify(reversed.m), "无向边排列改变了同运力仓库或同欠账转送的结果");
  check(symmetric.districts[2].stores < 80 && symmetric.districts[1].stores === 65,
    "运力相同时应先从库存充足的邻仓出货");
  check(symmetric.m.unservedHours[1] === 0 && symmetric.m.unservedHours[3] === 1,
    "邻班转送到货后应解除该区等候计时");
  const restored = T.clone(initial);
  delete restored.m.unservedHours;
  delete restored.m.lastGapNotice;
  delete restored.m.relayTotal;
  check(T.step(restored).m.unservedHours.length === 6, "先前版本的存档无法续算");
  const overdue = T.clone(initial);
  overdue.m.debt = [35, 0, 0, 0, 0, 0];
  overdue.m.unservedHours[0] = 10;
  overdue.hour = 23;
  mission.hourly(overdue);
  check(overdue.log.every(e => !e.text.startsWith("久候清单")), "久候提醒提前一小时");
  overdue.hour++;
  mission.hourly(overdue);
  check(overdue.log.some(e => e.h === 24 && e.text.startsWith("久候清单") &&
    e.text.includes(overdue.districts[0].name) && e.text.includes("12小时")), "第十二个无货小时未标出欠账区");

  const even = T.clone(initial);
  const uneven = T.clone(initial);
  even.m.debt.fill(10);
  uneven.m.debt = [0, 0, 0, 0, 10, 50];
  check(T.progress(even) > T.progress(uneven), "总欠账相等时没有反映最难获助地区");
  const longWait = T.clone(even);
  longWait.m.meanWorst = even.m.meanWorst + 8;
  check(T.progress(longWait) < T.progress(even), "结算遗漏了居民先前等待支援的时间");

  let waiting = initial;
  let shared = initial;
  let single = initial;
  let cumulativeWorst = 0;
  for (let hour = 0; hour < 72; hour++) {
    waiting = T.step(waiting);
    shared = hour % 6 === 0 ? T.step(shared, "project", (hour / 6) % 6) : T.step(shared);
    single = hour % 12 === 0 ? T.step(single, "project", 0) : T.step(single);
    cumulativeWorst += Math.max(...shared.m.debt);
    check(Math.abs(shared.m.meanWorst - cumulativeWorst / (hour + 1)) < 1e-9, "历时欠账均值计算有误");
    for (const s of [waiting, shared, single]) {
      check(s.hour === hour + 1, "自测策略未按时步进");
      check(s.m.debt.every(d => Number.isFinite(d) && d >= 0 && d <= 60), "欠账越界");
      check(s.m.shifts.every(h => Number.isInteger(h) && h >= 0 && h <= 12), "班次时长越界");
    }
  }
  check(T.progress(shared) >= 70, "基准种子轮供结果低于合约门槛");
  check(T.progress(single) < 70 && T.progress(waiting) < T.progress(single), "单区持续投入掩盖了其他区欠账");
  check(shared.log.filter(line => line.text.startsWith("六区对账")).map(line => line.h).join(",") === "24,48,72",
    "跨区对账日志时点有误");
  check(shared.log.filter(line => line.text.startsWith("首次转送")).length === 1, "首次转送事件记录次数错误");
  const notices = waiting.log.filter(line => line.text.startsWith("久候清单"));
  check(notices.length >= 1 && notices.length <= 3 && notices[0].h >= 12 &&
    notices.every((line, i) => i === 0 || line.h - notices[i - 1].h >= 24), "久候提醒触发时间异常");
  check(mission.reading(shared).includes("六区结账") && mission.reading(shared).includes(shared.m.meanWorst.toFixed(1)),
    "终局读数应显示历时欠账结算");
})();
