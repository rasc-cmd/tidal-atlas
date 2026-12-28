(function () {
  "use strict";
  const cost = 12;

  function weakest(s) {
    return s.m.charts.indexOf(Math.min(...s.m.charts));
  }

  T.registerMission({
    id: "13", name: "群岛测绘队", scenario: "surge",
    blurb: "风暴潮移走了旧浮标，各岛之间的浅滩需要从两岸重新测绘。",
    instructions: "在相连两区架设航标，让船队分别取得涨潮和落潮测线，可信度较低的一线权重更高。每六小时，可信度达65点的航段记一班，终局按全网均值、最弱航段、达标班次合计，达70点即可交付。",
    metric: "测绘履约分", unit: "点",
    award: { id: "project", label: "重设测绘航标", cost, hint: "将本区航标强度恢复至100，邻岸也有航标时测绘更快。强度高于85时无需重设。" },
    init(s) {
      s.m.beacons = s.districts.map(d => d.kind === "port" ? 61 : 25 + 18 * d.elev);
      s.m.charts = s.edges.map(([a, b]) => 32 + 8 * (s.districts[a].elev + s.districts[b].elev));
      s.m.rising = s.m.charts.slice();
      s.m.falling = s.m.charts.slice();
      s.m.previousTide = s.weather.tide;
      s.m.chartShifts = 0;
      s.m.announced = false;
    },
    act(s, target) {
      if (!Number.isInteger(target) || !s.districts[target] || s.m.beacons[target] > 85) return false;
      s.m.beacons[target] = 100;
      return true;
    },
    hourly(s) {
      const { beacons, charts } = s.m;
      // 升级前的存档以原海图读数为两条测线的共同起点。
      s.m.rising ??= charts.slice();
      s.m.falling ??= charts.slice();
      const previousTide = s.m.previousTide ?? T.weatherAt(s.seed, Math.max(0, s.hour - 1), s.scenarioId).tide;
      const currentTide = s.weather.tide;
      const tideChange = currentTide - previousTide;
      s.m.previousTide = currentTide;
      const sounding = tideChange > 0 ? s.m.rising : s.m.falling;
      // 靠近转潮时，短测线贡献按潮位变化幅度逐渐减小。
      const observationRate = 0.22 * Math.min(1, Math.abs(tideChange) / 2.5);
      for (const d of s.districts) {
        const wear = 0.24 + d.coast * (s.weather.wind + s.weather.tide) / 185;
        beacons[d.id] = T.clamp(beacons[d.id] - wear);
      }
      const sums = s.districts.map(() => 0);
      const counts = s.districts.map(() => 0);
      s.edges.forEach(([a, b], i) => {
        const weak = Math.min(beacons[a], beacons[b]);
        const strong = Math.max(beacons[a], beacons[b]);
        const power = Math.min(s.districts[a].power, s.districts[b].power);
        const survey = 15 + 0.66 * weak + 0.27 * strong + power * 0.07 - s.weather.wind * 0.085;
        sounding[i] = T.clamp(sounding[i] + observationRate * (survey - sounding[i]));
        const low = Math.min(s.m.rising[i], s.m.falling[i]);
        const high = Math.max(s.m.rising[i], s.m.falling[i]);
        charts[i] = 0.72 * low + 0.28 * high;
        sums[a] += charts[i];
        sums[b] += charts[i];
        counts[a]++;
        counts[b]++;
        if (s.hour % 6 === 0 && charts[i] >= 65) s.m.chartShifts++;
      });
      s.districts.forEach(d => {
        if (counts[d.id]) d.road = T.clamp(d.road + (sums[d.id] / counts[d.id] - 45) * 0.023);
      });
      if (Math.min(...charts) >= 70 && !s.m.announced) {
        T.note(s, "测绘队已复核所有航段，每段可信度均已达到70点。");
        s.m.announced = true;
      }
    },
    progress(s) {
      return T.clamp(0.51 * T.avg(s.m.charts) + 0.24 * Math.min(...s.m.charts) +
        25 * s.m.chartShifts / (12 * s.edges.length));
    },
    reading(s) {
      const i = weakest(s);
      const [a, b] = s.edges[i];
      const lower = s.m.beacons[a] <= s.m.beacons[b] ? a : b;
      const rising = s.m.rising?.[i] ?? s.m.charts[i];
      const falling = s.m.falling?.[i] ?? s.m.charts[i];
      let advice = s.districts[lower].name + "可重设";
      if (s.hour >= 72) advice = "测绘船已交班";
      else if (s.m.beacons[lower] > 85) {
        let next = "可巡别区";
        if (Math.min(rising, falling) < 65) next = rising <= falling ? "待涨潮补测" : "待落潮补测";
        advice = "两岸航标已就绪，" + next;
      } else if (s.budget < cost) advice = "重设还缺" + (cost - s.budget) + "点预算";
      return s.districts[a].name + "—" + s.districts[b].name + "海图最弱（" +
        s.m.charts[i].toFixed(1) + "点，涨测" + rising.toFixed(1) + "、落测" + falling.toFixed(1) + "）。两岸航标" +
        Math.ceil(s.m.beacons[a]) + "/" + Math.ceil(s.m.beacons[b]) + "，" + advice +
        "。达标班次" + s.m.chartShifts + "/" + (12 * s.edges.length) + "。";
    }
  });
}());
