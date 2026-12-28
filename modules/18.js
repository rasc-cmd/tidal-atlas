(() => {
  'use strict';

  const round = Math.round;
  const indicators = [
    ['flood', '积水', d => `堤防为 ${round(d.levee)}，泵站为 ${round(d.pump)}。泵站排水还要靠本区 ${round(d.power)} 点的供电。`],
    ['power', '供电', d => `发电机为 ${round(d.generator)}，积水为 ${round(d.flood)}。加强发电可同时支撑排水和供水。`],
    ['water', '供水', d => `本区供电 ${round(d.power)}，泵站 ${round(d.pump)}；积水会拖慢供水恢复。`],
    ['food', '粮食', d => `仓储为 ${round(d.stores)}，道路为 ${round(d.road)}。库存能缓冲消耗，道路决定外区粮食能否顺利运来。`],
    ['road', '道路', d => `积水为 ${round(d.flood)}。道路受损时，农场和港口给本区配送粮食也更吃力。`],
    ['health', '健康', d => `供水 ${round(d.water)}，粮食 ${round(d.food)}，安置能力 ${round(d.shelter)}。缺水缺粮会影响健康，安置可以缓冲压力。`]
  ];

  function weakest(d) {
    let result;
    for (const [key, label, describe] of indicators) {
      const risk = key === 'flood' ? d.flood : 100 - d[key];
      if (!result || risk > result.risk) result = { key, label, describe, risk };
    }
    return result;
  }

  T.explain = function (s, i) {
    const d = s.districts[i];
    const issue = weakest(d);
    const stress = issue.risk >= 50;
    const headline = stress ? `${d.name}最需留意${issue.label}` : `${d.name}目前运转平稳`;
    const reading = `${issue.label}为 ${round(d[issue.key])} 点，${issue.key === 'flood' ? '数值越高，积水越重' : '数值越低，压力越大'}。`;
    const departed = d.initialPop - d.pop;
    const residents = departed > 0 ? `现有 ${d.pop} 人，已有 ${departed} 人离岛。` : `全区 ${d.pop} 名居民仍在岛上。`;
    return { headline, lines: [reading, issue.describe(d), residents] };
  };

  T.alerts = function (s) {
    return s.districts.map(d => ({ d, issue: weakest(d) }))
      .filter(({ issue }) => issue.risk >= 50)
      .sort((a, b) => b.issue.risk - a.issue.risk || a.d.id - b.d.id)
      .slice(0, 3)
      .map(({ d, issue }) => `${d.name}的${issue.label}${issue.key === 'flood' ? '已达' : '仅有'} ${round(d[issue.key])} 点。`);
  };
})();
