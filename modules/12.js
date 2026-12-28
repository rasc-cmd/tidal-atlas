(function (T) {
  "use strict";

  const indicators = [
    { key: "power", label: "供电", weight: 0.12 },
    { key: "water", label: "供水", weight: 0.16 },
    { key: "food", label: "食物供应", weight: 0.14 },
    { key: "road", label: "道路通行", weight: 0.10 },
    { key: "health", label: "居民健康", weight: 0.16 },
    { key: "flood", label: "积水", weight: 0.12 }
  ];

  function condition(district, key) {
    return key === "flood" ? 100 - district.flood : district[key];
  }

  function population(districts, key) {
    return T.sum(districts.map(district => district[key]));
  }

  T.assess = function (s) {
    const districts = s.districts;
    const retention = population(districts, "pop") / population(districts, "initialPop");
    let score = 20 * retention;
    for (const { key, weight } of indicators) {
      score += weight * T.avg(districts.map(district => condition(district, key)));
    }
    return T.clamp(Math.round(score * 100) / 100);
  };

  T.debrief = function (s) {
    const districts = s.districts;
    let weakest;
    let lowestAverage = Infinity;
    for (const indicator of indicators) {
      const average = T.avg(districts.map(district => condition(district, indicator.key)));
      if (average < lowestAverage) {
        weakest = indicator;
        lowestAverage = average;
      }
    }
    const { key, label } = weakest;
    const local = districts.reduce((worst, d) => condition(d, key) < condition(worst, key) ? d : worst);
    const departed = population(districts, "initialPop") - population(districts, "pop");
    const populationNote = departed === 0 ? "所有居民仍在岛上。" : `累计有 ${departed} 名居民离岛。`;
    const average = key === "flood" ? 100 - lowestAverage : lowestAverage;
    const title = lowestAverage >= 80 ? "全岛各项均值平稳" : key === "flood" ? "积水牵动全岛" : `${label}是全岛短板`;
    const text = `第 ${s.hour} 小时，全岛${label}均值为 ${Math.round(average)}，${local.name}${label}${key === "flood" ? "最高" : "最低"}，为 ${Math.round(local[key])}。${populationNote}`;
    return { title, text };
  };
})(globalThis.T);
