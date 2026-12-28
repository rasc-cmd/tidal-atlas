(function () {
  "use strict";

  function project(state, action, target, hours) {
    let result = T.step(state, action, target);
    if (result.hour !== state.hour + 1) return null;
    for (let elapsed = 1; elapsed < hours; elapsed += 1) {
      result = T.step(result, "wait");
    }
    return result;
  }

  function risk(state) {
    let total = 0;
    for (const district of state.districts) {
      const shortage = Math.max(0, 45 - Math.min(district.water, district.food, district.power));
      total += shortage + Math.max(0, district.flood - 45) + Math.max(0, 60 - district.health);
    }
    return total;
  }

  T.advise = function (s) {
    const wait = T.actions.find(action => action.id === "wait");
    const first = s.districts[0].id;
    const hours = Math.min(6, 72 - s.hour);
    const advice = { id: wait.id, target: first, label: wait.label, reason: "", gain: 0 };
    if (hours <= 0) {
      advice.reason = "已到第72小时，本轮推演结束。";
      return advice;
    }

    const baseline = project(s, wait.id, first, hours);
    let bestScore = baseline.score;
    let bestRisk = risk(baseline);
    let bestCost = 0;
    advice.reason = `按相同天气推演${hours}小时，等待可保留预算，预计评分为${bestScore.toFixed(1)}。`;

    for (const action of T.actions) {
      if (action.id === wait.id || action.cost > s.budget) continue;
      for (const district of s.districts) {
        const result = project(s, action.id, district.id, hours);
        if (result === null) continue;
        const score = result.score;
        if (score < bestScore) continue;
        const pressure = risk(result);
        if (score === bestScore && (pressure > bestRisk || (pressure === bestRisk && action.cost >= bestCost))) continue;

        bestScore = score;
        bestRisk = pressure;
        bestCost = action.cost;
        advice.id = action.id;
        advice.target = district.id;
        advice.label = action.label;
        advice.gain = score - baseline.score;
        advice.reason = advice.gain > 0
          ? `${district.name}实施“${action.label}”后，${hours}小时后的预计评分为${score.toFixed(1)}，高于同期等待方案。`
          : `${hours}小时后两案评分相同；在${district.name}实施“${action.label}”可缓解群岛的供应、积水或健康压力。`;
      }
    }
    return advice;
  };
})();
