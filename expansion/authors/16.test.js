(function () {
  "use strict";

  const start = () => T.createMission("16", 3664);
  const mission = T.missions["16"];

  function check(test, label) {
    if (!test) throw new Error("16 工坊排程：" + label);
  }

  function checkRejected(s, target) {
    const before = JSON.stringify(s);
    check(mission.act(s, target) === false, "无效排班须拒绝");
    check(JSON.stringify(s) === before, "拒绝排班后须保留原状态");
  }

  const order = start();
  checkRejected(order, -1);
  checkRejected(order, "1");
  order.m.pending[4] = 0;
  checkRejected(order, 4);
  const initial = JSON.stringify(order);
  const shift = T.step(order, "project", 2);
  check(JSON.stringify(order) === initial, "首次驻班须保留输入");
  check(shift.hour === 1 && shift.budget === order.budget - 9, "成功派班只付一次费用");
  check(shift.m.crew === 2 && shift.m.remaining === 2, "第一小时后余下两小时");
  checkRejected(shift, 3);
  const idle = T.step(T.step(shift));
  check(idle.m.crew === -1 && idle.m.remaining === 0, "第三小时结束后应允许再次派班");
  const short = start();
  short.budget = 8;
  check(JSON.stringify(T.step(short, "project", 0)) === JSON.stringify(short), "差一点预算也须保留整个状态");

  const dry = start();
  dry.m.parts = 0;
  const works = dry.districts.find(d => d.kind === "works");
  works.power = 0;
  const powered = T.clone(dry);
  powered.districts[works.id].power = 100;
  mission.hourly(dry);
  mission.hourly(powered);
  const output = s => s.m.parts + T.sum(s.m.filled);
  check(output(powered) > output(dry) && output(dry) >= 0, "工坊供电须提高实际备件产出");

  const lastBox = start();
  const workshop = lastBox.districts.find(d => d.kind === "works");
  workshop.stores = 0.04;
  lastBox.m.parts = 0;
  const backlog = T.sum(lastBox.m.pending);
  const unsupplied = T.clone(lastBox);
  unsupplied.districts[workshop.id].stores = 0;
  mission.hourly(unsupplied);
  const requests = T.sum(unsupplied.m.pending);
  check(requests > backlog && T.sum(unsupplied.m.filled) === 0, "停产仍须记录报修需求");
  mission.hourly(lastBox);
  check(Math.abs(output(lastBox) - 0.1) < 1e-9 && workshop.stores === 0, "末批备件不能超出可用原料");
  check(Math.abs(T.sum(lastBox.m.pending) + T.sum(lastBox.m.filled) - requests) < 1e-9,
    "新单和旧单都须进入交付或积单记录");
  mission.hourly(lastBox);
  check(Math.abs(output(lastBox) - 0.1) < 1e-9, "原料耗尽后停产");
  const full = start();
  full.m.parts = 10;
  const reserve = full.districts[workshop.id].stores;
  mission.hourly(full);
  check(full.districts[workshop.id].stores === reserve, "成品满仓时应保留原料");

  const blocked = start();
  blocked.m.pending[0] = 20;
  blocked.districts[0].road = 8;
  blocked.districts[0].power = 30;
  mission.act(blocked, 0);
  const clear = T.clone(blocked);
  clear.districts[0].road = 90;
  mission.hourly(blocked);
  mission.hourly(clear);
  check(clear.m.filled[0] > blocked.m.filled[0], "通畅道路须提高实际交付量");
  check(blocked.districts[0].road > 8 && blocked.districts[0].power > 30, "维修交付须回补道路和供电");

  const network = start();
  network.edges = [[0, 1], [0, 2], [1, 5]];
  network.m.pending = [0.6, 5, 4, 1, 1, 20];
  for (const d of network.districts) d.road = 100;
  mission.act(network, 0);
  const oneClosed = T.clone(network);
  oneClosed.districts[1].road = 5;
  const allClosed = T.clone(oneClosed);
  allClosed.districts[2].road = 5;
  const busy = T.clone(network);
  busy.m.pending[0] = 30;
  const routineOnly = T.clone(network);
  routineOnly.m.crew = -1;
  routineOnly.m.remaining = 0;
  const legacy = T.clone(network);
  delete legacy.m.relayed;
  delete legacy.m.lastRelay;
  const tied = T.clone(network);
  tied.m.pending[2] = tied.m.pending[1];
  tied.districts[2].flood = tied.districts[1].flood;
  tied.districts[2].coast = tied.districts[1].coast;
  const reversed = T.clone(tied);
  reversed.edges.reverse();
  mission.hourly(tied);
  mission.hourly(reversed);
  check(tied.m.lastRelay.to === 1 && reversed.m.lastRelay.to === 1,
    "同量邻区按编号取舍，列出道路的次序不应改变结果");
  for (const s of [network, oneClosed, allClosed, busy, routineOnly]) mission.hourly(s);
  check(network.m.pending[0] === 0 && network.m.relayed > 0, "清完驻区工单后方可转交");
  check(network.m.relayed === network.m.filled[1] && network.m.filled[2] === 0,
    "通路上应选择可消化积单较多的一处邻区");
  check(Math.abs(output(network) - output(routineOnly)) < 1e-9,
    "转交备件必须从同一份库存扣除，一份只能签收一次");
  check(network.m.relayed <= (2.75 - network.m.filled[0]) * 0.5 + 1e-9,
    "转场不可超出剩余工时的一半");
  check(oneClosed.m.filled[1] === 0 && oneClosed.m.filled[2] > 0, "封路时须改送其他直连区");
  check(allClosed.m.relayed === 0 && busy.m.relayed === 0, "无通路或驻区积单未清时应停止转交");
  check(network.m.lastRelay.to === 1 && network.m.lastRelay.from === 0 &&
    network.m.lastRelay.delivered === network.m.filled[1], "显示的转交去向和份额应与实际签收相符");
  const smallReceipt = T.clone(network);
  smallReceipt.m.lastRelay.delivered = 0.002;
  check(mission.reading(smallReceipt).includes("不足0.01份"), "微量实际交付不应显示为零");
  check(mission.reading(legacy).includes(legacy.districts[0].name), "旧状态也应显示当前排班");
  mission.hourly(legacy);
  check(legacy.m.relayed === network.m.relayed && legacy.m.lastRelay.to === 1,
    "旧状态初次发生转交时应补齐记录");

  function run(pick) {
    let s = start();
    for (let h = 0; h < 72; h++) {
      const target = h % 6 === 0 ? pick(s) : -1;
      const next = target < 0 ? T.step(s) : T.step(s, "project", target);
      s = next.hour === h ? T.step(s) : next;
      check(s.hour === h + 1, "等待与派班均须推进一小时");
      check(s.m.parts >= 0 && s.m.parts <= 10 && s.m.pending.every(n => n >= 0), "库存和积单须保持范围");
      check(T.progress(s) >= 0 && T.progress(s) <= 100, "履约度须保持范围");
    }
    return s;
  }
  const baseline = run(() => -1);
  const portOnly = run(() => 0);
  const busiest = s => s.m.pending.indexOf(Math.max(...s.m.pending));
  const dispatched = run(busiest);
  check(T.progress(baseline) < 70 && T.progress(dispatched) >= 70, "参考种子须体现派班收益并可达成合约");
  check(T.progress(dispatched) > T.progress(portOnly), "按需求调度须优于始终派给同一区");
  check(mission.reading(portOnly).includes(portOnly.m.relayed.toFixed(2)),
    "终局回顾应列出三天真实累计转交量");
  check(JSON.stringify(dispatched) === JSON.stringify(run(busiest)), "相同排班和种子须可重放");
  let lastHour = start();
  while (lastHour.hour < 71) lastHour = T.step(lastHour);
  const finalShift = T.step(lastHour, "project", busiest(lastHour));
  check(finalShift.hour === 72 && finalShift.m.crew === -1, "终局时末班应已结算");
  checkRejected(finalShift, busiest(finalShift));
}());
