(function () {
  "use strict";

  const termHours = 12;
  const chairAt = (s, hour) => (s.m.firstChair + Math.min(5, Math.floor(hour / termHours))) % 6;
  const represented = s => s.m.work.filter(value => value >= 5).length;

  function shipment(s, chair, id) {
    const partner = s.districts[id];
    const path = T.route(s, chair.id, id);
    if (!path.length) return null;
    const road = Math.min(...path.map(i => s.districts[i].road)) / 100;
    const flood = Math.max(...path.map(i => s.districts[i].flood)) / 100;
    const access = T.clamp(0.32 + 0.68 * road - 0.3 * flood, 0.05, 1);
    const field = Math.abs(chair.food - partner.food) > Math.abs(chair.water - partner.water) ? "food" : "water";
    const transfer = T.clamp((chair[field] - partner[field]) / 2, -1.6 * access, 1.6 * access);
    return { partner, field, transfer, access };
  }

  T.registerMission({
    id: "17", name: "六岛轮值议会", scenario: "gale",
    blurb: "主席每十二小时交棒一次，偏远岛区担心整季都领不到互助物资。",
    instructions: "每届十二小时，可签两个外区，两份协定共用主席区装卸点，按实际运量累计协作时数。每区五小时算覆盖，十七小时计满，终局履约度达到七十分即可。",
    metric: "议会履约度", unit: "分",
    award: { id: "project", label: "签互助协定", cost: 12, hint: "由主席区与所选外区互调物资。每届每区只签一次，越早签可调拨的时间越长。" },

    init(s) {
      s.m.firstChair = s.seed % s.districts.length;
      s.m.partners = [];
      s.m.work = s.districts.map(() => 0);
      s.m.exchanged = 0;
      s.m.requested = 0;
      s.m.delivered = 0;
    },

    act(s, target) {
      const chair = chairAt(s, s.hour);
      if (s.hour >= 72 || !Number.isInteger(target) || !s.districts[target] || chair === target || s.m.partners.includes(target) || s.m.partners.length >= 2) return false;
      s.m.partners.push(target);
      return true;
    },

    hourly(s) {
      const chair = s.districts[chairAt(s, s.hour - 1)];
      const before = represented(s);
      const requests = s.m.partners.map(id => shipment(s, chair, id)).filter(Boolean);
      const demand = T.sum(requests.map(item => Math.abs(item.transfer)));
      const capacity = 1.15 + chair.power / 100;
      const share = demand > capacity ? capacity / demand : 1;
      for (const { partner, field, transfer, access } of requests) {
        const shipped = transfer * share;
        chair[field] -= shipped;
        partner[field] += shipped;
        s.m.work[partner.id] += 0.35 * access + 0.65 * Math.abs(shipped) / 1.6;
      }
      s.m.requested = demand;
      s.m.delivered = demand * share;
      s.m.exchanged += s.m.delivered;
      if (before < 6 && represented(s) === 6) T.note(s, "六区均已累计五个有效协作小时，轮值议会完成全岛覆盖。");
      if (s.hour % termHours === 0) s.m.partners = [];
    },

    progress(s) {
      const breadth = T.avg(s.m.work.map(value => Math.min(1, value / 5)));
      const service = T.avg(s.m.work.map(value => Math.min(1, value / 17)));
      return 52 * breadth + 48 * service;
    },

    reading(s) {
      const chair = chairAt(s, s.hour);
      const coverage = `已覆盖${represented(s)}/6区，累计互调${s.m.exchanged.toFixed(1)}点物资`;
      if (s.hour === 72) {
        const least = Math.min(...s.m.work);
        let result = "六区均已计满十七个协作小时";
        if (s.m.work.every(hours => hours === 0)) {
          result = "本季六区均无有效协作记录";
        } else if (least < 17) {
          const goal = least < 5 ? 5 : 17;
          const district = s.districts[s.m.work.indexOf(least)];
          const gap = Math.ceil((goal - least) * 10) / 10;
          result = `${district.name}协作时数最少，距${goal}小时${goal === 5 ? "覆盖线" : "计满线"}还差约${gap}小时`;
        }
        return `议会闭会。${coverage}。${result}。`;
      }
      const signatories = s.m.partners.length
        ? "已签" + s.m.partners.map(id => s.districts[id].name).join("、") : "本届尚有两席";
      let bottleneck = "本届两席已满";
      if (s.m.partners.length < 2) {
        const host = s.districts[chair];
        const gap = d => Math.max(Math.abs(d.food - host.food), Math.abs(d.water - host.water));
        const tier = d => Math.floor(s.m.work[d.id] / 5);
        const lastChance = d => s.hour >= 48 && s.hour < 60 && d.id === (chair + 1) % 6 && s.m.work[d.id] < 5;
        const candidates = s.districts.filter(d =>
          d.id !== chair && !s.m.partners.includes(d.id) && T.route(s, chair, d.id).length
        );
        candidates.sort((a, b) => tier(a) - tier(b) || Number(lastChance(b)) - Number(lastChance(a)) || gap(b) - gap(a) || a.id - b.id);
        const next = candidates[0];
        bottleneck = next ? `可议${next.name}（协作${s.m.work[next.id].toFixed(1)}小时，物资落差${gap(next).toFixed(1)}点）` : "其余外区道路中断，等待恢复";
        if (next && lastChance(next)) bottleneck += "，下届将主持至闭会，本届是它最后的签约机会";
      }
      const loading = s.m.requested > s.m.delivered + 0.01
        ? `上一小时${s.districts[chairAt(s, s.hour - 1)].name}受理${s.m.requested.toFixed(1)}点，受装卸供电影响实运${s.m.delivered.toFixed(1)}点。` : "";
      const end = s.hour >= 60 ? "闭会" : "交棒";
      return `${s.districts[chair].name}主持，${termHours - s.hour % termHours}小时后${end}。${signatories}。${loading}${coverage}。${bottleneck}。`;
    }
  });
})();
