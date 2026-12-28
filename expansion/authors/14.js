(function (T) {
  "use strict";

  const belts = [
    { name: "海岸", sites: [0, 3] },
    { name: "低地", sites: [1, 4] },
    { name: "高地", sites: [2, 5] }
  ];

  function signal(s, site, calibrate) {
    const precision = T.clamp(s.m.precision[site] + (calibrate === site ? 45 : 0));
    return precision * (0.55 + s.districts[site].power * 0.0045);
  }

  function pairedHours(s, {sites: [a, b]}, calibrate = -1, sampleHour = s.hour) {
    const stamps = s.m.calibratedAt;
    const first = calibrate === a ? s.hour : (stamps?.[a] ?? -100);
    const second = calibrate === b ? s.hour : (stamps?.[b] ?? -100);
    // 本时刻读数也计入有效窗，较早一次校准恰好满24小时时仍可核对。
    return Math.max(0, 25 - (sampleHour - Math.min(first, second)));
  }

  function beltSignal(s, belt, calibrate = -1, sampleHour = s.hour) {
    const [a, b] = belt.sites;
    const first = signal(s, a, calibrate);
    const second = signal(s, b, calibrate);
    const weaker = Math.min(first, second);
    const base = 0.8 * Math.max(first, second) + 0.2 * weaker;
    const paired = pairedHours(s, belt, calibrate, sampleHour);
    const crossCheck = paired ? weaker * (s.weather.wind >= 50 ? 0.28 : 0.02) : 0;
    return T.clamp(base + crossCheck);
  }

  function networkSignal(readings) {
    return Math.min(...readings) * 0.60 + T.avg(readings) * 0.40;
  }

  T.registerMission({
    id: "14", name: "群岛联合观测", scenario: "gale", metric: "有效观测", unit: "分",
    blurb: "强风会带偏测风仪，海岸、低地和高地缺少任何一侧的读数，都难以拼成一份完整风报。",
    instructions: "三带均需维护，同带双站在24小时内校准可交叉核读，强风时收益更高。到第72小时累计70分即可交付风报。",
    award: { id: "project", label: "校准观测仪", cost: 10,
      hint: "为所选地区的仪器校准，恢复最多45点精度。道路不足25或仪器精度已达92时不能作业。" },
    init(s) {
      s.m.precision = s.districts.map(d => 42 + 21 * T.noise(s.seed, 0, d.id, 1401));
      s.m.calibratedAt = s.districts.map(() => -100);
      s.m.archive = 0;
      s.m.stormSamples = 0;
      s.m.pairedSamples = 0;
    },
    act(s, target) {
      if (!Number.isInteger(target)) return false;
      const d = s.districts[target];
      if (!d || d.road < 25 || s.m.precision[target] >= 92) return false;
      s.m.precision[target] = T.clamp(s.m.precision[target] + 45);
      if (!s.m.calibratedAt) s.m.calibratedAt = s.districts.map(() => -100);
      s.m.calibratedAt[target] = s.hour;
      return true;
    },
    hourly(s) {
      const {wind, rain} = s.weather;
      for (const d of s.districts) {
        const drift = 0.27 + 0.012 * wind * (0.62 + d.coast) + 0.003 * rain;
        s.m.precision[d.id] = T.clamp(s.m.precision[d.id] - drift);
      }
      const usable = networkSignal(belts.map(belt => beltSignal(s, belt)));
      // 每小时信号达到80可记满该小时，其他时段的盈余不能补回漏报。
      s.m.archive += T.clamp(usable / 80, 0, 1) * (100 / 72);
      if (wind >= 58 && usable >= 55) {
        s.m.stormSamples++;
        const checked = belts.find(band => pairedHours(s, band) && band.sites.every(id => s.m.precision[id] > 0));
        if (checked) s.m.pairedSamples = (s.m.pairedSamples ?? 0) + 1;
        if (checked && s.m.pairedSamples === 1) {
          T.note(s, checked.name + "两站完成核读，第一份带双站记录的强风合格报已交给道班。");
        } else if (s.m.stormSamples === 1) {
          T.note(s, "三带风报首次在强风中交叉印证，道班据此调整了巡检。");
        }
        for (const d of s.districts) d.road = T.clamp(d.road + 0.45 * (0.5 + d.coast));
      }
    },
    progress(s) { return T.clamp(s.m.archive); },
    reading(s) {
      // 接近门槛时保留成败区别，其余分值按两位小数显示。
      const archived = (s.m.archive < 70 ? Math.min(s.m.archive, 69.99) : s.m.archive).toFixed(2);
      const summary = "累计观测 " + archived + " 分，强风合格报 " + s.m.stormSamples
        + " 份，其中双站核读 " + (s.m.pairedSamples ?? 0) + " 份。";
      if (s.hour >= 72) {
        return summary + (s.m.archive >= 70 ? "三日风报已达交付标准。" : "三日风报低于 70 分交付标准。");
      }
      const readings = belts.map(belt => beltSignal(s, belt));
      const weak = readings.indexOf(Math.min(...readings));
      const belt = belts[weak];
      const nextHour = s.hour + 1;
      const nextBase = beltSignal(s, belt, -1, nextHour);
      const options = belt.sites.map(id => {
        const d = s.districts[id];
        if (d.road < 25) return d.name + "道路受阻";
        if (s.m.precision[id] >= 92) return d.name + "仪器已准";
        const gain = beltSignal(s, belt, id, nextHour) - nextBase;
        const available = pairedHours(s, belt);
        const extended = pairedHours(s, belt, id);
        const through = Math.min(72, s.hour + extended - 1);
        const currentEnd = Math.min(72, s.hour + available - 1);
        const extension = through > s.hour && through > currentEnd ? "（核读可至第" + through + "小时）" : "";
        return d.name + "约增" + gain.toFixed(0) + extension;
      });
      const paired = belts.filter(band => pairedHours(s, band));
      const check = paired.length ? paired.map(band => band.name + "核读至第"
        + Math.min(72, s.hour + pairedHours(s, band) - 1) + "小时").join("，") + "。" : "暂无双站核读。";
      return summary + check + "全岛信号 " + Math.floor(networkSignal(readings)) + "，80 记满本小时。"
        + belt.name + "带信号最弱。按当前风力和供电估算下小时增幅，" + options.join("，") + "。";
    }
  });
})(T);
