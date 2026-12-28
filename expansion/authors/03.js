(function (T) {
  "use strict";

  const reaches = [0, 1, 3];
  const capacity = level => 6 + 11 * level;
  const bankHeight = d => 2 + 6 * d.elev;
  function captureTarget(m, id) {
    // 早期存档采用固定 32 格的旧约定。
    return m.rise ? T.clamp(0.55 * m.rise[id], 22, 32) : 32;
  }
  function sharePortOverflow(s) {
    const m = s.m;
    const port = s.districts[0];
    if (m.sideFlow === undefined || !m.level[0] || m.storage[0] < capacity(m.level[0]) - 0.01) return;
    // 港口满库后，支汊可以分水入两翼；当地街巷越涝，越需要自留空位。
    const arms = [1, 3];
    const rooms = arms.map(id => {
      const d = s.districts[id];
      const reserve = 0.35 * Math.max(0, d.flood - bankHeight(d));
      return m.level[id] ? Math.max(0, capacity(m.level[id]) - m.storage[id] - reserve) : 0;
    });
    const room = rooms[0] + rooms[1];
    const moved = Math.min(1.2, room, port.flood - bankHeight(port));
    if (moved <= 0) return;
    for (let i = 0; i < arms.length; i++) m.storage[arms[i]] += moved * rooms[i] / room;
    port.flood -= moved;
    m.diverted[0] += moved;
    if (m.sideFlow < 1 && m.sideFlow + moved >= 1) {
      const outlets = arms.filter((id, i) => rooms[i] > 0).map(id => s.districts[id].name);
      T.note(s, "港汊累计分洪已达 1 格，本小时由" + outlets.join("、") + "接水。");
    }
    m.sideFlow += moved;
  }

  T.registerMission({
    id: "03",
    name: "河口蓄洪湿地",
    scenario: "surge",
    blurb: "三片河口苇荡的旧闸年久失修，大潮顶托时，涌入街巷的水只有在湿地留有空位时才能分走。",
    instructions: "在灯屿港、苇田圩和炉沙洲择地修闸，每区可修两级。港闸修通且满库后，已修的圩区或洲区闸口可用富余库容分担港区洪水。",
    metric: "湿地调蓄完成度",
    unit: "分",
    award: {id: "project", label: "疏通湿地闸口", cost: 11, hint: "在河口三区选址，每级增加 11 格库容，同时提高闸口进出水能力。"},
    init(s) {
      s.m.level = s.districts.map(() => 0);
      s.m.storage = s.districts.map(() => 0);
      s.m.diverted = s.districts.map(() => 0);
      s.m.peakFlood = s.districts.map(d => d.flood);
      s.m.floodLoad = s.districts.map(() => 0);
      s.m.rise = s.districts.map(d => Math.max(0, d.flood - bankHeight(d)));
      s.m.lastFlood = s.districts.map(d => d.flood);
      s.m.sideFlow = 0;
      s.m.warned = false;
    },
    act(s, target) {
      if (!reaches.includes(target) || s.m.level[target] >= 2) return false;
      s.m.level[target]++;
      return true;
    },
    hourly(s) {
      for (const id of reaches) {
        const d = s.districts[id];
        const level = s.m.level[id];
        // 低潮先退水；只有超过河岸的区内积水才进入湿地。
        const outlet = Math.max(0, 65 - s.weather.tide) * (0.019 + 0.014 * level);
        const residual = Math.max(0, s.m.storage[id] - outlet);
        const bank = bankHeight(d);
        if (s.m.rise) {
          // 每小时只记河岸线以上的新增水位；持续滞留的旧水不会重复抬高目标。
          s.m.rise[id] += Math.max(0, d.flood - Math.max(bank, s.m.lastFlood[id]));
        }
        const inflow = Math.min(Math.max(0, d.flood - bank),
          0.42 + 1.03 * level, capacity(level) - residual);
        s.m.storage[id] = residual + inflow;
        s.m.diverted[id] += inflow;
        d.flood -= inflow;
      }
      sharePortOverflow(s);
      for (const id of reaches) {
        const d = s.districts[id];
        if (s.m.rise) s.m.lastFlood[id] = d.flood;
        s.m.peakFlood[id] = Math.max(s.m.peakFlood[id], d.flood);
        s.m.floodLoad[id] += Math.max(0, d.flood - 10);
      }
      if (!s.m.warned) {
        const full = reaches.find(id => s.m.storage[id] >= capacity(s.m.level[id]) - 0.01);
        if (full !== undefined) {
          s.m.warned = true;
          T.note(s, s.districts[full].name + "湿地已经满库。低潮退水可逐步腾出库容。");
        }
      }
    },
    progress(s) {
      // 各片湿地独立计入绩效，避免同一闸口包办整个河口。
      return T.avg(reaches.map(id => {
        const capture = Math.min(1, s.m.diverted[id] / captureTarget(s.m, id));
        const protection = T.clamp((34 - s.m.peakFlood[id]) / 25, 0, 1);
        const exposure = s.m.floodLoad[id];
        return 68 * capture + 10 * protection + 22 / (1 + exposure / 150);
      }));
    },
    reading(s) {
      const room = reaches.map(id => (capacity(s.m.level[id]) - s.m.storage[id]).toFixed(1));
      const taken = reaches.map(id => s.m.diverted[id].toFixed(1) + "/" + captureTarget(s.m, id).toFixed(1));
      const tide = s.weather.tide < 65 ? "低潮可退水" : "高潮封住出口";
      const bypass = s.m.sideFlow > 0 ? "，其中港汊分流 " + s.m.sideFlow.toFixed(1) + " 格" : "";
      return tide + "。港、圩、洲分洪量/目标依次为 " + taken.join("、") + " 格" + bypass +
        "。余库 " + room.join("／") + " 格，闸级 " + reaches.map(id => s.m.level[id]).join("／") + "。";
    }
  });
})(globalThis.T);
