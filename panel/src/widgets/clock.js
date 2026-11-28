// Clock: time (12/24 h, optional seconds) and date. Needs no computer data.

export default {
  type: "clock",
  meta: {
    name: "Clock",
    category: "time",
    size: { w: 4, h: 2 },
    min: { w: 2, h: 1 },
    options: [
      { key: "hour12", type: "bool", label: "12-hour clock", default: false },
      { key: "seconds", type: "bool", label: "Show seconds", default: false },
      { key: "date", type: "bool", label: "Show the date", default: true },
      { key: "status", type: "choice", label: "Status line", default: "none", choices: [{ value: "none", label: "None" }, { value: "system", label: "CPU and memory" }] },
      { key: "align", type: "choice", label: "Alignment", default: "center", choices: [{ value: "center", label: "Centred" }, { value: "left", label: "Left" }] },
      { key: "card", type: "bool", label: "Show on a card", default: true },
    ],
  },
  needs: (o) => (o.status === "system" ? ["system"] : []),
  mount(el, ctx) {
    el.classList.add("w-clock");
    el.dataset.align = ctx.options.align === "left" ? "left" : "center";
    el.closest(".w")?.classList.toggle("bare", ctx.options.card === false);
    el.innerHTML = `<div class="clock-time"></div><div class="clock-date"></div><div class="clock-status muted" hidden></div>`;
    if (ctx.options.status === "system") {
      const line = el.querySelector(".clock-status");
      line.hidden = false;
      ctx.subscribe("system", (s) => {
        const mem = s?.mem?.total ? Math.round((100 * s.mem.used) / s.mem.total) : null;
        line.textContent = `CPU ${Number.isFinite(s?.cpu) ? Math.round(s.cpu) : "—"}% · Memory ${mem ?? "—"}%`;
      });
    }
    const timeEl = el.querySelector(".clock-time");
    const dateEl = el.querySelector(".clock-date");
    const render = () => {
      const now = ctx.now();
      const o = ctx.options;
      timeEl.textContent = now.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: o.seconds ? "2-digit" : undefined,
        hour12: !!o.hour12,
      });
      dateEl.textContent = o.date ? now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }) : "";
      dateEl.hidden = !o.date;
    };
    render();
    ctx.every(1000, render);
  },
};
