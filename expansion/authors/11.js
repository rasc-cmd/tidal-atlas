(function (T) {
  "use strict";

  const catchment = {farm: 1.05, civic: 0.72, hill: 1.38};
  const capacity = level => 5 + 8 * level;
  // 联合合约沿用整座群岛的风暴情景。强潮时把更多任务量分给滞洪。
  const quotas = {spring: [55, 67], gale: [62, 60], surge: [75, 39]};

  T.registerMission({
    id: "11",
    name: "梯田留春水",
    scenario: "spring",
    blurb: "春汛很短，雨后农田却需连续灌溉。有限的梯池能留住多少来水？",
    instructions: "在农区、公共区或高地修整梯池，趁雨带经过截蓄来水，雨小后自动送往农区。到第 72 小时，滞洪和送田的综合完成度须达到 70%。",
    metric: "梯田水利完成度",
    unit: "%",
    award: {id: "project", label: "修整梯池", cost: 12, hint: "农区、公共区及高地可扩建三级。农区每级还增设 4 格田边塘，可接上游满池的溢水。"},

    init(s) {
      s.m.level = s.districts.map(() => 0);
      s.m.pool = s.districts.map(d => catchment[d.kind] ? 2 : 0);
      s.m.detained = 0;
      s.m.irrigated = 0;
      s.m.fieldPool = 0;
      s.m.relayed = 0;
      s.m.firstOverflow = false;
      s.m.firstDelivery = false;
      s.m.farm = s.districts.find(d => d.kind === "farm").id;
    },

    act(s, target) {
      const site = s.districts[target];
      if (!site || !catchment[site.kind] || s.m.level[target] >= 3) return false;
      s.m.level[target]++;
      return true;
    },

    hourly(s) {
      const m = s.m;
      const farm = s.districts[m.farm];
      const draw = Math.max(0, 30 - s.weather.rain) / 24;
      const rain = Math.max(0, s.weather.rain - 14) / 22;
      let irrigation = 0;
      let overflow = 0;
      let upstream = 0;
      for (const d of s.districts) {
        const area = catchment[d.kind];
        if (!area) continue;
        const i = d.id;
        const level = m.level[i];
        const room = capacity(level) - m.pool[i];
        // 钟楼埠的广场雨渠在大雨时汇入梯池，细雨时仍由本地坡面集水。
        const plazaRunoff = d.kind === "civic" ? T.clamp((s.weather.rain - 28) / 26, 0, 0.85) : 0;
        const gate = 0.23 + 0.34 * level;
        const inflow = rain * gate * (area + plazaRunoff);
        const runoff = Math.min(room, inflow);
        overflow += inflow - runoff;
        if (i !== m.farm) upstream += (inflow - runoff) * (0.25 + 0.0025 * d.road);
        const diverted = Math.min(room - runoff, d.flood, gate * area * d.flood / 20);
        m.pool[i] += runoff + diverted;
        d.flood = T.clamp(d.flood - diverted);
        if (s.weather.rain >= 30) m.detained += runoff + diverted;
        const release = Math.min(m.pool[i], draw * (0.39 + 0.31 * level));
        m.pool[i] -= release;
        // 农田池就地灌溉，公共区和高地引水渠的送达量受通行状况制约。
        irrigation += release * (i === m.farm ? 1 : 0.55 + 0.003 * d.road);
      }
      // 田边塘单独存放上游溢水，农区本地截住的来水仍留在原池。
      const farmLevel = m.level[m.farm];
      const fieldPool = m.fieldPool ?? 0;
      const transfer = Math.min(upstream, farmLevel * 0.55, 4 * farmLevel - fieldPool);
      const fieldRelease = Math.min(fieldPool + transfer, draw * 0.62);
      m.fieldPool = fieldPool + transfer - fieldRelease;
      m.relayed = (m.relayed ?? 0) + transfer;
      if (s.weather.rain >= 30) m.detained += transfer;
      irrigation += fieldRelease;
      m.irrigated += irrigation;
      farm.water = T.clamp(farm.water + irrigation * 0.5);
      farm.food = T.clamp(farm.food + irrigation * 0.18);
      if (!m.firstOverflow && overflow > 0.35 && s.weather.rain >= 30) {
        m.firstOverflow = true;
        T.note(s, transfer > 0 ? "上游梯池开始溢水，田边塘接住了经渠送来的余水。" : "梯渠来水超过空余池容，部分雨水绕过梯池。");
      }
      if (!m.firstDelivery && m.irrigated >= 25) {
        m.firstDelivery = true;
        T.note(s, "梯池累计送田达 25 格，旱时灌溉已为农区补水补粮。");
      }
    },

    progress(s) {
      const [floodQuota, waterQuota] = quotas[s.scenarioId] ?? quotas.spring;
      const stored = T.clamp(s.m.detained / floodQuota, 0, 1);
      const delivered = T.clamp(s.m.irrigated / waterQuota, 0, 1);
      return 100 * (0.55 * Math.min(stored, delivered) + 0.25 * stored + 0.20 * delivered);
    },

    reading(s) {
      const [floodQuota, waterQuota] = quotas[s.scenarioId] ?? quotas.spring;
      const sites = s.districts.filter(d => catchment[d.kind]);
      const works = sites.map(d => {
        const level = s.m.level[d.id];
        return d.name + " " + level + "级 " + s.m.pool[d.id].toFixed(1) + "/" + capacity(level);
      }).join("、");
      return "汛中拦蓄 " + s.m.detained.toFixed(1) + "/" + floodQuota + " 格，累计送田 " +
        s.m.irrigated.toFixed(1) + "/" + waterQuota + " 格。梯池水量 " + works + "。田边塘 " + (s.m.fieldPool ?? 0).toFixed(1) + "/" +
        (4 * s.m.level[s.m.farm]) + " 格，累计接回 " + (s.m.relayed ?? 0).toFixed(1) + " 格。";
    }
  });
})(T);
