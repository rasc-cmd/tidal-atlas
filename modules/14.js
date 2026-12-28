(function (T) {
  "use strict";

  function frame(canvas, dark, hours, tickHours, tickLabel) {
    const ctx = canvas.getContext("2d");
    const width = Math.max(140, canvas.clientWidth || canvas.width);
    const height = Math.max(76, canvas.clientHeight || canvas.height);
    const left = 31;
    const right = width - 12;
    const top = 28;
    const bottom = height - 21;
    const x = h => left + (right - left) * h / hours;
    const y = value => bottom - (bottom - top) * Math.max(0, Math.min(100, value)) / 100;
    ctx.save();
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.fillStyle = dark ? "#102d38" : "#f8f5eb";
    ctx.fillRect(0, 0, width, height);
    ctx.font = "11px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.fillStyle = dark ? "#bed0d3" : "#50645a";
    ctx.strokeStyle = dark ? "#35515a" : "#d0d7c9";
    ctx.setLineDash([]);
    ctx.lineWidth = 1;
    for (const value of (height >= 135 ? [0, 25, 50, 75, 100] : [0, 50, 100])) {
      const at = y(value);
      ctx.fillText(String(value), left - 6, at);
      ctx.beginPath();
      ctx.moveTo(left, at);
      ctx.lineTo(right, at);
      ctx.stroke();
    }
    for (const h of tickHours) {
      ctx.textAlign = h === 0 ? "left" : h === hours ? "right" : "center";
      ctx.fillText(tickLabel(h), x(h), bottom + 12);
    }
    return {ctx, x, y};
  }

  function legend(ctx, x, label, color, dash) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.5;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x + 14, 12);
    ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillText(label, x + 18, 12);
  }

  function plot(chart, points, field, color, dash, radius = 0) {
    if (!points || !points.length) return;
    const {ctx, x, y} = chart;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.3;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x(points[0].h), y(points[0][field]));
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(x(points[i].h), y(points[i][field]));
    }
    ctx.stroke();
    if (radius) {
      const last = points[points.length - 1];
      ctx.beginPath();
      ctx.setLineDash([]);
      ctx.arc(x(last.h), y(last[field]), radius, 0, 2 * Math.PI);
      if (dash.length) ctx.stroke();
      else {
        ctx.fillStyle = color;
        ctx.fill();
      }
    }
  }

  T.drawTrend = function (canvas, history, compareHistory = null) {
    const ticks = (canvas.clientWidth || canvas.width) < 270 ? [0, 36, 72] : [0, 18, 36, 54, 72];
    const chart = frame(canvas, false, 72, ticks, h => h + "h");
    const green = "#14634e";
    const orange = "#a34713";
    legend(chart.ctx, 9, "原方案", green, []);
    if (compareHistory && compareHistory.length) legend(chart.ctx, 75, "对照", orange, [5, 4]);
    plot(chart, history, "score", green, [], 2.7);
    plot(chart, compareHistory, "score", orange, [5, 4], 4.6);
    chart.ctx.restore();
  };

  T.drawWeather = function (canvas, s) {
    const chart = frame(canvas, true, 12, [0, 6, 12], h => h ? "+" + h + "h" : "当前");
    const points = [{h: 0, wind: s.weather.wind, tide: s.weather.tide}];
    for (let h = 1; h <= 12; h++) {
      const weather = T.weatherAt(s.seed, s.hour + h, s.scenarioId);
      points.push({h, wind: weather.wind, tide: weather.tide});
    }
    legend(chart.ctx, 9, "风力", "#ffa35f", []);
    legend(chart.ctx, 66, "潮位", "#64e0d1", [4, 3]);
    plot(chart, points, "wind", "#ffa35f", []);
    plot(chart, points, "tide", "#64e0d1", [4, 3]);
    chart.ctx.restore();
  };
})(T);
