(function (T) {
  "use strict";

  T.hydrology = function (s) {
    const { districts, edges, weather } = s;
    const previous = [];
    const exchange = [];
    for (const d of districts) {
      previous[d.id] = d.flood;
      exchange[d.id] = 0;
    }

    // 道路连接的地区会从高水位向低水位缓慢分流。
    for (const [a, b] of edges) {
      const flow = (previous[a] - previous[b]) * 0.018;
      exchange[a] -= flow;
      exchange[b] += flow;
    }

    for (const d of districts) {
      const lowland = 1 - d.elev;
      const rain = Math.max(0, weather.rain - 14) * (0.028 + 0.046 * lowland);
      const seaLevel = weather.tide + 0.22 * weather.wind;
      const barrier = 35 + 26 * d.elev + 0.48 * d.levee;
      const surge = Math.max(0, seaLevel - barrier) * d.coast * 0.105;
      const pumping = 4.8 * (d.pump / 100) * (d.power / 100);
      const drainage = 0.4 + previous[d.id] * (0.062 + 0.055 * d.elev);
      d.flood = T.clamp(previous[d.id] + exchange[d.id] + rain + surge - pumping - drainage);
    }
  };
})(globalThis.T);
