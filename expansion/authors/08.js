(function () {
  "use strict";

  function coverage(received, served) {
    return received > 0 ? served / received : 0;
  }

  function hasAppointments(district, seed, hour) {
    const halfDay = Math.floor((hour - 1) / 12);
    return (district.id + seed + halfDay) % 6 < 2;
  }

  function centerSlots(d) {
    return 0.27 + d.shelter / 100 + d.road / 150 + d.power / 370;
  }

  function mobileSlots(s, d) {
    return s.m.teams.some(team => team.district === d.id) ? 2.05 * (0.65 + d.road / 260) : 0;
  }

  function shareSpareSlots(s, work) {
    s.m.lastRelays = [];
    for (const team of s.m.teams) {
      const source = team.district;
      if (source < 0 || work[source].spare <= 0) continue;
      let recipient = -1;
      let largestRescue = 0;
      for (const [a, b] of s.edges) {
        const other = a === source ? b : b === source ? a : -1;
        if (other < 0) continue;
        const road = Math.min(s.districts[source].road, s.districts[other].road);
        if (road < 35) continue;
        const rescued = Math.min(work[other].missed, work[source].spare * 0.8 * road / 100);
        if (rescued > largestRescue || (rescued > 0 && rescued === largestRescue && other < recipient)) {
          recipient = other;
          largestRescue = rescued;
        }
      }
      if (recipient >= 0) {
        work[recipient].served += largestRescue;
        work[recipient].missed -= largestRescue;
        s.m.posts[recipient].assisted = (s.m.posts[recipient].assisted || 0) + largestRescue;
        s.m.lastRelays.push({ from: source, to: recipient, amount: largestRescue });
      }
    }
  }

  T.registerMission({
    id: "08", name: "巡回照护班", scenario: "surge",
    blurb: "潮水涨进街区，两支巡回队要在照护请求逾期前分头接班。",
    instructions: "每半天有两区加开预约，照护请求第三小时到期，按先后次序接案。两支队各驻点十小时、休整四小时，错开派班；增设安置点也可增加常驻班的接案量。",
    metric: "照护履约进度", unit: "分",
    award: { id: "project", label: "派驻巡回队", cost: 9, hint: "花费9，派一队驻点十小时。本区接完后可沿通畅道路到一个邻区协助临期请求。" },

    init(s) {
      s.m.lastRelays = [];
      s.m.teams = Array.from({ length: 2 }, () => ({ district: -1, shift: 0, rest: 0 }));
      s.m.posts = s.districts.map(() => ({
        previous: 0, oldest: 0, received: 0, served: 0, overdue: 0, assisted: 0
      }));
    },

    act(s, target) {
      if (!Number.isInteger(target) || !s.districts[target] || s.m.teams.some(team => team.district === target)) return false;
      const team = s.m.teams.find(t => t.shift === 0 && t.rest === 0);
      if (!team) return false;
      team.district = target;
      team.shift = 10;
      return true;
    },

    hourly(s) {
      const night = s.hour % 24 < 6 || s.hour % 24 >= 18;
      const work = [];
      for (const d of s.districts) {
        const p = s.m.posts[d.id];
        const appointments = hasAppointments(d, s.seed, s.hour) ? 1 : 0;
        const requests = appointments + 0.55 + d.pop / 700 + d.flood / 120 + (100 - d.health) / 200 + (night ? 0.22 : 0);
        const mobile = mobileSlots(s, d);
        const slots = centerSlots(d) + mobile;

        const fromOldest = Math.min(slots, p.oldest);
        const fromPrevious = Math.min(slots - fromOldest, p.previous);
        const fromNew = Math.min(slots - fromOldest - fromPrevious, requests);
        const served = fromOldest + fromPrevious + fromNew;
        work[d.id] = { served, missed: p.oldest - fromOldest, spare: Math.min(mobile, Math.max(0, slots - served)) };
        p.oldest = p.previous - fromPrevious;
        p.previous = requests - fromNew;
        p.received += requests;
      }
      shareSpareSlots(s, work);
      for (const d of s.districts) {
        const p = s.m.posts[d.id];
        const { served, missed } = work[d.id];
        p.served += served;
        p.overdue += missed;
        d.health = T.clamp(d.health + 0.18 * served - 0.8 * missed);
      }
      for (const team of s.m.teams) {
        if (team.shift === 0) team.rest = Math.max(0, team.rest - 1);
        else if (--team.shift === 0) {
          team.district = -1;
          team.rest = 4;
        }
      }
      if (s.hour % 24 === 0) {
        const missed = T.sum(s.m.posts.map(p => p.overdue));
        T.note(s, "照护交接单：累计逾期 " + missed.toFixed(1) + " 份。");
      }
    },

    progress(s) {
      const posts = s.m.posts;
      const total = coverage(T.sum(posts.map(p => p.received)), T.sum(posts.map(p => p.served)));
      const lowest = Math.min(...posts.map(p => coverage(p.received, p.served)));
      return T.clamp((0.72 * total + 0.28 * lowest) * 100 * s.hour / 72);
    },

    reading(s) {
      const posts = s.m.posts;
      if (s.hour === 72) {
        const total = key => T.sum(posts.map(p => p[key] || 0));
        const pending = total("oldest") + total("previous");
        return "三日交班结束，已处理 " + total("served").toFixed(1) + " 份（含跨区支援 " + total("assisted").toFixed(1) + " 份），逾期 " + total("overdue").toFixed(1) + " 份，仍在排队 " + pending.toFixed(1) + " 份。";
      }
      const gaps = s.districts.map(d => posts[d.id].oldest - centerSlots(d) - mobileSlots(s, d));
      const gap = Math.max(...gaps);
      const due = gap >= 0.05 ? "按现有本区班力，" + s.districts[gaps.indexOf(gap)].name + "约有 " + gap.toFixed(1) + " 份临期缺口" : "现有本区班力可接下各区临期请求";
      const teams = s.m.teams.map(t => t.shift ? s.districts[t.district].name + "余" + t.shift + "小时" : t.rest ? "休整余" + t.rest + "小时" : "待命");
      const rounds = s.districts.filter(d => hasAppointments(d, s.seed, s.hour + 1));
      const status = "甲班" + teams[0] + "，乙班" + teams[1] + "。下小时" + rounds.map(d => d.name).join("、") + "加开预约，" + due + "。";
      if (s.hour === 0) return status;
      const rates = posts.map(p => coverage(p.received, p.served));
      const low = Math.min(...rates);
      const relays = (s.m.lastRelays || []).filter(r => r.amount >= 0.05);
      const reports = relays.map(r => s.districts[r.from].name + "→" + s.districts[r.to].name + " " + r.amount.toFixed(1) + "份");
      return status + "覆盖最低为" + s.districts[rates.indexOf(low)].name + "（" + Math.round(100 * low) + "%）。" + (reports.length ? "刚才支援：" + reports.join("、") + "。" : "");
    }
  });
})();
