(function (T) {
  'use strict';

  T.harvest = function (s) {
    const districts = s.districts;
    const deliveries = districts.map(() => 0);
    const roads = s.edges.map(([a, b]) => ({
      a, b, access: 0.95 * Math.min(districts[a].road, districts[b].road) / 100
    }));

    for (const source of districts) {
      let supply;
      if (source.kind === 'farm') {
        supply = 9 * (1 - 0.007 * source.flood) * (0.72 + 0.0028 * source.water);
      } else if (source.kind === 'port') {
        supply = 8 * (1 - 0.005 * source.flood) * (1 - 0.005 * s.weather.wind);
      } else {
        continue;
      }

      // 经过多段道路时，沿途每一段的通行损耗都会影响送达量。
      const reach = districts.map(d => d.id === source.id ? 1 : 0);
      for (let hop = 1; hop < districts.length; hop++) {
        let improved = false;
        for (const {a, b, access} of roads) {
          const toA = reach[b] * access;
          const toB = reach[a] * access;
          if (toA > reach[a]) { reach[a] = toA; improved = true; }
          if (toB > reach[b]) { reach[b] = toB; improved = true; }
        }
        if (!improved) break;
      }
      const weights = districts.map(d => reach[d.id] * (0.7 + d.pop / 2000));
      const totalWeight = T.sum(weights);
      for (const d of districts) deliveries[d.id] += supply * weights[d.id] / totalWeight;
    }

    for (const d of districts) {
      const ration = 0.65 + d.pop / 850;
      const spoilage = d.food * (0.007 + d.flood * 0.00012);
      const available = d.food + deliveries[d.id] - ration - spoilage;
      const draw = Math.min(d.stores, 2.5, Math.max(0, 55 - available) * 0.3);
      const deposit = Math.min(100 - d.stores, Math.max(0, available - 75) * 0.18);
      d.stores = T.clamp(d.stores + deposit - draw);
      d.food = T.clamp(available + draw - deposit);
    }
  };
})(T);
