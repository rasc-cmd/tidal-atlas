(function () {
  "use strict";

  const m = T.missions["09"];
  const fresh = () => T.createMission("09", 2957);
  const check = (ok, msg) => { if (!ok) throw Error("潮窗鱼市：" + msg); };
  const near = (a, b) => Math.abs(a - b) < 1e-8;

  const initial = fresh();
  const original = JSON.stringify(initial);
  const booked = T.step(initial, "project", 1);
  check(original === JSON.stringify(initial), "下单影响原始存档");
  check(booked.hour === 1 && booked.budget === initial.budget - m.award.cost, "下单时钟或扣费错误");
  check(booked.m.orders[1] > 0, "专车没有保留未交付的订单");
  check(JSON.stringify(booked) === JSON.stringify(T.step(booked, "project", 1)), "重复接单改变状态");
  for (const invalid of [8, -1, "map", 1.5]) {
    check(!m.act(initial, invalid) && original === JSON.stringify(initial), "无效地区改变状态");
  }
  const smallOrder = fresh();
  smallOrder.m.receipts[1] = 9.25;
  const beforeSmall = JSON.stringify(smallOrder);
  check(!m.act(smallOrder, 1) && JSON.stringify(smallOrder) === beforeSmall, "不足一筐的余量仍允许派车");
  const underfunded = fresh();
  underfunded.budget = m.award.cost - 1;
  const beforeQuote = JSON.stringify(underfunded);
  check(m.reading(underfunded).includes("预订专车需 8"), "预算不足时仍提示派车");
  check(JSON.stringify(T.step(underfunded, "project", 0)) === beforeQuote &&
    JSON.stringify(underfunded) === beforeQuote, "预算不足时的查询或下单改变状态");

  // 从空港开始，分别用潮位、风力阻断入港，再开放潮窗。
  function emptyPort(tide, wind) {
    const s = fresh();
    s.m.stock = 0;
    s.weather = {tide, wind, rain: 0};
    s.hour = 1;
    m.hourly(s);
    return s.m.stock + T.sum(s.m.receipts);
  }
  for (const tide of [22, 40, 61]) check(emptyPort(tide, 20) > 0, "潮窗开放仍无卸鱼");
  for (const [tide, wind] of [[21.9, 20], [61.1, 20], [40, 62]]) {
    check(emptyPort(tide, wind) === 0, "不合潮风条件时仍有渔获产生");
  }

  // 暂停买家提货，单独核对船舱与港仓之间的货物流。
  function harbor(stock, offshore, tide, flood = 0) {
    const s = fresh();
    s.m.receipts.fill(10);
    s.m.stock = stock;
    s.m.offshore = offshore;
    s.districts[s.m.port].power = 100;
    s.districts[s.m.port].flood = flood;
    s.weather = {tide, wind: 25, rain: 0};
    s.hour = 1;
    m.hourly(s);
    return s;
  }
  const closedPort = harbor(0, 6.9, 80);
  check(closedPort.m.stock === 0 && closedPort.m.unloaded === 0 && closedPort.m.offshore === 7,
    "封港时船货应留在七筐舱位内");
  const emptyBoats = harbor(0, 0, 40);
  const caught = 1.6 * (1 - 25 / 125);
  check(near(emptyBoats.m.unloaded, caught) && near(emptyBoats.m.stock, caught) &&
    near(emptyBoats.m.offshore, 0), "空船卸港量超过当班渔获");
  const fullBoats = harbor(0, 7, 40);
  check(near(fullBoats.m.unloaded, 3) && near(fullBoats.m.offshore, 4), "开窗时未从船舱扣除实际卸港量");
  const fullWharf = harbor(13, 7, 40);
  check(near(fullWharf.m.stock, 13) && near(fullWharf.m.offshore + fullWharf.m.unloaded, 7) &&
    fullWharf.m.unloaded < 0.4, "仓满时挤掉船货或重复计入库存");
  check(harbor(0, 7, 40, 80).m.unloaded < fullBoats.m.unloaded, "港口积水没有压低卸货速度");

  const quoteState = fresh();
  m.act(quoteState, 1);
  const quoteSnapshot = JSON.stringify(quoteState);
  const noBuyers = T.clone(quoteState);
  noBuyers.m.orders.fill(0);
  noBuyers.m.receipts.fill(10);
  for (let h = 1; h <= 6; h++) {
    noBuyers.hour = h;
    noBuyers.weather = T.weatherAt(noBuyers.seed, h, noBuyers.scenarioId);
    m.hourly(noBuyers);
  }
  const free = Math.max(0, noBuyers.m.stock - T.sum(quoteState.m.orders));
  const shown = (Math.floor(free * 10) / 10).toFixed(1);
  check(m.reading(quoteState).includes("下班余货估算 " + shown + " 筐"),
    "班次读数与同港况无买家情形的六小时逐步盘点不符");
  check(JSON.stringify(quoteState) === quoteSnapshot, "查看下班余量影响了当前船货或订单");
  const lastShift = fresh();
  lastShift.hour = 71;
  lastShift.m.stock = 0;
  lastShift.m.offshore = 0;
  check(m.reading(lastShift).includes("收市前余货估算") && !m.reading(lastShift).includes("等下一班"),
    "末班说明把终局之后当作可派车的班次");

  const oldSave = fresh();
  delete oldSave.m.offshore;
  delete oldSave.m.unloaded;
  const oldText = m.reading(oldSave);
  check(!/undefined|NaN/.test(oldText) && oldText.includes("船上 3.0 筐"), "旧市场存档缺失船舱读数");
  const migrated = T.step(oldSave), newStart = T.step(fresh());
  check(near(migrated.m.offshore, newStart.m.offshore) && near(migrated.m.stock, newStart.m.stock),
    "旧版初始存档的船岸库存没有按同一初值接续");
  const restored = JSON.parse(JSON.stringify(booked));
  check(JSON.stringify(T.step(restored)) === JSON.stringify(T.step(booked)),
    "保存并恢复在途订单后，下一小时的船货或竞拍发生变化");

  // 只留一筐左右的存鱼。两台足以装完它的专车竞价。
  function scarceAuction(secondFood) {
    const s = fresh();
    s.weather = {tide: 90, wind: 20, rain: 0};
    s.m.stock = 1.1;
    for (const d of s.districts) d.road = 100;
    s.districts[1].food = 0;
    s.districts[2].food = secondFood;
    m.act(s, 1);
    m.act(s, 2);
    s.hour = 1;
    const kept = 1.1 * (0.87 + s.districts[s.m.port].power / 1000);
    m.hourly(s);
    check(near(s.m.stock + T.sum(s.m.receipts), kept), "竞拍和散客提货不守恒");
    return s;
  }
  const tied = scarceAuction(0);
  check(tied.m.receipts[1] > 0 && near(tied.m.receipts[1], tied.m.receipts[2]), "同价买家没有均分紧缺批次");
  const priced = scarceAuction(45);
  check(priced.m.receipts[1] > 0 && near(priced.m.receipts[2], 0), "高价买家未取得优先");
  check(priced.m.clearing >= priced.m.reserve, "成交低于底价");
  check(near(priced.m.turnover, T.sum(priced.m.receipts) * priced.m.clearing / 10), "稀缺批次的统一结算总额不符");
  check(near(priced.districts[1].food, priced.m.receipts[1] * 0.7), "交货未计入地区食物");
  const port = priced.m.port;
  check(near(priced.districts[port].stores, initial.districts[port].stores + priced.m.turnover / 5), "鱼市收入未补入港口储备");

  const expensive = fresh();
  expensive.weather = {tide: 65, wind: 20, rain: 0};
  expensive.m.stock = 0.7;
  expensive.m.receipts[1] = 8;
  expensive.districts[1].food = 99;
  m.act(expensive, 1);
  expensive.hour = 1;
  m.hourly(expensive);
  check(expensive.m.orders[1] > 0 && expensive.m.clearing === 0 &&
    expensive.m.turnover === 0, "低于底价的买家被强制成交");
  check(m.reading(expensive).includes("1 区报价未达底价"), "市场读数没有指出报价瓶颈");

  const isolated = fresh();
  isolated.edges = isolated.edges.filter(edge => !edge.includes(1));
  isolated.districts[1].food = 0;
  m.act(isolated, 1);
  isolated.hour = 1;
  m.hourly(isolated);
  check(isolated.m.orders[1] === 8 && isolated.m.receipts[1] === 0, "断开道路的买家仍然收到货");
  check(m.reading(isolated).includes("1 区等道路恢复"), "市场读数没有指出断路瓶颈");
  isolated.edges.push([isolated.m.port, 1]);
  isolated.hour++;
  m.hourly(isolated);
  check(isolated.m.orders[1] < 8 && isolated.m.receipts[1] > 0, "重新接通的道路没有恢复配送");

  const expiring = fresh();
  m.act(expiring, 1);
  expiring.hour = expiring.m.expires[1];
  expiring.weather = {tide: 90, wind: 80, rain: 0};
  expiring.m.stock = 0;
  m.hourly(expiring);
  check(expiring.m.orders[1] === 0 && T.sum(expiring.m.receipts) === 0, "无货时的专车没有如期撤单");

  function play(mode) {
    let s = fresh();
    for (let h = 0; h < 72; h++) {
      const candidates = s.districts.filter(d => s.m.orders[d.id] === 0 && s.m.receipts[d.id] <= 9);
      candidates.sort((a, b) => s.m.receipts[a.id] - s.m.receipts[b.id]);
      const target = mode === "port" ? s.m.port : candidates[0]?.id;
      const buy = mode !== "wait" && h % 12 === 0 && Number.isInteger(target);
      const previous = s;
      s = buy ? T.step(s, "project", target) : T.step(s);
      if (s.hour === h) s = T.step(s);
      check(s.hour === h + 1 && s.m.stock >= 0 && s.m.stock <= 13, "时钟或库存越界");
      check(s.m.offshore >= 0 && s.m.offshore <= 7 && s.m.unloaded >= 0 && s.m.unloaded <= 3,
        "船载量或卸港量越界");
      const sea = Math.min(7, previous.m.offshore * 0.975 + 1.6 * (1 - s.weather.wind / 125));
      const quay = previous.m.stock * (0.87 + s.districts[s.m.port].power / 1000);
      const received = T.sum(s.m.receipts) - T.sum(previous.m.receipts);
      check(near(sea + quay, s.m.offshore + s.m.stock + received), "船货、港存与签收的逐时合计不守恒");
      check(s.m.receipts.every((x,i) => x >= previous.m.receipts[i] && x <= 10 + 1e-8), "签收额回退或超出上限");
      check(s.districts.every((d,i) => d.pop <= previous.districts[i].pop), "人口增加");
    }
    return T.progress(s);
  }
  const idle = play("wait"), onePort = play("port"), rotation = play("rotate");
  check(idle < onePort && onePort < 70 && rotation >= 70, "只守一港与跨区排车的取舍消失");
  check(near(rotation, play("rotate")), "同种子同策略复盘不一致");
})();
