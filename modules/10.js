(function () {
  "use strict";

  T.actions = [
    { id: "wait", label: "等待一小时", cost: 0, hint: "保留预算，让群岛自行运行一小时。" },
    { id: "levee", label: "加固堤防", cost: 14, hint: "堤防提高 26 点，减轻后续进水。" },
    { id: "pump", label: "增设泵站", cost: 12, hint: "泵站提高 22 点，并立即排去 8 点积水。" },
    { id: "generator", label: "调入发电机", cost: 15, hint: "备用发电能力提高 24 点，供电回升 12 点。" },
    { id: "deliver", label: "配送物资", cost: 9, hint: "储备提高 23 点，食物和饮水各补充 12 点。" },
    { id: "road", label: "抢修道路", cost: 8, hint: "道路通行提高 28 点，有助于邻区配送。" },
    { id: "shelter", label: "增设安置点", cost: 10, hint: "安置能力提高 24 点，健康回升 6 点。" }
  ];

  const effects = {
    levee: { levee: 26 },
    pump: { pump: 22, flood: -8 },
    generator: { generator: 24, power: 12 },
    deliver: { stores: 23, food: 12, water: 12 },
    road: { road: 28 },
    shelter: { shelter: 24, health: 6 }
  };

  T.apply = function (s, id, target = 0) {
    if (id === "wait") return true;
    const action = T.actions.find(item => item.id === id);
    const district = s.districts.find(item => item.id === target);
    if (!action || !district || s.budget < action.cost) return false;

    const changes = Object.entries(effects[id]);
    const updates = changes.map(([field, delta]) => [field, T.clamp(district[field] + delta)]);
    if (updates.every(([field, value]) => district[field] === value)) return false;

    s.budget -= action.cost;
    for (const [field, value] of updates) district[field] = value;
    return true;
  };
})();
