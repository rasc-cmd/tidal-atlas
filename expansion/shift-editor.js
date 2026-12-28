"use strict";
T.attachShiftEditor = function ({ $, el, round, options, state, integrate, library, pairs }) {
  const panel = el("details", undefined, "paper plan-card shift-editor");
  panel.id = "shiftEditor";
  const source = el("select"), adopt = el("button", "执行到下一次交班", "primary");
  const sourceLabel = el("label", "选择初始班表"), load = el("button", "填入草稿");
  const grid = el("div", undefined, "shift-editor-grid"), summary = el("p");
  const stress = el("button", "换九条天气比一比"), risk = el("div", undefined, "draft-risk");
  const controls = el("div", undefined, "btn-row");
  stress.id="draftWeather"; risk.id="draftRisk"; risk.setAttribute("aria-live", "polite");
  controls.append(adopt, stress);
  const template = el("div", undefined, "pair");
  source.id = "shiftTemplate"; sourceLabel.htmlFor = source.id;
  load.id = "loadShiftTemplate"; adopt.id = "adoptShiftDraft"; summary.id = "shiftForecast";
  summary.setAttribute("role", "status");
  template.append(source, load);
  panel.append(el("summary", "编排我的十二班"), el("p", "每六小时可安排一项干预。可指定地区，也可按当班的积水或物资情况选择目标。修改后立即重算到第 72 小时。"), sourceLabel, template, grid, summary, controls, risk);
  $("lab").append(panel);
  const storage = "tidal-atlas-draft-v1";
  const rules = ["供电最低区", "积水最高区", "供水最低区", "食物最少区", "道路最差区", "健康最低区"];
  let key, genes, previous, projection, templates, rows, analysisId = 0;
  function prepare(s) {
    const signature = [s.seed, s.scenarioId, s.missionId || "sandbox"].join("/");
    if (signature === key) return;
    key = signature;
    const zero = Array(12).fill(0);
    templates = [{ label: "全程等待", genes: zero }];
    if (library[s.missionId]) {
      for (const p of library[s.missionId].policies) templates.push({ label: p.name, genes: p.genes });
    } else if (pairs[s.missionId]) {
      templates.push({ label: "联合委托预存班表", genes: pairs[s.missionId].genes });
    }
    options(source, templates.map((p, i) => [i, p.label]), 0);
    genes = zero.slice();
    try {
      const saved = JSON.parse(localStorage.getItem(storage));
      const limit = T.available(s).length * 12;
      if (saved?.key === key && Array.isArray(saved.genes) && saved.genes.length === 12
          && saved.genes.every(x => Number.isInteger(x) && x >= 0 && x < limit)) genes = saved.genes.slice();
    } catch {}
  }
  function remember() {
    try { localStorage.setItem(storage, JSON.stringify({ key, genes })); } catch {}
  }
  function recalculate() {
    const s = state();
    analysisId++; risk.replaceChildren(); stress.disabled = s.hour >= 72;
    const actions = T.available(s);
    projection = T.rollPolicy(s, genes);
    const result = projection.state, mission = T.missionOf(result);
    let fallback = 0;
    for (const shift of projection.shifts) {
      const i = Math.floor(shift.h / 6), row = rows.get(i);
      const intended = actions[Math.floor(genes[i] / 12)];
      if (shift.id !== intended.id) {
        fallback++;
        row.verdict.textContent = "当时无法执行，改为等待";
      } else {
        row.verdict.textContent = shift.id === "wait" ? "本班待命" : shift.place + " · 支出 " + round(shift.cost) + " 点";
      }
    }
    const grades = mission?.parts ? "甲约 " + round(mission.values(result)[0]) + " 分，乙约 " + round(mission.values(result)[1]) + " 分，" :
      mission ? "合约 " + round(T.progress(result)) + " 分，" : "";
    summary.textContent = "预计第 72 小时，" + grades + "城市韧性 " + round(result.score) + " 分，余款 " + round(result.budget)
      + " 点。共花费 " + round(projection.spent) + " 点，" + fallback + " 班因条件不符改为等待。";
    adopt.disabled = s.hour >= 72;
    adopt.textContent = s.hour >= 72 ? "本轮已交班" : "执行到第 " + Math.min(72, s.hour + 6 - s.hour % 6) + " 小时";
  }
  function draw() {
    const s = state();
    prepare(s);
    previous = s; rows = new Map(); grid.replaceChildren();
    const actions = T.available(s).map((a, i) => [i, a.label]);
    const targets = [...s.districts.map(d => d.name), ...rules].map((name, i) => [i, name]);
    for (let i = Math.ceil(s.hour / 6); i < 12; i++) {
      const card = el("div"), action = el("select"), target = el("select"), verdict = el("small");
      const title = "第 " + (i + 1) + " 班 · H" + String(i * 6).padStart(2, "0");
      action.setAttribute("aria-label", title + "的指令"); target.setAttribute("aria-label", title + "的地区");
      options(action, actions, Math.floor(genes[i] / 12)); options(target, targets, genes[i] % 12);
      target.disabled = action.value === "0";
      function edit() {
        const a = Number(action.value);
        target.disabled = a === 0;
        genes[i] = a === 0 ? 0 : a * 12 + Number(target.value);
        remember(); recalculate();
      }
      action.onchange = edit; target.onchange = edit;
      card.append(el("b", title), action, target, verdict); grid.append(card); rows.set(i, { verdict });
    }
    if (s.hour % 6 && s.hour < 72) {
      grid.prepend(el("p", "本班已经开始，将先等待至 H" + Math.min(72, s.hour + 6 - s.hour % 6) + "。"));
    }
    load.disabled = !rows.size;
    recalculate();
  }
  panel.ontoggle = () => { if (panel.open && previous !== state()) draw(); };
  load.onclick = () => { prepare(state()); genes = templates[Number(source.value)].genes.slice(); remember(); draw(); };
  stress.onclick = async () => {
    const token = ++analysisId, current = state(), plan = genes.slice();
    stress.disabled = true; risk.textContent = "正在同场比较草稿与全程等待……";
    const m = T.missionOf(current), score = s => m ? T.progress(s) : s.score;
    const label = m?.parts ? "两约较低分" : m ? "合约完成度" : "城市韧性";
    const wait = Array(12).fill(0), results = [];
    for (let i=0; i<9; i++) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (token !== analysisId || state() !== current) return;
      const opening = T.clone(current);
      if (i) opening.weatherSeed = (current.seed + Math.imul(2654435761, i)) >>> 0;
      const drafted = score(T.rollPolicy(opening,plan).state), baseline = score(T.rollPolicy(opening,wait).state);
      results.push({ weather: i ? "轨迹 " + i : "当前预报", drafted, baseline, difference: drafted-baseline });
    }
    const wins=results.filter(r=>r.difference>1e-7).length, ties=results.filter(r=>Math.abs(r.difference)<=1e-7).length;
    const passes=m ? "，其中 " + results.filter(r=>r.drafted>=70).length + " 条达到验收线" : "";
    const best=results.slice().sort((a,b)=>a.drafted-b.drafted);
    risk.replaceChildren(el("p","固定当前六区状态，用九条后续天气各重演两次。按"+label+"，草稿 "+wins+" 胜、"+ties+" 平、"+(9-wins-ties)+" 负"+passes+"。最低 "+round(best[0].drafted)+" 分，中位 "+round(best[4].drafted)+" 分。"));
    const table=el("table"),head=el("tr");
    for(const text of ["未来天气",label,"同期等待","差值"])head.append(el("th",text));
    table.append(head);
    for(const r of results){
      const tr=el("tr");
      for(const value of [r.weather, round(r.drafted), round(r.baseline), (r.difference>.049?"+":"")+round(r.difference)])tr.append(el("td",value));
      table.append(tr);
    }
    risk.append(table); stress.disabled=false;
  };
  adopt.onclick = () => {
    const s = state();
    if (s !== previous || !projection || s.hour >= 72) return;
    const next = T.rollPolicy(s, genes, Math.min(72, s.hour + 6 - s.hour % 6));
    integrate(next.state, next.trail);
  };
  return { paint(name) { if (name === "lab" && panel.open && previous !== state()) draw(); } };
};
