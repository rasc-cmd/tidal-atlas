(function () {
  "use strict";

  function layout(canvas, districts) {
    const w = canvas.width;
    const h = canvas.height;
    const unit = Math.min(w / 500, h / 310);
    const mx = 37 * unit;
    const my = 34 * unit;
    const points = districts.map(d => ({
      d,
      x: mx + d.x / 100 * (w - 2 * mx),
      y: my + d.y / 100 * (h - 2 * my)
    }));
    return { w, h, unit, points };
  }

  function shore(ctx, point, radius) {
    const { d, x, y } = point;
    ctx.beginPath();
    for (let i = 0; i < 72; i++) {
      const a = i * Math.PI / 36;
      const r = radius * (0.98 + 0.13 * Math.sin(3 * a + d.id) +
        0.1 * Math.cos(5 * a + d.x / 12) + 0.05 * Math.sin(7 * a + d.y));
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r * (0.63 + 0.16 * d.elev);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  T.drawMap = function (canvas, s, selected) {
    const { w, h, unit: u, points } = layout(canvas, s.districts);
    if (!u) return;
    const ctx = canvas.getContext("2d");
    const sea = ctx.createLinearGradient(0, h, w, 0);
    sea.addColorStop(0, "#0d3545");
    sea.addColorStop(0.56, "#12323c");
    sea.addColorStop(1, "#091e30");
    ctx.save();
    ctx.fillStyle = sea;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(159,212,202,.11)";
    ctx.lineWidth = 0.7 * u;
    ctx.beginPath();
    for (let i = 1; i < 12; i++) {
      ctx.moveTo(w * i / 12, 0);
      ctx.lineTo(w * i / 12, h);
    }
    for (let i = 1; i < 8; i++) {
      ctx.moveTo(0, h * i / 8);
      ctx.lineTo(w, h * i / 8);
    }
    ctx.stroke();

    // Short wind streaks shift with the storm, staying behind the terrain.
    ctx.strokeStyle = "rgba(181,219,221," + (0.12 + s.weather.rain / 430) + ")";
    ctx.beginPath();
    const streaks = Math.floor((s.weather.wind + s.weather.rain) / 4);
    for (let i = 0; i < streaks; i++) {
      const x = w * ((i * 0.618034 + s.hour * 0.017) % 1);
      const y = h * ((i * 0.414214 + s.hour * 0.012) % 1);
      ctx.moveTo(x, y);
      ctx.lineTo(x + (2 + s.weather.wind / 9) * u, y + 3 * u);
    }
    ctx.stroke();

    for (const point of points) {
      const radius = (14 + 4 * point.d.elev) * u;
      for (const scale of [1.7, 1.37]) {
        shore(ctx, point, radius * scale);
        ctx.fillStyle = "rgba(108,184,166,.07)";
        ctx.fill();
        ctx.strokeStyle = "rgba(143,213,187,.24)";
        ctx.stroke();
      }
      shore(ctx, point, radius);
      ctx.fillStyle = "#537d73";
      ctx.fill();
      ctx.strokeStyle = "#9db6a1";
      ctx.stroke();
      shore(ctx, point, radius * 0.68);
      ctx.fillStyle = "#658772";
      ctx.fill();
    }

    const byId = new Map(points.map(p => [p.d.id, p]));
    for (const [a, b] of s.edges) {
      const p = byId.get(a);
      const q = byId.get(b);
      const poor = Math.min(p.d.road, q.d.road) < 40;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.strokeStyle = poor ? "#e59d72" : "#b5d5c4";
      ctx.lineWidth = 1.25 * u;
      ctx.setLineDash(poor ? [2 * u, 4 * u] : [5 * u, 3 * u]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const fontSize = Math.max(11.5 * u, 11.5 * w / (canvas.clientWidth || w));
    ctx.font = "600 " + fontSize + "px system-ui, sans-serif";
    for (const { d, x, y } of points) {
      const active = d.id === selected;
      const ink = d.flood >= 65 ? "#ff946b" : d.flood >= 35 ? "#f1c77c" : "#bcead5";
      ctx.beginPath();
      ctx.arc(x, y, 4 * u, 0, 2 * Math.PI);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.strokeStyle = "#173c40";
      ctx.lineWidth = 1.5 * u;
      ctx.stroke();
      if (active) {
        ctx.beginPath();
        ctx.arc(x, y, 8 * u, 0, 2 * Math.PI);
        ctx.strokeStyle = "#fff4c3";
        ctx.stroke();
      }
      const label = d.name + " · " + Math.round(d.flood);
      const labelWidth = Math.min(w - 4 * u, ctx.measureText(label).width + 10 * u);
      const cx = Math.max(labelWidth / 2 + 2 * u, Math.min(w - labelWidth / 2 - 2 * u, x));
      ctx.fillStyle = "#112d36";
      ctx.fillRect(cx - labelWidth / 2, y + 11 * u, labelWidth, fontSize * 1.42);
      ctx.fillStyle = active ? "#fff4c3" : ink;
      ctx.fillText(label, cx, y + 11 * u + fontSize * .71, labelWidth - 5 * u);
    }
    ctx.restore();
  };

  T.hitMap = function (canvas, event, s) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return -1;
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (x < 0 || x > rect.width || y < 0 || y > rect.height) return -1;
    const { w, h, unit, points } = layout(canvas, s.districts);
    if (!unit) return -1;
    const sx = rect.width / w;
    const sy = rect.height / h;
    let id = -1;
    let closest = Infinity;
    for (const p of points) {
      const dx = x - p.x * sx;
      const dy = y - p.y * sy;
      const distance = dx * dx + dy * dy;
      if (distance < closest && Math.hypot(dx / sx, dy / sy) <= 30 * unit) {
        id = p.d.id;
        closest = distance;
      }
    }
    return id;
  };
}());
