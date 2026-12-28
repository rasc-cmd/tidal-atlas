(function () {
  "use strict";
  const check = (ok, text) => { if (!ok) throw Error("渡轮自测：" + text); };
  const start = T.createMission("01", 2149);
  const first = T.step(start, "project", 4);
  check(start.m.extra[4] === 0 && first.m.extra[4] === 11, "首班时长或分支隔离失败");
  check(first.budget === start.budget - 7 && first.hour === 1, "首班扣费或时钟有误");
  check(T.sum(first.m.delivered) === 0 && T.sum(first.m.transfer) > 0, "乘客没有经过码头换乘");
  const repeat = T.step(first, "project", 4);
  check(JSON.stringify(repeat) === JSON.stringify(first), "已售班次重复占款或推进时间");
  const short = T.clone(first);
  short.budget = 4;
  check(JSON.stringify(T.step(short, "project", 0)) === JSON.stringify(short) &&
    T.missionOf(short).reading(short).includes("还差 3 点"), "余额不足时的排班提示或扣款有误");
  let renewed = first;
  while (renewed.hour < 12) renewed = T.step(renewed);
  check(renewed.m.extra[4] === 0 && T.step(renewed, "project", 4).hour === 13, "续班时点有误");

  const calm = T.clone(first), gale = T.clone(first);
  for (const s of [calm, gale]) {
    s.m.waiting.fill(50);
    s.m.transfer.fill(50);
  }
  calm.weather.wind = 0;
  gale.weather.wind = 100;
  const mission = T.missionOf(calm);
  mission.hourly(calm);
  mission.hourly(gale);
  check(calm.m.waiting[0] < gale.m.waiting[0] && calm.m.delivered[0] > gale.m.delivered[0],
    "外港风力应同时影响两段运力");

  function transferCase(hour, waiting, transfer, booked) {
    const s = T.clone(start), i = 5;
    s.hour = hour;
    s.weather.wind = 0;
    Object.assign(s.districts[i], { road: 80, power: 80, flood: 0 });
    s.m.waiting[i] = waiting;
    s.m.transfer[i] = transfer;
    s.m.extra[i] = booked ? 1 : 0;
    delete s.m.relief; // 旧存档中没有调船计数。
    mission.hourly(s);
    return s;
  }
  const regular = transferCase(36, 100, 50, true);
  const spare = transferCase(36, 0, 50, true);
  const final = transferCase(72, 100, 50, true);
  const noShift = transferCase(72, 100, 50, false);
  check(regular.m.relief === 0 && regular.m.delivered[5] === 14,
    "排队充足且班次有余时应优先接驳");
  check(spare.m.relief === 4 && spare.m.delivered[5] === 18,
    "岸上空位须在有码头积压时支援换乘");
  check(spare.m.lastRelief === 4 && mission.reading(spare).includes("本小时加班船已支援换乘 4 人次"),
    "实时简报应正确展示支援干线的实际人数");
  check(final.m.relief === 4 && final.m.delivered[5] - noShift.m.delivered[5] === 4 &&
    noShift.m.waiting[5] - final.m.waiting[5] === 4,
    "末班救急应从同一班八个船位中调出四个位");
  check(transferCase(72, 100, 0, true).m.delivered[5] === 0,
    "调船不能让刚抵达码头的乘客跳过换乘时间");

  const light = T.clone(first), crowded = T.clone(first);
  crowded.m.waiting[0] += 200;
  mission.hourly(light);
  mission.hourly(crowded);
  check(crowded.districts[0].road < light.districts[0].road &&
    crowded.districts[1].road === light.districts[1].road, "码头拥堵的道路反馈应只落在本区");

  const bottleneck = T.clone(first);
  bottleneck.m.delivered = bottleneck.m.target.map((d, i) => i === 2 ? 0 : d);
  const districtShare = bottleneck.m.target[2] / T.sum(bottleneck.m.target);
  check(Math.abs(T.progress(bottleneck) - 70 * (1 - districtShare)) < 1e-9,
    "单区落后时应同时扣减全岛与最低地区的完成度");
  check(mission.reading(bottleneck).includes(bottleneck.districts[2].name + " 0%"),
    "简报没有指出零送达地区");

  function sail(schedule) {
    let s = start;
    let previous = 0;
    let reliefTotal = 0;
    for (let h = 0; h < 72; h++) {
      if (h === 71) {
        check(JSON.stringify(T.step(s, "project", 1)) === JSON.stringify(s),
          "末班前一小时售出了来不及换乘的加班票");
      }
      const target = schedule(h);
      const crews = s.m.extra.filter(t => t > 0).length + Number(target >= 0);
      s = target >= 0 ? T.step(s, "project", target) : T.step(s);
      check(s.hour === h + 1, "班表未按时执行");
      const value = T.progress(s);
      check(value >= previous && value <= 100, "联程度范围或累计规则有误");
      previous = value;
      check(Number.isInteger(s.m.lastRelief) && s.m.lastRelief >= 0 && s.m.lastRelief <= 4 * crews &&
        s.m.relief === reliefTotal + s.m.lastRelief && s.m.relief <= T.sum(s.m.delivered),
        "加班支援数超过在岗船位或重复计入总数");
      reliefTotal = s.m.relief;
      s.districts.forEach((d, i) => {
        const counts = [s.m.waiting[i], s.m.transfer[i], s.m.delivered[i]];
        check(counts.every(n => Number.isInteger(n) && n >= 0), "客流出现负数或小数");
        if (s.hour % 24 === 0) {
          check(T.sum(counts) === s.m.target[i] * (s.hour / 24) / 3, d.name + " 客流不守恒");
        }
      });
    }
    return s;
  }
  const idle = sail(() => -1);
  const rotation = sail(h => h % 6 === 0 ? (h / 6) % 6 : -1);
  check(T.missionOf(idle).reading(idle).includes("末班"), "终局没有交代换乘结束");
  check(T.progress(rotation) >= 70 && T.progress(rotation) > T.progress(idle) + 5,
    "参考种子的错峰调度失去实际收益");

  const homeOnly = sail(h => h % 12 === 0 ? 4 : -1);
  const evenRoster = [4, 0, 4, 2, 4, 0];
  const dispersed = sail(h => h % 12 === 0 ? evenRoster[h / 12] : -1);
  const roster = [4, 2, 0, 4, 3, 1];
  const mixed = sail(h => h < 36 && h % 6 === 0 ? roster[h / 6] : -1);
  check(T.progress(homeOnly) < 70 && T.progress(mixed) >= 70 &&
    T.progress(dispersed) > T.progress(mixed) &&
    T.sum(mixed.m.delivered) > T.sum(dispersed.m.delivered), "玩家简报中等额班次的取舍失效");

  let fork = T.createMission("01", 5810);
  while (fork.hour < 66) fork = fork.hour % 12 === 0 ? T.step(fork, "project", 4) : T.step(fork);
  function finalShift(i) {
    let s = T.step(fork, "project", i);
    while (s.hour < 72) s = T.step(s);
    return s;
  }
  const moreWaiting = finalShift(2), lowerRate = finalShift(0);
  check(T.sum(moreWaiting.m.delivered) === T.sum(lowerRate.m.delivered) &&
    T.progress(moreWaiting) < 70 && T.progress(lowerRate) >= 70,
    "末六小时等运量分支应由地区公平项决定达成与否");

  // 在加班船运行中且码头有乘客时存档，过班后再比较全部结果。
  let original = first, restored = JSON.parse(JSON.stringify(first));
  for (let h = 1; h <= 14; h++) {
    original = T.step(original);
    restored = T.step(restored);
  }
  check(JSON.stringify(original) === JSON.stringify(restored), "续航后的存档丢失了换乘或班次状态");
})();
