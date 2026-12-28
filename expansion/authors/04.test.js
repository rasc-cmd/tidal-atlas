(function () {
  'use strict';

  const mission = T.missions['04'];
  const seed = 2452;
  const fresh = () => T.createMission('04', seed);
  function check(ok, message) {
    if (!ok) throw new Error('群岛黑启动：' + message);
  }

  const s = fresh();
  const works = s.districts.find(d => d.kind === 'works');
  check(s.m.online.filter(Boolean).length === 1 && s.m.online[works.id], '初始只应工业区供电');
  check(s.districts.length === s.m.reserve.length && T.progress(s) === 0, '初始储能和进度');

  // 只保留一条联络线，实测最低转供条件及每次启动消耗。
  const port = s.districts.find(d => d.kind === 'port');
  s.edges = [[works.id, port.id]];
  s.m.reserve[works.id] = 12;
  works.road = 32;
  port.road = 31;
  const blocked = JSON.stringify(s);
  check(!mission.act(s, port.id) && JSON.stringify(s) === blocked, '路不通时不应消耗启动电');
  port.road = 32;
  s.m.reserve[works.id] = 11.99;
  const depleted = JSON.stringify(s);
  check(!mission.act(s, port.id) && JSON.stringify(s) === depleted, '储能低于12时不应按显示精度进位');
  check(JSON.stringify(T.step(s, 'project', port.id)) === depleted, '无法并网的正式指令不得扣费或跳时');
  s.m.reserve[works.id] = 12;
  const poor = T.clone(s);
  poor.budget = mission.award.cost - 1;
  check(JSON.stringify(T.step(poor, 'project', port.id)) === JSON.stringify(poor), '资金不足不能动用邻站储能');
  const before = JSON.stringify(s);
  const next = T.step(s, 'project', port.id);
  check(JSON.stringify(s) === before && next.hour === 1 && next.budget === s.budget - mission.award.cost, '正常指令须推进且只扣一次费用');
  check(mission.act(s, port.id) && s.m.reserve[works.id] === 4 && s.m.reserve[port.id] === 16, '转供启动收支');
  const online = JSON.stringify(s);
  check(!mission.act(s, port.id) && JSON.stringify(s) === online, '重复并网须无副作用');

  const donors = fresh();
  const civic = donors.districts.find(d => d.kind === 'civic');
  donors.edges = [[works.id, port.id], [civic.id, port.id]];
  donors.m.online[civic.id] = true;
  donors.m.reserve[works.id] = 24;
  donors.m.reserve[civic.id] = 32;
  check(mission.act(donors, port.id) && donors.m.reserve[works.id] === 24 &&
    donors.m.reserve[civic.id] === 24, '多站可选时只从储能最多的邻站拨电');

  const farm = s.districts.find(d => d.kind === 'farm');
  farm.generator = 59;
  check(!mission.act(s, farm.id), '孤站发电机不足应拒绝');
  farm.generator = 60;
  check(mission.act(s, farm.id) && s.m.reserve[works.id] === 4, '孤站可独立黑启动');
  const closed = fresh();
  closed.hour = 64;
  const finalShift = JSON.stringify(closed);
  check(!mission.act(closed, port.id) && JSON.stringify(closed) === finalShift, '值守结束后不应花预算新增站点');
  closed.m.served = 191.98;
  closed.m.unserved[port.id] = 0.02;
  check(mission.reading(closed).includes(port.name) && mission.reading(closed).includes('不足0.1'), '不足显示精度的缺供仍应如实提示');

  // 令两站的本地发电量正好抵消待机消耗，单独检验跨区调电。
  const pair = fresh();
  pair.hour = 1;
  pair.edges = [[works.id, port.id]];
  pair.m.online[port.id] = true;
  pair.m.reserve[works.id] = 30;
  pair.m.reserve[port.id] = 10;
  for (const id of [works.id, port.id]) {
    const d = pair.districts[id];
    d.flood = 0;
    d.generator = 20;
    d.road = 50;
  }
  mission.hourly(pair);
  check(pair.m.reserve[port.id] > 10 && pair.m.reserve[works.id] < 30, '有余电的站应向低储能邻站转供');
  check(Math.abs(T.sum(pair.m.reserve) - 40) < 1e-9, '联络线收支须相抵');
  pair.districts[port.id].road = 31;
  const isolated = pair.m.reserve.slice();
  mission.hourly(pair);
  check(pair.m.reserve.every((v, i) => Math.abs(v - isolated[i]) < 1e-9), '修路门槛以下不应跨区调电');

  // 最后一站尚待接入时，核对预留、漏供代价以及免除预留的条件。
  const last = fresh();
  const hill = last.districts.find(d => d.kind === 'hill');
  last.hour = 19;
  last.edges = [[works.id, hill.id], [works.id, port.id]];
  last.m.online = last.districts.map(d => d.id !== hill.id);
  last.m.reserve.fill(0);
  last.m.reserve[works.id] = 12;
  for (const d of last.districts) Object.assign(d, { road: 60, flood: 0, generator: 0 });
  const selfStart = T.clone(last);
  selfStart.districts[hill.id].generator = 60;
  const cutOff = T.clone(last);
  cutOff.districts[hill.id].road = 31;
  const reversed = T.clone(last);
  reversed.edges = reversed.edges.reverse().map(([a, b]) => [b, a]);
  mission.hourly(last);
  mission.hourly(selfStart);
  mission.hourly(cutOff);
  mission.hourly(reversed);
  check(last.m.reserve.every((v, i) => Math.abs(v - reversed.m.reserve[i]) < 1e-9) &&
    Math.abs(last.m.served - reversed.m.served) < 1e-9, '预留站位于边的任一端时应同样结算');
  check(last.m.reserve[works.id] === 12 && last.m.unserved[works.id] === 1,
    '供电邻站为最后的暗站保留12点，值守时要计入本地缺供');
  check(last.m.standbyReading.id === works.id && last.m.standbyReading.served === 0 &&
    mission.reading(last).includes('获供0%'), '面板应如实显示预留站刚完成的供电');
  const handedOver = T.clone(last);
  handedOver.edges.push([port.id, hill.id]);
  handedOver.m.reserve[port.id] = 20;
  const receipt = mission.reading(handedOver);
  check(receipt.includes(port.name + '为' + hill.name) && receipt.includes(works.name + '关键负荷获供0%'),
    '候选供电站交接时须将本小时实绩归给原供电站');
  check(last.m.reserve[port.id] === 0 && selfStart.m.reserve[works.id] < 12 &&
    cutOff.m.reserve[works.id] < 12, '无法通过该线启动或可以自启时，不应占用启动电');
  check(mission.act(last, hill.id) && last.m.reserve[works.id] === 4, '预留启动电必须能用于最后一站');
  mission.hourly(last);
  check(last.m.reserve[works.id] < 4, '全区并网后解除预留');
  check(last.m.standbyReading === null, '解除预留后须清除上一次的读数');

  function isolatedPort(wind, flood, generator) {
    const trial = fresh();
    trial.hour = 19;
    trial.weather.wind = wind;
    trial.edges = [];
    trial.m.online = trial.districts.map(d => d.id === port.id);
    trial.m.reserve.fill(0);
    const d = trial.districts[port.id];
    Object.assign(d, { flood, generator });
    mission.hourly(trial);
    return { served: trial.m.served, power: d.power };
  }
  const calm = isolatedPort(0, 0, 40);
  const windy = isolatedPort(85, 0, 40);
  const flooded = isolatedPort(85, 45, 40);
  const backup = isolatedPort(85, 45, 64);
  check(calm.served > windy.served && windy.served > flooded.served, '沿海风力与站点积水应分别加剧缺供');
  check(backup.served > flooded.served && backup.power > flooded.power, '发电改善应传导到供电系统');

  function finish(order) {
    let state = fresh();
    for (let h = 0; h < 72; h++) {
      const target = order[h];
      state = target === undefined ? T.step(state) : T.step(state, 'project', target);
      check(state.hour === h + 1, '策略步进失败');
      check(state.m.reserve.every(v => Number.isFinite(v) && v >= 0 && v <= 44), '储能越界');
      check(state.districts.every(d => d.power >= 0 && d.power <= 100), '电力越界');
      const expected = Math.max(0, Math.min(16, state.hour - 18)) +
        Math.max(0, Math.min(16, state.hour - 48));
      const accounted = T.sum(state.m.unserved) + state.m.served;
      check(state.m.shifts === expected && Math.abs(accounted - 6 * expected) < 1e-8, '漏供与实供之和须等于值守负荷');
    }
    return state;
  }
  const wait = finish({});
  const dispatch = {0: 2, 6: 4, 12: 0, 18: 1, 24: 5};
  const active = finish(dispatch);
  check(active.m.shifts === 32 && wait.m.shifts === 32, '两次值守合共32小时');
  check(T.progress(wait) < 20 && T.progress(active) >= 70, '主动扩网应明显提高关键负荷保障');
  check(JSON.stringify(active) === JSON.stringify(finish(dispatch)), '同样操作应生成同一终局');
}());
