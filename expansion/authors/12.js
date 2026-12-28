(() => {
  "use strict";

  function shortage(d) {
    return 100 - Math.min(d.power, d.water, d.food);
  }

  function worst(s) {
    return s.m.debt.indexOf(Math.max(...s.m.debt));
  }

  function supply(s, receiver, available) {
    let donor = -1;
    let capacity = 0;
    let bestStock = 0;
    for (const [a, b] of s.edges) {
      if (a !== receiver.id && b !== receiver.id) continue;
      const other = s.districts[a === receiver.id ? b : a];
      const stock = available[other.id];
      const surplus = Math.max(0, stock - 15);
      const offer = Math.min(1.8, surplus / 6) * Math.min(receiver.road, other.road) / 100;
      if (offer <= 0) continue;
      const betterTie = stock > bestStock || (stock === bestStock && other.id < donor);
      if (offer > capacity || (offer === capacity && betterTie)) {
        donor = other.id;
        capacity = offer;
        bestStock = stock;
      }
    }
    return { donor, capacity };
  }

  function relay(s, hub, donor, incoming, delivery) {
    if (s.m.debt[hub.id] > 4) return 0;
    let target;
    let largest = 10;
    for (const [a, b] of s.edges) {
      if (a !== hub.id && b !== hub.id) continue;
      const other = s.districts[a === hub.id ? b : a];
      if (other.id === donor || s.m.shifts[other.id] || other.road <= 0) continue;
      const unmet = s.m.debt[other.id] - 1.8 * delivery[other.id];
      if (unmet > largest || (unmet === largest && target && other.id < target.id)) {
        largest = unmet;
        target = other;
      }
    }
    if (!target) return 0;
    const forwarded = incoming * 0.5 * Math.min(hub.road, target.road) / 100;
    delivery[target.id] += forwarded;
    if (!(s.m.relayTotal > 0)) {
      const amount = forwarded < 0.05 ? "不足0.1" : forwarded.toFixed(1);
      T.note(s, `首次转送：${hub.name}分出到货，${target.name}收到${amount}点物资。`);
    }
    return forwarded;
  }

  T.registerMission({
    id: "12",
    name: "六区同一本账",
    scenario: "surge",
    blurb: "港外的雨势转弱了，偏远街区的供给欠单却还在增加。",
    instructions: "给欠账较重的地区安排十二小时的跨区支援班。第72小时按当前欠账与此前每小时的最重欠账结算，公平服务指数达到70即可交账。",
    metric: "公平服务指数",
    unit: "分",
    award: { id: "project", label: "开设巡回支援班", cost: 11, hint: "支援班持续十二小时，邻仓保留15点库存。本区欠账降至4点后，可把部分到货转给欠账超过10点的空班邻区。" },
    init(s) {
      s.m.debt = s.districts.map(d => 8 + 0.20 * shortage(d) + 0.06 * (100 - d.road));
      s.m.shifts = s.districts.map(() => 0);
      s.m.meanWorst = Math.max(...s.m.debt);
      s.m.relayTotal = 0;
      s.m.unservedHours = s.districts.map(() => 0);
      s.m.lastGapNotice = -24;
    },
    act(s, target) {
      if (!Number.isInteger(target) || !s.districts[target] || s.m.shifts[target] > 0) return false;
      s.m.shifts[target] = 12;
      return true;
    },
    hourly(s) {
      s.m.unservedHours ??= s.districts.map(() => 0);
      const available = s.districts.map(d => d.stores);
      const delivery = s.districts.map(() => 0);
      const requests = s.districts.filter(d => s.m.shifts[d.id] > 0);
      requests.sort((a, b) => s.m.debt[b.id] - s.m.debt[a.id] || a.id - b.id);
      for (const d of requests) {
        const { donor, capacity } = supply(s, d, available);
        if (donor !== -1) {
          available[donor] -= capacity;
          const forwarded = relay(s, d, donor, capacity, delivery);
          delivery[d.id] += capacity - forwarded;
          s.m.relayTotal = (s.m.relayTotal || 0) + forwarded;
        }
      }
      for (const d of s.districts) {
        const i = d.id;
        const load = 0.018 * (shortage(d) - 13) + 0.003 * (80 - d.road);
        s.m.debt[i] = T.clamp(s.m.debt[i] + load - 1.8 * delivery[i], 0, 60);
        s.m.unservedHours[i] = delivery[i] === 0 && s.m.debt[i] >= 20 ? s.m.unservedHours[i] + 1 : 0;
        d.stores = available[i];
        if (s.m.shifts[i] > 0) s.m.shifts[i]--;
        if (delivery[i] > 0) {
          const key = ["power", "water", "food"].reduce((a, b) => d[a] <= d[b] ? a : b);
          d[key] = T.clamp(d[key] + 1.2 * delivery[i]);
        }
      }
      const worstDebt = Math.max(...s.m.debt);
      s.m.meanWorst += (worstDebt - s.m.meanWorst) / Math.max(1, s.hour);
      if (s.hour < 72 && s.hour - (s.m.lastGapNotice ?? -24) >= 24) {
        const overdue = s.districts.filter(d => s.m.unservedHours[d.id] >= 12);
        if (overdue.length) {
          const d = overdue.reduce((a, b) => s.m.debt[a.id] >= s.m.debt[b.id] ? a : b);
          T.note(s, `久候清单：${d.name}欠账已高于或等于20点，连续${s.m.unservedHours[d.id]}小时没有收到班组物资。`);
          s.m.lastGapNotice = s.hour;
        }
      }
      if (s.hour > 0 && s.hour % 24 === 0) {
        const i = worst(s);
        T.note(s, `六区对账：${s.districts[i].name}欠账最高，尚有 ${s.m.debt[i].toFixed(1)} 点。`);
      }
    },
    progress(s) {
      const burden = 0.45 * Math.max(...s.m.debt) + 0.30 * T.avg(s.m.debt) + 0.25 * s.m.meanWorst;
      return T.clamp(100 - 100 * burden / 60);
    },
    reading(s) {
      const i = worst(s);
      if (s.hour >= 72) {
        return `六区结账。最高一笔在${s.districts[i].name}（${s.m.debt[i].toFixed(1)}），六区平均${T.avg(s.m.debt).toFixed(1)}，历时最重欠账均值为${s.m.meanWorst.toFixed(1)}。各班累计转送${(s.m.relayTotal || 0).toFixed(1)}点物资。`;
      }
      const idle = s.districts.filter(d => s.m.shifts[d.id] === 0);
      const next = idle.length ? idle.reduce((a, b) => s.m.debt[a.id] >= s.m.debt[b.id] ? a : b) : null;
      const gap = s.m.unservedHours?.[i] || 0;
      const shift = s.m.shifts[i] ? `支援班还剩${s.m.shifts[i]}小时`
        : gap >= 6 ? `积欠后已等${gap}小时` : "尚未排班";
      let advice = "六区均有支援班。";
      if (next) {
        const { donor } = supply(s, next, s.districts.map(d => d.stores));
        advice = donor >= 0 ? `下一班可派往${next.name}，${s.districts[donor].name}可出货。`
          : `${next.name}的邻区目前无法送货。`;
      }
      return `${s.districts[i].name}欠账最高（${s.m.debt[i].toFixed(1)}，${shift}），六区平均${T.avg(s.m.debt).toFixed(1)}。${advice}`;
    }
  });
})();
