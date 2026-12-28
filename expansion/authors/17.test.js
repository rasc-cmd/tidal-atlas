(function () {
  "use strict";
  const seed = 3765;
  const fresh = () => T.createMission("17", seed);
  const contract = T.missions["17"];
  function check(condition, message) {
    if (!condition) throw new Error("六岛轮值议会：" + message);
  }

  const initial = fresh();
  const chair = initial.m.firstChair;
  const others = initial.districts.map(d => d.id).filter(id => id !== chair);
  const selected = others[0];
  const snapshot = JSON.stringify(initial);
  check(!contract.act(initial, chair), "主席不能与本区签约");
  check(snapshot === JSON.stringify(initial), "无效签约改变了状态");
  let signed = T.step(initial, "project", selected);
  check(signed.hour === 1 && signed.budget === initial.budget - contract.award.cost, "首次签约应推进一小时并按价付费");
  check(snapshot === JSON.stringify(initial), "推进污染了原分支");
  check(signed.m.work[selected] > 0 && signed.m.partners.includes(selected), "签约后没有开始协作");
  const beforeRepeat = JSON.stringify(signed);
  check(!contract.act(signed, selected) && JSON.stringify(signed) === beforeRepeat, "重复签约应当零改动");
  check(contract.act(signed, others[1]), "第二份协定被拒绝");
  const beforeThird = JSON.stringify(signed);
  check(!contract.act(signed, others[2]) && JSON.stringify(signed) === beforeThird, "超额签约应当零改动");

  while (signed.hour < 12) signed = T.step(signed);
  check(!signed.m.partners.length, "交棒后旧约还在执行");
  const atTerm = signed.m.work.slice();
  check(T.step(signed).m.work.every((n, i) => n === atTerm[i]), "无新约时旧约仍在累计");
  check(contract.act(signed, chair), "卸任主席不能成为新协定的伙伴");

  function transfer(accessible) {
    const s = fresh();
    const host = s.districts[chair], partner = s.districts[selected];
    host.water = 95; partner.water = 35; host.food = partner.food = 60;
    host.road = partner.road = accessible ? 100 : 10;
    host.flood = partner.flood = accessible ? 0 : 100;
    contract.act(s, selected);
    s.hour = 1;
    contract.hourly(s);
    check(partner.water > 35 && host.water < 95 && Math.abs(host.water + partner.water - 130) < 1e-8, "互调饮水必须由富余区实际拨出");
    return s;
  }
  const clear = transfer(true), obstructed = transfer(false);
  check(clear.m.work[selected] > obstructed.m.work[selected], "道路与洪水未影响协作进度");
  check(clear.districts[selected].water > obstructed.districts[selected].water, "道路与洪水未影响调拨量");
  check(Math.abs(clear.m.exchanged - (clear.districts[selected].water - 35)) < 1e-8, "调拨清单与地区实收不符");
  const noDemand = fresh();
  for (const d of noDemand.districts) Object.assign(d, { road: 100, flood: 0, water: 75, food: 75 });
  contract.act(noDemand, selected);
  noDemand.hour = 1;
  contract.hourly(noDemand);
  check(noDemand.m.exchanged === 0, "库存相等应无须调拨");
  check(noDemand.m.work[selected] > 0 && noDemand.m.work[selected] < clear.m.work[selected], "相同运力下要区分待命与实际调拨");
  function sharedDock(power, order) {
    const s = fresh();
    for (const d of s.districts) Object.assign(d, { food: 50, water: 20, road: 100, flood: 0 });
    Object.assign(s.districts[chair], { power, water: 90 });
    // 两份申请的需求为 1.6 和 0.8，检查先后顺序和比例。
    s.districts[others[1]].water = 88.4;
    for (const id of order) contract.act(s, id);
    const stock = T.sum(s.districts.map(d => d.water));
    s.hour = 1;
    contract.hourly(s);
    check(Math.abs(T.sum(s.districts.map(d => d.water)) - stock) < 1e-9, "两区共用装卸点时仍应守恒");
    return s;
  }
  const lowPower = sharedDock(0, others.slice(0, 2));
  const highPower = sharedDock(100, others.slice(0, 2));
  const reversed = sharedDock(0, [others[1], others[0]]);
  const allocations = [lowPower.districts[others[0]].water - 20, lowPower.districts[others[1]].water - 88.4];
  check(Math.abs(lowPower.m.requested - 2.4) < 1e-8 && lowPower.m.delivered < lowPower.m.requested, "两份申请必须共享主席区装卸能力");
  check(Math.abs(allocations[0] - 2 * allocations[1]) < 1e-8, "运力不足时两份协定应按申请比例分配");
  check(highPower.m.delivered > lowPower.m.delivered, "主席区恢复供电后应提高实运量");
  check(reversed.districts.every((d, i) => Math.abs(d.water - lowPower.districts[i].water) < 1e-8), "申请先后不得改变同一小时的份额");
  check(contract.reading(lowPower).includes("实运"), "拥堵时应显示申请量与实运量");
  const countdown = fresh();
  countdown.hour = 48;
  const finalChair = (chair + 5) % 6;
  check(contract.reading(countdown).includes("可议" + countdown.districts[finalChair].name), "末任主席欠覆盖时，应在上任前提醒邀约");
  countdown.hour = 60;
  check(contract.reading(countdown).includes("12小时后闭会"), "末届应预告闭会");
  const returnTrip = fresh();
  const host = returnTrip.districts[chair];
  const supplier = returnTrip.districts[selected];
  Object.assign(host, { food: 10, water: 82 });
  Object.assign(supplier, { food: 90, water: 80 });
  contract.act(returnTrip, selected);
  returnTrip.hour = 1;
  contract.hourly(returnTrip);
  check(host.food > 10 && supplier.food < 90 && Math.abs(host.food + supplier.food - 100) < 1e-8, "伙伴区应能反向拨粮给主席区");
  check(host.water === 82 && supplier.water === 80, "同一线路应优先拨差额较大的物资");
  const cut = fresh();
  const remote = others.find(id => !cut.edges.some(edge => edge.includes(chair) && edge.includes(id)));
  check(remote !== undefined, "缺少可验证中转线路的远端岛区");
  for (const d of cut.districts) d.road = d.id === chair || d.id === remote ? 100 : 0;
  contract.act(cut, remote);
  cut.hour = 1;
  contract.hourly(cut);
  check(cut.m.work[remote] === 0 && cut.m.exchanged === 0, "中转路线断开时物资不能越过封闭道路");
  for (const d of cut.districts) d.road = 90;
  cut.hour++;
  contract.hourly(cut);
  check(cut.m.work[remote] > 0, "道路重新开放后应当恢复履约");

  function finish(policy) {
    let s = fresh();
    while (s.hour < 72) {
      let next = s;
      const signingHour = policy === "midterm" ? 6 : 0;
      if (s.hour % 12 === signingHour && policy !== "wait") {
        const host = (s.m.firstChair + Math.floor(s.hour / 12)) % 6;
        const partners = s.districts.map(d => d.id).filter(id => id !== host);
        partners.sort((a, b) => s.m.work[a] - s.m.work[b] || a - b);
        next = T.step(s, "project", policy === "focus" ? selected : partners[0]);
      }
      s = next.hour > s.hour ? next : T.step(s);
    }
    return s;
  }
  const wait = finish("wait"), focus = finish("focus"), rotate = finish("rotate");
  const midterm = finish("midterm");
  check(T.progress(wait) === 0 && T.progress(focus) > 0 && T.progress(focus) < 25, "单区不能代表整座群岛");
  check(T.progress(rotate) >= 70 && T.progress(rotate) <= 100, "参考种子的轮换签约策略未达成");
  check(midterm.budget === rotate.budget && T.progress(midterm) < T.progress(rotate), "相同花费下，晚签半届应损失履约时数");
  check(rotate.log.filter(entry => entry.text.includes("轮值议会完成全岛覆盖")).length === 1, "达成六区覆盖应只通报一次");
  check(contract.reading(wait).includes("六区均无有效协作记录") && contract.reading(focus).includes("5小时覆盖线"), "终局应说明未覆盖原因");
  check(contract.reading(rotate).includes("17小时计满线"), "全覆盖后应给出距离计满线最远的地区");
  const threshold = fresh();
  threshold.m.work.fill(5);
  check(Math.abs(T.progress(threshold) - (52 + 48 * 5 / 17)) < 1e-9, "覆盖与累计时数的权重不符");
  threshold.m.work[0] += 8.25;
  check(Math.abs(T.progress(threshold) - 70) < 1e-9, "全覆盖后再积8.25小时应达成合约");
  threshold.m.work.fill(20);
  check(T.progress(threshold) === 100, "累积时数超过计满线后不能突破百分制");
  check(JSON.stringify(finish("rotate")) === JSON.stringify(rotate), "轮换策略不可复现");
})();
