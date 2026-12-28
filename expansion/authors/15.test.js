(function (T) {
  'use strict';

  function check(condition, message) {
    if (!condition) throw new Error('分仓调拨：' + message);
  }

  function atHour(s, hour) {
    while (s.hour < hour) s = T.step(s);
    return s;
  }

  function play(seed, chooseTarget) {
    let s = T.createMission('15', seed);
    while (s.hour < 72) {
      const target = chooseTarget && s.hour % 6 === 0 ? chooseTarget(s) : -1;
      const next = target >= 0 ? T.step(s, 'project', target) : s;
      s = next.hour === s.hour ? T.step(s) : next;
      for (const d of s.districts) {
        check(s.m.served[d.id] <= s.m.requested[d.id], '兑现量超过累计订单');
        check(Number.isInteger(s.m.stock[d.id]) && s.m.stock[d.id] >= 0, '分仓库存无效');
      }
      check(s.m.pool >= 0 && s.m.pool <= 24, '港仓余额越界');
    }
    check(s.m.marketRequested === 12 * 12 && s.m.marketServed <= s.m.marketRequested, '集市时限订单累计无效');
    const ratio = 100 * (T.sum(s.m.served) + s.m.marketServed) /
      (T.sum(s.m.requested) + s.m.marketRequested);
    check(Math.abs(T.progress(s) - ratio) < 1e-9, '完成度应将集市箱子计双份');
    return s;
  }

  const initial = T.createMission('15', 3563);
  const mission = T.missionOf(initial);
  const snapshot = JSON.stringify(initial);
  const shifted = T.step(initial, 'project', 0);
  const sent = initial.m.pool - shifted.m.pool;
  check(JSON.stringify(initial) === snapshot, '行动改动了原始状态');
  check(sent > 0 && shifted.m.stock[0] - initial.m.stock[0] === sent, '调拨应保持货物总数');
  check(shifted.hour === 1 && initial.budget - shifted.budget === mission.award.cost, '专项行动应推进一小时并且只扣一次预算');

  const denied = T.clone(initial);
  denied.m.stock[0] = denied.m.order[0];
  check(JSON.stringify(T.step(denied, 'project', 0)) === JSON.stringify(denied), '满单地区不应扣费或推进时间');
  denied.m.stock[1] = 0;
  denied.m.order[1] = 24;
  denied.edges = [];
  const disconnected = JSON.stringify(denied);
  check(!mission.act(denied, 1) && JSON.stringify(denied) === disconnected, '断路后不可发货或扣除库存');
  check(mission.reading(denied).includes('道路尚未接通'), '断路时应向玩家说明运输瓶颈');
  denied.m.stock[0] = denied.m.order[0] - 1;
  check(mission.reading(denied).includes('尚缺 1 箱'), '集市与最大缺口分处两岛时应显示两个缺口');
  const linked = T.clone(initial);
  linked.edges = [[0, 1], [1, 2]];
  linked.m.stock[2] = 0;
  linked.m.order[2] = 16;
  for (const d of linked.districts) d.road = 95;
  const narrow = T.clone(linked);
  narrow.districts[1].road = 15;
  check(mission.act(linked, 2) && mission.act(narrow, 2), '两条仍可通行的线路都应能送货');
  check(narrow.m.transit[0].boxes < linked.m.transit[0].boxes, '沿途中转区的通行会限制载量');
  check(narrow.m.transit[0].eta === 4 && linked.m.transit[0].eta === 3, '中转线路应留出装卸时间，窄路再多耗一小时');
  check(linked.m.stock[2] === 0 && mission.reading(linked).includes('途中'), '在途粮箱暂不应计入分仓库存');
  const bookedLoad = T.clone(linked);
  bookedLoad.m.order[2] = bookedLoad.m.transit[0].boxes;
  const beforeRetry = JSON.stringify(bookedLoad);
  check(!mission.act(bookedLoad, 2) && JSON.stringify(bookedLoad) === beforeRetry, '已订满的在途货物不应重复发货');

  const cutoff = T.clone(initial);
  cutoff.hour = 3;
  cutoff.edges = [[0, 1], [1, 2]];
  cutoff.m.order[2] = 18;
  cutoff.m.stock[2] = 0;
  for (const d of cutoff.districts) d.road = 90;
  const onTime = T.step(cutoff, 'project', 2);
  const ticket = onTime.m.transit[0];
  check(onTime.hour === 4 && ticket.eta === 6 && onTime.m.stock[2] === 0, '临界班车到货前应保持在途');
  const received = atHour(onTime, 6);
  check(received.m.served[2] === ticket.boxes && received.m.transit.length === 0, '踩点到达的粮箱应赶上本次结算且只入账一次');
  const convoy = T.clone(initial);
  convoy.edges = [[0, 1], [1, 2], [2, 5]];
  for (const d of convoy.districts) d.road = 90;
  for (const i of [2, 5]) {
    convoy.m.stock[i] = 0;
    convoy.m.order[i] = 20;
  }
  const convoyDeparted = T.step(T.step(convoy, 'project', 5), 'project', 2);
  check(convoyDeparted.m.transit.length === 2 && convoyDeparted.m.transit.every(load => load.eta === 4),
    '不同发运时刻的两趟货船可以同小时到港');
  const convoyArrived = atHour(JSON.parse(JSON.stringify(convoyDeparted)), 4);
  check(convoyArrived.m.transit.length === 0 && convoyDeparted.m.transit.every(load => convoyArrived.m.stock[load.to] === load.boxes),
    '恢复存档后应逐船交割同到的两批货');
  const late = T.clone(cutoff);
  late.hour = 5;
  check(JSON.stringify(T.step(late, 'project', 2)) === JSON.stringify(late), '来不及的线路应原样退单');
  const suggestion = mission.reading(late);
  const alternate = late.districts.find(d => suggestion.includes('可改送' + d.name));
  check(alternate && T.step(late, 'project', alternate.id).hour === 6, '最大缺口来不及时给出的替代路线必须能准时到货');
  const tickets = T.clone(late);
  tickets.m.venue = 1;
  tickets.m.order = [8, 12, 22, 2, 2, 2];
  tickets.m.stock = [0, 7, 0, 2, 2, 2];
  check(mission.reading(tickets).includes('可改送' + tickets.districts[1].name + ' 5 箱'),
    '近岛五箱集市订单计十份，应比港区八箱普通订单优先推荐');
  late.budget = 3;
  check(mission.reading(late).includes('还差 5 预算') && !mission.reading(late).includes('可改送'), '预算不足时应说明差额');
  const restored = JSON.parse(snapshot);
  delete restored.m.transit;
  check(T.step(restored, 'project', 0).m.stock[0] === shifted.m.stock[0], '旧存档的首趟运输应可正常结算');
  const empty = T.clone(initial);
  empty.m.pool = 0;
  check(JSON.stringify(T.step(empty, 'project', 0)) === JSON.stringify(empty), '港仓无货应退回该操作');
  check(mission.reading(empty).includes('补货'), '空仓后应提示补货时机');
  empty.m.stock = empty.m.order.slice();
  check(mission.reading(empty).includes('备齐'), '本班齐货应显示已备齐');

  const booked = atHour(initial, 2);
  const counted = T.step(booked);
  const actualCorrection = T.sum(counted.m.order.map((q, i) => Math.abs(q - booked.m.order[i])));
  check(counted.m.correction === actualCorrection, '核单偏差应与更正数量一致');
  const calm = T.clone(booked), gale = T.clone(booked);
  calm.hour = gale.hour = 3;
  calm.weather.wind = 0;
  gale.weather.wind = 100;
  gale.m.transit.push({to: 0, boxes: 4, eta: 4});
  mission.hourly(calm);
  mission.hourly(gale);
  check(calm.m.venue === 0 && gale.m.venue !== 0, '大风时港区集市应改往相邻高地');
  check(T.sum(calm.m.order) === T.sum(gale.m.order), '集市迁址应保留总需求');
  check(calm.m.order[0] - gale.m.order[0] === 12 && gale.m.order[gale.m.venue] - calm.m.order[gale.m.venue] === 12, '集市迁址应转移十二箱时限订单');
  const oldMarketStock = gale.m.stock[0];
  const movedMarketStock = gale.m.stock[gale.m.venue];
  check(gale.m.transit[0].to === 0, '订单改址不能改签已经发出的货船');
  gale.hour = 4;
  mission.hourly(gale);
  check(gale.m.stock[0] === oldMarketStock + 4 && gale.m.stock[gale.m.venue] === movedMarketStock,
    '改址后在途货船仍须运抵原收货岛');
  const due = atHour(counted, 5);
  const posted = T.step(due);
  for (const d of due.districts) {
    const i = d.id;
    check(posted.m.requested[i] === due.m.order[i], '应以核单后的箱数入账');
    check(posted.m.served[i] === Math.min(due.m.order[i], due.m.stock[i]), '本班补货应在兑现后入库');
  }
  check(posted.m.correction === 0, '新班次应重新核单');
  const localFirst = T.clone(due);
  const venue = localFirst.m.venue;
  localFirst.m.stock[venue] = localFirst.m.order[venue] - 12 + 2;
  check(T.step(localFirst).m.marketServed === 2, '本地领完以后才应开始兑现集市单');
  const stocked = T.clone(due), exhausted = T.clone(due);
  stocked.m.stock[venue] = stocked.m.order[venue];
  exhausted.m.stock[venue] = 0;
  check(T.step(stocked).districts[venue].food > T.step(exhausted).districts[venue].food,
    '同样的天气和基础设施下，实际交粮应改善居民食物水平');

  const idle = play(3563);
  const fixed = play(3563, () => 0);
  const guided = play(3563, s => {
    const gaps = s.m.order.map((q, i) => q - s.m.stock[i]);
    return gaps.indexOf(Math.max(...gaps));
  });
  check(T.progress(idle) < T.progress(fixed), '定点调拨应改善该种子的订单兑现');
  check(T.progress(fixed) < 70 && T.progress(guided) >= 70, '该种子应奖励跨区调度');
  check(JSON.stringify(play(3563)) === JSON.stringify(idle), '相同种子和行动应有相同结果');
  const hillShift = atHour(initial, 18);
  const earlyTrip = T.step(hillShift, 'project', 5);
  const afterCount = atHour(hillShift, 21);
  check(earlyTrip.m.transit.some(load => load.to === 5 && load.eta <= 24), '参考种子的望雨岭四小时航线应能提前预订');
  check(T.step(afterCount, 'project', 5).hour === 21 && mission.reading(afterCount).includes('已过本班发运时限'),
    '同一班等到核单才发往望雨岭，将赶不上结算');
})(T);
