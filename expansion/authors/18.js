(() => {
  "use strict";

  const threshold = 44;
  const resendThreshold = 50;
  const bufferSize = 3;
  const expiry = 6;

  function prepareMailbox(s) {
    if (!s.m.pending) {
      s.m.pending = s.districts.map(() => []);
      s.m.late = s.districts.map(() => 0);
    }
  }

  function relayMail(s, id) {
    if (!s.m.relay[id]) return;
    const queue = s.m.pending[id];
    while (queue.length && s.hour - queue[0] > expiry) queue.shift();
    if (s.m.signal[id] >= threshold) {
      if (queue.length && s.m.signal[id] >= resendThreshold) {
        queue.shift();
        s.m.late[id]++;
      }
    } else {
      if (queue.length === bufferSize) queue.shift();
      queue.push(s.hour);
    }
    // 当前班次结束，刚错过最后机会的报文也应从玩家看到的待发量中移除。
    while (queue.length && s.hour - queue[0] >= expiry) queue.shift();
  }

  function signals(s, proposed = -1) {
    const {districts, m} = s;
    const hq = districts.find(d => d.kind === "civic").id;
    const strength = districts.map(() => 0);
    const settled = districts.map(() => false);
    strength[hq] = T.clamp(57 + .46 * districts[hq].power);
    // 逐站确定最强链路。中继只补偿部分传输损耗，各跳强度单调下降。
    for (let i = 0; i < districts.length; i++) {
      let next = -1;
      for (const d of districts) {
        if (!settled[d.id] && (next === -1 || strength[d.id] > strength[next])) next = d.id;
      }
      if (next < 0 || strength[next] <= 0) break;
      settled[next] = true;
      if (next !== hq && !m.relay[next] && next !== proposed) continue;
      for (const [a, b] of s.edges) {
        const peer = a === next ? b : b === next ? a : -1;
        if (peer === -1 || settled[peer]) continue;
        const d = districts[peer], sender = districts[next];
        const length = Math.hypot(d.x - sender.x, d.y - sender.y);
        const exposure = .07 + .1 * (sender.coast + d.coast);
        const receptionBonus = m.relay[peer] || peer === proposed ? 8 : 0;
        const loss = 9 + .31 * length + exposure * s.weather.wind + .15 * d.flood
          + .17 * (100 - sender.power) - 6 * d.elev - receptionBonus;
        strength[peer] = Math.max(strength[peer], strength[next] - Math.max(5, loss));
      }
    }
    return strength;
  }

  T.registerMission({
    id: "18", name: "群岛中继网", scenario: "gale",
    blurb: "钟楼埠的值班台每天收六区回执，弯过第二个海湾的消息常在风里失联。",
    instructions: "沿海图连线接通盲区，信号达到 44 点即可回报。每区最多一座中继，断联时可暂存三班回执；信号达 50 点后可补传六小时内的报文，计半班。",
    unit: "分", metric: "联络履约",
    award: {id: "project", label: "架设中继", cost: 15, hint: "加强本区接收并向相邻地区转发，每小时占用少量当地供电。钟楼埠已有总台，孤立的站需先接入总台。"},
    init(s) {
      s.m.relay = s.districts.map(() => 0);
      s.m.reports = s.districts.map(() => 0);
      s.m.silent = s.districts.map(() => 0);
      s.m.recoveryLogged = s.districts.map(() => false);
      prepareMailbox(s);
      s.m.signal = signals(s);
      s.m.joined = false;
    },
    hourly(s) {
      // 旧存档从续玩的这一班开始缓存，此前丢失的回执不会被补造。
      prepareMailbox(s);
      s.m.signal = signals(s);
      for (const d of s.districts) {
        if (s.m.relay[d.id]) d.power = T.clamp(d.power - .65);
        relayMail(s, d.id);
        if (s.m.signal[d.id] >= threshold) {
          if (s.m.silent[d.id] >= 6 && !s.m.recoveryLogged[d.id]) {
            T.note(s, `${d.name}连续 ${s.m.silent[d.id]} 小时没有回执，这一班终于联络上了。`);
            s.m.recoveryLogged[d.id] = true;
          }
          s.m.silent[d.id] = 0;
          s.m.reports[d.id]++;
          // 车队收到路况回执后，下一班的通行条件略有改善。
          d.road = T.clamp(d.road + .55);
        } else s.m.silent[d.id]++;
      }
      if (!s.m.joined && s.m.signal.every(x => x >= threshold)) {
        s.m.joined = true;
        T.note(s, "六区回执首次到齐，钟楼埠在值班簿上盖了合网章。");
      }
    },
    act(s, target) {
      const d = s.districts[target];
      if (!d || d.kind === "civic" || s.m.relay[target]) return false;
      s.m.relay[target] = 1;
      s.m.signal = signals(s);
      return true;
    },
    progress(s) {
      const credit = s.m.reports.map((onTime, id) => onTime + .5 * (s.m.late?.[id] || 0));
      return (T.avg(credit) * .72 + Math.min(...credit) * .28) * 100 / 72;
    },
    reading(s) {
      const weakest = s.m.signal.indexOf(Math.min(...s.m.signal));
      const count = s.m.signal.filter(x => x >= threshold).length;
      let reading = `在线 ${count}/6 区，${s.districts[weakest].name}信号最弱（${Math.floor(s.m.signal[weakest])} 点），准时回执 ${s.m.reports[weakest]} 班。`;
      if (s.m.relay[weakest]) {
        const queue = s.m.pending?.[weakest] || [];
        reading += `待发 ${queue.length} 份，已补传 ${s.m.late?.[weakest] || 0} 份。`;
        if (queue.length && s.hour < 72) {
          reading += `最早一份还可保留 ${expiry - (s.hour - queue[0])} 小时。`;
          if (s.m.signal[weakest] >= threshold && s.m.signal[weakest] < resendThreshold) reading += "本班已通，补传还需 50 点信号。";
        }
      }
      if (count === s.districts.length || s.hour >= 72) return reading;
      if (s.m.silent[weakest]) reading += `本次已失联 ${s.m.silent[weakest]} 小时。`;
      let best = s.m.signal[weakest];
      let site;
      for (const d of s.districts) {
        if (d.kind === "civic" || s.m.relay[d.id]) continue;
        const trial = signals(s, d.id)[weakest];
        if (trial > best) {
          best = trial;
          site = d;
        }
      }
      if (site) reading += `按当前风况，在${site.name}设站可让该区收到 ${Math.floor(best)} 点信号。`;
      else reading += "可查看总台与沿线站的供电。";
      return reading;
    }
  });
})();
