/**
 * Payload Laboratory (Build 7): imaging-camera geometry. See docs/engineering-models.md §15.
 *
 * Pinhole camera over flat ground, nadir-pointing, long side of the sensor across track:
 *   GSD = s_w H / (f N_w)                   ground size of one pixel
 *   footprint across = s_w H / f,  along = s_h H / f
 *   photo spacing  = footprint_along (1 − overlap_front)
 *   line spacing   = footprint_across (1 − overlap_side)
 *   trigger interval = photo spacing / V_ground
 *   motion blur (px) = V_ground t_exposure / GSD
 *   field of view   = 2 atan(s / (2f))
 * The camera's mass and power are counted in the budgets once it is added to the avionics
 * parts (the Payload Laboratory offers this with one click).
 */

export const CAMERA_FIELDS = Object.freeze({
  sensorWidth: { label: 'Sensor width', symbol: 's_w', unit: 'm', displayUnits: ['mm', 'm'], min: 0.0005, max: 0.1 },
  sensorHeight: { label: 'Sensor height', symbol: 's_h', unit: 'm', displayUnits: ['mm', 'm'], min: 0.0005, max: 0.1 },
  imageWidth: { label: 'Image width', symbol: 'N_w', unit: '1', displayUnits: ['1'], min: 16, max: 30000, integer: true, help: 'Pixels across the long side.' },
  imageHeight: { label: 'Image height', symbol: 'N_h', unit: '1', displayUnits: ['1'], min: 16, max: 30000, integer: true },
  focalLength: { label: 'Focal length', symbol: 'f', unit: 'm', displayUnits: ['mm', 'm'], min: 0.0005, max: 1, help: 'The real focal length, not the 35 mm equivalent.' },
  minInterval: { label: 'Fastest photo interval', symbol: 't_min', unit: 's', displayUnits: ['s', 'ms'], min: 0.05, max: 60, help: 'How often the camera can take and store a photo.' },
  mass: { label: 'Mass', symbol: 'm', unit: 'kg', displayUnits: ['g', 'kg'], min: 0.001, max: 50 },
  power: { label: 'Power', symbol: 'P', unit: 'W', displayUnits: ['W'], min: 0, max: 500 },
  supplyVoltage: { label: 'Supply voltage', symbol: 'U', unit: 'V', displayUnits: ['V'], min: 1, max: 60 },
});

export const PAYLOAD_SETTINGS = Object.freeze({
  frontOverlap: { label: 'Front overlap', symbol: 'o_f', unit: '1', displayUnits: ['%', '1'], min: 0, max: 0.95, help: 'Along the flight line. 70–80 % for mapping and 3D models.' },
  sideOverlap: { label: 'Side overlap', symbol: 'o_s', unit: '1', displayUnits: ['%', '1'], min: 0, max: 0.95, help: 'Between neighbouring lines. 60–70 % for mapping.' },
  exposureTime: { label: 'Exposure time', symbol: 't_e', unit: 's', displayUnits: ['ms', 's'], min: 0.00001, max: 0.5, help: '1/1000 s = 1 ms. Shorter is sharper but needs more light.' },
  targetGsd: { label: 'Target ground resolution (blank = none)', symbol: 'GSD*', unit: 'm', displayUnits: ['cm', 'mm', 'm'], min: 0.0001, max: 5, optional: true, help: 'The ground size of one pixel you need, e.g. 2 cm for detailed mapping.' },
});

export const DEFAULT_PAYLOAD_SETTINGS = Object.freeze({ frontOverlap: 0.75, sideOverlap: 0.65, exposureTime: 0.001, targetGsd: null });

/** ILLUSTRATIVE camera classes: typical, rounded values. Use your camera's datasheet. */
export const CAMERA_CATALOGUE = Object.freeze([
  { catalogueId: 'cam-1in-20mp', name: 'Example 20 MP 1-inch mapping camera', use: 'General photogrammetry and orthophotos.', specs: { sensorWidth: 0.0132, sensorHeight: 0.0088, imageWidth: 5472, imageHeight: 3648, focalLength: 0.0088, minInterval: 2, mass: 0.2, power: 5, supplyVoltage: 12 } },
  { catalogueId: 'cam-apsc-24mp', name: 'Example 24 MP APS-C mapping camera', use: 'Higher resolution from higher altitude; fixed-wing surveys.', specs: { sensorWidth: 0.0235, sensorHeight: 0.0156, imageWidth: 6000, imageHeight: 4000, focalLength: 0.02, minInterval: 1, mass: 0.35, power: 8, supplyVoltage: 12 } },
  { catalogueId: 'cam-small-12mp', name: 'Example 12 MP small-sensor camera', use: 'Light inspection and teaching; small multirotors.', specs: { sensorWidth: 0.00617, sensorHeight: 0.00455, imageWidth: 4000, imageHeight: 3000, focalLength: 0.003, minInterval: 0.5, mass: 0.12, power: 4, supplyVoltage: 5 } },
  { catalogueId: 'cam-thermal-640', name: 'Example 640 × 512 thermal camera (12 µm)', use: 'Search and rescue, roof and solar-panel inspection, wildlife counts.', specs: { sensorWidth: 0.00768, sensorHeight: 0.006144, imageWidth: 640, imageHeight: 512, focalLength: 0.013, minInterval: 0.5, mass: 0.1, power: 2, supplyVoltage: 5 } },
  { catalogueId: 'cam-multispectral', name: 'Example 5-band multispectral camera', use: 'Crop health (NDVI) and vegetation surveys.', specs: { sensorWidth: 0.0048, sensorHeight: 0.0036, imageWidth: 1280, imageHeight: 960, focalLength: 0.0055, minInterval: 1, mass: 0.17, power: 4, supplyVoltage: 12 } },
]);
export const cameraEntry = (id) => CAMERA_CATALOGUE.find((c) => c.catalogueId === id) ?? null;

export function defaultPayload() {
  return { camera: null, componentId: null, settings: { ...DEFAULT_PAYLOAD_SETTINGS } };
}

/** Camera geometry at height H (m) and ground speed V (m/s). */
export function cameraGeometry(cam, { height, speed, frontOverlap, sideOverlap, exposureTime }) {
  const gsd = (cam.sensorWidth * height) / (cam.focalLength * cam.imageWidth);
  const gsdAlong = (cam.sensorHeight * height) / (cam.focalLength * cam.imageHeight);
  const across = (cam.sensorWidth * height) / cam.focalLength;
  const along = (cam.sensorHeight * height) / cam.focalLength;
  const photoSpacing = along * (1 - frontOverlap);
  const lineSpacing = across * (1 - sideOverlap);
  const interval = speed > 0 ? photoSpacing / speed : Infinity;
  const blur = speed > 0 ? (speed * exposureTime) / gsdAlong : 0;
  return {
    gsd,
    gsdAlong,
    footprintAcross: across,
    footprintAlong: along,
    photoSpacing,
    lineSpacing,
    interval,
    blurPixels: blur,
    fovAcross: 2 * Math.atan(cam.sensorWidth / (2 * cam.focalLength)),
    fovAlong: 2 * Math.atan(cam.sensorHeight / (2 * cam.focalLength)),
    coverageRate: lineSpacing * speed, // m²/s of new ground
    heightForGsd: (g) => (g * cam.focalLength * cam.imageWidth) / cam.sensorWidth,
    pixelPitch: cam.sensorWidth / cam.imageWidth,
  };
}

/** Speed at which the camera can just keep up with the front overlap. */
export const maxSpeedForInterval = (geo, cam) => geo.photoSpacing / cam.minInterval;

const q = (symbol, label, value, unit, displayUnit) => ({ symbol, label, value, unit, ...(displayUnit ? { displayUnit } : {}) });

/**
 * @param {{ payload, height, speed, components }} input
 *  height: flight height above ground (mission), speed: ground speed in the survey.
 */
export function analysePayload({ payload, height, speed, components }) {
  const checks = [];
  const derived = [];
  const notes = [];
  const cam = payload?.camera?.specs;
  if (!cam) return { status: 'no-camera', checks, derived, notes };
  const st = { ...DEFAULT_PAYLOAD_SETTINGS, ...(payload.settings ?? {}) };
  const g = cameraGeometry(cam, { height, speed, ...st });
  const linked = payload.componentId ? (components?.items ?? []).find((c) => c.id === payload.componentId) : null;
  const res = { status: 'ok', camera: payload.camera, settings: st, height, speed, geometry: g, linked: Boolean(linked), checks, derived, notes };
  derived.push(
    { id: 'pl-gsd', label: 'Ground sample distance', symbol: 'GSD', value: g.gsd, unit: 'm', displayUnit: 'cm', equation: 'GSD = s_w H / (f N_w)', inputs: [q('s_w', 'Sensor width', cam.sensorWidth, 'm', 'mm'), q('H', 'Height above ground', height, 'm'), q('f', 'Focal length', cam.focalLength, 'm', 'mm'), q('N_w', 'Image width', cam.imageWidth, '1')], provenance: 'analytical', assumptions: ['Nadir camera over flat ground; pinhole model (lens distortion ignored).'] },
    { id: 'pl-foot-across', label: 'Photo footprint across track', symbol: 'W', value: g.footprintAcross, unit: 'm', displayUnit: 'm', equation: 'W = s_w H / f', inputs: [], provenance: 'analytical' },
    { id: 'pl-foot-along', label: 'Photo footprint along track', symbol: 'L', value: g.footprintAlong, unit: 'm', displayUnit: 'm', equation: 'L = s_h H / f', inputs: [], provenance: 'analytical' },
    { id: 'pl-photo-spacing', label: 'Distance between photos', symbol: 'd_p', value: g.photoSpacing, unit: 'm', displayUnit: 'm', equation: 'd_p = L (1 − o_f)', inputs: [q('o_f', 'Front overlap', st.frontOverlap, '1', '%')], provenance: 'analytical' },
    { id: 'pl-line-spacing', label: 'Distance between flight lines', symbol: 'd_l', value: g.lineSpacing, unit: 'm', displayUnit: 'm', equation: 'd_l = W (1 − o_s)', inputs: [q('o_s', 'Side overlap', st.sideOverlap, '1', '%')], provenance: 'analytical' },
    { id: 'pl-interval', label: 'Time between photos', symbol: 't_p', value: g.interval, unit: 's', displayUnit: 's', equation: 't_p = d_p / V', inputs: [q('V', 'Ground speed', speed, 'm/s')], provenance: 'analytical' },
    { id: 'pl-blur', label: 'Motion blur', symbol: 'b', value: g.blurPixels, unit: '1', equation: 'b = V t_e / GSD (pixels)', inputs: [q('t_e', 'Exposure time', st.exposureTime, 's', 'ms')], provenance: 'analytical' },
    { id: 'pl-fov', label: 'Field of view across track', symbol: 'FOV', value: g.fovAcross, unit: 'rad', displayUnit: 'deg', equation: 'FOV = 2 atan(s_w / (2f))', inputs: [], provenance: 'analytical' },
    { id: 'pl-rate', label: 'Area covered per hour of survey', symbol: 'Ȧ', value: g.coverageRate * 3600, unit: 'm²', equation: 'Ȧ = d_l V × 3600 s', inputs: [], provenance: 'analytical', note: 'Survey lines only; turns and transit are counted in the Mission Planner.' },
  );
  if (g.interval < cam.minInterval) {
    const vMax = maxSpeedForInterval(g, cam);
    checks.push({ id: 'PL-INT-001', severity: 'error', title: 'The camera cannot take photos fast enough', message: `At ${speed.toFixed(1)} m/s a photo is needed every ${g.interval.toFixed(2)} s, but the camera needs ${cam.minInterval} s. Fly slower (≤ ${vMax.toFixed(1)} m/s), higher, or with less front overlap.`, equation: 't_p ≥ t_min', inputs: [q('t_p', 'Needed interval', g.interval, 's'), q('t_min', 'Camera limit', cam.minInterval, 's')], assumptions: [], provenance: 'analytical' });
  }
  if (g.blurPixels > 1) checks.push({ id: 'PL-BLUR-001', severity: 'warning', title: 'Photos will be blurred', message: `The aircraft moves ${g.blurPixels.toFixed(1)} pixels during each exposure. Keep it below 0.5 px: shorter exposure, slower speed or higher altitude.`, equation: 'b = V t_e / GSD ≤ 0.5 px', inputs: [], assumptions: [], provenance: 'analytical' });
  else if (g.blurPixels > 0.5) checks.push({ id: 'PL-BLUR-002', severity: 'info', title: 'Some motion blur', message: `${g.blurPixels.toFixed(2)} px of blur per photo; acceptable for most maps, but halve the exposure time for sharp detail.`, equation: 'b ≤ 0.5 px', inputs: [], assumptions: [], provenance: 'analytical' });
  if (typeof st.targetGsd === 'number' && g.gsd > st.targetGsd * 1.001) {
    const h = g.heightForGsd(st.targetGsd);
    checks.push({ id: 'PL-GSD-001', severity: 'warning', title: 'Ground resolution is coarser than your target', message: `GSD is ${(g.gsd * 100).toFixed(2)} cm; your target is ${(st.targetGsd * 100).toFixed(2)} cm. Fly at ${h.toFixed(0)} m or lower, or use a longer lens.`, equation: 'H = GSD* f N_w / s_w', inputs: [q('H', 'Height for the target', h, 'm')], assumptions: [], provenance: 'analytical' });
  }
  if (st.frontOverlap < 0.6 || st.sideOverlap < 0.5) checks.push({ id: 'PL-OVL-001', severity: 'info', title: 'Low overlap for mapping', message: 'Photogrammetry software usually needs about 70–80 % front and 60–70 % side overlap to match photos reliably.', equation: 'o_f ≥ 70 %, o_s ≥ 60 %', inputs: [], assumptions: [], provenance: 'analytical' });
  if (!linked) notes.push('This camera is not in the avionics parts yet, so its mass and power are not in the budgets. Use “Add to the parts list”.');
  return res;
}

export function validatePayload(data) {
  const errors = [];
  if (!data || typeof data !== 'object') return ['modules.payload must be an object'];
  if (data.camera !== null) {
    if (!data.camera || typeof data.camera !== 'object' || !data.camera.specs) errors.push('modules.payload.camera must be null or a camera record');
    else for (const [k, f] of Object.entries(CAMERA_FIELDS)) {
      const v = data.camera.specs[k];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max || (f.integer && !Number.isInteger(v))) errors.push(`modules.payload.camera: ${f.label} must be between ${f.min} and ${f.max}`);
    }
  }
  if (!(data.componentId === null || typeof data.componentId === 'string')) errors.push('modules.payload.componentId must be a string or null');
  for (const [k, f] of Object.entries(PAYLOAD_SETTINGS)) {
    const v = data.settings?.[k];
    if (v === null && f.optional) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) errors.push(`modules.payload.settings: ${f.label} must be between ${f.min} and ${f.max}`);
  }
  return errors;
}

export function sanitizePayload(input) {
  const out = defaultPayload();
  if (!input || typeof input !== 'object') return out;
  if (input.camera && typeof input.camera === 'object' && input.camera.specs) {
    const specs = {};
    let ok = true;
    for (const [k, f] of Object.entries(CAMERA_FIELDS)) {
      const v = input.camera.specs[k];
      if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max && (!f.integer || Number.isInteger(v))) specs[k] = v;
      else ok = false;
    }
    if (ok) out.camera = { name: String(input.camera.name ?? 'Camera').slice(0, 120), catalogueId: typeof input.camera.catalogueId === 'string' ? input.camera.catalogueId : null, provenance: String(input.camera.provenance ?? 'user-input').slice(0, 40), source: String(input.camera.source ?? '').slice(0, 300), specs };
  }
  if (typeof input.componentId === 'string') out.componentId = input.componentId.slice(0, 80);
  for (const [k, f] of Object.entries(PAYLOAD_SETTINGS)) {
    const v = input.settings?.[k];
    if (v === null && f.optional) out.settings[k] = null;
    else if (typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max) out.settings[k] = v;
  }
  return out;
}
