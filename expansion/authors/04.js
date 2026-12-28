(function () {
  'use strict';

  // 一条完好的联络线可向相邻地区送启动电；两端都要能通车检修。
  function bestDonor(s, i, minimum = 12) {
    let best = -1;
    for (const [a, b] of s.edges) {
      if (a !== i && b !== i) continue;
      const j = a === i ? b : a;
      if (!s.m.online[j] || s.m.reserve[j] < minimum ||
          Math.min(s.districts[i].road, s.districts[j].road) < 32) continue;
      if (best < 0 || s.m.reserve[j] > s.m.reserve[best] ||
          (s.m.reserve[j] === s.m.reserve[best] && j < best)) best = j;
    }
    return best;
  }

  function onShift(h) {
    return (h >= 19 && h <= 34) || (h >= 49 && h <= 64);
  }

  function canStart(s, d) {
    return !s.m.online[d.id] && (d.generator >= 60 || bestDonor(s, d.id) >= 0);
  }

  // 只剩一座暗站时，储能最多的可达邻站为它留出启动电。
  function standbyDonor(s) {
    if (s.hour >= 64) return -1;
    const dark = s.districts.filter(d => !s.m.online[d.id]);
    if (dark.length !== 1 || dark[0].generator >= 60) return -1;
    return bestDonor(s, dark[0].id, 0);
  }

  T.registerMission({
    id: '04', name: '群岛黑启动', scenario: 'gale',
    blurb: '六区关键设施的外接电源将两度停供，只有炉沙洲的微电网已经启动。',
    instructions: '从已送电地区沿可通行的联络线逐区并网，也可用当地达60点的发电机独立黑启动。第19—34、49—64小时，尽量让六区的关键负荷都有电。',
    metric: '关键负荷保障率', unit: '%',
    award: { id: 'project', label: '启动微电网', cost: 12,
      hint: '本区发电机达60可自启。否则由储能至少12点的相邻运行站拨出8点，两端道路须达32。' },

    init(s) {
      s.m.online = s.districts.map(d => d.kind === 'works');
      s.m.reserve = s.districts.map(d => d.kind === 'works' ? 44 : 0);
      s.m.served = 0;
      s.m.shifts = 0;
      s.m.unserved = s.districts.map(() => 0);
      s.m.standbyReading = null;
    },

    act(s, target) {
      const d = s.districts[target];
      if (!d || s.hour >= 64 || s.m.online[target]) return false;
      if (d.generator < 60) {
        const donor = bestDonor(s, target);
        if (donor < 0) return false;
        s.m.reserve[donor] -= 8;
      }
      s.m.online[target] = true;
      s.m.reserve[target] = 16;
      return true;
    },

    hourly(s) {
      const m = s.m;
      const active = onShift(s.hour);
      const standby = standbyDonor(s);
      m.standbyReading = null;
      // 按班初储能差同时调电。每条联络线一端的支出就是另一端的收入。
      const neighborFlow = s.districts.map(() => 0);
      for (const [a, b] of s.edges) {
        if (!m.online[a] || !m.online[b]) continue;
        const access = Math.min(s.districts[a].road, s.districts[b].road);
        if (access < 32) continue;
        const delta = m.reserve[a] - m.reserve[b];
        const sender = delta > 0 ? a : b;
        const transferable = sender === standby
          ? Math.min(Math.abs(delta), Math.max(0, m.reserve[sender] - 12))
          : Math.abs(delta);
        const flow = Math.sign(delta) * transferable * (access / 100) * 0.09;
        neighborFlow[a] -= flow;
        neighborFlow[b] += flow;
      }
      if (active) m.shifts++;
      for (const d of s.districts) {
        const i = d.id;
        if (!m.online[i]) {
          if (active) {
            m.unserved[i]++;
            d.power = T.clamp(d.power - 2.4);
          }
          continue;
        }
        const charge = Math.max(0, d.generator * 0.08 - d.flood * 0.038);
        const load = active ? 5.5 + d.coast * s.weather.wind * 0.046 : 1.6;
        const available = m.reserve[i] + neighborFlow[i] + charge;
        const held = active && i === standby ? 12 : 0;
        const used = Math.min(load, Math.max(0, available - held));
        const served = used / load;
        m.reserve[i] = T.clamp(available - used, 0, 44);
        if (active && i === standby) m.standbyReading = { id: i, served };
        if (active) {
          m.served += served;
          m.unserved[i] += 1 - served;
          d.power = T.clamp(d.power - 2.4 + 4.8 * served);
        }
      }
      if (s.hour === 19 || s.hour === 49) T.note(s, '关键设施切离外接电源，各区微电网开始独立值守。');
      if (s.hour === 34 || s.hour === 64) T.note(s, '本班独立值守结束，微电网转入补能。');
    },

    progress(s) {
      return T.clamp(100 * s.m.served / (32 * s.districts.length));
    },

    reading(s) {
      const m = s.m;
      if (s.hour >= 64) {
        const worst = s.districts.reduce((a, b) => m.unserved[a.id] >= m.unserved[b.id] ? a : b);
        const deficit = m.unserved[worst.id];
        return '两班已结束，累计保障' + m.served.toFixed(1) + '/192地区·小时。' +
          (deficit === 0 ? '六区全程供足。' : worst.name + '缺供最多，折合' +
            (deficit < 0.1 ? '不足0.1' : deficit.toFixed(1)) + '小时。');
      }
      const ready = s.districts.filter(d => canStart(s, d)).map(d => d.name);
      const running = s.districts.filter(d => m.online[d.id]);
      const low = running.reduce((a, b) => m.reserve[a.id] <= m.reserve[b.id] ? a : b);
      const upcoming = s.hour < 19 ? 19 : 49;
      const phase = onShift(s.hour + 1)
        ? '下一小时独立供电' : '下一班从第' + upcoming + '小时开始';
      const standby = standbyDonor(s);
      let access = '';
      if (standby >= 0) {
        const dark = s.districts.find(d => !m.online[d.id]);
        const reserved = Math.min(12, Math.floor(m.reserve[standby] * 10) / 10);
        access = s.districts[standby].name + '为' + dark.name + '备有' +
          reserved + '/12点启动电，' + (reserved === 12 ? '可并网。' : '尚需补能。');
      } else if (ready.length) {
        access = '可启动' + ready.join('、') + '。';
      } else if (running.length < s.districts.length) {
        const idle = s.districts.find(d => !m.online[d.id]);
        const neighbor = bestDonor(s, idle.id, 0);
        access = neighbor < 0 ? idle.name + '尚无道路畅通的供电邻站。' :
          idle.name + '可联络的' + s.districts[neighbor].name + '只余' +
          Math.floor(m.reserve[neighbor] * 10) / 10 + '点储能，启动需要12点。';
      }
      const last = m.standbyReading;
      if (last && last.served < 1) {
        access += '本小时' + s.districts[last.id].name + '关键负荷获供' +
          Math.floor(100 * last.served) + '%。';
      }
      return '已并网' + running.length + '/6区，' + phase + '。' + low.name +
        '储能最低（' + Math.floor(m.reserve[low.id]) + '/44）。' + access;
    }
  });
}());
