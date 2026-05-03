/* ── THEME TOGGLE ── */
(function() {
  var saved = localStorage.getItem('geoTheme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  var btn = document.getElementById('themeToggle');
  if (btn) btn.textContent = saved === 'dark' ? '🌙' : '☀️';
})();

document.getElementById('themeToggle').addEventListener('click', function() {
  var curr = document.documentElement.getAttribute('data-theme');
  var next = curr === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('geoTheme', next);
  this.textContent = next === 'dark' ? '🌙' : '☀️';
});

/* ── 1. PETA ── */
var mymap = L.map('map', { center: [-7.4254860687017334, 111.02333457814197], zoom: 14, zoomControl: true });

/* ── 2. BASEMAP ── */
var basemaps = {
  carto:     L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',   { subdomains:'abcd', maxZoom:19, attribution:'&copy; OSM contributors &copy; CARTO' }),
  cartodark: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',              { subdomains:'abcd', maxZoom:19, attribution:'&copy; OSM contributors &copy; CARTO' }),
  osm:       L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',                             { maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }),
  topo:      L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',                           { subdomains:'abc', maxZoom:17, attribution:'Map data: &copy; OSM contributors' }),
  satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom:19, attribution:'Tiles &copy; Esri' }),
};
var activeBasemap = 'carto';
basemaps.carto.addTo(mymap);

document.querySelectorAll('.basemap-btn').forEach(function(btn) {
  btn.addEventListener('click', function() {
    var chosen = btn.dataset.basemap;
    if (chosen === activeBasemap) return;
    mymap.removeLayer(basemaps[activeBasemap]);
    basemaps[chosen].addTo(mymap); basemaps[chosen].bringToBack();
    activeBasemap = chosen;
    document.querySelectorAll('.basemap-btn').forEach(function(b) { b.classList.remove('active'); });
    btn.classList.add('active');
  });
});

/* ── 3. KURSOR ── */
mymap.on('mousemove', function(e) {
  document.getElementById('curLat').textContent = e.latlng.lat.toFixed(6);
  document.getElementById('curLng').textContent = e.latlng.lng.toFixed(6);
});
mymap.on('mouseout', function() {
  document.getElementById('curLat').textContent = '—';
  document.getElementById('curLng').textContent = '—';
});
mymap.on('zoomend', function() { document.getElementById('curZoom').textContent = mymap.getZoom(); });

/* ════════════════════════════════════════════
   4. DRAWING STATE
════════════════════════════════════════════ */
var drawMode       = null;
var drawnLayers    = [];
var tempPoints     = [];
var tempMarkers    = [];
var tempLine       = null;
var circleStep     = null;
var circleCenterLL = null;
var circlePreview  = null;
var circleMarker   = null;
var drawCounter    = { marker:0, circle:0, polygon:0, polyline:0 };
var typeColor      = { marker:'#4f8ef7', circle:'#f471b5', polygon:'#36d399', polyline:'#fbbd23' };

/* ── Type tab switching ── */
document.querySelectorAll('.type-tab').forEach(function(tab) {
  tab.addEventListener('click', function() {
    document.querySelectorAll('.type-tab').forEach(function(t) { t.classList.remove('active'); });
    document.querySelectorAll('.type-panel').forEach(function(p) { p.classList.remove('active'); });
    tab.classList.add('active');
    document.getElementById('panel-' + tab.dataset.type).classList.add('active');
    if (drawMode && !drawMode.startsWith('measure')) cancelDraw();
  });
});

/* ── Method switching per panel ── */
document.querySelectorAll('.type-panel').forEach(function(panel) {
  var type = panel.id.replace('panel-', '');
  panel.querySelectorAll('.method-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      panel.querySelectorAll('.method-btn').forEach(function(b) { b.classList.remove('active'); });
      panel.querySelectorAll('.method-panel').forEach(function(p) { p.classList.remove('active'); });
      btn.classList.add('active');
      var target = document.getElementById(type + '-' + btn.dataset.method);
      if (target) target.classList.add('active');
      if (btn.dataset.method !== 'map' && drawMode === type) cancelDraw();
    });
  });
});

/* ── Activate-from-map buttons ── */
function bindActivate(id, mode) {
  var btn = document.getElementById(id);
  if (!btn) return;
  btn.addEventListener('click', function() {
    if (drawMode === mode) {
      cancelDraw();
    } else {
      cancelDraw();
      setDrawMode(mode);
      btn.textContent = '⏹ Berhenti';
      btn.classList.add('active-drawing');
    }
  });
}
bindActivate('activateMarkerBtn',   'marker');
bindActivate('activateCircleBtn',   'circle');
bindActivate('activatePolygonBtn',  'polygon');
bindActivate('activatePolylineBtn', 'polyline');

function setDrawMode(mode) {
  drawMode = mode;
  var cursors = { marker:'crosshair', circle:'crosshair', polygon:'crosshair', polyline:'crosshair', delete:'not-allowed', 'measure-length':'crosshair', 'measure-area':'crosshair' };
  mymap.getContainer().style.cursor = cursors[mode] || '';
  if (mode === 'delete') document.getElementById('deleteToolBtn').classList.add('active');
  updateFinishBtns();
}

function cancelDraw() {
  var wasMeasure = drawMode && drawMode.startsWith('measure');
  // reset all activate buttons
  ['Marker','Circle','Polygon','Polyline'].forEach(function(t) {
    var b = document.getElementById('activate' + t + 'Btn');
    if (b) { b.textContent = '▶ Aktifkan'; b.classList.remove('active-drawing'); }
  });
  document.getElementById('deleteToolBtn').classList.remove('active');
  drawMode = null; circleStep = null; circleCenterLL = null; tempPoints = [];
  if (circlePreview) { mymap.removeLayer(circlePreview); circlePreview = null; }
  if (circleMarker)  { mymap.removeLayer(circleMarker);  circleMarker  = null; }
  if (tempLine)      { mymap.removeLayer(tempLine);      tempLine      = null; }
  tempMarkers.forEach(function(m) { mymap.removeLayer(m); }); tempMarkers = [];
  mymap.getContainer().style.cursor = '';
  if (!wasMeasure) updateFinishBtns();
}

function updateFinishBtns() {
  var fpg = document.getElementById('finishPolygonBtn');
  var fpl = document.getElementById('finishPolylineBtn');
  var apg = document.getElementById('activatePolygonBtn');
  var apl = document.getElementById('activatePolylineBtn');

  if (fpg && apg) {
    if (drawMode === 'polygon') {
      fpg.style.display = 'block';
      apg.style.display = 'block';
      apg.style.width = '';
      // both are inside .draw-actions grid, they auto 50:50
    } else {
      fpg.style.display = 'none';
      apg.style.display = 'block';
      apg.style.width = '100%';
    }
  }
  if (fpl && apl) {
    if (drawMode === 'polyline') {
      fpl.style.display = 'block';
      apl.style.display = 'block';
      apl.style.width = '';
    } else {
      fpl.style.display = 'none';
      apl.style.display = 'block';
      apl.style.width = '100%';
    }
  }
}

document.getElementById('finishPolygonBtn').addEventListener('click', finishPolygon);
document.getElementById('finishPolylineBtn').addEventListener('click', finishPolyline);
document.getElementById('cancelBtn').addEventListener('click', cancelDraw);
document.getElementById('clearAllBtn').addEventListener('click', function() {
  drawnLayers.forEach(function(d) { mymap.removeLayer(d.layer); });
  drawnLayers = []; drawCounter = { marker:0, circle:0, polygon:0, polyline:0 };
  refreshDrawnList(); cancelDraw();
});
document.getElementById('deleteToolBtn').addEventListener('click', function() {
  if (drawMode === 'delete') { cancelDraw(); }
  else { cancelDraw(); setDrawMode('delete'); }
});

/* ════════════════════════════════════════════
   5. MAP CLICK + MOUSE
════════════════════════════════════════════ */
mymap.on('click', function(e) {
  if (!drawMode) return;
  if (drawMode === 'marker')         { handleMarkerClick(e.latlng);             return; }
  if (drawMode === 'circle')         { handleCircleClick(e.latlng);             return; }
  if (drawMode === 'polygon')        { handlePolygonClick(e.latlng);            return; }
  if (drawMode === 'polyline')       { handlePolylineClick(e.latlng);           return; }
  if (drawMode === 'measure-length') { handleMeasureClick(e.latlng, 'length');  return; }
  if (drawMode === 'measure-area')   { handleMeasureClick(e.latlng, 'area');    return; }
});

mymap.on('mousemove', function(e) {
  if (drawMode === 'circle' && circleStep === 'radius' && circlePreview) {
    circlePreview.setRadius(circleCenterLL.distanceTo(e.latlng));
  }
  if ((drawMode === 'polygon' || drawMode === 'polyline' || drawMode === 'measure-length' || drawMode === 'measure-area') && tempPoints.length > 0) {
    var pts = tempPoints.concat([e.latlng]);
    if (tempLine) { tempLine.setLatLngs(pts); }
    else { tempLine = L.polyline(pts, { color: drawMode.startsWith('measure') ? '#fbbd23' : typeColor[drawMode], weight:2, opacity:0.6, dashArray:'5 4' }).addTo(mymap); }
  }
});

/* ════════════════════════════════════════════
   6. DRAWING HANDLERS
════════════════════════════════════════════ */
function handleMarkerClick(latlng) {
  drawCounter.marker++;
  var inp = document.getElementById('marker-map-label');
  var label = (inp && inp.value.trim()) || ('Marker ' + drawCounter.marker);
  var m = L.marker(latlng).addTo(mymap);
  m.bindPopup(buildPopupHTML('marker', label, latlng));
  attachDeleteHandler(m);
  registerDrawn(m, 'marker', label);
}

function handleCircleClick(latlng) {
  if (!circleStep || circleStep === 'center') {
    circleCenterLL = latlng; circleStep = 'radius';
    circleMarker = L.circleMarker(latlng, { radius:5, color:typeColor.circle, fillColor:typeColor.circle, fillOpacity:1 }).addTo(mymap);
    circlePreview = L.circle(latlng, { radius:1, color:typeColor.circle, fillColor:typeColor.circle, fillOpacity:0.12, weight:2, dashArray:'5 3' }).addTo(mymap);
  } else {
    var radius = Math.round(circleCenterLL.distanceTo(latlng));
    if (circlePreview) { mymap.removeLayer(circlePreview); circlePreview = null; }
    if (circleMarker)  { mymap.removeLayer(circleMarker);  circleMarker  = null; }
    circleStep = null;
    drawCounter.circle++;
    var inp = document.getElementById('circle-map-label');
    var label = (inp && inp.value.trim()) || ('Lingkaran ' + drawCounter.circle);
    var c = L.circle(circleCenterLL, { radius:radius, color:typeColor.circle, fillColor:typeColor.circle, fillOpacity:0.12, weight:2 }).addTo(mymap);
    c.bindPopup(buildPopupHTML('circle', label, circleCenterLL, radius));
    attachDeleteHandler(c);
    registerDrawn(c, 'circle', label);
    circleCenterLL = null;
  }
}

function handlePolygonClick(latlng) {
  if (tempPoints.length >= 3) {
    var pxDist = mymap.latLngToContainerPoint(tempPoints[0]).distanceTo(mymap.latLngToContainerPoint(latlng));
    if (pxDist < 15) { finishPolygon(); return; }
  }
  tempPoints.push(latlng);
  var dot = L.circleMarker(latlng, { radius:5, color:typeColor.polygon, fillColor:typeColor.polygon, fillOpacity:1 }).addTo(mymap);
  tempMarkers.push(dot);
  updateFinishBtns();
}

function finishPolygon() {
  if (tempPoints.length < 3) { cancelDraw(); return; }
  drawCounter.polygon++;
  var inp = document.getElementById('polygon-map-label');
  var label = (inp && inp.value.trim()) || ('Polygon ' + drawCounter.polygon);
  if (inp) inp.value = '';
  var pg = L.polygon(tempPoints.slice(), { color:typeColor.polygon, fillColor:typeColor.polygon, fillOpacity:0.15, weight:2 }).addTo(mymap);
  pg.bindPopup(buildPopupHTML('polygon', label, pg.getBounds().getCenter()));
  attachDeleteHandler(pg);
  registerDrawn(pg, 'polygon', label);
  tempMarkers.forEach(function(m) { mymap.removeLayer(m); }); tempMarkers = []; tempPoints = [];
  if (tempLine) { mymap.removeLayer(tempLine); tempLine = null; }
  updateFinishBtns();
}

function handlePolylineClick(latlng) {
  tempPoints.push(latlng);
  var dot = L.circleMarker(latlng, { radius:4, color:typeColor.polyline, fillColor:typeColor.polyline, fillOpacity:1 }).addTo(mymap);
  tempMarkers.push(dot);
  updateFinishBtns();
}

function finishPolyline() {
  if (tempPoints.length < 2) { cancelDraw(); return; }
  drawCounter.polyline++;
  var inp = document.getElementById('polyline-map-label');
  var label = (inp && inp.value.trim()) || ('Garis ' + drawCounter.polyline);
  if (inp) inp.value = '';
  var pl = L.polyline(tempPoints.slice(), { color:typeColor.polyline, weight:2.5, opacity:0.9 }).addTo(mymap);
  pl.bindPopup(buildPopupHTML('polyline', label, tempPoints[0]));
  attachDeleteHandler(pl);
  registerDrawn(pl, 'polyline', label);
  tempMarkers.forEach(function(m) { mymap.removeLayer(m); }); tempMarkers = []; tempPoints = [];
  if (tempLine) { mymap.removeLayer(tempLine); tempLine = null; }
  updateFinishBtns();
}

/* ════════════════════════════════════════════
   7. MANUAL COORDINATE INPUT
════════════════════════════════════════════ */
function showCoordError(msg) {
  var el = document.getElementById('coordError');
  el.textContent = msg; el.style.display = 'block';
  setTimeout(function() { el.style.display = 'none'; }, 3000);
}

function parseLL(latStr, lngStr) {
  var lat = parseFloat(latStr), lng = parseFloat(lngStr);
  if (isNaN(lat) || isNaN(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return L.latLng(lat, lng);
}

document.getElementById('addMarkerBtn').addEventListener('click', function() {
  var ll = parseLL(document.getElementById('m-lat').value, document.getElementById('m-lng').value);
  if (!ll) { showCoordError('Koordinat tidak valid'); return; }
  drawCounter.marker++;
  var label = document.getElementById('m-label').value.trim() || ('Marker ' + drawCounter.marker);
  var m = L.marker(ll).addTo(mymap);
  m.bindPopup(buildPopupHTML('marker', label, ll));
  attachDeleteHandler(m);
  registerDrawn(m, 'marker', label);
  mymap.flyTo(ll, 16, {duration:0.8});
  document.getElementById('m-lat').value = '';
  document.getElementById('m-lng').value = '';
  document.getElementById('m-label').value = '';
});

document.getElementById('addCircleBtn').addEventListener('click', function() {
  var ll = parseLL(document.getElementById('c-lat').value, document.getElementById('c-lng').value);
  var radius = parseFloat(document.getElementById('c-radius').value);
  if (!ll) { showCoordError('Koordinat tidak valid'); return; }
  if (isNaN(radius) || radius <= 0) { showCoordError('Radius harus angka positif'); return; }
  drawCounter.circle++;
  var label = document.getElementById('c-label').value.trim() || ('Lingkaran ' + drawCounter.circle);
  var c = L.circle(ll, { radius:radius, color:typeColor.circle, fillColor:typeColor.circle, fillOpacity:0.12, weight:2 }).addTo(mymap);
  c.bindPopup(buildPopupHTML('circle', label, ll, radius));
  attachDeleteHandler(c);
  registerDrawn(c, 'circle', label);
  mymap.flyTo(ll, 15, {duration:0.8});
  ['c-lat','c-lng','c-radius','c-label'].forEach(function(id) { document.getElementById(id).value = ''; });
});

var pgPoints = [];
function renderPointList(points, listId) {
  var el = document.getElementById(listId);
  el.innerHTML = '';
  points.forEach(function(pt, i) {
    var row = document.createElement('div');
    row.className = 'point-row';
    row.innerHTML = '<span class="point-num">' + (i+1) + '</span>' +
      '<span class="point-coords">' + pt.lat.toFixed(5) + ', ' + pt.lng.toFixed(5) + '</span>' +
      '<button class="point-del">✕</button>';
    row.querySelector('.point-del').addEventListener('click', function() {
      points.splice(i, 1);
      renderPointList(points, listId);
    });
    el.appendChild(row);
  });
}

document.getElementById('addPgPointBtn').addEventListener('click', function() {
  var ll = parseLL(document.getElementById('pg-lat').value, document.getElementById('pg-lng').value);
  if (!ll) { showCoordError('Koordinat tidak valid'); return; }
  pgPoints.push(ll);
  renderPointList(pgPoints, 'pgPointList');
  document.getElementById('pg-lat').value = ''; document.getElementById('pg-lng').value = '';
});

document.getElementById('finishPgBtn').addEventListener('click', function() {
  if (pgPoints.length < 3) { showCoordError('Minimal 3 titik untuk polygon'); return; }
  drawCounter.polygon++;
  var label = document.getElementById('pg-label').value.trim() || ('Polygon ' + drawCounter.polygon);
  var pg = L.polygon(pgPoints.slice(), { color:typeColor.polygon, fillColor:typeColor.polygon, fillOpacity:0.15, weight:2 }).addTo(mymap);
  pg.bindPopup(buildPopupHTML('polygon', label, pg.getBounds().getCenter()));
  attachDeleteHandler(pg);
  registerDrawn(pg, 'polygon', label);
  mymap.flyToBounds(pg.getBounds(), {padding:[40,40], duration:0.8});
  pgPoints = []; document.getElementById('pgPointList').innerHTML = '';
  document.getElementById('pg-label').value = '';
});

var plPoints = [];
document.getElementById('addPlPointBtn').addEventListener('click', function() {
  var ll = parseLL(document.getElementById('pl-lat').value, document.getElementById('pl-lng').value);
  if (!ll) { showCoordError('Koordinat tidak valid'); return; }
  plPoints.push(ll);
  renderPointList(plPoints, 'plPointList');
  document.getElementById('pl-lat').value = ''; document.getElementById('pl-lng').value = '';
});

document.getElementById('finishPlBtn').addEventListener('click', function() {
  if (plPoints.length < 2) { showCoordError('Minimal 2 titik untuk garis'); return; }
  drawCounter.polyline++;
  var label = document.getElementById('pl-label').value.trim() || ('Garis ' + drawCounter.polyline);
  var pl = L.polyline(plPoints.slice(), { color:typeColor.polyline, weight:2.5, opacity:0.9 }).addTo(mymap);
  pl.bindPopup(buildPopupHTML('polyline', label, plPoints[0]));
  attachDeleteHandler(pl);
  registerDrawn(pl, 'polyline', label);
  mymap.flyToBounds(pl.getBounds(), {padding:[40,40], duration:0.8});
  plPoints = []; document.getElementById('plPointList').innerHTML = '';
  document.getElementById('pl-label').value = '';
});

/* ════════════════════════════════════════════
   8. POPUP & DELETE
════════════════════════════════════════════ */
function buildPopupHTML(type, label, latlng, radius) {
  var colorMap  = { marker:'#4f8ef7', circle:'#f471b5', polygon:'#36d399', polyline:'#fbbd23' };
  var typeLabel = { marker:'MARKER', circle:'CIRCLE', polygon:'POLYGON', polyline:'POLYLINE' };
  var col = colorMap[type];
  var extra = '';
  if (type === 'circle' && radius) extra += '<br><span style="font-size:11px;opacity:.6">Radius: ' + radius + ' m</span>';
  if (type === 'marker' || type === 'circle') extra += '<br><span style="font-size:11px;opacity:.5">' + latlng.lat.toFixed(5) + ', ' + latlng.lng.toFixed(5) + '</span>';
  return '<b style="color:' + col + '">' + label + '</b>' +
    '<span style="display:inline-block;margin-left:6px;font-size:9px;background:rgba(0,0,0,.2);color:' + col + ';padding:1px 5px;border-radius:3px;font-family:monospace;letter-spacing:.5px">' + typeLabel[type] + '</span>' + extra;
}

function attachDeleteHandler(layer) {
  layer.on('click', function(e) {
    if (drawMode !== 'delete') return;
    L.DomEvent.stopPropagation(e);
    mymap.removeLayer(layer);
    drawnLayers = drawnLayers.filter(function(d) { return d.layer !== layer; });
    refreshDrawnList();
  });
}

/* ════════════════════════════════════════════
   9. REGISTER & LAYER LIST
════════════════════════════════════════════ */
function registerDrawn(layer, type, label) {
  drawnLayers.push({ layer:layer, type:type, label:label });
  attachAutoMeasureHandler(layer, type);
  refreshDrawnList();
}

function refreshDrawnList() {
  var container = document.getElementById('drawnList');
  if (!container) return;
  if (drawnLayers.length === 0) { container.innerHTML = '<p class="drawn-empty">Belum ada objek</p>'; return; }
  container.innerHTML = '';
  drawnLayers.forEach(function(d, idx) {
    var colorMap = { marker:'#4f8ef7', circle:'#f471b5', polygon:'#36d399', polyline:'#fbbd23' };
    var iconMap  = { marker:'M', circle:'◎', polygon:'▲', polyline:'—' };
    var col = colorMap[d.type];
    var li = document.createElement('li');
    li.className = 'layer-item';

    var measureTag = '';
    if (d.measureValue) {
      measureTag = ' · <span style="color:var(--yellow)">' + d.measureValue + '</span>';
    }

    li.innerHTML =
      '<span class="layer-icon" style="background:' + col + '">' + iconMap[d.type] + '</span>' +
      '<div class="layer-info"><strong>' + d.label + '</strong><span>' + d.type + measureTag + '</span></div>' +
      '<button class="del-btn" style="background:none;border:none;color:var(--red);cursor:pointer;font-size:12px;padding:3px 5px;border-radius:3px">✕</button>';

    li.querySelector('.del-btn').addEventListener('click', function(e) {
      e.stopPropagation();
      mymap.removeLayer(d.layer);
      drawnLayers = drawnLayers.filter(function(x) { return x !== d; });
      refreshDrawnList();
    });
    li.addEventListener('click', function() {
      if (!mymap.hasLayer(d.layer)) return;
      if (d.layer instanceof L.Marker)      { mymap.flyTo(d.layer.getLatLng(), 16, {duration:0.8}); d.layer.openPopup(); }
      else if (d.layer instanceof L.Circle) { mymap.flyTo(d.layer.getLatLng(), 16, {duration:0.8}); d.layer.openPopup(); }
      else if (d.layer.getBounds)            { mymap.flyToBounds(d.layer.getBounds(), {padding:[40,40], duration:0.8}); d.layer.openPopup(); }
    });
    container.appendChild(li);
  });
}

/* ════════════════════════════════════════════
   10. PENGUKURAN MANUAL
════════════════════════════════════════════ */
var measureLayers = [];
var measurePoints = [];
var measureMode   = null;

function handleMeasureClick(latlng, mode) {
  if (measureMode !== mode) { clearMeasureLayers(); measureMode = mode; }
  measurePoints.push(latlng);
  var dot = L.circleMarker(latlng, { radius:5, color:'#fbbd23', fillColor:'#fbbd23', fillOpacity:1, weight:1 }).addTo(mymap);
  measureLayers.push(dot);
  updateMeasureDisplay(measurePoints, mode);
}

function updateMeasureDisplay(pts, mode) {
  if (!mode || pts.length < 2) return;
  var unit    = document.getElementById('measureUnit').value;
  var resultEl = document.getElementById('measureResult');
  var valEl    = document.getElementById('measureResultValue');
  var labEl    = document.getElementById('measureResultLabel');
  var display  = '';

  if (mode === 'length') {
    var totalM = 0;
    for (var i = 1; i < pts.length; i++) totalM += pts[i-1].distanceTo(pts[i]);
    display = unit === 'km' ? (totalM/1000).toFixed(4) + ' km' : totalM.toFixed(2) + ' m';
    labEl.textContent = 'Panjang';
  } else if (mode === 'area' && pts.length >= 3) {
    var areaM2 = calcPolygonArea(pts);
    if (unit === 'km2') display = (areaM2/1e6).toFixed(6) + ' km²';
    else if (unit === 'ha') display = (areaM2/1e4).toFixed(4) + ' ha';
    else display = areaM2.toFixed(2) + ' m²';
    labEl.textContent = 'Luas';

    measureLayers.filter(function(l) { return l._mPoly; }).forEach(function(l) { mymap.removeLayer(l); });
    measureLayers = measureLayers.filter(function(l) { return !l._mPoly; });
    var poly = L.polygon(pts.slice(), { color:'#fbbd23', fillColor:'#fbbd23', fillOpacity:0.12, weight:1.5, dashArray:'5 3' }).addTo(mymap);
    poly._mPoly = true;
    measureLayers.push(poly);
  }

  if (display) {
    valEl.textContent = display;
    resultEl.style.display = 'flex';
  }
  return display;
}

function calcPolygonArea(pts) {
  var R = 6378137; var n = pts.length; var area = 0;
  for (var i = 0; i < n; i++) {
    var j = (i+1) % n;
    var xi = pts[i].lng * Math.PI/180 * R * Math.cos(pts[i].lat * Math.PI/180);
    var yi = pts[i].lat * Math.PI/180 * R;
    var xj = pts[j].lng * Math.PI/180 * R * Math.cos(pts[j].lat * Math.PI/180);
    var yj = pts[j].lat * Math.PI/180 * R;
    area += xi*yj - xj*yi;
  }
  return Math.abs(area/2);
}

function clearMeasureLayers() {
  measureLayers.forEach(function(l) { mymap.removeLayer(l); });
  measureLayers = []; measurePoints = [];
  if (tempLine && measureMode) { mymap.removeLayer(tempLine); tempLine = null; }
  measureMode = null;
  document.getElementById('measureResult').style.display = 'none';
  document.getElementById('measureHint').style.display   = 'none';
  autoMeasureTarget = null;
}

document.getElementById('clearMeasureBtn').addEventListener('click', function() {
  clearMeasureLayers();
  if (drawMode && drawMode.startsWith('measure')) cancelDraw();
  document.querySelectorAll('.layer-item').forEach(function(li) { li.classList.remove('measure-highlight'); });
});

document.getElementById('measureUnit').addEventListener('change', function() {
  if (autoMeasureTarget) {
    performAutoMeasure(autoMeasureTarget);
  } else {
    updateMeasureDisplay(measurePoints, measureMode);
  }
});

document.querySelectorAll('.draw-btn[data-mode^="measure"]').forEach(function(btn) {
  btn.addEventListener('click', function() {
    var mode = btn.dataset.mode;
    if (drawMode === mode) { cancelDraw(); btn.classList.remove('active'); return; }
    cancelDraw(); setDrawMode(mode);
    var hintEl = document.getElementById('measureHint');
    hintEl.textContent = mode === 'measure-length'
      ? '📏 Klik titik-titik untuk mengukur panjang'
      : '⬛ Klik min. 3 titik untuk mengukur luas';
    hintEl.style.display = 'block';
    document.querySelectorAll('.draw-btn[data-mode^="measure"]').forEach(function(b) { b.classList.remove('active'); });
    btn.classList.add('active');
  });
});

/* ════════════════════════════════════════════
   11. AUTO-MEASURE
════════════════════════════════════════════ */
var autoMeasureEnabled = false;
var autoMeasureTarget  = null;

document.getElementById('autoMeasureToggle').addEventListener('change', function() {
  autoMeasureEnabled = this.checked;
  var hint = document.getElementById('autoMeasureHint');
  if (autoMeasureEnabled) {
    hint.textContent = '✓ Klik garis atau polygon di peta';
    hint.classList.add('active');
  } else {
    hint.textContent = 'Aktifkan lalu klik garis / polygon di peta';
    hint.classList.remove('active');
    autoMeasureTarget = null;
    document.querySelectorAll('.layer-item').forEach(function(li) { li.classList.remove('measure-highlight'); });
  }
});

function attachAutoMeasureHandler(layer, type) {
  if (type !== 'polyline' && type !== 'polygon') return;
  layer.on('click', function(e) {
    if (!autoMeasureEnabled) return;
    L.DomEvent.stopPropagation(e);
    performAutoMeasure({ layer:layer, type:type });
  });
}

function performAutoMeasure(target) {
  autoMeasureTarget = target;
  var layer = target.layer;
  var type  = target.type;
  var pts   = layer.getLatLngs();
  if (pts.length > 0 && Array.isArray(pts[0])) pts = pts[0];

  clearMeasureLayers();
  measureMode   = type === 'polyline' ? 'length' : 'area';
  measurePoints = pts.slice();

  pts.forEach(function(pt) {
    var dot = L.circleMarker(pt, { radius:4, color:'#fbbd23', fillColor:'#fbbd23', fillOpacity:0.8, weight:1 }).addTo(mymap);
    measureLayers.push(dot);
  });

  var display = updateMeasureDisplay(pts, measureMode);

  var dEntry = drawnLayers.find(function(d) { return d.layer === layer; });
  if (dEntry && display) { dEntry.measureValue = display; refreshDrawnList(); }

  document.querySelectorAll('.layer-item').forEach(function(li) { li.classList.remove('measure-highlight'); });
  var idx = drawnLayers.findIndex(function(d) { return d.layer === layer; });
  if (idx >= 0) {
    var items = document.querySelectorAll('.layer-item');
    if (items[idx]) items[idx].classList.add('measure-highlight');
  }

  var hint = document.getElementById('measureHint');
  hint.textContent = measureMode === 'length' ? '📏 Auto-ukur: panjang objek' : '⬛ Auto-ukur: luas objek';
  hint.style.display = 'block';
}

/* ════════════════════════════════════════════
   12. DYNAMIC LOCATION LABEL
════════════════════════════════════════════ */
var locationLabel = document.querySelector('.map-overlay-label');
var geoDebounce   = null;

function updateLocationLabel() {
  clearTimeout(geoDebounce);
  geoDebounce = setTimeout(function() {
    var center = mymap.getCenter();
    var zoom   = mymap.getZoom();
    if (locationLabel) locationLabel.style.opacity = '0.4';
    var url    = 'https://nominatim.openstreetmap.org/reverse?format=json&lat=' +
                 center.lat + '&lon=' + center.lng + '&zoom=' + Math.min(zoom, 18) +
                 '&accept-language=id';
    fetch(url, { headers: { 'Accept-Language': 'id' } })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (!data || !data.address) return;
        var a = data.address;
        // pick most relevant name based on zoom level
        var name = '';
        if (zoom >= 16)      name = a.road || a.neighbourhood || a.suburb || a.city_district || '';
        else if (zoom >= 13) name = a.suburb || a.city_district || a.city || a.town || a.village || '';
        else if (zoom >= 10) name = a.city || a.town || a.county || a.state || '';
        else                 name = a.state || a.country || '';

        var region = '';
        if (zoom >= 13) region = a.city || a.town || a.regency || a.state || '';
        else            region = a.country || '';

        var label = name ? name + (region && region !== name ? ' · ' + region : '') : (data.display_name || '').split(',')[0];
        if (locationLabel) { locationLabel.textContent = label; locationLabel.style.opacity = '1'; }
      })
      .catch(function() {});
  }, 600);
}

mymap.on('moveend', updateLocationLabel);
mymap.on('zoomend', updateLocationLabel);
updateLocationLabel();

/* ── INIT ── */
refreshDrawnList();
updateFinishBtns();

/* ════════════════════════════════════════════
  TUGAS POPUP
════════════════════════════════════════════ */

function buildRichPopup(opts) {
  /* opts: { type, color, icon, title, badge, rows[] } */
  var col = opts.color;
  var rowsHTML = (opts.rows || []).map(function(r) {
    return '<tr>' +
      '<td style="color:var(--txt-3,#888);font-size:10px;padding:3px 8px 3px 0;white-space:nowrap;font-family:monospace">' + r[0] + '</td>' +
      '<td style="font-size:11px;color:var(--txt,#f0f0f4);padding:3px 0">' + r[1] + '</td>' +
      '</tr>';
  }).join('');

  return '<div style="min-width:210px">' +
    '<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">' +
      '<span style="font-size:18px">' + opts.icon + '</span>' +
      '<div>' +
        '<div style="font-size:13px;font-weight:700;color:' + col + '">' + opts.title + '</div>' +
        '<span style="font-size:9px;background:' + col + '22;color:' + col + ';padding:1px 6px;border-radius:3px;font-family:monospace;letter-spacing:.5px">' + opts.badge + '</span>' +
      '</div>' +
    '</div>' +
    (rowsHTML ? '<table style="border-collapse:collapse;width:100%">' + rowsHTML + '</table>' : '') +
    '</div>';
}

/* ── MARKER 1: Alun-Alun Sragen ── */
var m1 = L.marker([-7.427838877938289, 111.02348748515003]).addTo(mymap);
m1.bindPopup(buildRichPopup({
  icon: '🏛️', color: '#4f8ef7', badge: 'MARKER · LANDMARK',
  title: 'Alun-Alun Sragen',
  rows: [
    ['Tipe',        'Ruang Publik / Pusat Kota'],
    ['Kecamatan',   'Sragen'],
    ['Kabupaten',   'Sragen, Jawa Tengah'],
    ['Koordinat',   '-7.42548, 111.02333'],
    ['Keterangan',  'Pusat kegiatan budaya, upacara kenegaraan, dan ruang terbuka hijau utama Kota Sragen.'],
  ]
}));
m1.on('click', function(e) { if (drawMode === 'delete') { L.DomEvent.stopPropagation(e); mymap.removeLayer(m1); drawnLayers = drawnLayers.filter(function(d){return d.layer!==m1;}); refreshDrawnList(); } });
registerDrawn(m1, 'marker', 'Alun-Alun Sragen');

/* ── MARKER 2: Museum Purbakala Sangiran ── */
var m2 = L.marker([-7.455654, 110.834104]).addTo(mymap);
m2.bindPopup(buildRichPopup({
  icon: '🦴', color: '#4f8ef7', badge: 'MARKER · WISATA',
  title: 'Museum Sangiran',
  rows: [
    ['Tipe',        'Museum Purbakala / Situs Warisan Dunia'],
    ['Kecamatan',   'Kalijambe'],
    ['Kabupaten',   'Sragen, Jawa Tengah'],
    ['Koordinat',   '-7.4470, 110.8903'],
    ['UNESCO',      'World Heritage Site sejak 1996'],
    ['Keterangan',  'Situs fosil manusia purba Homo erectus terlengkap di dunia. Ditemukan lebih dari 100 fosil di kawasan ini.'],
  ]
}));
m2.on('click', function(e) { if (drawMode === 'delete') { L.DomEvent.stopPropagation(e); mymap.removeLayer(m2); drawnLayers = drawnLayers.filter(function(d){return d.layer!==m2;}); refreshDrawnList(); } });
registerDrawn(m2, 'marker', 'Museum Sangiran');

/* ── CIRCLE: Radius Layanan RSUD Sragen ── */
var c1 = L.circle([-7.418866963370271, 111.03873250351589], {
  radius: 1500,
  color: '#f471b5', fillColor: '#f471b5', fillOpacity: 0.12, weight: 2
}).addTo(mymap);
c1.bindPopup(buildRichPopup({
  icon: '🏥', color: '#f471b5', badge: 'CIRCLE · FASILITAS',
  title: 'RSUD dr. Soehadi Prijonegoro',
  rows: [
    ['Tipe',        'Rumah Sakit Umum Daerah'],
    ['Radius',      '1.500 meter (area layanan)'],
    ['Kecamatan',   'Sragen'],
    ['Kabupaten',   'Sragen, Jawa Tengah'],
    ['Koordinat',   '-7.4225, 111.0270'],
    ['Kelas',       'Rumah Sakit Tipe B'],
    ['Keterangan',  'Lingkaran menggambarkan estimasi radius jangkauan layanan primer RSUD terhadap permukiman sekitar.'],
  ]
}));
c1.on('click', function(e) { if (drawMode === 'delete') { L.DomEvent.stopPropagation(e); mymap.removeLayer(c1); drawnLayers = drawnLayers.filter(function(d){return d.layer!==c1;}); refreshDrawnList(); } });
attachAutoMeasureHandler(c1, 'circle');
registerDrawn(c1, 'circle', 'RSUD Sragen (Radius 1.5 km)');

/* ── POLYGON: RSUD dr. Soehadi Prijonegoro ── */
var pgCoords = [
   [-7.417592, 111.039628],
  [-7.419625, 111.040004],
  [-7.420014, 111.037794],
  [-7.419173, 111.037633],
  [-7.417592, 111.039628]
];
var pg1 = L.polygon(pgCoords, {
  color: '#36d399', fillColor: '#36d399', fillOpacity: 0.15, weight: 2
}).addTo(mymap);
pg1.bindPopup(buildRichPopup({
  icon: '🏥', color: '#36d399', badge: 'POLYGON · KAWASAN',
  title: 'RSUD dr. Soehadi Prijonegoro',
  rows: [
  ['Tipe',        'Rumah Sakit Umum Daerah (RSUD)'],
  ['Kecamatan',   'Sragen'],
  ['Kabupaten',   'Sragen, Jawa Tengah'],
  ['Est. Luas',   '40,376.26 m² (± 4.04 ha)'],
  ['Kelas',       'Rumah Sakit Tipe B'],
  ['Fungsi',      'Pelayanan kesehatan rujukan tingkat kabupaten'],
  ['Keterangan',  'Poligon ini merepresentasikan area fisik RSUD sebagai fasilitas pelayanan kesehatan utama di Kabupaten Sragen, mencakup bangunan, fasilitas penunjang, dan lingkungan operasional.'],
  ]
}));
pg1.on('click', function(e) { if (drawMode === 'delete') { L.DomEvent.stopPropagation(e); mymap.removeLayer(pg1); drawnLayers = drawnLayers.filter(function(d){return d.layer!==pg1;}); refreshDrawnList(); } });
attachAutoMeasureHandler(pg1, 'polygon');
registerDrawn(pg1, 'polygon', 'Kawasan RSUD Sragen');

/* ── POLYLINE: Ruas Jalan Solo–Sragen (Jl. Raya Sukowati) ── */
var plCoords = [
  [-7.426490987471797, 111.02740497579505],
  [-7.427466572033295, 111.02081325719027],
  [-7.428754340399672, 111.01437895294863],
  [-7.43093963554993, 111.00393058690806],
  [-7.431290842685223, 111.0023957986761],
  [-7.4320517905150485, 111.00074294981093],
  [-7.432910294176298, 110.99684694891445],
  [-7.433593193630711, 110.99387575639419],
];
var pl1 = L.polyline(plCoords, {
  color: '#fbbd23', weight: 3.5, opacity: 0.9
}).addTo(mymap);
pl1.bindPopup(buildRichPopup({
  icon: '🛣️', color: '#fbbd23', badge: 'POLYLINE · INFRASTRUKTUR',
  title: 'Jl. Raya Sukowati (Solo–Sragen)',
  rows: [
    ['Tipe',        'Jalan Arteri Primer'],
    ['Ruas',        'Perbatasan Solo → Pusat Kota Sragen'],
    ['Est. Panjang','± 14,5 km'],
    ['Fungsi',      'Penghubung utama Kota Solo dengan Kab. Sragen'],
    ['Kondisi',     'Beraspal, 2 jalur, sebagian 4 lajur'],
    ['Keterangan',  'Ruas jalan nasional yang menjadi tulang punggung mobilitas dan distribusi logistik wilayah Sragen.'],
  ]
}));
pl1.on('click', function(e) { if (drawMode === 'delete') { L.DomEvent.stopPropagation(e); mymap.removeLayer(pl1); drawnLayers = drawnLayers.filter(function(d){return d.layer!==pl1;}); refreshDrawnList(); } });
attachAutoMeasureHandler(pl1, 'polyline');
registerDrawn(pl1, 'polyline', 'Jl. Raya Sukowati (Solo–Sragen)');

/* refresh list setelah semua preset dimuat */
refreshDrawnList();
