(function () {
  "use strict";

  const collectionCost = 9;
  const volunteerIntake = 0.045;
  const rackLimit = 5;
  const dispatchRoad = 60;
  function hourlyCapacity(district) {
    return 0.16 + 0.72 * district.power / 100 + 0.28 * district.road / 100;
  }

  function outstanding(m, i) {
    return Math.max(0, m.quota[i] - m.fixed[i] - (m.received?.[i] || 0));
  }

  function credited(m) {
    return T.sum(m.quota.map((quota, i) => quota - outstanding(m, i)));
  }

  function install(district, amount) {
    district.pump = T.clamp(district.pump + 0.35 * amount);
    district.road = T.clamp(district.road + 0.7 * amount);
  }

  function nextShipment(s, donor) {
    const m = s.m;
    if ((m.spares?.[donor.id] || 0) < 1) return null;
    let best = null;
    let bestPriority = 0;
    for (const [left, right] of s.edges) {
      if (left !== donor.id && right !== donor.id) continue;
      const next = s.districts[left === donor.id ? right : left];
      const road = Math.min(donor.road, next.road);
      if (road < dispatchRoad) continue;
      const i = next.id;
      const pending = Math.min(m.queue[i], (72 - s.hour) * hourlyCapacity(next));
      const shortage = Math.max(0, outstanding(m, i) - pending);
      const count = Math.floor(Math.min(m.spares[donor.id], road / 25,
        shortage, m.quota[i] / 4 - (m.received?.[i] || 0)));
      if (count < 1) continue;
      // 先走能多装整件的线路，同一车量优先支援缺口比例较大的邻区。
      const priority = 2 * count + shortage / m.quota[i];
      if (priority > bestPriority || (priority === bestPriority && i < best.target.id)) {
        bestPriority = priority;
        best = { source: donor, target: next, count };
      }
    }
    return best;
  }

  function dispatch(s) {
    for (const donor of s.districts) {
      const trip = nextShipment(s, donor);
      if (trip) {
        if (s.m.received.every(count => count === 0)) {
          T.note(s, donor.name + "向" + trip.target.name + "交付首批互助件，共 " + trip.count + " 件。");
        }
        s.m.spares[donor.id] -= trip.count;
        s.m.received[trip.target.id] += trip.count;
        install(trip.target, trip.count);
      }
    }
  }

  T.registerMission({
    id: "19", name: "旧件再上岗", scenario: "surge", metric: "分区翻修完成度", unit: "%",
    blurb: "潮水冲散各区的退役设备，修理班能把找回的旧件装回排水泵和交通设施。",
    instructions: "从旧件较多的地区收一批送到当地工棚，在 72 小时内让六区合计交付七成。每六小时，超额修好的整件可以沿畅通道路支援邻区。",
    award: { id: "project", label: "收件送修", cost: collectionCost, hint: "收取本区可用旧件，单批至多 10 件，工棚可容纳 12 件。在制品会逐小时完工。" },
    init(s) {
      s.m.scrap = s.districts.map(d => 6 + 4 * T.noise(s.seed, 0, d.id, 119));
      s.m.queue = s.districts.map(() => 1);
      s.m.fixed = s.districts.map(() => 0);
      s.m.quota = s.districts.map(d => 14 + Math.round(d.initialPop / 190));
      s.m.spares = s.districts.map(() => 0);
      s.m.received = s.districts.map(() => 0);
      s.m.notified = false;
    },
    act(s, target) {
      if (!Number.isInteger(target) || !s.districts[target]) return false;
      const count = Math.min(10, Math.floor(s.m.scrap[target]), Math.floor(12 - s.m.queue[target]));
      if (count < 1) return false;
      s.m.scrap[target] -= count;
      s.m.queue[target] += count;
      return true;
    },
    hourly(s) {
      const m = s.m;
      // 旧存档没有互助货架，将新库存从零接续。
      m.spares ??= s.districts.map(() => 0);
      m.received ??= s.districts.map(() => 0);
      for (const d of s.districts) {
        const i = d.id;
        // 水淹会浸坏露天材料；工棚内的在制品不受这项损耗。
        m.scrap[i] = T.clamp(m.scrap[i] * (1 - d.flood / 2000) + 0.17 + d.coast * 0.13, 0, 16);
        const volunteered = Math.min(m.scrap[i], 12 - m.queue[i], volunteerIntake);
        m.scrap[i] -= volunteered;
        m.queue[i] += volunteered;
        const completed = Math.min(m.queue[i], hourlyCapacity(d));
        const forLocalOrders = Math.min(outstanding(m, i), completed);
        m.queue[i] -= completed;
        m.fixed[i] += completed;
        m.spares[i] = Math.min(rackLimit, m.spares[i] + completed - forLocalOrders);
        install(d, forLocalOrders);
      }
      if (s.hour % 6 === 0 && s.hour > 0) dispatch(s);
      if (!m.notified && this.progress(s) >= 70) {
        m.notified = true;
        T.note(s, "翻修完成度已达七成。各区修好的旧件已经重新用于排水和通行。");
      }
    },
    progress(s) {
      return credited(s.m) / T.sum(s.m.quota) * 100;
    },
    reading(s) {
      const m = s.m;
      let summary = "已交付 " + credited(m).toFixed(1) + "/" + T.sum(m.quota) +
        " 件（邻区支援 " + T.sum(m.received || []) + " 件），在修 " + T.sum(m.queue).toFixed(1) + " 件。";
      if (s.hour >= 72) return summary + "收件已截止。";
      const ready = T.sum((m.spares || []).map(stock => Math.floor(stock)));
      if (ready > 0) {
        const nextTruck = s.hour - s.hour % 6 + 6;
        let example = null;
        for (const donor of s.districts) {
          const trip = nextShipment(s, donor);
          if (trip && (!example || trip.count > example.count)) example = trip;
        }
        summary += "架上有 " + ready + " 个整件。";
        if (example) {
          summary += "按当前路况，第 " + nextTruck + " 小时" + example.source.name + "可向" +
            example.target.name + "送 " + example.count + " 件。";
        } else {
          summary += "暂时没有通路且能够接单的邻区，两端道路均需达到 " + dispatchRoad + " 点。";
        }
      }
      if (s.budget < collectionCost) return summary + "再收一批还差 " + (collectionCost - s.budget) + " 点预算。";
      let best = null;
      let amount = 0;
      const hoursLeft = 72 - s.hour;
      for (const d of s.districts) {
        const i = d.id;
        const batch = Math.floor(Math.min(10, m.scrap[i], 12 - m.queue[i]));
        // 估算专项车队相较居民自行送件，能在截止前额外交付的份额。
        const regularWork = m.queue[i] + volunteerIntake * hoursLeft;
        const spareCapacity = hourlyCapacity(d) * hoursLeft - regularWork;
        const unfilled = outstanding(m, i) - regularWork;
        const useful = Math.min(batch, spareCapacity, unfilled);
        if (useful > amount) {
          best = d;
          amount = useful;
        }
      }
      return summary + (best && amount >= 0.1 ? "按当前工速，向" + best.name + "出队预计可多交付 " +
        amount.toFixed(1) + " 件。" : "这班可先等工棚翻修和居民送件。");
    }
  });
})();
