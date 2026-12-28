(function () {
  'use strict';

  function port(s) { return s.districts.find(d => d.kind === 'port'); }

  function coverageRates(m) {
    return m.demand.map((need, i) => need ? 100 * m.delivered[i] / need : 0);
  }

  T.registerMission({
    id: '05', name: '六区分水簿', scenario: 'surge', metric: '配额兑现率', unit: '%',
    blurb: '大潮让浅井返咸，港里的淡水罐要同时供给六个地区。',
    instructions: '在港口增设淡化膜组，到其余地区签订节水配额，72 小时结算按六区平均兑现率占 55%、最低区占 45% 计分，达 70 分即履约。缺水且六区兑现率相差至少 4 个百分点时，船队为最低区预留最多四分之一的淡水。',
    award: {id: 'project', label: '调度淡水', cost: 12, hint: '港口可增设两组淡化膜。其余每区可签一次配额，节水 21%。农区签约也会减少粮食。'},

    init(s) {
      Object.assign(s.m, {
        stages: 0, tank: 15, output: 0, quota: s.districts.map(() => false),
        demand: s.districts.map(() => 0), delivered: s.districts.map(() => 0),
        notices: 0, priorityDistrict: -1, priorityWater: 0
      });
    },

    act(s, target) {
      const d = s.districts[target];
      if (!d) return false;
      if (d.kind === 'port') {
        if (s.m.stages === 2) return false;
        s.m.stages++;
      } else {
        if (s.m.quota[target]) return false;
        s.m.quota[target] = true;
      }
      return true;
    },

    hourly(s) {
      const m = s.m, dock = port(s);
      const pumping = (0.35 + 0.0065 * dock.power) * (1 - 0.006 * dock.flood);
      m.output = (0.7 + 0.75 * m.stages) * pumping;
      dock.power = T.clamp(dock.power - 0.22 * m.stages);
      const stock = Math.min(24, m.tank + m.output);
      const claims = s.districts.map(d => {
        const families = 0.55 + d.pop / 850;
        const need = families * (m.quota[d.id] ? 0.79 : 1);
        const local = families * T.clamp(0.16 + 0.0035 * d.water + 0.0018 * d.pump - 0.0028 * d.flood, 0, 1);
        const deficit = Math.max(need - local, 0);
        return { need, local: Math.min(need, local), claim: deficit * (0.5 + 0.005 * Math.min(d.road, dock.road)) };
      });
      const requested = T.sum(claims.map(c => c.claim));
      // 淡水不够时，为兑现率最低的地区先留出一部分船货，再按余下缺口分配。
      const rates = coverageRates(m);
      const low = Math.min(...rates);
      const priority = rates.indexOf(low);
      m.priorityWater = requested > stock && Math.max(...rates) - low >= 4
        ? Math.min(claims[priority].claim, stock * 0.25)
        : 0;
      m.priorityDistrict = m.priorityWater > 0 ? priority : -1;
      const remaining = requested - m.priorityWater;
      const share = remaining > 0 ? Math.min(1, (stock - m.priorityWater) / remaining) : 0;
      m.tank = Math.max(0, stock - m.priorityWater - remaining * share);
      for (const d of s.districts) {
        const c = claims[d.id];
        const priorityWater = d.id === m.priorityDistrict ? m.priorityWater : 0;
        const received = c.local + priorityWater + (c.claim - priorityWater) * share;
        m.demand[d.id] += c.need;
        m.delivered[d.id] += received;
        d.water = T.clamp(d.water + 1.6 * (received / c.need - 0.75));
        if (d.kind === 'farm' && m.quota[d.id]) d.food = T.clamp(d.food - 0.6);
      }
      if (!m.notices && m.tank < 1) {
        T.note(s, '港口淡水罐已见底，接下来的船只能分送当班产水。');
        m.notices = 1;
      }
    },

    progress(s) {
      const rates = coverageRates(s.m);
      return T.clamp(0.55 * T.avg(rates) + 0.45 * Math.min(...rates));
    },

    reading(s) {
      const m = s.m;
      const rates = coverageRates(m);
      const lowest = Math.min(...rates);
      const district = s.districts[rates.indexOf(lowest)];
      const coverage = s.hour ? `${district.name}累计兑现最低，为 ${lowest.toFixed(1)}%。` : '首班还没发水。';
      const signers = s.districts.filter(d => m.quota[d.id]).map(d => d.name);
      const agreements = signers.length ? `${signers.join('、')}已签配额。` : '五区均可签配额。';
      const cargo = m.priorityWater > 0 ? `本班优先给${s.districts[m.priorityDistrict].name}留了 ${m.priorityWater.toFixed(2)} 罐。` : '';
      return `增设膜组 ${m.stages}/2，本班产水 ${m.output.toFixed(1)} 罐，存水 ${m.tank.toFixed(1)} 罐。${coverage}${cargo}${agreements}`;
    }
  });
})();
