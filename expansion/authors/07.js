(function () {
  "use strict";

  function rushDistrict(hour) {
    return [0, 2, 4, 0, 3, 1][Math.floor((hour - 1) / 6) % 6];
  }

  function traffic(s, i, hour) {
    const d = s.districts[i];
    const rush = rushDistrict(hour) === i ? 11 : 0;
    return 4 + Math.round(d.initialPop / 230) + rush;
  }

  function bridgeSlots(d) {
    if (d.road <= 5) return 0;
    return Math.max(0, Math.floor(5 + d.road * 0.105 + d.elev * 3 - d.flood * 0.06));
  }

  function inspectionDue(s, i) {
    return (s.m.fullHours?.[i] ?? 0) >= 4;
  }

  function openSlots(s, i) {
    return Math.max(0, bridgeSlots(s.districts[i]) - (inspectionDue(s, i) ? 3 : 0));
  }

  function connectorSlots(a, b) {
    const approach = Math.min(a.road, b.road);
    if (approach <= 5) return 0;
    const water = Math.max(a.flood, b.flood);
    return T.clamp(Math.floor((approach - water * 0.5) / 28), 0, 3);
  }

  function potentialDetours(s, from, hour) {
    let slots = 0;
    for (const [a, b] of s.edges) {
      if (a !== from && b !== from) continue;
      const j = a === from ? b : a;
      const d = s.districts[j];
      const spare = Math.max(0, openSlots(s, j) - s.m.queue[j] - traffic(s, j, hour));
      slots += Math.min(spare, connectorSlots(s.districts[from], d));
    }
    return slots;
  }

  T.registerMission({
    id: "07", name: "桥头分流班", scenario: "surge",
    blurb: "货车每六小时换班，满载的桥头排起长队，邻区的桥面却可能还有空位。",
    instructions: "在重车接班前签发分流牌，让车队借用邻桥余位。连续满载四小时的桥头下小时轮检，可提前修路或安排绕行。",
    metric: "准点通行率", unit: "%",
    award: {id: "project", label: "签发分流牌", cost: 10,
      hint: "选中桥头可在十八小时内借用邻桥空位，并立即疏通接驳车道。"},
    init(s) {
      const m = s.m;
      m.queue = s.districts.map(() => 0);
      m.permit = s.districts.map(() => 0);
      m.arrivals = 0;
      m.onTime = 0;
      m.rerouted = 0;
      m.firstDetour = false;
      m.longestQueue = 0;
      m.fullHours = s.districts.map(() => 0);
      m.inspections = 0;
      m.lastDispatch = null;
    },
    act(s, target) {
      if (!Number.isInteger(target) || !s.districts[target] || s.m.permit[target] > 0) return false;
      s.m.permit[target] = 18;
      const d = s.districts[target];
      d.road = T.clamp(d.road + 7);
      return true;
    },
    hourly(s) {
      const m = s.m;
      const arrivals = s.districts.map((d, i) => traffic(s, i, s.hour));
      m.fullHours ??= s.districts.map(() => 0);
      m.inspections ??= 0;
      const slots = s.districts.map(d => openSlots(s, d.id));
      const waiting = arrivals.map((n, i) => n + m.queue[i]);
      const served = waiting.map((n, i) => Math.min(n, slots[i]));
      const spare = slots.map((n, i) => n - served[i]);
      const rush = rushDistrict(s.hour);
      const localRush = served[rush];
      const signed = m.permit[rush] > 0;
      const order = waiting.map((n, i) => i).sort((a, b) =>
        (waiting[b] - served[b]) - (waiting[a] - served[a]) || a - b);
      for (const i of order) {
        if (!m.permit[i]) continue;
        for (const [a, b] of s.edges) {
          if (a !== i && b !== i) continue;
          const j = a === i ? b : a;
          const connection = connectorSlots(s.districts[i], s.districts[j]);
          const transfer = Math.min(connection, waiting[i] - served[i], spare[j]);
          served[i] += transfer;
          spare[j] -= transfer;
          m.rerouted += transfer;
        }
        m.permit[i]--;
      }
      m.lastDispatch = signed ? {district: rush, trucks: served[rush] - localRush} : null;
      for (const d of s.districts) {
        const i = d.id;
        if (inspectionDue(s, i)) {
          if (m.inspections === 0) {
            const reserved = bridgeSlots(d) - slots[i];
            T.note(s, d.name + "首次轮检，本小时实际占用 " + reserved + " 个桥位。");
          }
          m.inspections++;
          m.fullHours[i] = 0;
        } else {
          // 借给邻区的桥位也会耗尽本桥余量。过桥数归车辆起点，轮检时钟归实际承载桥区。
          m.fullHours[i] = slots[i] > 0 && spare[i] === 0 ? m.fullHours[i] + 1 : 0;
        }
        m.arrivals += arrivals[i];
        m.onTime += Math.max(0, served[i] - m.queue[i]);
        m.queue[i] = waiting[i] - served[i];
        d.road = T.clamp(d.road - Math.min(1.4, m.queue[i] * 0.035));
      }
      if (!m.firstDetour && m.rerouted > 0) {
        T.note(s, "首批绕行车队借到邻桥空位，已回报原桥登记。");
        m.firstDetour = true;
      }
      const peak = Math.max(...m.queue);
      const previousPeak = m.longestQueue ?? 0;
      if (previousPeak < 30 && peak >= 30) {
        const district = s.districts[m.queue.indexOf(peak)];
        T.note(s, district.name + "等桥车辆增至 " + peak + " 辆，已排满第一处候车场。");
      }
      m.longestQueue = Math.max(previousPeak, peak);
    },
    progress(s) {
      return s.m.arrivals ? 100 * s.m.onTime / s.m.arrivals : 0;
    },
    reading(s) {
      const i = s.m.queue.indexOf(Math.max(...s.m.queue));
      const queue = s.m.queue[i] ?
        s.districts[i].name + "积压 " + s.m.queue[i] + " 车" : "各桥均无积压";
      let text = queue + "。";
      if (s.hour < 72) {
        const hour = s.hour + 1;
        const next = rushDistrict(hour);
        const permit = s.m.permit[next];
        const overflow = Math.max(0, s.m.queue[next] + traffic(s, next, hour) - openSlots(s, next));
        const detours = Math.min(overflow, potentialDetours(s, next, hour));
        text += "下一小时重车集中在" + s.districts[next].name +
          (permit ? "，分流牌余 " + permit + " 小时" : "，尚无分流牌") +
          "。按当前路况，本桥预计积压 " + overflow + " 车，邻桥最多可分担 " + detours + " 车。";
        const due = s.districts.filter(d => inspectionDue(s, d.id));
        if (due.length) text += due.map(d => d.name).join("、") + "下小时轮检。";
        if (s.m.lastDispatch) {
          const last = s.m.lastDispatch;
          text += "刚结束的一小时，" + s.districts[last.district].name + "实际绕行 " + last.trucks + " 车。";
        }
      } else {
        const needed = Math.ceil(s.m.arrivals * 7 / 10);
        const shortfall = needed - s.m.onTime;
        text += "准点通过 " + s.m.onTime + "/" + s.m.arrivals + " 车";
        if (s.m.arrivals) {
          text += shortfall > 0 ? "，距验收还差 " + shortfall + " 车" :
            "，已达到 " + needed + " 车的验收线";
        }
        text += "。累计绕行 " + s.m.rerouted + " 车。";
        if (Number.isFinite(s.m.longestQueue)) text += "单区最多曾积压 " + s.m.longestQueue + " 车。";
        if (s.m.inspections) text += "全岛累计轮检 " + s.m.inspections + " 桥次。";
      }
      return text;
    }
  });
})();
