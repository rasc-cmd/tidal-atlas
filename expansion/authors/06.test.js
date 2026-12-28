(function () {
  'use strict';

  const rule = T.missions['06'];
  const seed = 2654;
  const orderedKinds = ['port', 'homes', 'farm', 'civic'];
  function check(condition, message) {
    if (!condition) throw new Error('06 冷链接力：' + message);
  }

  const fresh = () => T.createMission('06', seed);
  const start = fresh();
  const port = start.districts.find(d => d.kind === 'port').id;
  const depot = start.districts.find(d => d.kind === 'works').id;
  const original = JSON.stringify(start);
  check(!rule.act(start, depot) && JSON.stringify(start) === original, '非收货站应拒绝且保持状态');
  const equipped = T.step(start, 'project', port);
  check(JSON.stringify(start) === original, '分支污染初始状态');
  check(equipped.budget === start.budget - rule.award.cost && equipped.m.ice[port] === 11, '首小时计费或冷量有误');
  check(JSON.stringify(T.step(equipped, 'project', port)) === JSON.stringify(equipped), '重复投放应被拒绝');
  check(equipped.m.warmLoss < T.step(start).m.warmLoss && T.progress(equipped) === 0, '提前签收或制冷没有生效');

  // 在同一个小时只改变邻区蓄冷和道路，区分直连转送与本站制冷。
  const farm = start.districts.find(d => d.kind === 'farm').id;
  function firstHourLoss(local, relayed, road) {
    const s = fresh();
    s.hour = 1;
    s.m.ice[port] = local;
    s.m.ice[farm] = relayed;
    s.districts[farm].road = road;
    rule.hourly(s);
    return s.m.warmLoss;
  }
  const unaided = firstHourLoss(0, 0, 100);
  const loan = firstHourLoss(0, 12, 100);
  check(firstHourLoss(0, 12, 0) === unaided, '断路后仍从邻站获得冰袋');
  check(firstHourLoss(12, 0, 100) < loan && loan < unaided, '本站、邻站与无蓄冷的效力顺序有误');
  check(firstHourLoss(12, 12, 100) === firstHourLoss(12, 0, 100), '多个站点重复制冷');
  check(firstHourLoss(0, 0.5, 100) > loan && firstHourLoss(0, 0.5, 100) < unaided, '余冰不足一趟应按剩余冰量提供冷量');

  function checkBank(localIce, farmPower, expectedFarmIce) {
    const s = fresh();
    s.hour = 1;
    s.m.ice[port] = localIce;
    s.m.ice[farm] = 12;
    s.districts[farm].power = farmPower;
    rule.hourly(s);
    check(s.m.ice[farm] === expectedFarmIce, '转运或岸电待命的扣冰有误');
  }
  checkBank(0, 80, 10.5);
  checkBank(12, 72, 11.5);
  checkBank(12, 71.9, 11);

  const civic = start.districts.find(d => d.kind === 'civic').id;
  const tie = fresh();
  tie.hour = 1;
  tie.edges = [[port, civic], [farm, port]];
  for (const id of [port, civic, farm]) tie.districts[id].road = 80;
  for (const id of [civic, farm]) {
    tie.districts[id].power = 80;
    tie.m.ice[id] = 6;
  }
  const reversed = T.clone(tie);
  reversed.edges.reverse();
  check(rule.reading(tie).includes('按当前用量可满供 4 小时'), '外借时长应按每小时 1.5 格折算');
  rule.hourly(tie);
  rule.hourly(reversed);
  check(JSON.stringify(tie.m) === JSON.stringify(reversed.m), '同效力出借站的选择不能受边顺序影响');
  check(tie.m.ice[farm] === 4.5 && tie.m.ice[civic] === 5.5, '两个邻站不能同时扣除转运耗冰');
  check(tie.m.relayIce === 1.5 && tie.m.shoreSaved === 0.5, '借冰和岸电节省应按实际发生量入账');
  const partial = fresh();
  partial.hour = 1;
  partial.m.ice[farm] = 0.5;
  rule.hourly(partial);
  check(partial.m.relayIce === 0.5 && partial.m.ice[farm] === 0, '残冰转送不得按满趟入账');

  const shipment = fresh();
  shipment.hour = 6;
  shipment.m.warmLoss = 3;
  const berth = shipment.districts[port];
  berth.food = 50;
  berth.stores = 99.9;
  rule.hourly(shipment);
  check(shipment.m.received > 0 && Math.abs(berth.food - 50 - shipment.m.received * 0.32) < 1e-8, '码头食物应按完好货量入账');
  check(berth.stores === 100 && shipment.m.warmLoss === 0, '库存应封顶，下批损耗应清零');

  function finish(strategy) {
    let s = fresh();
    for (let shift = 0; shift < 12; shift++) {
      const kind = strategy === 'fixed' ? 'port' : orderedKinds[shift % 4];
      const target = s.districts.find(d => d.kind === kind).id;
      for (let h = 0; h < 6; h++) {
        const oldHour = s.hour;
        const action = h === 0 && strategy !== 'wait' ? 'project' : 'wait';
        const next = T.step(s, action, target);
        if (next.hour === oldHour) {
          check(strategy === 'fixed' && s.m.ice[target] > 6, '轮转配送应能执行');
          check(JSON.stringify(next) === JSON.stringify(s), '余冰充足拒绝配送时不得扣费');
          s = T.step(s);
        } else {
          s = next;
        }
        check(s.hour === oldHour + 1, '班表应可原样执行');
        check(s.m.ice.every(value => value >= 0 && value <= 12), '冷量越界');
        check(Math.abs(s.m.received + s.m.spoiled - 12 * Math.floor(s.hour / 6)) < 1e-8, '签收和损耗箱数未结平');
        check(Math.abs(T.sum(s.m.lossByDock) - s.m.spoiled) < 1e-8, '分站损耗与总损耗不一致');
        check(Number.isFinite(s.m.relayIce) && Number.isFinite(s.m.shoreSaved), '用冰复盘计数应为有限值');
      }
    }
    return s;
  }
  const idle = finish('wait'), fixed = finish('fixed'), targeted = finish('targeted');
  check(T.progress(targeted) >= 70, '按班表冷链交付应能通过');
  check(T.progress(fixed) > T.progress(idle) && T.progress(targeted) > T.progress(fixed), '正确地区的冷箱应比固定堆放更有效');
  check(T.progress(idle) < 70 && T.progress(targeted) <= 100, '基线或百分制边界异常');
  check(idle.m.relayIce === 0 && idle.m.shoreSaved === 0, '全程未送冰不能产生用冰或省冰记录');
  check(JSON.stringify(finish('targeted')) === JSON.stringify(targeted), '相同班表未能复现');
  const worstDock = targeted.m.lossByDock.indexOf(Math.max(...targeted.m.lossByDock));
  check(rule.reading(targeted).includes(targeted.districts[worstDock].name), '复盘应显示记录中损耗最多的站');
  check(targeted.log.filter(e => e.text.startsWith('已签收七成')).length === 1, '达成线只应报告一次');
})();
