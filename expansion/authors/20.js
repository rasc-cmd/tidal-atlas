(function () {
  'use strict';

  // 两条航线共用港灯，另有各自的中继和靠泊灯。
  const lanes = [[0, 3, 4], [0, 2, 1]];
  const harborLights = [0, 1, 2, 3, 4];
  const nightClock = h => (h + 6) % 24;
  const laneAt = h => Math.floor(nightClock(h) / 6) % 2;
  const isNight = h => nightClock(h) < 12;

  function signal(s, id) {
    const district = s.districts[id];
    return s.m.lenses[id] * (0.63 + 0.0037 * district.power);
  }

  function weakest(s, lane) {
    return lane.reduce((a, b) => signal(s, a) <= signal(s, b) ? a : b);
  }

  T.registerMission({
    id: '20', name: '灯塔夜航接力', scenario: 'gale', metric: '夜航交付率', unit: '%',
    blurb: '两条夜航线共用一盏港灯。趁船还在候航泊位，把最暗的灯修亮，赶上下一班接驳。',
    instructions: '每天 18 至 23 时从港口经工业区送往住宅区，0 至 5 时从港口经市政区送往农场。白天也可检修，三昼夜内送达 22.4 船货即达到 70% 的合约线。',
    award: {id: 'project', label: '检修航灯', cost: 11, hint: '检修一站的灯镜，镜面亮度最多回升 48 点。夜里点灯会积烟，风浪会溅盐；山岭没有航灯。'},
    init(s) {
      s.m.lenses = s.districts.map(d => d.kind === 'hill' ? 0 : 43 + 16 * T.noise(s.seed, 0, d.id, 620));
      s.m.cargo = [0, 0];
      s.m.waiting = [0, 0];
      s.m.lastTrip = [null, null];
      s.m.litHours = 0;
    },
    act(s, target) {
      if (!harborLights.includes(target) || s.m.lenses[target] >= 100) return false;
      s.m.lenses[target] = T.clamp(s.m.lenses[target] + 48);
      return true;
    },
    hourly(s) {
      const i = laneAt(s.hour);
      const lane = lanes[i];
      const sailing = isNight(s.hour);
      for (const id of harborLights) {
        const district = s.districts[id];
        const spray = 0.11 + district.coast * s.weather.wind * 0.0055 + district.flood * 0.002;
        const soot = sailing && lane.includes(id) ? 0.45 : 0;
        s.m.lenses[id] = T.clamp(s.m.lenses[id] - spray - soot);
      }
      if (!sailing) return;
      const terminal = s.districts[lane[2]];
      const visibility = 1 - 0.0015 * s.weather.rain;
      const direct = signal(s, weakest(s, lane)) * visibility / 100;
      // 候航泊位只容一船。先接走旧货，再让本班余货排队。
      const waiting = s.m.waiting || (s.m.waiting = [0, 0]);
      const pickup = Math.min(waiting[i], Math.max(0, direct - 0.65) * 0.65);
      const cargo = direct + pickup;
      waiting[i] = Math.min(1, waiting[i] - pickup + (1 - direct));
      const lastTrip = s.m.lastTrip || (s.m.lastTrip = [null, null]);
      lastTrip[i] = {direct, pickup};
      s.m.cargo[i] += cargo;
      s.m.litHours++;
      terminal.food = T.clamp(terminal.food + cargo * 0.8);
      terminal.stores = T.clamp(terminal.stores + cargo * 0.9);
      if (s.m.litHours % 12 === 0) {
        T.note(s, '夜航交班：两线累计送达 ' + T.sum(s.m.cargo).toFixed(1) + ' 船货。');
      }
    },
    progress(s) {
      return T.clamp(T.sum(s.m.cargo) / 32 * 100);
    },
    reading(s) {
      const tally = '住宅线 ' + s.m.cargo[0].toFixed(1) + ' 船，农场线 ' +
        s.m.cargo[1].toFixed(1) + ' 船，达标合计需 22.4 船。';
      if (s.hour >= 72) {
        const result = T.sum(s.m.cargo) >= 22.4 ? '达标' : '未达标';
        return tally + '末班已靠岸，合计 ' + T.sum(s.m.cargo).toFixed(2) + ' 船，' + result + '。';
      }
      let h = s.hour + 1;
      while (!isNight(h)) h++;
      const i = laneAt(h);
      const lane = lanes[i];
      const weak = weakest(s, lane);
      const route = s.districts[lane[2]].name;
      const berth = s.m.waiting ? s.m.waiting[i] : 0;
      const previous = s.m.lastTrip && s.m.lastTrip[i];
      const receipt = previous ? '（上班直达 ' + previous.direct.toFixed(2) +
        '，捎带 ' + previous.pickup.toFixed(2) + '）' : '';
      return tally + '第 ' + h + ' 小时开往' + route + '，候航 ' + berth.toFixed(1) + ' 船' + receipt + '，最弱灯在' +
        s.districts[weak].name + '（有效亮度 ' + Math.round(signal(s, weak)) + '）。';
    }
  });
})();
