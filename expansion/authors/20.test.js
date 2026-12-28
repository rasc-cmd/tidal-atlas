(function () {
  'use strict';
  const mission = T.missions['20'];
  const seed = 4068;
  function check(ok, label) {
    if (!ok) throw Error('灯塔夜航接力 · ' + label);
  }
  function weatherAtHour(hour) {
    const s = T.createMission('20', seed);
    s.hour = hour;
    s.weather = {wind: 0, rain: 0, tide: 0};
    s.m.lenses.fill(80);
    for (const d of s.districts) {
      d.stores = 10;
      d.power = 90;
      d.flood = 0;
    }
    return s;
  }
  for (const [hour, terminal] of [[5, 1], [6, -1], [17, -1], [18, 4], [23, 4], [24, 1], [72, 1]]) {
    const s = weatherAtHour(hour);
    mission.hourly(s);
    check(s.m.litHours === Number(terminal >= 0), '昼夜切换 ' + hour);
    check(s.districts.every(d => d.id === terminal ? d.stores > 10 : d.stores === 10), '货物进指定码头仓库 ' + hour);
  }
  const night = weatherAtHour(18);
  const weak = T.clone(night);
  weak.districts[3].power = 10;
  const wet = T.clone(night);
  wet.weather.rain = 90;
  wet.weather.wind = 90;
  for (const s of [night, weak, wet]) mission.hourly(s);
  check(weak.m.cargo[0] < night.m.cargo[0], '中继失电影响当班交付');
  check(wet.m.cargo[0] < night.m.cargo[0] && wet.m.lenses[0] < night.m.lenses[0], '风雨磨损与能见度');
  check(night.m.lenses[3] < night.m.lenses[2], '只有当班的灯产生燃灯积烟');
  const dark = weatherAtHour(18);
  dark.m.lenses[3] = 0;
  mission.hourly(dark);
  check(dark.m.cargo[0] === 0 && dark.districts[4].stores === 10, '中继灯熄灭时住宅线没有货物入库');
  check(dark.m.waiting[0] === 1 && dark.m.waiting[1] === 0, '灭灯时只排入当班航线泊位');
  dark.hour = 24;
  mission.hourly(dark);
  check(dark.m.cargo[1] > 0, '另一组灯支持农场线继续运行');
  check(dark.m.waiting[0] === 1, '另一航线不能带走住宅线旧货');
  const bright = weatherAtHour(18);
  bright.m.lenses.fill(100);
  const queued = T.clone(bright);
  queued.m.waiting[0] = 0.04;
  const legacy = T.clone(bright);
  delete legacy.m.waiting;
  delete legacy.m.lastTrip;
  for (const s of [bright, queued, legacy]) mission.hourly(s);
  const picked = queued.m.cargo[0] - bright.m.cargo[0];
  check(Math.abs(picked - 0.04) < 1e-9, '亮灯捎回旧货，不多计一船');
  check(Math.abs(queued.districts[4].stores - bright.districts[4].stores - picked * 0.9) < 1e-9, '捎带的旧货也进入住宅区仓储');
  check(Math.abs(queued.m.waiting[0] - bright.m.waiting[0]) < 1e-9, '先出旧货再入新货');
  check(queued.m.lastTrip[0].pickup === 0.04 && queued.m.lastTrip[1] === null, '靠岸回执只登记当班');
  check(mission.reading(queued).includes('捎带 0.04'), '回执让玩家核查本次旧货交付量');
  check(legacy.m.waiting[0] === bright.m.waiting[0] && legacy.m.cargo[0] === bright.m.cargo[0], '旧存档从空泊位接续');
  const overcast = weatherAtHour(18);
  overcast.m.lenses.fill(75);
  overcast.weather.rain = 100;
  overcast.m.waiting[0] = 1;
  mission.hourly(overcast);
  check(overcast.m.lastTrip[0].direct < 0.65 && overcast.m.lastTrip[0].pickup === 0, '阴雨压低直达量，满泊位也等到下一班');
  const fullDock = weatherAtHour(23);
  fullDock.districts[4].food = 100;
  fullDock.districts[4].stores = 100;
  mission.hourly(fullDock);
  check(fullDock.districts[4].food === 100 && fullDock.districts[4].stores === 100, '满仓码头维持上限');

  const original = T.createMission('20', seed);
  for (const [target, cap] of [[5, false], [3, true], [-1, false]]) {
    const s = T.clone(original);
    if (cap) s.m.lenses[target] = 100;
    const snapshot = JSON.stringify(s);
    check(!mission.act(s, target) && JSON.stringify(s) === snapshot, '拒绝无效检修 ' + target);
  }
  const repaired = T.step(original, 'project', 0);
  check(repaired.m.lenses[0] > original.m.lenses[0] && repaired.budget === original.budget - 11, '一次检修扣费与收益');
  check(T.progress(original) === 0 && original.hour === 0, '分支保持独立');
  const short = T.clone(original);
  short.budget = 10;
  check(JSON.stringify(T.step(short, 'project', 0)) === JSON.stringify(short), '预算不足时状态不变');

  function sail(schedule) {
    let s = T.createMission('20', seed);
    for (let h = 0; h < 72; h++) {
      const before = s;
      s = schedule && h % 6 === 0 ? T.step(s, 'project', schedule[h / 6]) : T.step(s);
      check(s.hour === h + 1, '按班检修应可执行');
      check(T.progress(s) >= T.progress(before) && T.progress(s) <= 100, '已交付的货物计入累计进度');
      check(s.m.waiting.every(q => q >= 0 && q <= 1), '两线候航量各自受限');
      check(T.sum(s.m.cargo) + T.sum(s.m.waiting) <= s.m.litHours + 1e-9, '已交付与候航货物总量不能超过发货总量');
    }
    check(s.m.litHours === 36 && s.m.cargo.every(x => x > 0), '三天累计 36 班');
    check(s.log.filter(e => e.text.startsWith('夜航交班')).length === 3, '三次交班日志');
    const status = T.progress(s) >= 70 ? '，达标。' : '，未达标。';
    check(mission.reading(s).includes('末班') && mission.reading(s).endsWith(status), '末班显示实际达成状态');
    return T.progress(s);
  }
  const wait = sail(null);
  const repeat = sail(Array(12).fill(0));
  const rotate = sail([0, 2, 1, 3, 4, 0, 2, 1, 3, 4, 0, 2]);
  check(wait < 70 && repeat < 70 && rotate >= 70, '同一预算下轮修多站才能达标');
})();
