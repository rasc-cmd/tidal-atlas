(function () {
  "use strict";

  const mission = T.missions["08"];
  const seed = 2856;
  function check(test, message) {
    if (!test) throw Error("08 照护轮班：" + message);
  }
  function advance(s, hours) {
    for (let h = 0; h < hours; h++) s = T.step(s);
    return s;
  }
  function rejectWithoutChange(s, target) {
    const before = JSON.stringify(s);
    check(!mission.act(s, target), "应拒绝重叠或无效的驻点");
    check(JSON.stringify(s) === before, "拒绝驻点时更改了状态");
  }

  const first = T.createMission("08", seed);
  const names = first.districts.map(d => d.name);
  check(mission.reading(first).includes(names[0] + "、" + names[1] + "加开预约"), "首班预约名单不符");
  check(mission.reading(advance(first, 12)).includes(names[0] + "、" + names[5] + "加开预约"), "半日换班未更新预约名单");
  const original = JSON.stringify(first);
  let s = T.step(first, "project", 0);
  check(JSON.stringify(first) === original, "派班篡改了起点");
  check(s.hour === 1 && s.budget === first.budget - mission.award.cost, "专项行动扣款或步进不符");
  check(s.m.teams[0].shift === 9, "开始派班的当小时应计入十小时");
  rejectWithoutChange(s, 0);
  rejectWithoutChange(s, -1);
  rejectWithoutChange(s, "2");

  s = T.step(s, "project", 1);
  rejectWithoutChange(s, 2);
  s = advance(s, 8);
  check(s.m.teams[0].shift === 0 && s.m.teams[0].rest === 4, "班后应休整四个完整小时");
  rejectWithoutChange(s, 0);
  rejectWithoutChange(s, 2);
  s = advance(s, 3);
  rejectWithoutChange(s, 2);
  s = advance(s, 1);
  check(mission.act(T.clone(s), 0), "休整完毕仍不能接班");

  // 用满额的两批积案检查先进先出。第三批未获服务时应完整留队。
  const crowded = T.clone(first);
  crowded.hour = 1;
  const backlog = crowded.m.posts[0];
  backlog.oldest = 12;
  backlog.previous = 7;
  backlog.received = 19;
  const arrivalsBefore = backlog.received;
  const withShelter = T.clone(crowded);
  check(T.apply(withShelter, "shelter", 0), "普通安置动作用于照护所时失败");
  mission.hourly(crowded);
  mission.hourly(withShelter);
  const newRequests = backlog.received - arrivalsBefore;
  check(backlog.served > 0 && backlog.served < 12, "满载照护所的处理量不合理");
  check(Math.abs(backlog.served + backlog.overdue - 12) < 1e-9, "服务与逾期必须先结算最老一批");
  check(backlog.oldest === 7 && Math.abs(backlog.previous - newRequests) < 1e-9, "积案尚在时未按顺序接案");
  check(withShelter.m.posts[0].served > backlog.served && withShelter.m.posts[0].overdue < backlog.overdue, "增设安置点未改善满载接案");

  // 望雨岭能沿边支援榕湾里，另一个未直连的急需区不能接收该班的余力。
  const relay = T.clone(first);
  relay.hour = 1;
  relay.edges = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]];
  for (const d of relay.districts) {
    Object.assign(d, { pop: 100, shelter: 100, road: 80, power: 100, health: 100, flood: 0 });
  }
  for (const id of [3, 4]) Object.assign(relay.m.posts[id], { received: 12, oldest: 12 });
  check(mission.act(relay, 5), "望雨岭应能派班");
  const misleading = T.clone(relay);
  misleading.m.posts[5].oldest = 3.7;
  misleading.m.posts[3].oldest = 0;
  misleading.m.posts[4].oldest = 3;
  check(mission.reading(misleading).includes(names[4] + "约有 0.9 份临期缺口"), "临期提示应扣除在岗班力");
  const blocked = T.clone(relay);
  blocked.districts[4].road = 34;
  const threshold = T.clone(relay);
  threshold.districts[4].road = 35;
  threshold.districts[5].road = 35;
  const occupied = T.clone(relay);
  Object.assign(occupied.m.posts[5], { received: 12, oldest: 12 });
  const noTeam = T.clone(relay);
  noTeam.m.teams[0] = { district: -1, shift: 0, rest: 0 };
  const pair = T.clone(relay);
  pair.edges = [[2, 4], [4, 5]];
  Object.assign(pair.m.posts[4], { received: 2.5, oldest: 2.5 });
  check(mission.act(pair, 2), "另一支队应可驻到同一急需区的另一侧");
  const single = T.clone(pair);
  single.m.teams[1] = { district: -1, shift: 0, rest: 0 };
  mission.hourly(pair);
  mission.hourly(single);
  check(pair.m.posts[4].assisted > 0 && pair.m.posts[4].assisted === single.m.posts[4].assisted, "两队把同一临期请求接了两次");
  check(pair.m.posts[4].overdue === 0 && pair.m.lastRelays.length === 1, "余下缺口为零仍重复出勤");
  for (const trial of [relay, blocked, threshold, occupied, noTeam]) mission.hourly(trial);
  const help = relay.m.posts[4].assisted;
  check(mission.reading(relay).includes(names[5] + "→" + names[4]), "玩家看不到实际跨区接案去向");
  check(help > 0 && Math.abs(relay.m.posts[4].served - noTeam.m.posts[4].served - help) < 1e-9, "巡回队跨区接案未正确计入受援区");
  check(Math.abs(noTeam.m.posts[4].overdue - relay.m.posts[4].overdue - help) < 1e-9, "跨区接案仍计为逾期");
  check(relay.m.posts[3].assisted === 0 && blocked.m.posts[4].assisted === 0, "断路或越区支援");
  check(threshold.m.posts[4].assisted > 0 && threshold.m.posts[4].assisted < help, "通行正好达到35时应能有限度支援");
  check(occupied.m.posts[4].assisted === 0, "本区没有余力仍派出支援");

  let baseline = T.createMission("08", seed);
  let touring = T.clone(baseline);
  let reportedAssists = 0;
  const schedule = [4, 0, null, 4, 0, null, 4, 3, null, 4, 2, null];
  for (let h = 0; h < 72; h++) {
    baseline = T.step(baseline);
    const before = touring;
    const target = h % 6 === 0 ? schedule[h / 6] : null;
    touring = target !== null ? T.step(before, "project", target) : T.step(before);
    check(touring.hour === h + 1, "六小时轮驻表出现不可用的驻点");
    reportedAssists += T.sum(touring.m.lastRelays.map(r => r.amount));
    for (const [i, p] of touring.m.posts.entries()) {
      const accounted = p.served + p.overdue + p.oldest + p.previous;
      check(Math.abs(p.received - accounted) < 1e-7, "请求丢失或重复记账");
      check(p.served >= before.m.posts[i].served && p.overdue >= before.m.posts[i].overdue, "累计履约回退");
      check(touring.districts[i].pop <= before.districts[i].pop, "照护造成增员");
    }
  }
  check(T.progress(baseline) < 70 && T.progress(touring) >= 70, "参考种子的等待与轮班结果未区分");
  check(T.progress(touring) > T.progress(baseline) + 8, "轮班收益有限");
  check(Math.abs(reportedAssists - T.sum(touring.m.posts.map(p => p.assisted))) < 1e-7, "逐小时协作回执与分区账本不符");
  check(JSON.stringify(advance(first, 72)) === JSON.stringify(baseline), "相同种子与动作不能重现");
  check(touring.log.filter(e => e.text.startsWith("照护交接单")).length === 3, "交接单记录频率不符");
})();
