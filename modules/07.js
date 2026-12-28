(function () {
  'use strict';

  T.mobility = function (s) {
    for (const d of s.districts) {
      const exposure = d.flood * 0.78 + s.weather.rain * 0.12 +
        s.weather.wind * (0.04 + 0.08 * d.coast);
      const service = 84 + d.power * 0.10 + d.elev * 6;
      const target = T.clamp(service - exposure);
      const rate = target < d.road ? 0.14 : 0.07;
      d.road = T.clamp(d.road + (target - d.road) * rate);
    }
  };

  function travelCost(a, b) {
    const road = Math.min(a.road, b.road);
    if (road <= 5) return Infinity;
    const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const flood = (a.flood + b.flood) / 200;
    return distance * (1 + 2 * flood * flood) * 100 / road;
  }

  T.route = function (s, a, b) {
    const districts = s.districts;
    const n = districts.length;
    if (!Number.isInteger(a) || !Number.isInteger(b) ||
        a < 0 || a >= n || b < 0 || b >= n) return [];
    if (a === b) return [a];

    const graph = districts.map(() => []);
    for (const [u, v] of s.edges) {
      const cost = travelCost(districts[u], districts[v]);
      graph[u].push([v, cost]);
      graph[v].push([u, cost]);
    }

    const costs = Array(n).fill(Infinity);
    const previous = Array(n).fill(-1);
    const visited = Array(n).fill(false);
    costs[a] = 0;
    for (;;) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        if (!visited[i] && costs[i] < best) {
          u = i;
          best = costs[i];
        }
      }
      if (u === -1) return [];
      if (u === b) break;
      visited[u] = true;
      for (const [v, cost] of graph[u]) {
        if (best + cost < costs[v]) {
          costs[v] = best + cost;
          previous[v] = u;
        }
      }
    }
    const path = [];
    for (let v = b; v !== -1; v = previous[v]) path.push(v);
    return path.reverse();
  };
})();
