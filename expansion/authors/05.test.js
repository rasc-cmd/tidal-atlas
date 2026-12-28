(function () {
  'use strict';

  const mission = T.missions['05'];
  const fresh = () => T.createMission('05', 2553);
  function check(condition, message) {
    if (!condition) throw Error('六区分水簿：' + message);
  }

  const initial = fresh();
  check(T.progress(initial) === 0, '首班发水前已有兑现率');
  const unequal = T.clone(initial);
  unequal.m.demand.fill(1);
  unequal.m.delivered.fill(1);
  unequal.m.delivered[0] = 0;
  check(Math.abs(T.progress(unequal) - (500 / 6) * 0.55) < 1e-8, '计分未体现最低区权重');
  const dock = initial.districts.find(d => d.kind === 'port').id;
  const homes = initial.districts.find(d => d.kind === 'homes').id;
  const farm = initial.districts.find(d => d.kind === 'farm').id;
  const upgrades = T.step(T.step(initial, 'project', dock), 'project', dock);
  const short = T.clone(initial);
  short.budget = 11;
  check(JSON.stringify(T.step(short, 'project', dock)) === JSON.stringify(short), '预算不足仍然动用了专项');
  check(upgrades.m.stages === 2 && upgrades.budget === initial.budget - 24, '两组膜的造价或计数不符');
  check(JSON.stringify(initial) === JSON.stringify(fresh()), '分支污染了初始状态');
  const afterQuota = T.step(upgrades, 'project', homes);
  check(mission.reading(afterQuota).includes(afterQuota.districts[homes].name + '已签配额'), '值班表没有标明已签地区');
  const previousEdition = T.clone(afterQuota);
  delete previousEdition.m.priorityDistrict;
  delete previousEdition.m.priorityWater;
  const resumed = T.step(previousEdition), uninterrupted = T.step(afterQuota);
  check(resumed.m.priorityDistrict === uninterrupted.m.priorityDistrict && resumed.m.priorityWater === uninterrupted.m.priorityWater && T.progress(resumed) === T.progress(uninterrupted), '旧水账续玩后配水结果发生偏移');
  const snapshot = JSON.stringify(afterQuota);
  for (const target of [dock, homes, -1, 99]) {
    check(mission.act(afterQuota, target) === false && JSON.stringify(afterQuota) === snapshot, '无效目标产生了变动');
  }

  // 在同一个班次直接结算，隔离节水、淡化和运力各自的作用。
  const empty = fresh();
  empty.m.tank = 0;
  const normal = T.clone(empty), rationed = T.clone(empty), flooded = T.clone(empty);
  mission.act(rationed, farm);
  flooded.districts[dock].flood = 100;
  for (const state of [normal, rationed, flooded]) mission.hourly(state);
  check(Math.abs(rationed.m.demand[farm] - normal.m.demand[farm] * 0.79) < 1e-9, '签约没有节省约定用水');
  check(rationed.districts[farm].food < normal.districts[farm].food, '农区限水没有影响产粮');
  check(flooded.m.output < normal.m.output, '港口进水应当减少当班淡化产量');

  // 给同一班次两份不同的历史水账。生活需求和库存相同，优先舱只改变收货人。
  function dispatch(gap, stock) {
    const state = fresh();
    state.m.tank = stock;
    state.m.demand.fill(100);
    state.m.delivered.fill(80);
    state.m.delivered[homes] -= gap;
    const before = state.m.delivered.slice();
    mission.hourly(state);
    return {m: state.m, received: state.m.delivered.map((v, i) => v - before[i])};
  }
  const justBelow = dispatch(3, 0), priority = dispatch(4, 0), plentiful = dispatch(12, 20);
  check(justBelow.m.priorityDistrict === -1 && plentiful.m.priorityDistrict === -1, '水够或差距小时仍预留了船货');
  check(priority.m.priorityDistrict === homes && priority.m.priorityWater > 0, '差距达到四个百分点仍未触发优先舱');
  check(priority.m.priorityWater <= priority.m.output / 4, '优先舱超过了可用淡水的四分之一');
  check(priority.received[homes] > justBelow.received[homes], '账上落后区没有多收到水');
  check(Math.abs(T.sum(priority.received) - T.sum(justBelow.received)) < 1e-8, '优先装船改变了当班发水总量');

  // 库存充足时可以单独观察末段道路的限流。手工核对井水、制水与储罐的水量收支。
  const full = fresh(), blocked = T.clone(full);
  blocked.districts[homes].road = 0;
  const initialTank = full.m.tank;
  const wells = full.districts.map(d => {
    const fraction = T.clamp(0.16 + 0.0035 * d.water + 0.0018 * d.pump - 0.0028 * d.flood, 0, 1);
    return (0.55 + d.pop / 850) * fraction;
  });
  mission.hourly(blocked);
  mission.hourly(full);
  check(blocked.m.delivered[homes] < full.m.delivered[homes], '堵塞道路没有限制末段配送');
  check(Math.abs(T.sum(full.m.delivered) - T.sum(wells) + full.m.tank - initialTank - full.m.output) < 1e-8, '储罐与各区分水账不平');

  function play(targets) {
    let s = fresh();
    for (let h = 0; h < 72; h++) {
      const target = h % 6 === 0 ? targets[h / 6] : undefined;
      s = target === undefined ? T.step(s) : T.step(s, 'project', target);
      check(s.hour === h + 1, '排班没有按时前进');
      check(s.m.tank >= 0 && s.m.tank <= 24 && s.m.delivered.every((v, i) => v >= 0 && v <= s.m.demand[i] + 1e-8), '水罐或分水账越界');
    }
    check(s.log.filter(event => event.text.includes('港口淡水罐已见底')).length === 1, '库存耗尽提示次数异常');
    return T.progress(s);
  }

  const idle = play([]), plant = play([dock, dock]), coordinated = play([dock, dock, homes, farm, 3, 2, 5]);
  check(idle < plant && plant < coordinated && coordinated >= 70, '参考种子的联合调度没有改善履约');
  check([idle, plant, coordinated].map(n => n.toFixed(2)).join('/') === '57.87/69.85/79.40', '参考种子的结算已变，请复核玩家指南中的班表数据');
})();
