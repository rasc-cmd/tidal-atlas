(function () {
  'use strict';

  T.aquifer = function (s) {
    // 公共水站依靠供电抽水，通过仍可通行的道路向邻区送水。
    const stations = s.districts.map(d => {
      if (d.kind !== 'civic') return 0;
      return (8 + 0.12 * d.pump) * (0.3 + 0.007 * d.power) * (1 - 0.008 * d.flood);
    });
    const support = stations.slice();
    for (const [a, b] of s.edges) {
      const access = Math.min(s.districts[a].road, s.districts[b].road) / 100;
      support[a] = Math.max(support[a], stations[b] * access);
      support[b] = Math.max(support[b], stations[a] * access);
    }

    for (const d of s.districts) {
      const pumping = d.pump * (0.12 + 0.0028 * d.power);
      const supply = T.clamp(44 + 0.24 * d.power + pumping + support[d.id] - 0.48 * d.flood);
      // 储水缓冲短时停供；修复供水后也需要数小时补回储量。
      d.water = T.clamp(d.water + 0.18 * (supply - d.water));
    }
  };
})();
