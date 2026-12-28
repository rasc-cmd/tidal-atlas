(function () {
  'use strict';

  T.scenarios = [
    { id: 'spring', name: '春汛备耕', desc: '农场刚补满一批物资，各区粮食充裕。春汛开场时，低地已有积水。' },
    { id: 'gale', name: '长风断电', desc: '大风使沿海供电吃紧，港口道路受损。工区的备用发电机刚完成检修。' },
    { id: 'surge', name: '越堤大潮', desc: '潮水已漫入海岸低地，沿海堤防受损。高地已腾出安置空间。' }
  ];

  T.configure = function (s) {
    if (s.hour !== 0) return;

    for (const d of s.districts) {
      switch (s.scenarioId) {
        case 'spring':
          d.food = T.clamp(d.food + 9);
          if (d.kind === 'farm') d.stores = T.clamp(d.stores + 19);
          d.flood = T.clamp(d.flood + Math.round(9 * (1 - d.elev)));
          break;
        case 'gale':
          d.power = T.clamp(d.power - Math.round(5 + 14 * d.coast));
          if (d.kind === 'port') d.road = T.clamp(d.road - 15);
          if (d.kind === 'works') d.generator = T.clamp(d.generator + 16);
          break;
        case 'surge': {
          const exposure = d.coast * (1 - d.elev);
          d.flood = T.clamp(d.flood + Math.round(30 * exposure));
          d.levee = T.clamp(d.levee - Math.round(14 * exposure));
          if (d.kind === 'hill') d.shelter = T.clamp(d.shelter + 21);
          break;
        }
      }
    }
  };
})();
