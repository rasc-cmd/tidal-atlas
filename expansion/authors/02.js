(function (T) {
  "use strict";

  const capacity = 22;
  const cost = 9;
  const peakHour = { port: 6, farm: 5, civic: 13, works: 22, homes: 20, hill: 19 };
  function demandAt(district, hour) {
    const phase = (hour - peakHour[district.kind]) * Math.PI / 12;
    const targetPower = 88 + 7 * Math.cos(phase);
    return T.clamp((targetPower - district.power) * 0.17, 0, 5.2);
  }
  function covered(m) {
    return m.delivered.filter(units => units >= 12).length;
  }

  function handoverHint(s) {
    const hours = Math.min(8, 72 - s.hour);
    const rewardAvailable = covered(s.m) < 5;
    let best = null;
    for (const d of s.districts) {
      let demand = 0;
      for (let h = 1; h <= hours; h++) {
        demand += demandAt(d, s.hour + h);
      }
      const gap = Math.max(0, 12 - s.m.delivered[d.id]);
      const bonus = gap > 0 && rewardAvailable ? 18 * Math.min(1, demand / gap) : 0;
      const priority = demand + bonus;
      if (!best || priority > best.priority) best = { name: d.name, demand, priority };
    }
    if (!best || best.demand === 0) return "各区当前供电已足，暂可留班。";
    return "按当前供电估算，" + best.name + "未来 " + hours + " 小时约需 " + best.demand.toFixed(1) + " 格。";
  }

  T.registerMission({
    id: "02", name: "潮流储能班", scenario: "surge",
    blurb: "清晨的农田和晚间的住宅都在等电。潮水往复，六区共用一台移动逆变器。",
    instructions: "把逆变器派往缺电区，每班可供电八小时。送电总量占 60 分（225 格满分）；每个累计收电达 12 格的地区另计 8 分，最多五区。",
    unit: "格", metric: "累计送电",
    award: { id: "project", label: "转接储能馈线", cost,
      hint: "接入所选区八小时，按当时的缺电量送电。农田、港口清晨用电旺，住宅在晚间。同区最后两小时可续班。" },

    init(s) {
      Object.assign(s.m, {
        battery: 12, previousTide: s.weather.tide, generated: 0, curtailed: 0,
        delivered: s.districts.map(() => 0), feeder: -1, until: 0
      });
    },
    act(s, target) {
      const m = s.m;
      if (!Number.isInteger(target) || !s.districts[target] || (m.feeder === target && m.until - s.hour > 2)) return false;
      m.feeder = target;
      m.until = s.hour + 8;
      return true;
    },
    hourly(s) {
      const m = s.m;
      const port = s.districts.find(d => d.kind === "port");
      const current = Math.abs(s.weather.tide - m.previousTide);
      m.previousTide = s.weather.tide;
      // 流速看潮位的变化；积水会降低港口机组可用率。
      m.generated = current * 0.58 * (1 - port.flood / 180);
      const available = m.battery + m.generated;
      const active = m.feeder >= 0 && s.hour <= m.until;
      const district = active ? s.districts[m.feeder] : port;
      const demand = demandAt(district, s.hour);
      const limit = active ? 2.5 + district.road * 0.032 : 0.75;
      const sent = Math.min(available, demand, limit);
      m.curtailed += Math.max(0, available - sent - capacity);
      m.battery = T.clamp(available - sent, 0, capacity);
      const oldTotal = m.delivered[district.id];
      m.delivered[district.id] += sent;
      district.power = T.clamp(district.power + sent * 0.82);
      if (oldTotal < 12 && m.delivered[district.id] >= 12)
        T.note(s, district.name + "已收到 12 格潮电，完成首轮供电。");
    },
    progress(s) {
      return 60 * Math.min(1, T.sum(s.m.delivered) / 225) + 8 * Math.min(5, covered(s.m));
    },
    reading(s) {
      const m = s.m;
      const remaining = Math.max(0, Math.min(m.until, 72) - s.hour);
      let dispatch = "港口涓流供电";
      if (s.hour >= 72) dispatch = "值班结束";
      else if (remaining && m.feeder >= 0) {
        const d = s.districts[m.feeder];
        dispatch = d.name + "余 " + remaining + " 小时，每日 " + peakHour[d.kind] + " 时用电最旺";
      }
      const unfinished = s.districts.filter(d => m.delivered[d.id] < 12);
      const nearest = unfinished.reduce((best, d) => {
        if (!best || m.delivered[d.id] > m.delivered[best.id]) return d;
        if (m.delivered[d.id] === m.delivered[best.id] && d.power < best.power) return d;
        return best;
      }, null);
      const gap = nearest && covered(m) < 5 ?
        "，" + nearest.name + "还差 " + (Math.ceil((12 - m.delivered[nearest.id]) * 10) / 10) + " 格" : "";
      const hint = remaining <= 2 && s.hour < 72 ? handoverHint(s) : "";
      return "本时发电 " + m.generated.toFixed(1) + " 格，蓄电 " + m.battery.toFixed(1) + "/22 格。" +
        dispatch + "。累计送出 " + T.sum(m.delivered).toFixed(1) + " 格、弃电 " + m.curtailed.toFixed(1) +
        " 格。达标 " + covered(m) + " 区" + gap + "。" + hint;
    }
  });
})(T);
