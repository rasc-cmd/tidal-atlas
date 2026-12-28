(function () {
  'use strict';

  const batchSize = 12;
  const shifts = 12;
  const totalBoxes = batchSize * shifts;
  const requiredBoxes = totalBoxes * 0.7;
  const kinds = ['port', 'homes', 'farm', 'civic'];
  const relayCost = 1.5;
  const shorePower = 72;

  function receiver(s, shift) {
    return s.districts.find(d => d.kind === kinds[shift % kinds.length]);
  }

  function coolingAt(s, dock) {
    let boost = 34 * Math.min(1, s.m.ice[dock.id]);
    let donor = boost > 0 ? dock.id : -1;
    for (const [a, b] of s.edges) {
      if (a !== dock.id && b !== dock.id) continue;
      const other = s.districts[a === dock.id ? b : a];
      if (s.m.ice[other.id] === 0) continue;
      const fullness = Math.min(1, s.m.ice[other.id] / relayCost);
      const relayed = 0.17 * Math.min(other.road, dock.road) * fullness;
      if (relayed > boost || (relayed > 0 && relayed === boost && donor !== dock.id && other.id < donor)) {
        boost = relayed;
        donor = other.id;
      }
    }
    return {boost, donor};
  }

  T.registerMission({
    id: '06', name: '鲜货接力签收', scenario: 'gale',
    blurb: '风暴中每六小时换一个收货站，鲜货在卸完之前就可能失温。',
    instructions: '灯屿港、榕湾里、苇田圩、钟楼埠轮流卸货，每班六小时。向这四站送冰或维修供电与道路，让 144 箱鲜货至少七成完好签收。',
    metric: '全程完好签收率', unit: '%',
    award: {id: 'project', label: '运送蓄冷箱', cost: 10, hint: '将收货站补至 12 格冰，余冰超过 6 格不能补送。本站用冰每小时 1 格，转送邻站用 1.5 格。'},
    init(s) {
      s.m.ice = s.districts.map(() => 0);
      s.m.warmLoss = 0;
      s.m.received = 0;
      s.m.spoiled = 0;
      s.m.lossByDock = s.districts.map(() => 0);
      s.m.relayIce = 0;
      s.m.shoreSaved = 0;
    },
    act(s, target) {
      const d = s.districts[target];
      if (!d || !kinds.includes(d.kind) || s.m.ice[target] > 6) return false;
      s.m.ice[target] = 12;
      return true;
    },
    hourly(s) {
      const m = s.m;
      const dock = receiver(s, Math.floor((s.hour - 1) / 6));
      const supply = coolingAt(s, dock);
      const cooling = dock.power * 0.61 + supply.boost;
      // 交通决定卸货速度，韧性来自供电或到站的蓄冷箱；延误仍会损耗。
      const warming = Math.max(0, 73 - cooling) / 76;
      const delay = (100 - dock.road) / 210;
      m.warmLoss += (batchSize / 6) * Math.min(1, warming + delay);
      for (const d of s.districts) {
        const ice = m.ice[d.id];
        if (ice <= 0) continue;
        const onShore = d.id !== supply.donor && d.power >= shorePower;
        let melt = onShore ? 0.5 : 1;
        if (d.id === supply.donor) melt = d.id === dock.id ? 1 : relayCost;
        const used = Math.min(ice, melt);
        m.ice[d.id] = ice - used;
        if (onShore) m.shoreSaved = (m.shoreSaved || 0) + Math.min(ice, 1) - used;
        if (d.id === supply.donor && d.id !== dock.id) m.relayIce = (m.relayIce || 0) + used;
      }
      if (s.hour % 6 !== 0) return;

      const lost = Math.min(batchSize, m.warmLoss);
      const good = batchSize - lost;
      m.spoiled += lost;
      m.received += good;
      m.lossByDock[dock.id] += lost;
      m.warmLoss = 0;
      dock.food = T.clamp(dock.food + good * 0.32);
      dock.stores = T.clamp(dock.stores + good * 0.12);
      if (s.hour % 24 === 0) T.note(s, '冷链盘库：累计完好签收 ' + m.received.toFixed(1) + ' 箱，损耗 ' + m.spoiled.toFixed(1) + ' 箱。');
      if (m.received >= requiredBoxes && m.received - good < requiredBoxes) {
        T.note(s, '已签收七成鲜货，后续完好货物继续补入收货区。');
      }
    },
    progress(s) {
      return T.clamp(100 * s.m.received / totalBoxes);
    },
    reading(s) {
      const total = '已完好签收 ' + s.m.received.toFixed(1) + ' / ' + totalBoxes + ' 箱';
      if (s.hour >= 72) {
        const worst = s.m.lossByDock.indexOf(Math.max(...s.m.lossByDock));
        const stock = '外借共用 ' + (s.m.relayIce || 0) + ' 格冰，岸电待命累计少融 ' + (s.m.shoreSaved || 0) + ' 格。';
        return total + '，损耗 ' + s.m.spoiled.toFixed(1) + ' 箱。损耗最多的是' + s.districts[worst].name + '，共 ' + s.m.lossByDock[worst].toFixed(1) + ' 箱。' + stock;
      }
      const shift = Math.floor(s.hour / 6);
      const dock = receiver(s, shift);
      const nextDock = shift < shifts - 1 ? receiver(s, shift + 1) : null;
      const next = nextDock ? '；下班' + nextDock.name + '现存 ' + s.m.ice[nextDock.id] + ' 格冰' : '；最后一班';
      const remainingLoss = totalBoxes - requiredBoxes - s.m.spoiled - s.m.warmLoss;
      const margin = remainingLoss < 0 ? '已超出七成交付的损耗额度' : '距损耗上限 ' + remainingLoss.toFixed(1) + ' 箱';
      const {donor} = coolingAt(s, dock);
      let source = '仅靠供电';
      if (donor >= 0) {
        const label = donor === dock.id ? '本站蓄冷' : s.districts[donor].name + '转送冰袋';
        const hours = Math.floor(s.m.ice[donor] / (donor === dock.id ? 1 : relayCost));
        source = label + '，余 ' + s.m.ice[donor] + ' 格，' + (hours ? '按当前用量可满供 ' + hours + ' 小时' : '仅够部分供冷');
      }
      return total + '，' + margin + '。' + dock.name + '距签收 ' + (6 - s.hour % 6) + ' 小时，' + source + next + '。';
    }
  });
})();
