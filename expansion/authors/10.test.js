(function () {
  "use strict";

  function expect(condition, reason) {
    if (!condition) throw new Error("工务债券自测：" + reason);
  }

  const s = T.createMission("10", 3058);
  const mission = T.missionOf(s);
  const first = s.districts.find(d => s.m.works[d.id] < 0).id;
  const second = s.districts.find(d => s.m.works[d.id] < 0 && d.id !== first).id;
  const civic = s.districts.find(d => d.kind === "civic").id;
  expect(s.m.works[civic] > 0 && s.m.debt[civic] > 0, "应接手已开工的旧债工程");

  const snapshot = JSON.stringify(s);
  const issued = T.step(s, "project", first);
  expect(JSON.stringify(s) === snapshot, "发行新债改动了上一小时");
  expect(issued.budget === s.budget - mission.award.cost, "开工费应恰好扣一次");
  expect(issued.m.debt[first] > 0 && issued.m.works[first] > 0, "新债未对应本区工程");
  const committed = JSON.stringify(issued);
  for (const id of [first, civic, second, -1, 6]) {
    expect(!mission.act(issued, id), "重复发行、超出队数或目标无效仍获准");
    expect(JSON.stringify(issued) === committed, "拒绝开工后账簿或地区改变");
  }

  const empty = T.clone(s);
  empty.budget = mission.award.cost - 1;
  expect(JSON.stringify(T.step(empty, "project", first)) === JSON.stringify(empty), "不足开工费仍发债");
  expect(mission.reading(empty).includes("开工费还差 1") && !mission.reading(empty).includes("可开工"),
    "预算不足时应说明开工费缺口");
  const overdue = T.clone(issued);
  overdue.hour = 6;
  overdue.budget = 0;
  const unpaid = T.sum(overdue.m.debt);
  mission.hourly(overdue);
  expect(overdue.budget === 0 && T.sum(overdue.m.debt) === unpaid, "现金不足时应保留本金");
  expect(overdue.m.arrears > 0, "漏记到期缺口");

  const toll = T.clone(issued);
  toll.hour = 6;
  toll.m.works[first] = 100;
  toll.districts[first].road = 84;
  toll.districts[first].pop = 1000;
  toll.budget = 4;
  mission.hourly(toll);
  expect(toll.m.tollsPaid === 2, "已通车区应以本区路费冲抵两点债款");
  expect(toll.m.debt[civic] === issued.m.debt[civic] - 4, "现金短缺时旧券应优先兑付");
  expect(toll.m.debt[first] === issued.m.debt[first] - 2 && toll.m.arrears === 2, "冲抵与欠付重复入账");
  expect(T.sum(issued.m.debt) - T.sum(toll.m.debt) === 4 + toll.m.tollsPaid, "还本额与资金来源不符");

  const shared = T.clone(issued);
  shared.hour = 12;
  shared.budget = 0;
  shared.edges = [[civic, first], [second, civic]];
  shared.m.works[civic] = 100;
  shared.m.debt[civic] = 0;
  shared.m.works[second] = 10;
  shared.m.debt[second] = 8;
  shared.m.opened[second] = 5;
  for (const d of shared.districts) d.road = 60;
  shared.districts[civic].pop = 1000;
  const preview = T.clone(shared);
  preview.hour = 11;
  const unbooked = JSON.stringify(preview);
  expect(mission.reading(preview).includes(preview.districts[civic].name + "支援" + preview.districts[first].name),
    "结账前应显示此期第一笔支援的来源和工地");
  expect(JSON.stringify(preview) === unbooked, "仅查看预计账单却提前结账");
  const ordinaryShift = T.clone(shared);
  const closedRoad = T.clone(shared);
  const noEdge = T.clone(shared);
  const stillInDebt = T.clone(shared);
  const noRoadIncome = T.clone(shared);
  const reversed = T.clone(shared);
  ordinaryShift.hour = 18;
  closedRoad.districts[civic].road = 59.9;
  noEdge.edges = [[first, second]];
  stillInDebt.m.debt[civic] = 1;
  noRoadIncome.districts[civic].pop = 100;
  reversed.edges = [[civic, second], [first, civic]];
  for (const state of [shared, ordinaryShift, closedRoad, noEdge, stillInDebt, noRoadIncome, reversed]) {
    mission.hourly(state);
  }
  expect(shared.m.transfers === 1 && shared.m.tollsPaid === 1 && shared.budget === 0,
    "邻区支援应直接抵债，不进入可用预算");
  expect(shared.m.debt[first] === issued.m.debt[first] - 1 && shared.m.debt[second] === 8,
    "一处已清债工地每班只支援一个最早开工的邻区");
  expect(JSON.stringify(shared.m.debt) === JSON.stringify(reversed.m.debt), "变换道路记录顺序改变了支援对象");
  expect(!ordinaryShift.m.transfers && !closedRoad.m.transfers, "互助只在十二小时结账且道路达标时生效");
  expect(!noEdge.m.transfers && !stillInDebt.m.transfers && !noRoadIncome.m.transfers,
    "跨区抵债的来源必须有直接道路、还清旧债且确有路费收入");
  const finalInstallment = T.clone(preview);
  finalInstallment.hour = 12;
  finalInstallment.m.works[second] = 100;
  finalInstallment.m.debt[second] = 0;
  finalInstallment.districts[second].pop = 1000;
  finalInstallment.m.debt[first] = 1;
  finalInstallment.edges = [[civic, first], [second, first]];
  mission.hourly(finalInstallment);
  expect(finalInstallment.m.transfers === 1 && finalInstallment.m.debt[first] === 0 &&
    finalInstallment.m.tollsPaid === 1, "同一尾款由多个邻区支援时只能抵款一次");
  const legacySave = JSON.parse(JSON.stringify(preview));
  delete legacySave.m.transfers;
  const resumed = T.step(legacySave);
  const continued = T.step(preview);
  expect(resumed.m.transfers === continued.m.transfers && resumed.budget === continued.budget &&
    JSON.stringify(resumed.m.debt) === JSON.stringify(continued.m.debt),
    "旧存档首次进入互助结算时应能生成相同账单");

  const clear = T.clone(issued);
  const flooded = T.clone(issued);
  clear.districts[first].flood = 0;
  flooded.districts[first].flood = 80;
  mission.hourly(clear);
  mission.hourly(flooded);
  expect(clear.m.works[first] > flooded.m.works[first], "同一工地的施工速度应受积水影响");
  const opened = T.clone(issued);
  opened.m.works[first] = 99.9;
  opened.districts[first].levee = 50;
  opened.districts[first].road = 40;
  mission.hourly(opened);
  expect(opened.m.works[first] === 100 && opened.districts[first].levee === 64 &&
    opened.districts[first].road === 56, "竣工应落实堤路改善");
  mission.hourly(opened);
  expect(opened.districts[first].levee === 64 && opened.districts[first].road === 56,
    "已完工项目重复获得竣工增益");

  function play(expand) {
    let game = T.createMission("10", 3058);
    for (let hour = 0; hour < 72; hour++) {
      const target = game.m.works.findIndex(work => work < 0);
      const issue = expand && hour % 6 === 0 && target >= 0;
      const previous = game;
      const next = issue ? T.step(game, "project", target) : T.step(game);
      game = next.hour === hour ? T.step(game) : next;
      expect(game.hour === hour + 1 && game.budget >= 0, "时钟停滞或预算透支");
      expect(game.m.debt.every(balance => balance >= 0), "存在负债务余额");
      const issuedNow = issue && next.hour === hour + 1;
      const principalRepaid = T.sum(previous.m.debt) + (issuedNow ? 24 : 0) - T.sum(game.m.debt);
      const roadReceipts = game.m.tollsPaid - previous.m.tollsPaid;
      const supply = game.hour % 6 === 0 ? 8 : 0;
      const openingCost = issuedNow ? mission.award.cost : 0;
      expect(game.budget === T.clamp(previous.budget - openingCost - principalRepaid + roadReceipts + supply, 0, 120),
        "第 " + game.hour + " 小时的开工、还本、路费与补给未对账");
    }
    return game;
  }
  const passive = play(false);
  const expanded = play(true);
  expect(!mission.reading(passive).includes("可开工") && !mission.reading(passive).includes("下次结账"),
    "终局施工单不应提示继续开工或下一班预算");
  expect(T.progress(expanded) >= 70 && T.progress(passive) < 70, "多区开工策略与等待应出现通关差异");
  expect(expanded.m.service > passive.m.service && expanded.m.works.filter(w => w === 100).length > 1,
    "开工后应有更多区通车并积累服务");
})();
