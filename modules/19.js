(function () {
  "use strict";

  const fields = ["power", "water", "food", "road", "flood", "health",
    "levee", "generator", "pump", "stores", "shelter"];
  const seed = 1987;

  function expect(ok, message) {
    if (!ok) throw new Error(message);
  }

  function bounded(value, max, name) {
    expect(Number.isFinite(value) && value >= 0 && value <= max,
      name + " 越界，值为 " + value);
  }

  function checkScenario(scenario) {
    let state = T.create(seed, scenario);
    let replay = T.create(seed, scenario);
    let population = state.districts.map(d => d.initialPop);
    for (let hour = 0; hour <= 72; hour++) {
      const label = "第 " + hour + " 小时";
      expect(state.hour === hour, label + "的时钟为 " + state.hour);
      expect(JSON.stringify(state) === JSON.stringify(replay), label + "重放不一致");
      bounded(state.budget, 120, label + "预算");
      bounded(state.score, 100, label + "得分");
      for (const key of ["rain", "wind", "tide"]) bounded(state.weather[key], 100, label + key);
      expect(state.districts.length === 6, label + "地区数量异常");
      for (const [index, district] of state.districts.entries()) {
        const place = label + " " + district.name + " ";
        for (const field of fields) bounded(district[field], 100, place + field);
        bounded(district.pop, population[index], place + "人口");
      }
      population = state.districts.map(d => d.pop);
      if (hour < 72) {
        state = T.step(state, "wait");
        replay = T.step(replay, "wait");
      }
    }
    expect(T.step(state, "wait").hour === 72, "终局后时钟仍在推进");
  }

  function paidActions() {
    const paid = T.actions.filter(action => action.id !== "wait");
    expect(paid.length > 0 && paid.every(action => Number.isFinite(action.cost) && action.cost > 0),
      "干预项目或费用无效");
    return paid;
  }

  T.audit = function () {
    const result = { passed: 0, failed: 0, details: [] };
    function check(name, run) {
      try {
        run();
        result.passed++;
        result.details.push("通过：" + name);
      } catch (error) {
        result.failed++;
        result.details.push("失败：" + name + "，" + String(error.message || error));
      }
    }

    for (const scenario of ["spring", "gale", "surge"]) {
      check(scenario + " 情景逐时重放与范围", () => checkScenario(scenario));
    }
    check("分支状态独立", () => {
      const before = T.create(seed, "gale");
      const snapshot = JSON.stringify(before);
      const next = T.step(before, "wait");
      next.districts[0].road = -1;
      next.history[0].score = -1;
      next.edges[0][0] = -1;
      next.flags.audit = true;
      next.log.push({ h: 1, text: "独立性检查" });
      expect(JSON.stringify(before) === snapshot, "步进或修改后继状态改变了输入");
    });
    check("道路可达与断开", () => {
      const state = T.create(seed, "spring");
      state.edges = [[2, 0], [4, 2]];
      for (const district of state.districts) {
        district.road = 100;
        district.flood = 0;
      }
      expect(JSON.stringify(T.route(state, 0, 4)) === "[0,2,4]", "畅通路段未按连接顺序返回");
      expect(JSON.stringify(T.route(state, 0, 3)) === "[]", "路径跨越了断开的路段");
    });
    check("资金不足与重复干预扣款", () => {
      for (const action of paidActions()) {
        const state = T.create(seed, "spring");
        const snapshot = () => JSON.stringify([state.budget, state.districts]);
        state.budget = action.cost;
        const before = JSON.stringify(state.districts);
        expect(T.apply(state, action.id, 0) === true, action.label + "未执行");
        expect(state.budget === 0 && JSON.stringify(state.districts) !== before,
          action.label + "首次扣款或效果异常");
        const spent = snapshot();
        expect(T.apply(state, action.id, 0) === false && snapshot() === spent,
          action.label + "耗尽预算后仍有扣款、效果或成功回执");
      }
    });
    check("同种子分支的时间与天气", () => {
      let control = T.create(seed, "surge");
      const action = paidActions()[0];
      let branch = T.step(control, action.id, 0);
      control = T.step(control, "wait");
      expect(branch.budget === control.budget - action.cost, "第一小时的付费差额异常");
      for (let hour = 1; hour <= 8; hour++) {
        expect(control.hour === hour && branch.hour === hour, "第 " + hour + " 小时分支时钟异常");
        expect(JSON.stringify(branch.weather) === JSON.stringify(control.weather),
          "第 " + hour + " 小时两分支天气不同");
        if (hour < 8) {
          control = T.step(control, "wait");
          branch = T.step(branch, "wait");
        }
      }
    });
    return result;
  };
})();
