(function () {
  "use strict";

  const principal = 24;
  const repayment = 4;
  const openingCost = 7;
  const countOpen = m => m.works.filter(x => x >= 0 && x < 100).length;
  const countBuilt = m => m.works.filter(x => x === 100).length;

  // 已通车区把当班路费直接缴入本区的还债账户。
  function toll(s, d) {
    return s.m.works[d.id] === 100 ? Math.floor(d.road * d.pop / 42000) : 0;
  }

  function settlement(s, hour) {
    const m = s.m;
    const due = s.districts.map(d => Math.max(0, Math.min(repayment, m.debt[d.id]) - toll(s, d)));
    let transfers = 0;
    let firstTransfer = "";
    if (hour % 12 === 0) {
      for (const donor of s.districts) {
        if (m.debt[donor.id] > 0 || donor.road < 60 || toll(s, donor) < 1) continue;
        let oldest = -1;
        for (const [a, b] of s.edges) {
          const id = a === donor.id ? b : b === donor.id ? a : -1;
          if (id < 0 || due[id] <= 0 || s.districts[id].road < 60) continue;
          if (oldest < 0 || m.opened[id] < m.opened[oldest] ||
              (m.opened[id] === m.opened[oldest] && id < oldest)) oldest = id;
        }
        if (oldest >= 0) {
          const share = Math.min(1, due[oldest]);
          due[oldest] -= share;
          transfers += share;
          if (!firstTransfer) firstTransfer = donor.name + "支援" + s.districts[oldest].name;
        }
      }
    }
    return {due, transfers, firstTransfer};
  }

  T.registerMission({
    id: "10",
    name: "群岛工务债券",
    scenario: "surge",
    blurb: "议会发行专项债修建堤路，风暴拖慢施工时，每六小时到期的债款仍要偿还。",
    instructions: "两支施工队分区开工，居民多的地区通车后每小时可积累更多服务点。每六小时先还债后收补给，每十二小时已清债的通车区还可用路费支援相邻工地。",
    metric: "工务履约",
    unit: "分",
    award: {
      id: "project", label: "发行工务债", cost: openingCost,
      hint: "付 7 点开工费，另借 24 点专用于本区堤路。每六小时还 4 点，通车后可用路费抵扣。"
    },
    init(s) {
      const m = s.m;
      m.works = s.districts.map(() => -1);
      m.debt = s.districts.map(() => 0);
      m.opened = s.districts.map(() => null);
      m.arrears = 0;
      m.service = 0;
      m.tollsPaid = 0;
      m.transfers = 0;
      const civic = s.districts.find(d => d.kind === "civic").id;
      m.works[civic] = 45;
      m.debt[civic] = 8;
      m.opened[civic] = -1;
    },
    act(s, target) {
      const m = s.m;
      if (!Number.isInteger(target) || m.works[target] !== -1 || countOpen(m) >= 2) return false;
      m.works[target] = 0;
      m.debt[target] = principal;
      m.opened[target] = s.hour;
      return true;
    },
    hourly(s) {
      const m = s.m;
      for (const d of s.districts) {
        const work = m.works[d.id];
        if (work < 0) continue;
        if (work < 100) {
          const pace = T.clamp(2.5 + d.road * 0.038 + d.power * 0.017 - d.flood * 0.046, 1, 8);
          m.works[d.id] = Math.min(100, work + pace);
          if (m.works[d.id] === 100) {
            d.levee = T.clamp(d.levee + 14);
            d.road = T.clamp(d.road + 16);
            T.note(s, d.name + "堤路通车，防护与通行改善。");
          }
        }
        if (m.works[d.id] === 100) m.service += d.road / 100 * (0.55 + d.pop / 1200);
      }
      if (s.hour % 6 !== 0) return;
      const {due, transfers, firstTransfer} = settlement(s, s.hour);
      if (transfers > 0 && !m.transfers) T.note(s, firstTransfer + "，本期首次用邻区路费抵债。");
      m.transfers = (m.transfers || 0) + transfers;
      for (const d of s.districts) {
        const offset = Math.min(repayment, m.debt[d.id]) - due[d.id];
        m.debt[d.id] -= offset;
        m.tollsPaid += offset;
      }
      // 先抵路费，再按开工先后兑付旧券。未兑付的款仍计入债务余额。
      const accounts = s.districts.filter(d => due[d.id] > 0);
      accounts.sort((a, b) => m.opened[a.id] - m.opened[b.id] || a.id - b.id);
      const previousArrears = m.arrears;
      for (const d of accounts) {
        const paid = Math.min(due[d.id], s.budget);
        s.budget -= paid;
        m.debt[d.id] -= paid;
        m.arrears += due[d.id] - paid;
      }
      if (!previousArrears && m.arrears > 0) T.note(s, "首笔工务债延期，未兑付款保留在账上。");
    },
    progress(s) {
      const m = s.m;
      const works = T.sum(m.works.map(value => Math.max(value, 0) / 100));
      return T.clamp(10 * works + m.service / 7.5 - 0.3 * T.sum(m.debt) - 0.5 * m.arrears);
    },
    reading(s) {
      const m = s.m;
      const format = value => Number(value.toFixed(1));
      const sites = s.districts.filter(d => m.works[d.id] >= 0 && m.works[d.id] < 100);
      const construction = sites.map(d => d.name + Math.floor(m.works[d.id]) + "%").join("、") || "无";
      const unbuilt = s.districts.filter(d => m.works[d.id] < 0);
      let options = "";
      if (s.hour < 72 && sites.length < 2 && unbuilt.length) {
        options = s.budget >= openingCost ? "。可开工 " + unbuilt.map(d => d.name).join("、") :
          "。空队待命，开工费还差 " + format(openingCost - s.budget);
      }
      const nextClose = (Math.floor(s.hour / 6) + 1) * 6;
      let payment = "";
      if (s.hour < 72) {
        const plan = settlement(s, nextClose);
        payment = "，下次结账预计支出 " + format(T.sum(plan.due));
        if (plan.firstTransfer) payment += "（" + plan.firstTransfer + "）";
      }
      return "通车 " + countBuilt(m) + "/6 区，累计服务 " + format(m.service) + " 点。在建工地 " + construction +
        options + "。余债 " + format(T.sum(m.debt)) + payment +
        "，路费已抵 " + format(m.tollsPaid) + "（含邻区支援 " + format(m.transfers || 0) +
        "），累计欠付 " + format(m.arrears) + "。";
    }
  });
})();
