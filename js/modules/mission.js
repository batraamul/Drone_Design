/**
 * Mission Planner (Build 7): survey area, lawn-mower pattern, wind (with an Open-Meteo
 * forecast), mission energy against the battery, and export to QGroundControl (.plan)
 * and Google Earth (.kml). Planning aid only.
 * Data: modules.mission. Model: js/engineering/mission.js.
 */
import { h, s as svg, debounce } from '../utils/dom.js';
import { icon } from '../ui/icons.js';
import { badge, button, card, checkCard, derivedList, emptyState, field, formatQuantity, nextId, pageHeader, provenanceBadge, quantityInput, selectControl } from '../ui/components.js';
import { MISSION_FIELDS, missionKml, parseArea, qgcPlan, windVector } from '../engineering/mission.js';
import { downloadText } from '../utils/file.js';
import { lineChart } from '../visualisation/plots.js';
import { flowBar } from '../ui/design-flow.js';

const PATH = ['modules', 'mission'];
const DEG = Math.PI / 180;

function numberRow(ctx, key, value, provenance = 'user-input') {
  const f = MISSION_FIELDS[key];
  const id = nextId('ms');
  const control = quantityInput({
    id,
    label: f.label,
    siUnit: f.unit,
    units: f.displayUnits,
    unit: ctx.prefs.displayUnit(`ms.${key}`, f.displayUnits[0]),
    valueSI: value,
    validate: (si) => (si === null ? (f.optional ? null : 'A value is required') : si < f.min || si > f.max ? `Must be between ${f.min} and ${f.max} ${f.unit === '1' ? '' : f.unit}` : null),
    onCommit: (si) => ctx.store.set([...PATH, 'settings', key], si, { label: `Set ${f.label.toLowerCase()}` }),
    onUnitChange: (u) => ctx.prefs.setDisplayUnit(`ms.${key}`, u),
  });
  return { key, control, element: h('div', { class: 'requirement', dataset: { field: key } }, field({ id, label: `${f.label} (${f.symbol})`, control: control.element, hint: f.help }), h('span', { class: 'requirement__badge' }, provenanceBadge(provenance))) };
}

function latLonInputs(ctx) {
  const c = ctx.store.doc.modules.mission.area.centre;
  const mk = (k, label) => {
    const id = nextId('ll');
    const input = h('input', { id, class: 'input mono', type: 'text', inputmode: 'decimal', value: c[k].toFixed(6) });
    input.addEventListener('change', () => {
      const v = Number(input.value.replace(',', '.'));
      const lim = k === 'lat' ? 85 : 180;
      if (!Number.isFinite(v) || Math.abs(v) > lim) {
        input.classList.add('is-invalid');
        return;
      }
      ctx.store.set([...PATH, 'area', 'centre', k], v, { label: `Set area centre ${label.toLowerCase()}` });
    });
    return h('div', { class: 'requirement', dataset: { field: `centre.${k}` } }, field({ id, label, control: input, hint: k === 'lat' ? 'Decimal degrees, north positive.' : 'Decimal degrees, east positive.' }));
  };
  return [mk('lat', 'Centre latitude'), mk('lon', 'Centre longitude')];
}

function areaCard(ctx, rows) {
  const { store } = ctx;
  const area = store.doc.modules.mission.area;
  const modeId = nextId('am');
  const mode = selectControl({ id: modeId, options: [{ value: 'rectangle', label: 'Rectangle (centre and size)' }, { value: 'polygon', label: 'Polygon (paste points or KML)' }], value: area.mode, onChange: (v) => {
    if (v === 'polygon' && area.points.length < 3) {
      const plan = ctx.engineering.mission();
      const pts = plan ? plan.polygon.local.map((p) => plan.polygon.frame.toLL(p)) : [];
      store.transact('Use a polygon area', (set) => {
        set([...PATH, 'area', 'points'], pts.map((p) => ({ lat: Number(p.lat.toFixed(7)), lon: Number(p.lon.toFixed(7)) })));
        set([...PATH, 'area', 'mode'], 'polygon');
      });
    } else store.set([...PATH, 'area', 'mode'], v, { label: 'Change area type', coalesce: false });
  } });
  let body;
  if (area.mode === 'polygon') {
    const id = nextId('ap');
    const text = h('textarea', { id, class: 'textarea mono', rows: 6, spellcheck: false, placeholder: '28.5801, 77.2055\n28.5832, 77.2101\n…  (or paste a KML <coordinates> block)' }, area.points.map((p) => `${p.lat.toFixed(7)}, ${p.lon.toFixed(7)}`).join('\n'));
    const apply = button({ label: 'Use these points', size: 'sm', variant: 'primary', onClick: () => {
      const pts = parseArea(text.value);
      if (!pts) return ctx.notify({ level: 'warning', title: 'Could not read the area', message: 'Give 3–200 points as “latitude, longitude” per line, or paste KML coordinates (longitude,latitude).' });
      store.set([...PATH, 'area', 'points'], pts, { label: 'Set survey polygon', coalesce: false });
    } });
    body = [field({ id, label: 'Corner points', control: text, wide: true, hint: 'One “latitude, longitude” per line, in order around the area. A KML polygon exported from Google Earth also works.' }), h('div', { class: 'toolbar' }, apply)];
  } else {
    body = [h('div', { class: 'requirement-list' }, ...latLonInputs(ctx), ...rows.filter((r) => ['width', 'length', 'rotation'].includes(r.key)).map((r) => r.element))];
  }
  return card({ title: 'Survey area', icon: 'layers', class: 'span-2', body: h('div', { class: 'stack' }, field({ id: modeId, label: 'Area type', control: mode }), ...body) });
}

async function fetchWind(ctx, button_) {
  const plan = ctx.engineering.mission();
  const c = plan ? plan.polygon.origin : ctx.store.doc.modules.mission.area.centre;
  const H = ctx.store.doc.modules.mission.settings.altitude;
  const level = H < 45 ? 10 : H < 100 ? 80 : 120;
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat.toFixed(4)}&longitude=${c.lon.toFixed(4)}&hourly=wind_speed_${level}m,wind_direction_${level}m&wind_speed_unit=ms&forecast_days=2&timezone=GMT`;
  button_.disabled = true;
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const times = data.hourly?.time ?? [];
    const now = Date.now();
    let idx = times.findIndex((t) => Date.parse(`${t}Z`) >= now - 30 * 60 * 1000);
    if (idx < 0) idx = 0;
    const speed = data.hourly[`wind_speed_${level}m`]?.[idx];
    const dir = data.hourly[`wind_direction_${level}m`]?.[idx];
    if (!Number.isFinite(speed) || !Number.isFinite(dir)) throw new Error('No wind data for this place');
    ctx.store.transact('Use forecast wind', (set) => {
      set([...PATH, 'settings', 'windSpeed'], Math.min(40, Math.round(speed * 10) / 10));
      set([...PATH, 'settings', 'windFrom'], (((dir % 360) + 360) % 360) * DEG);
    });
    ctx.notify({ level: 'success', title: 'Forecast wind applied', message: `${speed.toFixed(1)} m/s from ${Math.round(dir)}° at ${level} m, ${times[idx]} UTC (Open-Meteo forecast model data; check a local forecast before flying).` });
  } catch (error) {
    ctx.notify({ level: 'warning', title: 'Could not get the forecast', message: `${error.message}. You can enter the wind by hand.` });
  } finally {
    button_.disabled = false;
  }
}

/** Plan view in local metres: area, lines, transit, home, wind and north arrows. */
function planView(plan) {
  const W = 640;
  const H = 440;
  const pts = [...plan.polygon.local, plan.home];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 10) * 1.15;
  const k = Math.min(W, H) / span;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  const cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const X = (p) => (W / 2 + (p.x - cx) * k).toFixed(1);
  const Y = (p) => (H / 2 - (p.y - cy) * k).toFixed(1);
  const ring = plan.polygon.local.map((p) => `${X(p)},${Y(p)}`).join(' ');
  const legs = plan.legs ?? [];
  const wind = windVector(1, plan.wind ? Math.atan2(-plan.wind.x, -plan.wind.y) : 0);
  const windSpeed = plan.wind ? Math.hypot(plan.wind.x, plan.wind.y) : 0;
  const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].find((v) => v * k > 60) ?? 10000;
  return svg(
    'svg',
    { class: 'plan', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Survey plan: ${plan.lines.length} lines over ${(plan.area / 1e4).toFixed(1)} hectares` },
    svg('polygon', { points: ring, class: 'plan__area' }),
    ...legs.map((l) => svg('line', { x1: X(l.a), y1: Y(l.a), x2: X(l.b), y2: Y(l.b), class: `plan__leg plan__leg--${l.kind}` })),
    svg('circle', { cx: X(plan.home), cy: Y(plan.home), r: 7, class: 'plan__home' }),
    svg('text', { x: Number(X(plan.home)) + 10, y: Number(Y(plan.home)) + 4, class: 'plan__label' }, 'H'),
    svg('g', { class: 'plan__north' }, svg('path', { d: `M${W - 28} 40 L${W - 22} 24 L${W - 16} 40 Z` }), svg('text', { x: W - 22, y: 54, 'text-anchor': 'middle', class: 'plan__label' }, 'N')),
    windSpeed > 0.05
      ? svg('g', { class: 'plan__wind' }, svg('path', { d: `M${40 - wind.x * 18} ${40 + wind.y * 18} L${40 + wind.x * 18} ${40 - wind.y * 18}`, 'marker-end': '' }), svg('circle', { cx: 40 + wind.x * 18, cy: 40 - wind.y * 18, r: 4 }), svg('text', { x: 40, y: 76, 'text-anchor': 'middle', class: 'plan__label' }, `wind ${windSpeed.toFixed(1)} m/s`))
      : null,
    svg('g', { class: 'plan__scale' }, svg('path', { d: `M16 ${H - 16}h${(nice * k).toFixed(1)}` }), svg('text', { x: 16, y: H - 22, class: 'plan__label' }, nice >= 1000 ? `${nice / 1000} km` : `${nice} m`)),
  );
}

function results(ctx, plan) {
  const st = (label, value, unit, display, tone) => h('div', { class: ['stat', tone ? `stat--${tone}` : null] }, h('span', { class: 'stat__label' }, label), h('span', { class: 'stat__value mono' }, Number.isFinite(value) ? formatQuantity(value, unit, display, { digits: 3 }) : '—'));
  const stats = h(
    'div',
    { class: 'stat-grid' },
    st('Area', plan.area, 'm²', plan.area > 1e6 ? 'km²' : 'ha', 'accent'),
    st('Flight lines', plan.lines.length, '1', '1'),
    st('Distance', (plan.phases?.survey.distance ?? 0) + (plan.phases?.turn.distance ?? 0) + (plan.phases?.transit.distance ?? 0), 'm', 'km'),
    st('Mission time', plan.time, 's', 'min'),
    st('Energy needed', plan.energy, 'J', 'Wh'),
    st('Battery after reserve', plan.available, 'J', 'Wh', plan.available !== null && plan.energy > plan.available ? 'warn' : null),
    plan.flights !== null ? st('Flights needed', plan.flights, '1', '1', plan.flights > 1 ? 'warn' : null) : null,
    plan.photos !== null ? st('Photos', plan.photos, '1', '1') : null,
  );
  const blocks = [];
  blocks.push(
    card({
      title: 'Plan',
      icon: 'route',
      class: 'span-2',
      description: `Lines ${plan.spacing.toFixed(1)} m apart along ${Math.round(((plan.heading / DEG) % 360 + 360) % 360)}°, ${plan.fixedWing ? `${plan.vtol ? 'VTOL take-off, ' : ''}on the wing at ${plan.speed.toFixed(1)} m/s airspeed` : `at ${plan.speed.toFixed(1)} m/s ground speed`}. H = take-off and landing.`,
      actions: [
        button({ label: 'QGroundControl plan', icon: 'download', size: 'sm', onClick: () => {
          const p = qgcPlan(plan, { autopilot: ctx.store.doc.modules.mission.autopilot, triggerDistance: ctx.engineering.payload()?.status === 'ok' ? ctx.engineering.payload().geometry.photoSpacing : null, altitude: ctx.store.doc.modules.mission.settings.altitude });
          downloadText(`${ctx.store.doc.name.replace(/[^\w-]+/g, '_')}.plan`, JSON.stringify(p, null, 2));
          ctx.notify({ level: 'success', title: 'Mission file saved', message: 'Open it in QGroundControl (Plan → Open). Check every waypoint, the height and the geofence before uploading.' });
        } }),
        button({ label: 'Google Earth KML', icon: 'download', size: 'sm', onClick: () => downloadText(`${ctx.store.doc.name.replace(/[^\w-]+/g, '_')}_mission.kml`, missionKml(plan, { name: ctx.store.doc.name, altitude: ctx.store.doc.modules.mission.settings.altitude }), 'application/vnd.google-earth.kml+xml') }),
      ],
      body: h('div', { class: 'stack' }, stats, h('figure', { class: 'plan-figure' }, planView(plan), h('figcaption', { class: 'muted' }, 'Survey lines (solid), turns (thin), transit to and from the area (dashed). North is up.'))),
    }),
  );
  if (plan.model && plan.best) {
    const pts = [];
    const pPerM = [];
    for (let V = Math.max(1, plan.model.minSpeed); V <= Math.max(25, plan.speed * 1.6); V += 0.5) {
      const P = plan.model.power(V);
      pts.push([V, P]);
      pPerM.push([V, (P / V)]);
    }
    blocks.push(
      card({
        title: 'Power and speed',
        icon: 'lightning',
        class: 'span-2',
        description: `Best range at about ${plan.best.range.speed.toFixed(1)} m/s; best endurance at about ${plan.best.endurance.speed.toFixed(1)} m/s (airspeed).`,
        body: h('div', { class: 'chart-row' }, lineChart({ points: pts, marker: [plan.speed, plan.model.power(plan.speed)], title: 'Electrical power against airspeed', description: 'Lowest point = longest flight time.', xLabel: 'Airspeed (m/s)', yLabel: 'Power (W)' }), lineChart({ points: pPerM, marker: [plan.speed, plan.model.power(plan.speed) / plan.speed], title: 'Energy per metre against airspeed', description: 'Lowest point = longest range in still air.', xLabel: 'Airspeed (m/s)', yLabel: 'J/m', tone: 'secondary' })),
      }),
    );
  }
  blocks.push(
    card({
      title: 'Checks and calculations',
      icon: 'checkCircle',
      class: 'span-2',
      body: h(
        'div',
        { class: 'stack' },
        plan.checks.length ? h('div', { class: 'check-list' }, plan.checks.map((c) => checkCard(c, ctx.prefs))) : h('p', { class: 'inspector__ok' }, icon('checkCircle', { size: 16 }), 'The mission fits the aircraft and the battery.'),
        plan.notes.length ? h('ul', { class: 'scope-list' }, plan.notes.map((n) => h('li', null, n))) : null,
        derivedList(plan.derived, ctx.prefs),
      ),
    }),
  );
  return blocks;
}

export async function mount(container, ctx) {
  const { store } = ctx;
  let editors = [];
  let out = null;
  let key = null;
  const structure = () => {
    const d = store.doc;
    if (!d) return 'none';
    const m = d.modules.mission;
    return [m.area.mode, m.area.points.length, m.area.mode === 'polygon' ? m.area.points.map((p) => p.lat + p.lon).join() : '', Boolean(d.modules.payload?.camera)].join('|');
  };
  const header = () => pageHeader({ title: 'Mission Planner', icon: 'route', subtitle: 'Plan a survey: the pattern, the time and energy it takes, and a file for your ground station.', badges: [badge('Build 7', 'neutral'), badge('Planning aid', 'info')] });
  const render = () => {
    if (!out) return;
    const plan = ctx.engineering.mission();
    if (!plan || plan.status === 'no-lines') {
      out.replaceChildren(h('div', { class: 'notice notice--info span-2', role: 'status' }, icon('info', { size: 18 }), h('p', null, plan ? 'The area is too small for even one line at this spacing.' : 'Complete Propulsion & Energy first (battery, motor), so the mission energy can be estimated.')));
      return;
    }
    out.replaceChildren(...results(ctx, plan));
  };
  const build = () => {
    key = structure();
    editors = [];
    out = null;
    if (!store.doc) {
      container.replaceChildren(header(), flowBar(ctx, 'mission'), emptyState({ icon: 'route', title: 'Open a project first', message: 'Missions are planned for a project’s aircraft, battery and camera.', actions: [button({ label: 'Start from an example', icon: 'copy', variant: 'primary', onClick: () => ctx.actions.newFromExample() })] }));
      return;
    }
    const s = store.doc.modules.mission.settings;
    const hasCamera = Boolean(store.doc.modules.payload?.camera);
    const rows = Object.keys(MISSION_FIELDS).filter((k) => k !== 'lineSpacing' || !hasCamera).map((k) => numberRow(ctx, k, s[k]));
    editors = [{ sync: (force) => rows.forEach((r) => r.control.update(store.doc.modules.mission.settings[r.key], { force })) }];
    const pick = (keys) => rows.filter((r) => keys.includes(r.key)).map((r) => r.element);
    const apId = nextId('ap');
    const autopilot = selectControl({ id: apId, options: [{ value: 'ardupilot', label: 'ArduPilot' }, { value: 'px4', label: 'PX4' }], value: store.doc.modules.mission.autopilot, onChange: (v) => store.set([...PATH, 'autopilot'], v, { label: 'Set autopilot' }) });
    const forecast = button({ label: 'Get the forecast wind', icon: 'wind', size: 'sm' });
    forecast.addEventListener('click', () => fetchWind(ctx, forecast));
    out = h('div', { class: 'page-grid span-2 results-grid' });
    container.replaceChildren(
      header(),
      flowBar(ctx, 'mission'),
      h('div', { class: 'notice notice--info', role: 'note' }, icon('info', { size: 18 }), h('p', null, 'A planning aid for civilian surveys. Before any flight: check the airspace and permissions for the site (in India, the DGCA Digital Sky map and Drone Rules), the weather, and every waypoint in your ground station.')),
      h(
        'div',
        { class: 'page-grid' },
        areaCard(ctx, rows),
        card({ title: 'Flight', icon: 'route', class: 'span-2', description: hasCamera ? 'Line spacing comes from the camera and overlaps in the Payload Laboratory.' : 'No camera chosen: set the line spacing here, or choose a camera in the Payload Laboratory.', body: h('div', { class: 'requirement-list' }, ...pick(['altitude', 'speed', 'heading', 'lineSpacing', 'reserve', 'homeOffset']), field({ id: apId, label: 'Autopilot (for the export)', control: autopilot })) }),
        card({ title: 'Wind', icon: 'wind', class: 'span-2', description: 'Fixed wings hold airspeed, so the wind changes their ground speed; multirotors hold ground speed and tilt into the wind.', actions: [forecast], body: h('div', { class: 'requirement-list' }, ...pick(['windSpeed', 'windFrom'])) }),
        out,
      ),
    );
    render();
  };
  const refresh = debounce(render, 100);
  build();
  const offs = [
    store.on('change', ({ undo, redo }) => {
      if (structure() !== key) return build();
      if (undo || redo) editors.forEach((e) => e.sync(true));
      refresh();
    }),
    store.on('load', () => build()),
  ];
  return () => offs.forEach((off) => off());
}
