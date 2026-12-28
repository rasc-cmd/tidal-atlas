// Compare the review's cached-prefix evaluation with an independent replay from hour zero.
return (() => {
  const cases = [T.create(29, "gale"), T.createMission("07", 2755), T.createMission("01+06", 2227)];
  let actionsCompared = 0;
  for (const opening of cases) {
    let s = opening;
    const commands = [];
    for (let i = 0; i < 30; i++) {
      const available = T.available(s), action = i % 3 === 0 ? available[(i % (available.length-1))+1] : available[0];
      const target = (i*5+1) % 6;
      const after = T.step(s, action.id, target);
      if (after.hour === s.hour+1) { commands.push([action.id, target]); s = after; }
      else { commands.push(["wait",0]); s = T.step(s); }
    }
    const before = JSON.stringify(s);
    function replay(removed) {
      let history = opening, fallback = 0;
      for (const [i, cmd] of commands.entries()) {
        let next = removed.includes(i) ? T.step(history) : T.step(history,...cmd);
        if (next.hour === history.hour) { next = T.step(history); fallback++; }
        history = next;
      }
      return { value: { city:history.score, mission:history.missionId?T.progress(history):null, budget:history.budget,
        pop:T.sum(history.districts.map(d=>d.pop)) }, fallback };
    }
    const review = T.reviewDecisions(s, commands);
    assert.equal(JSON.stringify(s),before);
    assert.deepEqual(review.actual,replay([]).value);
    for (const row of review.rows) {
      assert.deepEqual({value:row.value,fallback:row.fallback},replay([row.index]));
      actionsCompared++;
    }
    assert(review.rows.length >= 2);
    const a=review.rows[0].index, b=review.rows.at(-1).index, pair=T.reviewDecisions(s,commands,[a,b]).joint;
    const both=replay([a,b]), criterion=review.criterion;
    assert.deepEqual(pair.value,both.value); assert.equal(pair.fallback,both.fallback);
    assert.equal(pair.interaction,replay([]).value[criterion]-replay([a]).value[criterion]-replay([b]).value[criterion]+both.value[criterion]);
    assert.equal(T.reviewDecisions(s,commands,[a,a]).joint,null);
  }
  return actionsCompared;
})()
