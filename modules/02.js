(function (T) {
  "use strict";

  const profiles = {
    spring: { peak: 22, width: 7, rain: 30, wind: 20, surge: 11, tideRange: 23 },
    gale:   { peak: 31, width: 9, rain: 54, wind: 68, surge: 23, tideRange: 16 },
    surge:  { peak: 42, width: 12, rain: 48, wind: 43, surge: 52, tideRange: 20 }
  };

  T.weatherAt = function (seed, hour, scenarioId) {
    const profile = profiles[scenarioId] || profiles.spring;
    const turn = 2 * Math.PI;
    const phase = turn * T.noise(seed, 0, 0, 202);
    const peak = profile.peak + 12 * (T.noise(seed, 0, 1, 202) - 0.5);
    const strength = 0.89 + 0.20 * T.noise(seed, 0, 2, 202);
    const front = (hour - peak) / profile.width;
    const pulse = Math.exp(-0.5 * front * front) * strength;
    const background = Math.sin(hour * turn / 27 + phase);
    const swell = Math.sin(hour * turn / 12.4 + phase);

    // 雨带先行，随后风势到顶，潮位受风暴与周期起落共同影响。
    const rainFront = (hour - peak + 3) / profile.width;
    const rain = 17 + 7 * background + profile.rain * strength * Math.exp(-0.5 * rainFront * rainFront);
    const wind = 20 + 4 * Math.cos(hour * turn / 19 + phase) + profile.wind * pulse;
    const tide = 30 + profile.tideRange * swell + profile.surge * pulse;
    return { rain: T.clamp(rain), wind: T.clamp(wind), tide: T.clamp(tide) };
  };
})(T);
