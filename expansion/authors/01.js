(function () {
  "use strict";

  const fare = 7;
  const shiftHours = 12;
  const extraSeats = 8;

  // 每一份客流先等接驳船，至少一小时后才能换乘干线。
  function demand(s, district, hour) {
    const commute = (hour + district.id * 3) % 24;
    return 4 + Math.round(district.initialPop / 230) +
      (commute >= 6 && commute < 12 ? 4 : 0) +
      (commute >= 17 && commute < 21 ? 2 : 0);
  }

  function slowest(m) {
    return m.delivered.reduce((worst, count, i) =>
      count / m.target[i] < m.delivered[worst] / m.target[worst] ? i : worst, 0);
  }

  function progress(s) {
    const m = s.m;
    const network = T.sum(m.delivered) / T.sum(m.target);
    const i = slowest(m);
    const weakest = m.delivered[i] / m.target[i];
    return T.clamp(100 * (0.7 * network + 0.3 * weakest));
  }

  T.registerMission({
    id: "01", name: "群岛联程渡轮", scenario: "gale",
    blurb: "六区各有早晚客流，外港遇风减班，已到换乘码头的乘客还要等干线。",
    instructions: "在岸上候船人多的地区加班，岸上空位或末班前赶不及的换乘客流可触发支援干线。三日收班时，全岛送达率占七成，最低地区送达率占三成，合计七十分达成。",
    unit: "分", metric: "联程度",
    award: { id: "project", label: "加开接驳班", cost: fare, hint: "选区每小时增加八个船位，连续十二小时，同区不能叠加。其中最多四个船位可支援换乘；第七十一小时起停止新售。" },
    init(s) {
      const target = s.districts.map(d => {
        let total = 0;
        for (let h = 1; h <= 72; h++) total += demand(s, d, h);
        return total;
      });
      Object.assign(s.m, { target, waiting: Array(6).fill(0), transfer: Array(6).fill(0),
        delivered: Array(6).fill(0), extra: Array(6).fill(0), relief: 0, lastRelief: 0, milestone: 0 });
    },
    act(s, i) {
      if (s.hour >= 71 || !Number.isInteger(i) || !s.districts[i] || s.m.extra[i] > 0) return false;
      s.m.extra[i] = shiftHours;
      return true;
    },
    hourly(s) {
      const m = s.m;
      m.lastRelief = 0;
      for (const d of s.districts) {
        const i = d.id;
        m.waiting[i] += demand(s, d, s.hour);
        const windLoss = s.weather.wind * (0.018 + d.coast * 0.023);
        const pier = Math.max(1, Math.floor(2.8 + d.road * 0.066 - d.flood * 0.045 - windLoss));
        const trunk = Math.max(1, Math.floor(8 + d.power * 0.075 - windLoss));
        const extra = m.extra[i] ? extraSeats : 0;
        const spare = Math.max(0, pier + extra - m.waiting[i]);
        // 数到本小时在内，现有码头乘客还可赶上几趟干线。
        const late = Math.max(0, m.transfer[i] - trunk * (73 - s.hour));
        const overflow = Math.max(0, m.transfer[i] - trunk);
        const relief = Math.min(extra, 4, overflow, Math.max(spare, late));
        const completed = Math.min(m.transfer[i], trunk + relief);
        const boarded = Math.min(m.waiting[i], pier + extra - relief);
        m.lastRelief += relief;
        m.waiting[i] -= boarded;
        m.transfer[i] += boarded - completed;
        m.delivered[i] += completed;
        m.extra[i] = Math.max(0, m.extra[i] - 1);
        // 接驳减少公路分担的客流，滞留则令通行缓慢。
        d.road = T.clamp(d.road + Math.min(0.5, completed * 0.04) - Math.min(1.1, m.waiting[i] / 160));
      }
      m.relief = (m.relief || 0) + m.lastRelief;
      if (m.milestone === 0 && progress(s) >= 70) {
        m.milestone = 1;
        T.note(s, "六区联程达到七十分，末班船前仍可补足慢线。");
      }
    },
    progress,
    reading(s) {
      const m = s.m;
      if (!s.hour) return "首班尚未开出。全岛三日预计 " + T.sum(m.target) + " 人次，先给通勤量大的居民区排班。";
      if (s.hour >= 71) {
        const label = s.hour === 71 ? "加班售票结束，干线还可换乘一次。" : "末班干线已收班。";
        return label + "已送达 " + T.sum(m.delivered) + " 人次，其中加班船支援换乘 " +
          (m.relief || 0) + " 人次；岸上 " + T.sum(m.waiting) + "，码头待转 " + T.sum(m.transfer) + "。";
      }
      const open = s.districts.filter(d => !m.extra[d.id]);
      const candidate = open.length && open.reduce((a, b) => m.waiting[a.id] >= m.waiting[b.id] ? a : b);
      const busiest = m.transfer.indexOf(Math.max(...m.transfer));
      const last = slowest(m);
      let shore = "六区加班船均在运行";
      if (candidate) {
        const booking = s.budget >= fare ? "可加班" : "排班还差 " + (fare - s.budget) + " 点";
        shore = candidate.name + "岸上 " + m.waiting[candidate.id] + " 人次，" + booking;
      }
      const relief = m.lastRelief ? "，本小时加班船已支援换乘 " + m.lastRelief + " 人次" : "";
      return shore + "；" + s.districts[busiest].name + "码头待转 " + m.transfer[busiest] +
        " 人次" + relief + "。三日送达率最低：" + s.districts[last].name + " " +
        Math.round(100 * m.delivered[last] / m.target[last]) + "%。";
    }
  });
})();
