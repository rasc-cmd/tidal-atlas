(function (T) {
  'use strict';

  T.welfare = function (s) {
    // 保存不足一人的离岛意向，使小地区持续承压时也能反映变化。
    const carry = s.flags.departureRemainders || (s.flags.departureRemainders = {});

    for (const d of s.districts) {
      const shelter = d.shelter / 100;
      const floodExposure = d.flood * (1 - 0.5 * shelter);
      const supplies = 0.34 * d.water + 0.26 * d.food + 0.12 * d.power;
      const target = supplies + 0.10 * d.road + 0.18 * (100 - floodExposure);
      d.health = T.clamp(d.health + 0.12 * (target - d.health));

      const strain = Math.min(1, Math.max(0,
        (74 - d.health) / 30,
        (d.flood - 48) / 65,
        (46 - Math.min(d.water, d.food)) / 35
      ));
      if (strain === 0 || d.pop === 0) {
        carry[d.id] = 0;
        continue;
      }

      const departures = (carry[d.id] || 0) + d.pop * 0.005 * strain * (1 - 0.7 * shelter);
      const leaving = Math.min(d.pop, Math.floor(departures));
      d.pop -= leaving;
      carry[d.id] = departures - leaving;
    }
  };
})(T);
