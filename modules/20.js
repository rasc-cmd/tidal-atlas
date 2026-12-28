(function (T) {
  'use strict';

  T.guide = [
    {
      title: '反馈回路',
      text: '看一眼积水区的供电和泵站。积水会拖累供电，缺电又会削弱抽排，让积水更难退去。修复其中一环后，可以逐小时观察另一项是否跟着好转。'
    },
    {
      title: '预算安排',
      text: '每六小时补给 8 点，预算最多存到 120 点。先看行动的标价和受益地区，再决定是立刻支出，还是等待补给后做一项更贵的修复。'
    },
    {
      title: '怎样读预测',
      text: '从眼前的岛况出发，让群岛在几种风雨变化下继续等待。低、中、高三档概括这些推演的末刻评分。三档相距越远，说明在这些推演里，天气选择对结果的影响越大。'
    },
    {
      title: '怎样做对照',
      text: '从同一小时的同一岛况分出两个方案，一边行动，一边等待，让两边经历相同天气。推进到同一小时，再一起比较评分、留岛人数和余款，看看这笔开销换来了什么。'
    }
  ];

  function display(value) {
    return String(Math.round(value * 10) / 10);
  }

  T.report = function (s) {
    const scenario = (T.scenarios || []).find(entry => entry.id === s.scenarioId);
    const name = scenario ? scenario.name + '（' + s.scenarioId + '）' : s.scenarioId;
    const residents = s.districts.reduce((sum, d) => sum + d.pop, 0);
    const initial = s.districts.reduce((sum, d) => sum + d.initialPop, 0);
    const lines = [
      '潮汐群岛 · 推演复盘',
      '种子 ' + s.seed + '　情景 ' + name,
      '已推演 ' + s.hour + ' 步（共 72 小时）',
      '综合评分 ' + display(s.score) + ' 分，剩余预算 ' + display(s.budget) + ' 点。',
      '初始 ' + initial + ' 人，现有 ' + residents + ' 人留岛，累计 ' + (initial - residents) + ' 人离岛。',
      '',
      '各区现况'
    ];
    for (const d of s.districts) {
      lines.push(d.name + '（' + d.pop + ' 人）　积水 ' + display(d.flood) +
        '，供电 ' + display(d.power) + '，供水 ' + display(d.water) +
        '，食物 ' + display(d.food) + '，道路 ' + display(d.road) + '，健康 ' + display(d.health));
    }
    lines.push('', '事件记录');
    if (!s.log.length) lines.push('截至本小时，暂无事件记录。');
    for (const entry of s.log) lines.push('第 ' + entry.h + ' 小时　' + entry.text);
    return lines.join('\n');
  };
})(T);
