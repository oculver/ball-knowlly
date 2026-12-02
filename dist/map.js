import { EXACT_MAP_RADIUS_KM, MAP_FREE_RADIUS_KM, EXACT_MAP_BONUS, calculateMapBonus, calculatePenalty } from './core.js';

let geographyPromise;
const NS = 'http://www.w3.org/2000/svg';
const EARTH_RADIUS_KM = 6371.0088;

export function computeMapPenalty(distance) {
  if (!Number.isFinite(distance) || distance < 0) throw new TypeError('A finite, nonnegative distance is required.');
  return calculatePenalty(distance);
}

export function greatCircleDistance(a, b) {
  const rad = Math.PI / 180;
  const latDifference = (b.lat - a.lat) * rad;
  const lngDifference = (b.lng - a.lng) * rad;
  const haversine = Math.sin(latDifference / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(lngDifference / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, haversine))));
}

export function findNearestTarget(pin, targets) {
  if (!targets.length) throw new TypeError('At least one target is required.');
  let targetIndex = 0;
  let distance = Infinity;
  targets.forEach((target, index) => {
    const candidate = greatCircleDistance(pin, target);
    if (candidate < distance) { distance = candidate; targetIndex = index; }
  });
  return { lat: pin.lat, lng: pin.lng, distance, penalty: computeMapPenalty(distance), bonus: calculateMapBonus(distance), targetIndex };
}

function validCoordinate(point) {
  return point && Number.isFinite(point.lat) && Number.isFinite(point.lng) && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180;
}

function loadGeography() {
  if (!geographyPromise) {
    geographyPromise = fetch(new URL('./vendor/world-countries.json', import.meta.url))
      .then(response => {
        if (!response.ok) throw new Error('Map geometry is unavailable.');
        return response.json();
      })
      .then(topology => globalThis.topojson.feature(topology, topology.objects.countries))
      .catch(error => { geographyPromise = undefined; throw error; });
  }
  return geographyPromise;
}

export function mountMap(container, { targets, onConfirm = () => {}, onCancel = () => {}, initialResult = null, locationType = 'club', multiplier = 1 } = {}) {
  if (!container || !Array.isArray(targets) || !targets.length || targets.some(target => !validCoordinate(target))) {
    throw new TypeError('mountMap requires a container and valid target coordinates.');
  }
  if (![1, 2, 3].includes(multiplier)) throw new TypeError('Map multiplier must be 1, 2, or 3.');
  const birthplace = locationType === 'birthplace';
  const locationLabel = birthplace ? 'Birthplace' : 'Shared team';
  const locationPrompt = birthplace ? 'birth town or city' : 'club’s home city or national capital';
  const safeTargets = targets.map(target => ({ lat: target.lat, lng: target.lng, label: String(target.label || locationLabel) }));
  const d3 = globalThis.d3;
  let destroyed = false;
  let geography;
  let width = 320;
  let height = 320;
  let projection;
  let region = 'europe';
  let zoom = 1;
  let pan = [0, 0];
  let pin = initialResult && validCoordinate(initialResult) ? { lat: initialResult.lat, lng: initialResult.lng } : null;
  let result = pin ? findNearestTarget(pin, safeTargets) : null;
  if (result && initialResult) {
    const storedDistance = initialResult.distanceKm ?? initialResult.distance;
    if (Number.isFinite(storedDistance) && storedDistance >= 0) result.distance = storedDistance;
    if (Number.isInteger(initialResult.penalty) && initialResult.penalty >= 0 && initialResult.penalty <= 20) result.penalty = initialResult.penalty;
    if (Number.isInteger(initialResult.targetIndex) && initialResult.targetIndex >= 0 && initialResult.targetIndex < safeTargets.length) result.targetIndex = initialResult.targetIndex;
    // Reopening a saved hint displays its awarded bonus; legacy hints earn nothing retroactively.
    result.bonus = initialResult.bonus === EXACT_MAP_BONUS ? EXACT_MAP_BONUS : 0;
  }
  let confirmed = Boolean(result);
  let drag = null;
  let dragged = false;
  let pinch = null;
  const pointers = new Map();
  const events = new AbortController();

  const root = document.createElement('section');
  root.className = 'tl-map';
  root.setAttribute('aria-label', 'Place a map hint');
  root.innerHTML = `
    <div class="tl-map__toolbar">
      <div class="tl-map__views" aria-label="Map view"><button type="button" data-action="europe" aria-pressed="true">Europe</button><button type="button" data-action="world" aria-pressed="false">World</button></div>
      <div class="tl-map__zoom"><button type="button" data-action="out" aria-label="Zoom out">−</button><button type="button" data-action="in" aria-label="Zoom in">+</button></div>
    </div>
    <p class="tl-map__instruction">Drag to pan, zoom, then tap the ${locationPrompt}.</p>
    <div class="tl-map__stage">
      <svg class="tl-map__canvas" tabindex="0" role="img" aria-label="Interactive map. Tap to place a pin, or use arrow keys to move it. Shift and arrow moves faster."><title>Place your pin at the ${locationPrompt}</title><rect class="tl-map__water" width="100%" height="100%"/><g data-layer="land"></g><g data-layer="line"></g><g data-layer="pins"></g></svg>
      <div class="tl-map__scale" aria-label="Map distance scale" hidden><span></span><i></i></div>
      <div class="tl-map__loading" role="status">Loading map…</div>
    </div>
    <div class="tl-map__result" aria-live="polite"><div><p class="tl-map__label">Place your pin</p><p class="tl-map__distance">You can adjust it before confirming.</p></div><div class="tl-map__points"><span class="tl-map__penalty"></span><span class="tl-map__base"></span></div></div>
    <p class="tl-map__cost-note" hidden>Before minimum-score protection.</p>
    <div class="tl-map__legend" hidden><span><i></i>Your pin</span><span><i></i>${locationLabel}</span></div>
    <div class="tl-map__actions"><button class="tl-map__confirm" type="button" data-action="confirm" disabled>Confirm location</button><button class="tl-map__cancel" type="button" data-action="cancel">Back to puzzle</button></div>
    <dl class="tl-map__precision" aria-label="Map scoring"><div><dt>Within ${EXACT_MAP_RADIUS_KM} km</dt><dd>+${EXACT_MAP_BONUS * multiplier} bonus <span>(${EXACT_MAP_BONUS} base ×${multiplier})</span></dd></div><div><dt>Over ${EXACT_MAP_RADIUS_KM}–${MAP_FREE_RADIUS_KM} km</dt><dd>No deduction</dd></div><div><dt>1,500 km or more</dt><dd>−${20 * multiplier} points <span>(20 base ×${multiplier})</span></dd></div></dl>
    <p class="tl-map__source">Map: <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a></p>`;
  container.replaceChildren(root);
  const query = selector => root.querySelector(selector);
  const action = name => query(`[data-action="${name}"]`);
  const svg = query('svg');
  const land = query('[data-layer="land"]');
  const line = query('[data-layer="line"]');
  const pins = query('[data-layer="pins"]');

  function drawScale() {
    const scale = query('.tl-map__scale');
    const left = inversePoint([width / 2 - 44, height / 2]);
    const right = inversePoint([width / 2 + 44, height / 2]);
    if (!left || !right) { scale.hidden = true; return; }
    const spanKm = greatCircleDistance(left, right);
    const scaleKm = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000].filter(value => value <= spanKm).at(-1);
    if (!scaleKm) { scale.hidden = true; return; }
    scale.hidden = false;
    scale.querySelector('span').textContent = `≈ ${scaleKm.toLocaleString()} km`;
    scale.querySelector('i').style.width = `${88 * scaleKm / spanKm}px`;
  }

  function buildProjection() {
    if (!d3) return;
    projection = region === 'europe'
      ? d3.geoMercator().center([11, 49]).scale(width * .93).translate([width / 2, height / 2])
      : d3.geoNaturalEarth1().fitExtent([[8, 12], [width - 8, height - 12]], { type: 'Sphere' });
    const translation = projection.translate();
    projection.scale(projection.scale() * zoom).translate([translation[0] + pan[0], translation[1] + pan[1]]);
  }

  function addCircle(point, className, radius) {
    const xy = projection([point.lng, point.lat]);
    if (!xy || !xy.every(Number.isFinite)) return;
    const circle = document.createElementNS(NS, 'circle');
    circle.setAttribute('class', className);
    circle.setAttribute('cx', xy[0]);
    circle.setAttribute('cy', xy[1]);
    circle.setAttribute('r', radius);
    pins.append(circle);
  }

  function draw() {
    if (destroyed || !geography || !d3) return;
    buildProjection();
    const path = d3.geoPath(projection);
    land.replaceChildren();
    geography.features.forEach(feature => {
      const shape = document.createElementNS(NS, 'path');
      shape.setAttribute('class', 'tl-map__land');
      shape.setAttribute('d', path(feature) || '');
      land.append(shape);
    });
    line.replaceChildren();
    pins.replaceChildren();
    if (confirmed && result && pin) {
      const target = safeTargets[result.targetIndex];
      const connection = document.createElementNS(NS, 'path');
      connection.setAttribute('class', 'tl-map__connection');
      connection.setAttribute('d', path({ type: 'LineString', coordinates: [[pin.lng, pin.lat], [target.lng, target.lat]] }) || '');
      line.append(connection);
      addCircle(target, 'tl-map__target', 7);
    }
    if (pin) addCircle(pin, 'tl-map__guess', confirmed ? 5 : 7);
    drawScale();
  }

  function update() {
    if (destroyed) return;
    action('europe').setAttribute('aria-pressed', String(region === 'europe'));
    action('world').setAttribute('aria-pressed', String(region === 'world'));
    action('out').disabled = zoom <= 1 || !geography;
    action('in').disabled = zoom >= 24 || !geography;
    action('confirm').disabled = !pin || confirmed || !geography;
    action('confirm').textContent = confirmed ? 'Location confirmed' : 'Confirm location';
    query('.tl-map__legend').hidden = !confirmed;
    query('.tl-map__cost-note').hidden = !confirmed || !result?.penalty;
    query('.tl-map__instruction').textContent = confirmed ? `Your location is locked. Explore the ${birthplace ? 'birthplace' : 'connection'} below.` : `Drag to pan, zoom, then tap the ${locationPrompt}.`;
    if (confirmed && result) {
      query('.tl-map__label').textContent = safeTargets[result.targetIndex].label;
      const displayedDistance = result.distance < 1
        ? (result.distance === 0 ? '0' : '<1')
        : result.distance <= MAP_FREE_RADIUS_KM + .5 ? (Math.ceil(result.distance * 10) / 10).toFixed(1) : Math.round(result.distance).toLocaleString();
      query('.tl-map__distance').textContent = `${displayedDistance} km from the ${locationLabel.toLowerCase()}`;
      const points = query('.tl-map__penalty');
      points.dataset.kind = result.bonus ? 'bonus' : result.penalty ? 'cost' : 'free';
      points.textContent = result.bonus ? `+${result.bonus * multiplier} points` : result.penalty ? `−${result.penalty * multiplier} points` : 'Free hint';
      query('.tl-map__base').textContent = result.bonus ? `${result.bonus} base ×${multiplier} · exact` : result.penalty ? `${result.penalty} base ×${multiplier}` : '';
    } else {
      query('.tl-map__label').textContent = pin ? 'Pin placed' : 'Place your pin';
      query('.tl-map__distance').textContent = pin ? 'Move it until you’re ready to confirm.' : 'You can adjust it before confirming.';
      query('.tl-map__penalty').textContent = '';
      query('.tl-map__base').textContent = '';
    }
    draw();
  }

  function screenPosition(event) {
    const rect = svg.getBoundingClientRect();
    return [(event.clientX - rect.left) * width / rect.width, (event.clientY - rect.top) * height / rect.height];
  }

  function inversePoint(position) {
    if (!projection) return null;
    const raw = projection.invert(position);
    if (!raw || !raw.every(Number.isFinite) || Math.abs(raw[1]) > 90) return null;
    const longitude = ((raw[0] + 540) % 360) - 180;
    const canonical = projection([longitude, raw[1]]);
    // Reject blank space beyond a world map edge instead of wrapping it to another continent.
    if (region === 'world' && Math.hypot(canonical[0] - position[0], canonical[1] - position[1]) > 2) return null;
    return { lng: longitude, lat: raw[1] };
  }

  function zoomAt(factor, anchor = [width / 2, height / 2]) {
    if (!geography) return;
    const place = inversePoint(anchor);
    const nextZoom = Math.min(24, Math.max(1, zoom * factor));
    if (nextZoom === zoom) return;
    zoom = nextZoom;
    pan = [0, 0];
    buildProjection();
    if (place && zoom > 1) {
      const xy = projection([place.lng, place.lat]);
      pan = [anchor[0] - xy[0], anchor[1] - xy[1]];
    }
    update();
  }

  function fitReview() {
    if (!result || !pin) return;
    buildProjection();
    const coordinates = [pin, safeTargets[result.targetIndex]].map(point => projection([point.lng, point.lat]));
    if (coordinates.some(xy => xy[0] < 14 || xy[0] > width - 14 || xy[1] < 14 || xy[1] > height - 14)) {
      region = 'world'; zoom = 1; pan = [0, 0];
    }
  }

  function listen(element, type, handler, options = {}) {
    element.addEventListener(type, handler, { ...options, signal: events.signal });
  }
  for (const view of ['europe', 'world']) listen(action(view), 'click', () => { region = view; zoom = 1; pan = [0, 0]; update(); });
  for (const [name, factor] of [['in', 2], ['out', .5]]) listen(action(name), 'click', () => {
    const anchor = pin && projection ? projection([pin.lng, pin.lat]) : [width / 2, height / 2];
    zoomAt(factor, anchor[0] >= 0 && anchor[0] <= width && anchor[1] >= 0 && anchor[1] <= height ? anchor : undefined);
  });
  listen(action('cancel'), 'click', () => onCancel());
  listen(action('confirm'), 'click', () => {
    if (confirmed || !pin || !geography || destroyed) return;
    result = findNearestTarget(pin, safeTargets);
    confirmed = true;
    fitReview();
    update();
    onConfirm({ ...result });
  });
  listen(svg, 'wheel', event => { event.preventDefault(); zoomAt(Math.exp(-event.deltaY * .0025), screenPosition(event)); }, { passive: false });
  listen(svg, 'pointerdown', event => {
    if (!geography || (event.pointerType === 'mouse' && event.button !== 0)) return;
    pointers.set(event.pointerId, screenPosition(event));
    svg.setPointerCapture(event.pointerId);
    dragged = false;
    drag = { start: screenPosition(event), pan: [...pan] };
    if (pointers.size === 2) {
      const points = [...pointers.values()];
      pinch = { distance: Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]) };
      drag = null; dragged = true;
    }
  });
  listen(svg, 'pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    const position = screenPosition(event);
    pointers.set(event.pointerId, position);
    if (pointers.size >= 2 && pinch) {
      const points = [...pointers.values()].slice(0, 2);
      const length = Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]);
      const middle = [(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2];
      if (pinch.distance > 0) zoomAt(length / pinch.distance, middle);
      pinch.distance = length; dragged = true; return;
    }
    if (!drag) return;
    const dx = position[0] - drag.start[0], dy = position[1] - drag.start[1];
    if (Math.hypot(dx, dy) > 6) dragged = true;
    if (dragged) { pan = [drag.pan[0] + dx, drag.pan[1] + dy]; svg.dataset.dragging = 'true'; draw(); }
  });
  const endPointer = event => {
    pointers.delete(event.pointerId);
    drag = null; pinch = null; svg.dataset.dragging = 'false';
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
  };
  listen(svg, 'pointerup', endPointer);
  listen(svg, 'pointercancel', endPointer);
  listen(svg, 'click', event => {
    if (confirmed || dragged || !geography || destroyed) return;
    const location = inversePoint(screenPosition(event));
    if (!location) return;
    pin = location;
    update();
  });
  listen(svg, 'keydown', event => {
    if (confirmed || !geography || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    const current = pin ? projection([pin.lng, pin.lat]) : [width / 2, height / 2];
    const amount = event.shiftKey ? 20 : 4;
    if (event.key === 'ArrowLeft') current[0] -= amount;
    if (event.key === 'ArrowRight') current[0] += amount;
    if (event.key === 'ArrowUp') current[1] -= amount;
    if (event.key === 'ArrowDown') current[1] += amount;
    const location = inversePoint(current);
    if (location) { pin = location; update(); }
  });

  const resize = () => {
    if (destroyed) return;
    const bounds = svg.getBoundingClientRect();
    const newWidth = Math.max(1, bounds.width || container.clientWidth || 320);
    const newHeight = bounds.height || 320;
    if (width > 0) pan = [pan[0] * newWidth / width, pan[1] * newHeight / height];
    width = newWidth; height = newHeight;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(svg);
  resize(); update();
  if (!d3?.geoMercator || !globalThis.topojson?.feature) {
    query('.tl-map__loading').textContent = 'The map could not load. Return to the puzzle and try again.';
  } else {
    loadGeography().then(data => {
      if (destroyed) return;
      geography = data;
      query('.tl-map__loading').hidden = true;
      resize();
      if (confirmed) fitReview();
      update();
    }).catch(() => {
      if (!destroyed) query('.tl-map__loading').textContent = 'The map could not load. Return to the puzzle and try again.';
    });
  }

  return {
    destroy() {
      if (destroyed) return;
      destroyed = true;
      events.abort(); observer.disconnect(); pointers.clear();
      root.remove();
    }
  };
}
