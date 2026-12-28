(function (T) {
  'use strict';

  T.forecast = function (s, hours = 12) {
    const horizon = Math.max(0, Math.min(72 - s.hour, Math.floor(hours)));
    const scores = [], missionScores = [];
    const seedBase = Math.floor(T.noise(s.seed, s.hour, 0, 15) * 2147483647);

    for (let run = 0; run < 9; run++) {
      let branch = T.clone(s);
      if (run > 0) branch.weatherSeed = (seedBase + run * 104729) % 2147483647;
      for (let hour = 0; hour < horizon; hour++) {
        branch = T.step(branch, 'wait');
      }
      scores.push(branch.score);
      if(s.missionId)missionScores.push(T.progress(branch));
    }

    scores.sort((a, b) => a - b);
    // 九个样本的四分位数恰好落在第三、第五和第七项。
    missionScores.sort((a,b)=>a-b);
    return { low: scores[2], mid: scores[4], high: scores[6], runs: scores.length,
      mission:s.missionId?{low:missionScores[2],mid:missionScores[4],high:missionScores[6]}:null };
  };
})(globalThis.T);
