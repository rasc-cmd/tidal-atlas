(function () {
  'use strict';

  T.grid = function (s) {
    const districts = s.districts;
    const imports = districts.map(() => 0);

    // 取最强的可用联络线；双向输送都读取本小时开始时的供电。
    for (const [a, b] of s.edges) {
      const left = districts[a];
      const right = districts[b];
      const access = Math.min(left.road, right.road) / 100;
      const fromLeft = left.power * 0.34 + (left.kind === 'works' ? 9 : 0);
      const fromRight = right.power * 0.34 + (right.kind === 'works' ? 9 : 0);
      imports[a] = Math.max(imports[a], access * fromRight);
      imports[b] = Math.max(imports[b], access * fromLeft);
    }

    for (const d of districts) {
      const local = 30 + 0.52 * d.generator + (d.kind === 'works' ? 19 : 0);
      const windLoss = s.weather.wind * (0.08 + 0.12 * d.coast);
      const floodLoss = 0.34 * d.flood;
      const target = T.clamp(local + imports[d.id] - windLoss - floodLoss, 4, 100);
      const rate = target < d.power ? 0.24 : 0.17;
      d.power = T.clamp(d.power + rate * (target - d.power));
    }
  };
}());
