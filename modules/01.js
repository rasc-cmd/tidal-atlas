(function () {
  "use strict";

  const sites = [
    { name: "灯屿港", kind: "port",  x: 17, y: 65, elev: 0.16, coast: 0.95, pop: 760,
      levee: 58, generator: 36, pump: 52, stores: 70, shelter: 34 },
    { name: "苇田圩", kind: "farm",  x: 22, y: 28, elev: 0.24, coast: 0.63, pop: 520,
      levee: 46, generator: 25, pump: 64, stores: 78, shelter: 30 },
    { name: "钟楼埠", kind: "civic", x: 48, y: 46, elev: 0.48, coast: 0.37, pop: 1040,
      levee: 43, generator: 46, pump: 58, stores: 55, shelter: 71 },
    { name: "炉沙洲", kind: "works", x: 53, y: 78, elev: 0.28, coast: 0.80, pop: 610,
      levee: 53, generator: 80, pump: 49, stores: 43, shelter: 31 },
    { name: "榕湾里", kind: "homes", x: 80, y: 57, elev: 0.34, coast: 0.68, pop: 1470,
      levee: 41, generator: 32, pump: 41, stores: 49, shelter: 53 },
    { name: "望雨岭", kind: "hill",  x: 72, y: 19, elev: 0.84, coast: 0.13, pop: 350,
      levee: 24, generator: 41, pump: 29, stores: 44, shelter: 79 }
  ];

  T.atlas = function (seed) {
    const districts = sites.map((site, id) => {
      const offset = (salt, radius) => (2 * T.noise(seed, 0, id, salt) - 1) * radius;
      const pop = Math.round(site.pop * (1 + offset(1, 0.12)));
      const generator = Math.round(site.generator + offset(2, 5));
      const pump = Math.round(site.pump + offset(3, 5));
      const stores = Math.round(site.stores + offset(4, 5));
      return {
        id, name: site.name, kind: site.kind,
        x: Math.round(site.x + offset(5, 4)), y: Math.round(site.y + offset(6, 4)),
        elev: Math.round((site.elev + offset(7, 0.04)) * 100) / 100,
        coast: Math.round((site.coast + offset(8, 0.04)) * 100) / 100,
        pop, initialPop: pop,
        levee: Math.round(site.levee + offset(9, 5)),
        generator, pump, stores, shelter: Math.round(site.shelter + offset(10, 5)),
        power: Math.round(60 + 0.3 * generator + offset(11, 4)),
        water: Math.round(59 + 0.3 * pump + offset(12, 4)),
        food: Math.round(57 + 0.35 * stores + offset(13, 4)),
        road: Math.round(76 - 8 * site.elev + offset(14, 6)),
        flood: Math.round(2 + 8 * site.coast + offset(15, 2)),
        health: Math.round(88 + offset(16, 5))
      };
    });

    // 环岛干道连接全部六区，种子决定额外渡口的位置。
    const edges = [[0, 1], [1, 2], [2, 5], [5, 4], [4, 3], [3, 0], [2, 3]];
    edges.push(T.noise(seed, 0, 0, 17) < 0.5 ? [0, 2] : [2, 4]);
    return { districts, edges };
  };
})();
