(() => {
  "use strict";
  const mission = T.missions["18"];
  const seed = 3866;
  function check(ok, message) {
    if (!ok) throw Error("群岛中继网 · " + message);
  }
  function run(genes) {
    let s = T.createMission("18", seed);
    for (let h = 0; h < 72; h++) {
      const before = s;
      s = T.policyStep(s, genes).state;
      check(s.hour === h + 1 && before.hour === h, "步进时钟或输入状态有误");
      check(s.m.reports.every((v, i) => {
        const gain = v - before.m.reports[i];
        return gain === (s.m.signal[i] >= 44 ? 1 : 0);
      }), "回执计数与收讯门槛不一致");
      check(s.m.silent.every((v, i) => v === (s.m.signal[i] >= 44 ? 0 : before.m.silent[i] + 1)), "连续失联时长在收讯时没有清零或漏记了一班");
      check(s.m.signal.every(v => Number.isFinite(v) && v >= 0 && v <= 100), "信号值越界");
      check(s.m.pending.every((queue, id) => queue.length <= 3 && queue.every(stamp => stamp <= s.hour && s.hour - stamp <= 6) &&
        s.m.reports[id] + s.m.late[id] + queue.length <= s.hour), "队列溢出、逾期或重复结算报文");
      check(s.districts.every(d => d.road >= 0 && d.road <= 100), "回执造成道路越界");
    }
    return s;
  }
  const start = T.createMission("18", seed);
  const before = JSON.stringify(start);
  check(mission.reading(start).includes(start.districts[0].name) && JSON.stringify(start) === before, "选址预览未点出盲区或意外改写了状态");
  check(!mission.act(start, 2) && JSON.stringify(start) === before, "总台不能重复架设");
  const withRelay = T.step(start, "project", 3);
  check(start.m.relay[3] === 0 && withRelay.m.relay[3] === 1, "架设污染了对照分支");
  check(withRelay.budget === start.budget - mission.award.cost, "专项造价不符");
  const duplicate = JSON.stringify(withRelay);
  check(!mission.act(withRelay, 3) && JSON.stringify(withRelay) === duplicate, "重复架设改写了状态");

  const chain = T.createMission("18", seed);
  chain.edges = [[2, 1], [1, 0]];
  check(mission.act(chain, 0) && chain.m.signal[0] === 0, "未连通的终端凭空收到了信号");
  check(mission.act(chain, 1) && chain.m.signal[0] > 0, "中间站没有转发");
  const storm = T.clone(chain), calm = T.clone(chain);
  storm.weather.wind = 100;
  calm.weather.wind = 0;
  mission.hourly(storm);
  mission.hourly(calm);
  check(storm.m.signal[0] < calm.m.signal[0], "大风没有增加两跳链路损耗");
  const powered = T.clone(calm);
  powered.districts[1].power = 100;
  mission.hourly(powered);
  check(powered.m.signal[0] > calm.m.signal[0], "补强中间站供电对下游毫无影响");
  check(powered.districts[1].power < 100, "中继运行未占用当地供电");
  const reversed = T.clone(start);
  reversed.edges = reversed.edges.map(([a, b]) => [b, a]).reverse();
  mission.act(reversed, 3);
  const forward = T.clone(start);
  mission.act(forward, 3);
  check(JSON.stringify(reversed.m.signal) === JSON.stringify(forward.m.signal), "链路结果受无向边编码顺序影响");
  const boundary = T.clone(start);
  boundary.edges = [[2, 0]];
  Object.assign(boundary.districts[2], {x: 0, y: 0, power: 50});
  Object.assign(boundary.districts[0], {x: 50, y: 0, flood: 20, elev: 0, road: 50});
  boundary.weather.wind = 0;
  const below = T.clone(boundary);
  below.districts[0].flood += .01;
  mission.hourly(boundary);
  mission.hourly(below);
  check(boundary.m.signal[0] === 44 && boundary.m.reports[0] === 1 && below.m.reports[0] === 0, "44 点边界或四舍五入产生了错误回执");
  check(boundary.districts[0].road > 50 && below.districts[0].road === 50, "道路协作收益没有随回执生效");

  const island = T.clone(start);
  island.edges = [];
  mission.act(island, 0);
  for (let hour = 1; hour <= 5; hour++) {
    island.hour = hour;
    mission.hourly(island);
  }
  check(island.m.pending[0].join(",") === "3,4,5" && !island.m.pending[1].length, "盲区站只应保存最新三份，未设站的区不应缓存");

  const reconnect = T.clone(boundary);
  reconnect.hour = 10;
  reconnect.m.pending[0] = [3, 4, 8];
  reconnect.m.relay[0] = 1;
  Object.assign(reconnect.districts[0], {coast: .2, flood: 0, road: 50});
  reconnect.districts[2].coast = .1;
  reconnect.weather.wind = 50;
  const narrow = T.clone(reconnect);
  narrow.weather.wind = 51;
  mission.hourly(reconnect);
  mission.hourly(narrow);
  check(reconnect.m.signal[0] === 50 && reconnect.m.pending[0].join(",") === "8" && reconnect.m.late[0] === 1, "补传未按六小时时效、先入先出与每小时一份执行");
  check(narrow.m.signal[0] < 50 && narrow.m.late[0] === 0 && narrow.m.pending[0].join(",") === "8", "窄带应暂缓补传，到期且已错过本班的报文应立即清理");
  check(reconnect.districts[0].road === narrow.districts[0].road, "补传不应重复产生通行收益");

  const legacy = T.clone(withRelay);
  delete legacy.m.pending;
  delete legacy.m.late;
  const legacyText = JSON.stringify(legacy);
  check(T.progress(legacy) === T.progress(withRelay) && mission.reading(legacy).length > 0, "旧存档的分数或读数无法加载");
  const resumed = T.step(legacy);
  check(JSON.stringify(legacy) === legacyText && resumed.hour === legacy.hour + 1 && resumed.m.pending.length === 6, "旧存档续玩时没有独立建立各区队列");
  const wait = run([]);
  const routed = run([87, 84, 38]); // 炉沙洲设站、港区设站、总台配发电机。
  const harborFirst = run([84, 87, 38]);
  check(T.progress(wait) < 70 && T.progress(routed) >= 70, "基准种子的两种排班未产生预期差异");
  check(routed.m.reports.every(v => v > 0), "达标排班仍有整场失联的区");
  check(routed.m.reports[0] > harborFirst.m.reports[0] && routed.m.late[0] < harborFirst.m.late[0] &&
    T.progress(routed) < T.progress(harborFirst), "同预算的上下游选址应在准时和补传之间形成取舍");
  check(routed.log.filter(entry => entry.text.includes("合网章")).length === 1, "首次合网事件未正确去重");
  check(routed.log.filter(entry => entry.text.includes("这一班终于联络上了")).length === routed.m.recoveryLogged.filter(Boolean).length, "同一地区的长时失联恢复日志重复");
})();
