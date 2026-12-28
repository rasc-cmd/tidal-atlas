(function (T) {
  "use strict";

  const goal = 10;
  const lot = 8;
  const lifetime = 12;
  const truckCost = 8;
  function open(weather) {
    return weather.tide >= 22 && weather.tide <= 61 && weather.wind < 62;
  }
  function moveCatch(weather, port, offshore, stock) {
    const catchNow = 1.6 * (1 - weather.wind / 125);
    const onBoats = Math.min(7, offshore * 0.975 + catchNow);
    const kept = stock * (0.87 + port.power / 1000);
    const unloaded = open(weather) ? Math.min(onBoats, 3 * (1 - port.flood / 160), 13 - kept) : 0;
    return {offshore: onBoats - unloaded, stock: kept + unloaded, unloaded};
  }
  function shiftSurplus(s) {
    let cargo = {offshore: s.m.offshore ?? 3, stock: s.m.stock};
    const port = s.districts[s.m.port];
    for (let h = s.hour + 1; h <= Math.min(72, s.hour + 6); h++) {
      cargo = moveCatch(T.weatherAt(s.seed, h, s.scenarioId), port, cargo.offshore, cargo.stock);
    }
    return Math.max(0, cargo.stock - T.sum(s.m.orders));
  }
  function windowLabel(s) {
    if (open(s.weather)) return "潮窗已开";
    if (s.hour >= 72) return "潮窗关闭";
    const horizon = Math.min(s.hour + lifetime, 72);
    for (let next = s.hour + 1; next <= horizon; next++) {
      if (open(T.weatherAt(s.seed, next, s.scenarioId))) return `潮窗关闭，预计第 ${next} 小时可卸鱼`;
    }
    return `潮窗关闭，预计至第 ${horizon} 小时仍无渔船入港`;
  }
  function delivered(s) {
    return T.sum(s.m.receipts.map(n => Math.min(n, goal)));
  }
  function canBook(s, i) {
    return Number.isInteger(i) && !!s.districts[i] && s.m.orders[i] <= 0 && goal - s.m.receipts[i] >= 1;
  }
  function dispatchText(s) {
    if (s.hour >= 72) return `鱼市成交总额 ${s.m.turnover.toFixed(1)} 券`;
    const eligible = s.districts.filter(d => canBook(s, d.id));
    if (!eligible.length) return "六区暂无加车需求";
    if (s.budget < truckCost) return `余款 ${s.budget}，预订专车需 ${truckCost}`;
    const least = eligible.reduce((a,b) => s.m.receipts[a.id] <= s.m.receipts[b.id] ? a : b);
    const surplus = shiftSurplus(s);
    const lastShift = s.hour + 6 >= 72;
    const label = lastShift ? "收市前余货估算" : "下班余货估算";
    const shown = (Math.floor(surplus * 10) / 10).toFixed(1);
    let advice = `可派往${least.name}`;
    if (surplus < 5) advice = lastShift ? "本班即将收市，留意剩余货量" : "可等下一班再派车";
    return `${label} ${shown} 筐，${advice}`;
  }
  function unload(s, i, quantity) {
    const d = s.districts[i];
    s.m.receipts[i] += quantity;
    s.m.stock -= quantity;
    d.food = T.clamp(d.food + quantity * 0.7);
  }
  function auction(s, port, access) {
    const m = s.m;
    const offered = m.stock;
    // 价格用整角记账，缺货与食物不足的买家愿意出较高的价。
    m.reserve = 14 + Math.round(8 * (1 - m.stock / 13));
    m.clearing = 0;
    m.belowReserve = 0;
    m.noRoute = 0;
    const groups = new Map();
    for (const d of s.districts) {
      const i = d.id;
      if (m.expires[i] < s.hour) m.orders[i] = 0;
      if (m.orders[i] <= 0) continue;
      const gap = Math.max(0, goal - m.receipts[i]);
      const price = 14 + Math.round((100 - d.food) * 0.085 + gap * 0.43);
      if (!access[i]) {
        m.noRoute++;
        continue;
      }
      if (price < m.reserve) {
        m.belowReserve++;
        continue;
      }
      const load = Math.min(m.orders[i], gap, 0.2 + access[i] / 100);
      if (load <= 0) continue;
      if (!groups.has(price)) groups.set(price, []);
      groups.get(price).push({i, load});
    }
    const prices = Array.from(groups.keys()).sort((a, b) => b - a);
    // 高价先配，同价按申购量配。全数售出时以最后一档成交价统一结算。
    for (const price of prices) {
      if (m.stock <= 1e-8) break;
      const group = groups.get(price);
      const demand = T.sum(group.map(b => b.load));
      const share = Math.min(1, m.stock / demand);
      for (const {i, load} of group) {
        const fill = load * share;
        unload(s, i, fill);
        m.orders[i] = Math.max(0, m.orders[i] - fill);
      }
      m.clearing = m.stock <= 1e-8 ? price : m.reserve;
    }
    for (const d of s.districts) {
      if (m.expires[d.id] <= s.hour || m.orders[d.id] < 1e-8) m.orders[d.id] = 0;
    }
    const proceeds = (offered - m.stock) * m.clearing / 10;
    m.turnover += proceeds;
    port.stores = T.clamp(port.stores + proceeds / 5);
  }
  T.registerMission({
    id: "09", name: "潮窗鱼市", scenario: "surge",
    blurb: "风高潮急时渔船进不了港，码头剩下的鲜鱼要分给六处买家。",
    instructions: "每区前十筐到货计入合约，累计四十二筐达成。给缺鱼的地区预订专车竞拍，供货少时高报价优先。",
    metric: "六区签收量", unit: "筐",
    award: {id: "project", label: "预订鱼市专车", cost: truckCost,
      hint: "为选区认购一至八筐，专车候货十二小时。港口至买家的沿途道路决定运量。"},
    init(s) {
      s.m.stock = 5;
      s.m.offshore = 3;
      s.m.unloaded = 0;
      s.m.receipts = s.districts.map(() => 0);
      s.m.orders = s.districts.map(() => 0);
      s.m.expires = s.districts.map(() => 0);
      s.m.port = s.districts.find(d => d.kind === "port").id;
      s.m.milestone = 0;
      s.m.reserve = 19;
      s.m.clearing = 0;
      s.m.belowReserve = 0;
      s.m.noRoute = 0;
      s.m.turnover = 0;
    },
    act(s, target) {
      const m = s.m;
      if (!canBook(s, target)) return false;
      m.orders[target] = Math.min(lot, goal - m.receipts[target]);
      m.expires[target] = s.hour + lifetime;
      return true;
    },
    hourly(s) {
      const m = s.m;
      const port = s.districts[m.port];
      // 船舱和港仓各自记账。封港时鱼仍留在海上，开窗后才能转入拍卖。
      const cargo = moveCatch(s.weather, port, m.offshore ?? 3, m.stock);
      m.unloaded = cargo.unloaded;
      m.offshore = cargo.offshore;
      m.stock = cargo.stock;

      const access = s.districts.map(d => {
        const path = T.route(s, port.id, d.id);
        return path.length ? Math.min(...path.map(i => s.districts[i].road)) : 0;
      });
      auction(s, port, access);

      // 余货留给各区自行来港的小买家，只消耗实际装车的部分。
      const pickups = access.map((road, i) =>
        Math.max(0, Math.min(goal - m.receipts[i], road ? 0.027 + road / 2300 : 0)));
      const total = T.sum(pickups);
      const availability = total ? T.clamp(m.stock / total, 0, 1) : 0;
      pickups.forEach((pickup, i) => {
        unload(s, i, pickup * availability);
        m.orders[i] = Math.min(m.orders[i], Math.max(0, goal - m.receipts[i]));
      });
      m.stock = T.clamp(m.stock, 0, 13);
      const totalReceived = delivered(s);
      const stage = totalReceived >= 42 ? 2 : totalReceived >= 21 ? 1 : 0;
      if (stage > m.milestone) {
        m.milestone = stage;
        T.note(s, stage === 2 ? "鱼市签收齐四十二筐，六区合约达成。" : "鱼市合约过半，账房已确认二十一筐到货。");
      }
    },
    progress(s) { return T.clamp(delivered(s) / (s.districts.length * goal) * 100); },
    reading(s) {
      const m = s.m;
      const orders = T.sum(m.orders);
      const quote = m.clearing ? `成交价 ${(m.clearing / 10).toFixed(1)} 券/筐` : `底价 ${(m.reserve / 10).toFixed(1)} 券/筐，本轮竞拍未成交`;
      const delay = [
        m.belowReserve ? `${m.belowReserve} 区报价未达底价` : "",
        m.noRoute ? `${m.noRoute} 区等道路恢复` : ""
      ].filter(Boolean).join("，");
      return `${windowLabel(s)}。船上 ${(m.offshore ?? 3).toFixed(1)} 筐，本小时卸港 ${(m.unloaded ?? 0).toFixed(1)} 筐，港存 ${m.stock.toFixed(1)} 筐，待装 ${orders.toFixed(1)} 筐。${quote}${delay ? "，" + delay : ""}。六区已签收 ${delivered(s).toFixed(1)} 筐，目标 42 筐。${dispatchText(s)}。`;
    }
  });
})(T);
