(function (T) {
  'use strict';

  const marketBoxes = 12;
  const dispatchCost = 8;
  const marketCircuit = [0, 1, 2, 5, 4, 3];

  function marketAt(hour) {
    return marketCircuit[Math.floor(hour / 6) % marketCircuit.length];
  }

  function orders(s) {
    const shift = Math.min(11, Math.floor(s.hour / 6));
    // 流动集市按环岛道路轮换，各岛据此预订这一班的粮箱。
    const queue = marketAt(s.hour);
    return s.districts.map(d => {
      const visitors = d.id === queue ? marketBoxes : 0;
      const local = 2 + Math.round(d.pop / 380 + d.flood / 38);
      return local + visitors + Math.floor(T.noise(s.seed, shift, d.id, 15) * 3);
    });
  }

  function unassigned(m, i) {
    const incoming = (m.transit || []).reduce((sum, load) => sum + (load.to === i ? load.boxes : 0), 0);
    return Math.max(0, m.order[i] - m.stock[i] - incoming);
  }

  function journey(s, target) {
    const path = T.route(s, 0, target);
    if (!path.length) return null;
    const bottleneck = Math.min(...path.map(i => s.districts[i].road));
    const hops = path.length - 1;
    const transfer = hops >= 2 ? 1 : 0;
    const delay = hops > 0 && bottleneck < 65 ? 1 : 0;
    return {
      hours: Math.max(1, hops + transfer + delay),
      capacity: 5 + Math.floor(bottleneck / 12)
    };
  }

  function loadSize(s, route, gap) {
    if (!route || route.hours > 6 - s.hour % 6) return 0;
    return Math.min(route.capacity, s.m.pool, gap);
  }

  function otherDestination(s, gaps) {
    let best;
    for (const d of s.districts) {
      const gap = gaps[d.id];
      if (!gap) continue;
      const route = journey(s, d.id);
      const boxes = loadSize(s, route, gap);
      if (!boxes) continue;
      const marketCargo = d.id === s.m.venue ? Math.max(0, boxes - Math.max(0, gap - marketBoxes)) : 0;
      const credit = boxes + marketCargo;
      if (!best || credit > best.credit || (credit === best.credit && gap > best.gap)) {
        best = {name: d.name, boxes, hours: route.hours, credit, gap};
      }
    }
    return best ? '可改送' + best.name + ' ' + best.boxes + ' 箱，' + best.hours + ' 小时到。' : '';
  }

  function revise(s) {
    const m = s.m;
    const prior = m.order.slice();
    const shift = Math.floor(s.hour / 6);
    for (const d of s.districts) {
      const correction = Math.floor(T.noise(s.seed, shift, d.id, 151) * 5) - 2
        + (d.food < 45 ? 1 : 0);
      m.order[d.id] = Math.max(1, prior[d.id] + correction);
    }
    const market = s.districts[m.venue];
    if (s.weather.wind * (0.6 + 0.4 * market.coast) >= 55) {
      let backup = market;
      for (const edge of s.edges) {
        if (!edge.includes(market.id)) continue;
        const neighbor = s.districts[edge[0] === market.id ? edge[1] : edge[0]];
        if (neighbor.elev > backup.elev && Math.min(market.road, neighbor.road) > 5) backup = neighbor;
      }
      if (backup.id !== market.id) {
        m.order[market.id] -= marketBoxes;
        m.order[backup.id] += marketBoxes;
        m.venue = backup.id;
        m.diversions++;
        if (m.diversions <= 3) T.note(s, '集市改址：' + market.name + '的十二箱时限订单改在' + backup.name + '领取。');
      }
    }
    m.correction = T.sum(m.order.map((qty, i) => Math.abs(qty - prior[i])));
  }

  T.registerMission({
    id: '15', name: '群岛分仓调拨', scenario: 'gale', metric: '加权订单兑现率', unit: '%',
    blurb: '港仓收到一船应急粮，六座岛开出的领粮单却每天都在变。',
    instructions: '每班六小时，第三小时核单，强风可能使集市移到邻近高地，第六小时先交粮再补货。当地居民先领，集市的十二箱时限订单每箱计两份，累计兑现七成即达标。',
    award: {id: 'project', label: '跨岛调拨', cost: dispatchCost, hint: '每段路一小时，中转另用一小时，差路再加一小时。按最差路段限载，只受理能赶上本班结算的订单。'},
    init(s) {
      Object.assign(s.m, {
        stock: s.districts.map(d => 4 + Math.round(d.stores / 25)),
        requested: s.districts.map(() => 0), served: s.districts.map(() => 0),
        pool: 14, order: orders(s), correction: 0, venue: marketAt(0), diversions: 0,
        marketServed: 0, marketRequested: 0, transit: []
      });
    },
    act(s, target) {
      const m = s.m;
      const d = s.districts[target];
      if (!d) return false;
      const route = journey(s, target);
      const shipment = loadSize(s, route, unassigned(m, target));
      if (shipment <= 0) return false;
      (m.transit ||= []).push({to: target, boxes: shipment, eta: s.hour + route.hours});
      m.pool -= shipment;
      return true;
    },
    hourly(s) {
      const m = s.m;
      if (m.transit && m.transit.length) {
        for (const load of m.transit) {
          if (load.eta <= s.hour) m.stock[load.to] += load.boxes;
        }
        m.transit = m.transit.filter(load => load.eta > s.hour);
      }
      if (s.hour % 6 === 3) revise(s);
      if (s.hour % 6 !== 0) return;
      for (const d of s.districts) {
        const i = d.id;
        const filled = Math.min(m.stock[i], m.order[i]);
        m.served[i] += filled;
        m.requested[i] += m.order[i];
        if (i === m.venue) {
          m.marketRequested += marketBoxes;
          m.marketServed += Math.max(0, filled - (m.order[i] - marketBoxes));
        }
        d.food = T.clamp(d.food + 0.22 * filled - 0.45 * (m.order[i] - filled));
        const receipt = 2 + Math.floor(d.road / 36);
        m.stock[i] = Math.min(12, m.stock[i] - filled + receipt);
      }
      m.pool = Math.min(24, m.pool + 6 + Math.floor(s.districts[0].road / 30));
      if (s.hour < 72) {
        m.order = orders(s);
        m.venue = marketAt(s.hour);
        m.correction = 0;
      }
      if (s.hour === 6 || s.hour === 36 || s.hour === 72) {
        T.note(s, '分仓对账：累计兑现 ' + T.sum(m.served) + ' 箱，共登记 ' + T.sum(m.requested) + ' 箱。');
      }
    },
    progress(s) {
      const m = s.m;
      const total = T.sum(m.requested) + m.marketRequested;
      return total ? 100 * (T.sum(m.served) + m.marketServed) / total : 0;
    },
    reading(s) {
      const m = s.m;
      if (s.hour === 72) return '累计兑现 ' + T.sum(m.served) + ' / ' + T.sum(m.requested) + ' 箱，其中集市 ' + m.marketServed + ' / ' + m.marketRequested + ' 箱按双份计。';
      const gaps = m.order.map((_, i) => unassigned(m, i));
      const gap = Math.max(...gaps);
      const i = gaps.indexOf(gap);
      const planned = marketAt(s.hour);
      let stage = '预报集市在';
      if (s.hour % 6 >= 3) {
        stage = m.venue === planned ? '核单增减共 ' + m.correction + ' 箱，集市在'
          : '集市由' + s.districts[planned].name + '移到';
      }
      const venueGap = gaps[m.venue];
      const venueStock = i !== m.venue && venueGap > 0 ? '（尚缺 ' + venueGap + ' 箱）' : '';
      const untilClose = 6 - s.hour % 6;
      const cargo = m.transit || [];
      let tracking = '';
      if (cargo.length) {
        const first = cargo.reduce((a, b) => a.eta <= b.eta ? a : b);
        tracking = '途中共 ' + T.sum(cargo.map(load => load.boxes)) + ' 箱，'
          + (first.eta - s.hour) + ' 小时后先到' + s.districts[first.to].name + '。';
      }
      const status = stage + s.districts[m.venue].name + venueStock + '，' + untilClose + ' 小时后结算。' + tracking;
      if (gap === 0) return status + (cargo.length ? '本班订单均已配货' : '六岛本班订单都已备齐') + '，港仓余 ' + m.pool + ' 箱。';
      const shortage = s.districts[i].name + ' 缺 ' + gap + ' 箱，';
      if (m.pool === 0) return status + shortage + '港仓须等结算后补货。';
      if (s.budget < dispatchCost) return status + shortage + '发运还差 ' + (dispatchCost - s.budget) + ' 预算。';
      const route = journey(s, i);
      if (!route) return status + shortage + '从港仓发运的道路尚未接通。' + otherDestination(s, gaps);
      if (route.hours > untilClose) return status + shortage + '运程 ' + route.hours + ' 小时，已过本班发运时限。' + otherDestination(s, gaps);
      return status + shortage + '运程 ' + route.hours + ' 小时。本趟可装 ' + loadSize(s, route, gap) + ' 箱，港仓余 ' + m.pool + ' 箱。';
    }
  });
})(T);
