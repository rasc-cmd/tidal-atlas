(function () {
  "use strict";

  T.compare = function (a, b) {
    const popA = T.sum(a.districts.map(d => d.pop));
    const popB = T.sum(b.districts.map(d => d.pop));
    const rows = [
      { label: "综合评分", a: a.score, b: b.score, unit: "分" },
      { label: "留岛人口", a: popA, b: popB, unit: "人" },
      { label: "剩余预算", a: a.budget, b: b.budget, unit: "点" }
    ];

    for (const [field, label] of [
      ["power", "平均供电"], ["water", "平均供水"], ["food", "平均粮食"],
      ["road", "平均通行"], ["flood", "平均积水"]
    ]) {
      rows.push({
        label,
        a: T.avg(a.districts.map(d => d[field])),
        b: T.avg(b.districts.map(d => d[field])),
        unit: "点"
      });
    }
    return { score: b.score - a.score, pop: popB - popA, budget: b.budget - a.budget, rows };
  };

  function difference(value, more, less, unit) {
    if (value === 0) return "持平";
    const magnitude = Math.abs(value);
    const rounded = Number(magnitude.toFixed(2));
    const amount = rounded === 0 ? "不足0.01" : String(rounded);
    return (value > 0 ? more : less) + amount + unit;
  }

  T.compareText = function (a, b) {
    const delta = T.compare(a, b);
    const score = difference(delta.score, "高", "低", "分");
    const pop = difference(delta.pop, "多", "少", "人");
    const budget = difference(delta.budget, "多", "少", "点");
    return `第${a.hour}小时，比较方案相对原方案的综合评分${score}，留岛人口${pop}，剩余预算${budget}。`;
  };
})();
