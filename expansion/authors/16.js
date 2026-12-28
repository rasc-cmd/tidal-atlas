(function () {
  "use strict";

  function busiest(m) {
    return m.pending.indexOf(Math.max(...m.pending));
  }

  function fillRates(m) {
    return m.filled.map((value, id) => value / (value + m.pending[id]));
  }

  function showAmount(amount) {
    return amount > 0 && amount < 0.005 ? "不足0.01" : amount.toFixed(2);
  }

  function repair(s, id, capacity) {
    const m = s.m;
    const d = s.districts[id];
    const amount = Math.min(capacity, m.pending[id], m.parts);
    m.parts -= amount;
    m.pending[id] -= amount;
    m.filled[id] += amount;
    d.road = T.clamp(d.road + 0.65 * amount);
    d.power = T.clamp(d.power + 1.1 * amount);
    return amount;
  }

  function relayWork(s, home, unusedCapacity) {
    const m = s.m;
    if (unusedCapacity <= 0 || m.parts <= 0 || m.pending[home] > 0) return;
    let best = -1;
    let bestPriority = 0;
    let allotment = 0;
    for (const [a, b] of s.edges) {
      if (a !== home && b !== home) continue;
      const other = a === home ? b : a;
      const road = Math.min(s.districts[home].road, s.districts[other].road);
      if (road <= 5) continue;
      const deliverable = Math.min(m.pending[other], m.parts, unusedCapacity * 0.5 * road / 100);
      const priority = deliverable * m.pending[other];
      if (priority > bestPriority || (priority === bestPriority && other < best)) {
        best = other;
        bestPriority = priority;
        allotment = deliverable;
      }
    }
    if (best >= 0) {
      const delivered = repair(s, best, allotment);
      m.relayed = (m.relayed || 0) + delivered;
      m.lastRelay = { hour: s.hour, from: home, to: best, delivered };
    }
  }

  T.registerMission({
    id: "16", name: "群岛工坊排程", scenario: "gale",
    blurb: "六区的维修单同时涌入，工坊只有一支能够外派的抢修班。",
    instructions: "工坊用当地储备和电力制造备件，外派班清完本区工单后可转送备件到相邻地区。全岛交付率占七成，最弱地区交付率占三成。",
    unit: "分", metric: "工单履约度",
    award: { id: "project", label: "排三小时抢修班", cost: 9, hint: "外派班在目标区交件并修复道路和供电。临近结算时只做余下的工时，费用仍为 9。" },
    init(s) {
      const m = s.m;
      m.parts = 5;
      m.pending = s.districts.map(d => 1.5 + 2 * T.noise(s.seed, 0, d.id, 160));
      m.filled = s.districts.map(() => 0);
      m.crew = -1;
      m.remaining = 0;
      m.relayed = 0;
      m.lastRelay = null;
      m.milestone = false;
    },
    hourly(s) {
      const m = s.m;
      const works = s.districts.find(d => d.kind === "works");
      const machineCapacity = 0.18 + works.power * 0.0102;
      const supplyCapacity = Math.min(0.45 + 0.033 * works.stores, works.stores / 0.4);
      const produced = Math.min(10 - m.parts, machineCapacity, supplyCapacity);
      works.stores = T.clamp(works.stores - 0.4 * produced);
      m.parts += produced;
      for (const d of s.districts) {
        m.pending[d.id] += 0.125 + d.coast * 0.085 + d.flood * 0.0023 + s.weather.wind * 0.0008;
      }
      const next = busiest(m);
      repair(s, next, 0.27 + s.districts[next].road * 0.0015);
      if (m.remaining > 0) {
        const d = s.districts[m.crew];
        const capacity = 0.45 + 0.023 * d.road;
        const repaired = repair(s, m.crew, capacity);
        relayWork(s, m.crew, capacity - repaired);
        m.remaining -= 1;
        if (m.remaining === 0) m.crew = -1;
      }
      if (!m.milestone && Math.min(...m.filled) >= 7) {
        m.milestone = true;
        T.note(s, "六区都已签收至少七份备件，工坊完成首轮巡修。");
      }
    },
    act(s, target) {
      const m = s.m;
      if (s.hour >= 72 || !Number.isInteger(target) || !s.districts[target] ||
          m.remaining > 0 || m.pending[target] < 0.5) return false;
      m.crew = target;
      m.remaining = Math.min(3, 72 - s.hour);
      return true;
    },
    progress(s) {
      const m = s.m;
      const filled = T.sum(m.filled);
      const overall = filled / (filled + T.sum(m.pending));
      return 70 * overall + 30 * Math.min(...fillRates(m));
    },
    reading(s) {
      const m = s.m;
      const id = busiest(m);
      const rates = fillRates(m);
      const least = rates.indexOf(Math.min(...rates));
      const works = s.districts.find(d => d.kind === "works");
      const coverage = m.filled.every(value => value === 0)
        ? "六区都在等首批交件"
        : `交付率最低为${s.districts[least].name}（${Math.round(rates[least] * 100)}%）`;
      let crew = "外派班可出发";
      if (m.remaining) crew = `${s.districts[m.crew].name}驻班还剩${m.remaining}小时`;
      if (s.hour === 72) crew = `三日结算，邻区共签收${showAmount(m.relayed || 0)}份转送维修量`;
      const last = m.lastRelay;
      const relay = last && s.hour < 72
        ? `第${last.hour}小时由${s.districts[last.from].name}转至${s.districts[last.to].name}${showAmount(last.delivered)}份。`
        : "";
      return `备件${m.parts.toFixed(1)}/10，${works.name}工坊储备${works.stores.toFixed(1)}。积单最多为${s.districts[id].name}（${m.pending[id].toFixed(1)}份），${coverage}。${crew}。${relay}`;
    }
  });
}());
