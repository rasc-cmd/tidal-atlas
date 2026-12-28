(function () {
  "use strict";

  const calendar = new Map([
    [7,  ["port", "货轮靠岸，码头腾出一条车道卸货", "stores", 12, "road", 4]],
    [18, ["civic", "会堂用储备物资增设临时床位", "shelter", 10, "stores", 5]],
    [29, ["works", "工坊把备用电机装到抽水台上", "pump", 9, "generator", 3]],
    [40, ["farm", "粮仓开仓，把库存分给街坊", "food", 12, "stores", 8]],
    [51, ["homes", "街坊用库存木料修补断裂的栈道", "road", 9, "stores", 4]],
    [62, ["hill", "山站装起备用发电机，山路暂借作吊装场", "generator", 8, "road", 3]]
  ]);
  const names = {
    stores: "储备", road: "通行", shelter: "安置", pump: "泵站",
    generator: "发电机", food: "食物"
  };

  T.events = function (s) {
    const entry = calendar.get(s.hour);
    if (!entry || s.flags.lastIslandEventHour === s.hour) return;

    const [kind, story, benefit, gain, expense, cost] = entry;
    const district = s.districts.find(d => d.kind === kind);
    if (!district) return;

    // 按可用物资与剩余容量缩放，满额的项目不会白扣资源。
    const fraction = Math.min(1, district[expense] / cost, (100 - district[benefit]) / gain);
    s.flags.lastIslandEventHour = s.hour;
    if (fraction <= 0) return;

    const added = gain * fraction;
    const spent = cost * fraction;
    district[benefit] = T.clamp(district[benefit] + added);
    district[expense] = T.clamp(district[expense] - spent);
    T.note(s, `${district.name}：${story}。${names[benefit]} +${Number(added.toFixed(1))}，${names[expense]} −${Number(spent.toFixed(1))}。`);
  };
})();
