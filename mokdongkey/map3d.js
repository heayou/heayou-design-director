/* 구래동 오시는 길 3D
   Canvas 2D 아이소메트릭(정사영) 렌더러
   구래역 4번 출구 -> 김포한강9로 횡단보도 -> 김포센트럴프라자 (346m, 도보 6분)
   드래그 회전, 기울이기, 확대, 핀 포커스, 도보 길안내 시뮬레이션
*/
(function () {
  'use strict';

  var stage = document.getElementById('map3d');
  if (!stage) { return; }
  var canvas = document.getElementById('mapCanvas');
  var ctx = canvas.getContext('2d');
  if (!ctx) { return; }

  var bubble = document.getElementById('mapBubble');
  var hintEl = document.getElementById('mapHint');
  var simBtn = document.getElementById('mapPlay');
  var simBtnLabel = simBtn ? simBtn.querySelector('.mapbtn-label') : null;
  var simText = document.getElementById('mapText');
  var simSteps = [].slice.call(document.querySelectorAll('.mstep'));
  var pinEls = [].slice.call(document.querySelectorAll('.locpin'));

  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ============================================================
     1. 무대 좌표와 카메라
     x = 동쪽, y = 북쪽, z = 높이 (단위 m, 이해를 돕기 위한 축약)
     ============================================================ */
  /* 실제 배치: 구래역 4번 출구는 김포센트럴프라자의 북동쪽,
     김포한강9로는 남북으로 지나고, 길 건너 남쪽은 나비마을 아파트촌입니다. */
  var BASE_YAW = -0.62;
  var BASE_PITCH = 0.60;
  var baseYaw = BASE_YAW, basePitch = BASE_PITCH;
  var PITCH_MIN = 0.34;
  var PITCH_MAX = 1.10;
  var YAW_RANGE = 0.58;

  /* 구래역 4번 출구(북동) -> 김포한강9로 동측 보도 -> 횡단보도 -> 건물 (346m) */
  var ROUTE = [
    [46, 23], [46, -8], [24, -8], [24, -2]
  ];
  var TOTAL = 346;

  /* 화면 비율에 따라 보여줄 범위를 따로 잡는다. 넓은 화면은 주변 시가지까지, 세로 화면은 핵심만 */
  var FIT_WIDE = { x0: -248, x1: 206, y0: -104, y1: 96, z1: 46 };
  var FIT_MID = { x0: -160, x1: 132, y0: -92, y1: 86, z1: 48 };
  var FIT_TALL = { x0: -110, x1: 96, y0: -88, y1: 84, z1: 48 };
  var FIT = FIT_TALL;
  var GROUND = { x0: -320, x1: 380, y0: -300, y1: 300 };

  var cam = { yaw: BASE_YAW, pitch: BASE_PITCH, zoom: 1, fx: 0, fy: 0, cx: 0, cy: 0, s: 4 };
  var goal = { yaw: BASE_YAW, pitch: BASE_PITCH, zoom: 1, fx: 0, fy: 0, cx: 0, cy: 0 };
  var view = { yaw: BASE_YAW, pitch: BASE_PITCH };
  var baseScale = 4;
  var baseCx = 0, baseCy = 0, focusCx = 0, focusCy = 0;
  var W = 0, H = 0, DPR = 1;
  var pads = { l: 40, r: 40, t: 56, b: 104 };

  var CY = 1, SY = 0, SP = 0, CP = 1;
  var NCX = 0, NCY = 0, NCZ = 1;

  function prepCam() {
    CY = Math.cos(cam.yaw); SY = Math.sin(cam.yaw);
    SP = Math.sin(cam.pitch); CP = Math.cos(cam.pitch);
    NCX = -SY * CP; NCY = -CY * CP; NCZ = SP;
  }
  function px(x, y) {
    var dx = x - cam.fx, dy = y - cam.fy;
    return cam.cx + (dx * CY - dy * SY) * cam.s;
  }
  function py(x, y, z) {
    var dx = x - cam.fx, dy = y - cam.fy;
    return cam.cy - ((dx * SY + dy * CY) * SP + z * CP) * cam.s;
  }
  function pdepth(x, y, z) {
    var dx = x - cam.fx, dy = y - cam.fy;
    return z * SP - (dx * SY + dy * CY) * CP;
  }

  /* ============================================================
     2. 색
     ============================================================ */
  var C = {
    ground: '#D3DBE6',
    block: '#E9EEF6',
    block2: '#E2E8F2',
    road: '#2B3547',
    roadLine: '#8FA0B8',
    walk: '#C9D3E1',
    plaza: '#E8EDF5',
    tower: '#FFFFFF',
    towerSide: '#F3F6FB',
    glass: '#CBD9EA',
    navy: '#12274C',
    navyDeep: '#0A1730',
    azure: '#6E9BFF',
    lime: '#B8EA38',
    daiso: '#E2683C',
    tree: '#9DB37A',
    treeDark: '#78904F',
    station: '#E6ECF4',
    stationRoof: '#B9C5D6',
    pink: '#EFD9DE',
    bank: '#0C46C4',
    bank2: '#0A379E'
  };

  var N_TOP = [0, 0, 1], N_S = [0, -1, 0], N_N = [0, 1, 0], N_W = [-1, 0, 0], N_E = [1, 0, 0];

  function shadeHex(hex, f) {
    if (hex.charAt(0) !== '#') { return hex; }
    var n = parseInt(hex.slice(1), 16);
    var r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    var g = Math.min(255, Math.round(((n >> 8) & 255) * f));
    var b = Math.min(255, Math.round((n & 255) * f));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  /* ============================================================
     3. 장면 구성
     ============================================================ */
  var flats = [];
  var tags = [];
  var shadows = [];
  var units = [];
  var walkUnits = [];
  var labels = [];
  var wallLabels = [];
  var movers = [];
  var cur = null;

  function flat(pts, fill, o) {
    flats.push({ pts: pts, fill: fill, alpha: o && o.alpha != null ? o.alpha : null });
  }
  function rect(x0, y0, x1, y1, z, fill, o) {
    flat([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], fill, o);
  }
  function unit(dx, dy, dz, toWalk) {
    cur = { faces: [], circles: [], dc: [dx, dy, dz] };
    (toWalk ? walkUnits : units).push(cur);
    return cur;
  }
  function face(pts, fill, n, o) {
    cur.faces.push({ pts: pts, fill: fill, n: n || null, alpha: o && o.alpha != null ? o.alpha : null });
  }
  function box(x0, y0, x1, y1, z0, z1, color, o) {
    o = o || {};
    var ft = o.top == null ? 1 : o.top;
    var fs = o.south == null ? 0.84 : o.south;
    var fw = o.west == null ? 0.73 : o.west;
    var fn = o.north == null ? 0.67 : o.north;
    var fe = o.east == null ? 0.6 : o.east;
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], shadeHex(color, ft), N_TOP, o);
    face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], shadeHex(color, fs), N_S, o);
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shadeHex(color, fn), N_N, o);
    face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], shadeHex(color, fw), N_W, o);
    face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], shadeHex(color, fe), N_E, o);
  }
  function shadow(x0, y0, x1, y1, dx, dy) {
    shadows.push([[x0 + dx, y0 + dy], [x1 + dx, y0 + dy], [x1 + dx, y1 + dy], [x0 + dx, y1 + dy]]);
  }
  function facadeWindows(x0, x1, y, z0, z1, cols, rows, color, seed) {
    var span = x1 - x0;
    if (span < 1.6) { return; }
    var cw = span / cols, rh = (z1 - z0) / rows;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var wx0 = x0 + c * cw + cw * 0.24;
        var wx1 = wx0 + cw * 0.48;
        var wz0 = z0 + r * rh + rh * 0.18;
        var wz1 = wz0 + rh * 0.46;
        var t = (seed * 3 + r * 7 + c * 13) % 7;
        if (t === 2) { continue; }
        face([[wx0, y, wz0], [wx1, y, wz0], [wx1, y, wz1], [wx0, y, wz1]],
          t === 0 ? '#E8F0FA' : color, N_S);
      }
    }
  }
  function building(x0, y0, x1, y1, h, color, o) {
    o = o || {};
    var u = unit((x0 + x1) / 2, (y0 + y1) / 2, h * 0.5);
    box(x0, y0, x1, y1, 0, h, color, o);
    if (o.windows !== false) {
      var cols = Math.max(1, Math.round((x1 - x0) / 3.4));
      var rows = Math.max(1, Math.floor((h - 1.6) / 3.0));
      facadeWindows(x0 + 0.5, x1 - 0.5, y0 - 0.07, 1.7, h - 0.8, cols, rows, o.win || '#FFFFFF', o.seed || 1);
    }
    if (o.roof !== false) {
      box(x0 + 0.4, y0 + 0.4, x1 - 0.4, y1 - 0.4, h, h + 0.5, shadeHex(color, 1.04));
    }
    shadow(x0, y0, x1, y1, 2.0, -1.8);
    return u;
  }
  /* 화면 고정 이름표 (지도 앱처럼 항상 읽히는 라벨) */
  function tag(x, y, z, text, o) { tags.push({ x: x, y: y, z: z, t: text, o: o || {} }); }
  function tree(x, y, z, r) {
    var u = unit(x, y, z * 0.55);
    box(x - 0.26, y - 0.26, x + 0.26, y + 0.26, 0, z * 0.62, '#A6967B');
    u.circles.push({ x: x, y: y, z: z, r: r });
  }
  function wallLabel(x, y, z, text, size, color, align, axis) {
    wallLabels.push({ x: x, y: y, z: z, t: text, size: size, color: color, align: align || 'center', axis: axis || 'x' });
  }
  /* 아파트 동: 세로 발코니 띠와 계단실 띠를 넣어 아파트 실루엣을 만든다 */
  function aptSlab(x0, y0, x1, y1, h, color, seed) {
    var u = unit((x0 + x1) / 2, (y0 + y1) / 2, h * 0.5);
    box(x0, y0, x1, y1, 0, h, color, { top: 1.03, south: 1.0, west: 0.9, east: 0.95 });
    var span = x1 - x0, n = Math.max(3, Math.round(span / 2.6));
    for (var i = 0; i < n; i++) {
      var bx = x0 + 0.6 + (span - 1.2) * (i / n);
      face([[bx, y0 - 0.07, 1.4], [bx + 0.7, y0 - 0.07, 1.4], [bx + 0.7, y0 - 0.07, h - 1.4], [bx, y0 - 0.07, h - 1.4]],
        ((seed + i) % 3 === 0) ? '#C7D4E6' : '#D3DEEC', N_S);
    }
    face([[x0 + span * 0.45, y0 - 0.09, 0.4], [x0 + span * 0.55, y0 - 0.09, 0.4], [x0 + span * 0.55, y0 - 0.09, h], [x0 + span * 0.45, y0 - 0.09, h]],
      '#BFCBDE', N_S);
    box(x0 + 1.2, y0 + 1.2, x0 + 3.6, y0 + 3.4, h, h + 1.6, '#D8E0EC', { top: 1.04 });
    shadow(x0, y0, x1, y1, 2.4, -2.2);
    return u;
  }

  function buildScene() {
    /* ---------- 바닥 ---------- */
    rect(GROUND.x0, GROUND.y0, GROUND.x1, GROUND.y1, 0, C.ground);
    rect(GROUND.x0, -140, GROUND.x1, -34, 0.01, C.block);
    rect(GROUND.x0, -24, GROUND.x1, GROUND.y1, 0.01, C.block);

    /* ---------- 도로: 김포한강9로(남북) / 김포한강8로(동서) ---------- */
    rect(28, GROUND.y0, 40, GROUND.y1, 0.03, C.road);
    rect(GROUND.x0, -34, GROUND.x1, -24, 0.035, C.road);

    /* 차선 */
    for (var ly = GROUND.y0 + 8; ly < GROUND.y1; ly += 9) {
      if (ly > -50 && ly < -10) { continue; }
      rect(33.82, ly, 34.18, ly + 4.6, 0.05, C.roadLine, { alpha: 0.34 });
    }
    for (var lx = GROUND.x0 + 8; lx < GROUND.x1; lx += 9) {
      if (lx > 16 && lx < 54) { continue; }
      rect(lx, -29.2, lx + 4.6, -28.8, 0.05, C.roadLine, { alpha: 0.34 });
    }

    /* 횡단보도: 동측 보도에서 서측 건물로 */
    for (var cwx = 28.7; cwx < 39.4; cwx += 1.7) {
      rect(cwx, -12.6, cwx + 0.85, -4.6, 0.06, '#F7FAFF', { alpha: 0.95 });
    }
    rect(28.4, -16.2, 39.6, -15.5, 0.06, '#F7FAFF', { alpha: 0.7 });

    /* ---------- 보도 ---------- */
    function walkway(x0, y0, x1, y1) {
      var u = unit((x0 + x1) / 2, (y0 + y1) / 2, 0.09, true);
      box(x0, y0, x1, y1, 0, 0.16, C.walk, { top: 1, south: 0.9, west: 0.8 });
      return u;
    }
    walkway(22, -24, 28, 90);
    walkway(40, -24, 46, 90);
    walkway(22, GROUND.y0, 28, -24);
    walkway(40, GROUND.y0, 46, -24);
    walkway(GROUND.x0, -24, 22, -18);
    walkway(46, -24, GROUND.x1, -18);
    walkway(GROUND.x0, -40, 22, -34);
    walkway(46, -40, GROUND.x1, -34);

    /* ---------- 다이소 (센트럴프라자 바로 옆) ---------- */
    var ds = unit(-41, -5, 4.4);
    box(-60, -18, -22, 8, 0, 9.4, '#E9EEF6', { top: 1.02, south: 0.99, west: 0.86, east: 0.92 });
    box(-60.1, -18.12, -21.9, -17.94, 0, 3.2, '#E2683C', { top: 1.04, south: 1.0 });
    box(-60.1, -18.18, -21.9, -17.9, 3.2, 4.7, '#FFFFFF', { top: 1.04, south: 1.0 });
    facadeWindows(-58, -24, -18.06, 5.4, 8.6, 6, 1, '#D2DCEA', 2);
    shadow(-60, -18, -22, 8, 2.2, -2.0);

    /* ---------- 김포센트럴프라자 ---------- */
    var H9 = 33;
    var tw = unit(0, -2, H9 * 0.5);
    box(-22, -18, 22, 14, 0, H9, C.tower, { top: 1, south: 0.99, west: 0.86, east: 0.93 });

    /* 1F 신한은행: 남측(나비마을 방향) */
    box(-21.92, -18.1, 21.92, -17.94, 0, 4.6, '#EAF1FA', { top: 1.02, south: 1.0 });
    face([[-20.4, -18.16, 0.4], [1.0, -18.16, 0.4], [1.0, -18.16, 3.0], [-20.4, -18.16, 3.0]], '#A9C9EC', N_S);
    face([[3.6, -18.16, 0.4], [20.6, -18.16, 0.4], [20.6, -18.16, 3.0], [3.6, -18.16, 3.0]], '#A9C9EC', N_S);
    box(-21.92, -18.22, 21.92, -17.9, 3.0, 4.6, C.bank, { top: 1.05, south: 1.0 });
    box(-21.92, -18.2, 21.92, -17.96, 0, 0.5, C.bank2, { top: 1.03, south: 1.0 });

    /* 1F 신한은행: 동측(김포한강9로 방면) */
    box(21.94, -17.9, 22.1, 13.92, 0, 4.6, '#EAF1FA', { top: 1.02, east: 1.0 });
    face([[22.16, -16.4, 0.4], [22.16, -4.2, 0.4], [22.16, -4.2, 3.0], [22.16, -16.4, 3.0]], '#A9C9EC', N_E);
    face([[22.16, -1.8, 0.4], [22.16, 12.4, 0.4], [22.16, 12.4, 3.0], [22.16, -1.8, 3.0]], '#A9C9EC', N_E);
    box(21.9, -17.9, 22.14, 13.92, 3.0, 4.6, C.bank, { top: 1.05, east: 1.0 });

    /* 층 띠와 창 */
    box(-22.04, -18.06, 22.04, -17.94, 4.6, 5.1, '#CCD5E3', { south: 1.02 });
    var f6 = H9 / 9 * 5 + 0.2;
    box(-22.08, -18.2, 22.08, -17.94, f6, f6 + 1.9, C.lime, { top: 1.06, south: 1.04 });
    var f9 = H9 / 9 * 8;
    box(-22.08, -18.2, 22.08, -17.94, f9, f9 + 1.9, C.navy, { top: 1.06, south: 1.02 });
    facadeWindows(-19, 19, -18.11, 5.5, f6 - 0.5, 8, 3, '#BCCDE3', 3);
    facadeWindows(-19, 19, -18.11, f6 + 2.5, f9 - 0.5, 8, 3, '#BCCDE3', 5);

    /* 옥상 표지 */
    box(-8, -12, 8, 0, H9, H9 + 3.6, C.navy, { top: 1.05, south: 1.02 });
    wallLabel(0, -12.12, H9 + 1.8, '공드림', 2.0, '#D8FA7C', 'center');
    box(13, 2, 20, 10, H9, H9 + 1.2, '#D2DBE8');
    shadow(-22, -18, 22, 14, 2.6, -2.4);

    /* ---------- 북측 상가 (건물 뒤, 역이 보이도록 낮게) ---------- */
    building(-60, 14, -22, 34, 9.6, '#E6ECF5', { seed: 4 });
    building(-16, 16, 22, 34, 8.4, '#DFE7F2', { seed: 5 });
    box(-16.06, 15.72, 21.94, 15.94, 0, 3.4, '#CBD7E8', { top: 1.02, south: 1.0 });


    /* ---------- 동측: 센트럴프라자2, 상가 ---------- */
    building(46, -18, 70, 6, 20.5, '#EDF2F9', { seed: 6 });
    box(46.04, -18.1, 69.96, -17.95, 0, 4.2, '#F2C94C', { top: 1.03, south: 1.0 });
    building(48, 14, 72, 36, 13.5, '#E6ECF5', { seed: 2 });

    /* ---------- 구래역 (김포골드라인 고가역) ---------- */
    var st = unit(20, 54, 7);
    /* 고가 선로 */
    box(GROUND.x0, 52, GROUND.x1, 62, 6.8, 8.0, '#CBD6E5', { top: 1.03, south: 0.92 });
    /* 승강장 */
    box(14, 46, 86, 62, 8.0, 9.2, '#DCE4F0', { top: 1.02 });
    /* 하부 기둥 (도로 위는 비운다) */
    for (var cx1 = 16; cx1 < 84; cx1 += 11) {
      if (cx1 > 22 && cx1 < 46) { continue; }
      box(cx1, 48, cx1 + 1.7, 49.7, 0, 8.0, '#BCC9DA', { top: 1.02 });
      box(cx1, 58.3, cx1 + 1.7, 60, 0, 8.0, '#BCC9DA', { top: 1.02 });
    }
    /* 대합실 */
    box(20, 49, 64, 59, 9.2, 11.6, '#CFE0F2', { top: 1.01, south: 1.0 });
    /* 지붕 */
    box(18, 45.4, 68, 62.4, 11.6, 12.5, C.stationRoof, { top: 1.06 });
    /* 역명 사인 */
    box(20.4, 48.88, 63.6, 49.14, 9.5, 11.0, C.navy, { top: 1.06, south: 1.02 });

    /* 4번 출구: 승강장으로 이어지는 계단실 */
    box(44, 34, 56, 46.4, 0, 8.0, '#E0E8F3', { top: 1.03, south: 0.96, east: 0.9 });
    var ex = unit(48, 29, 3);
    box(42, 24, 54, 34, 0, 5.2, '#F2F7FC', { top: 1.02, south: 0.98 });
    box(41.4, 23.4, 54.6, 34.6, 5.2, 6.2, C.navy, { top: 1.08 });
    face([[42.6, 23.94, 0.2], [53.4, 23.94, 0.2], [53.4, 23.94, 4.7], [42.6, 23.94, 4.7]], '#BBD4EE', N_S);
    box(44.4, 23.76, 51.6, 23.94, 4.75, 5.3, '#FFFFFF', { top: 1.02 });
    wallLabel(48, 23.68, 5.0, '4', 1.5, C.navy, 'center');
    box(42, 22.4, 54, 24, 0, 0.62, '#CFDAE8', { top: 1.02 });
    shadow(42, 24, 54, 34, 1.8, -1.6);

    /* ---------- 나비마을 아파트촌 (건너편 남측) ---------- */
    building(-104, -50, -80, -42, 9.0, '#E4EAF4', { seed: 3 });
    building(-74, -50, -50, -42, 8.4, '#E9EEF6', { seed: 5 });
    building(-44, -50, -20, -42, 9.4, '#E1E8F2', { seed: 4 });
    building(-14, -50, 6, -42, 8.8, '#E6ECF5', { seed: 2 });

    aptSlab(-102, -86, -82, -64, 36, '#C6D2E4', 3);
    aptSlab(-74, -88, -54, -64, 39, '#BFCADD', 5);
    aptSlab(-46, -86, -26, -64, 37, '#CAD5E5', 2);
    aptSlab(-16, -88, 4, -64, 40, '#C4D0E1', 4);

    /* 단지 안 조경과 보행로 */
    rect(-106, -62, 10, -42, 0.02, '#CFE2B9');
    rect(-106, -52, 10, -50, 0.03, '#E4EEDA');
    for (var px2 = -100; px2 < 8; px2 += 15) {
      tree(px2, -56, 3.6, 1.5);
    }

    /* 동측 아파트 (구래역 방면) */
    aptSlab(48, -80, 80, -60, 33, '#C2CEE0', 5);
    building(48, -48, 76, -42, 8.6, '#E4EAF4', { seed: 4 });

    /* ---------- 가로수 ---------- */
    [[-96, -37.6], [-70, -37.6], [-44, -37.6], [-18, -37.6], [4, -37.6], [54, -37.6], [76, -37.6],
      [25, 22], [25, 44], [43, 10], [43, -2]]
      .forEach(function (p, i) { tree(p[0], p[1], 3.8 + (i % 3) * 0.45, 1.5 + (i % 2) * 0.25); });

    /* ---------- 신호등 ---------- */
    [[43.4, -22.6], [26.6, -42]].forEach(function (p) {
      var u2 = unit(p[0], p[1], 2.2);
      box(p[0] - 0.2, p[1] - 0.2, p[0] + 0.2, p[1] + 0.2, 0, 4.4, '#AEBACA');
      box(p[0] - 0.4, p[1] - 1.5, p[0] + 0.4, p[1] - 0.2, 3.5, 4.4, '#2E394D');
      u2.circles.push({ x: p[0], y: p[1] - 1.1, z: 4.0, r: 0.32, c1: '#B8EA38', c2: '#8CBB1B' });
    });

    /* ---------- 차량 ---------- */
    var car1 = unit(37.2, 20, 0.8);
    movers.push({ u: car1, axis: 'y', x: 37.2, y: 20, dir: 1, speed: 8.4, color: '#3E5C79', len: 5.2, w: 2.1, h: 1.5 });
    var car2 = unit(30.8, -32, 0.8);
    movers.push({ u: car2, axis: 'y', x: 30.8, y: -32, dir: -1, speed: 6.8, color: '#8B95A6', len: 4.9, w: 2.0, h: 1.45 });
    var bus1 = unit(-64, -31.4, 1.6);
    movers.push({ u: bus1, axis: 'x', x: -64, y: -31.4, dir: 1, speed: 5.6, color: '#2F5E49', len: 9.6, w: 2.5, h: 2.8 });

    /* ---------- 주변 시가지: 큰길을 따라 이어지는 상가와 아파트 ---------- */
    var shopT = ['#E0E7F1', '#D8E1ED', '#E4EAF3'];
    /* 8로 북측 상가 (다이소에서 서쪽으로) */
    [[-108, -18, -64, 2], [-144, -18, -112, 4], [-178, -18, -148, 2],
      [-212, -18, -182, 4], [-248, -18, -216, 2]]
      .forEach(function (b, i) {
        building(b[0], b[1], b[2], b[3], 7.8 + (i % 3) * 2.2, shopT[i % 3], { windows: false, seed: i + 2 });
      });
    /* 그 뒤 오피스 블록 */
    [[-108, 10, -64, 34, 15.5], [-144, 8, -112, 36, 19], [-178, 12, -148, 34, 13.6],
      [-212, 8, -182, 36, 17], [-248, 10, -216, 34, 14.4]]
      .forEach(function (b, i) {
        building(b[0], b[1], b[2], b[3], b[4], shopT[(i + 1) % 3], { windows: false, seed: i + 5 });
      });
    /* 8로 남측: 나비마을 단지가 서쪽으로 이어짐 */
    [[-248, -50, -214, -42, 14], [-208, -50, -176, -42, 13], [-170, -50, -140, -42, 15],
      [-134, -50, -106, -42, 13]]
      .forEach(function (b, i) {
        building(b[0], b[1], b[2], b[3], b[4], shopT[i % 3], { windows: false, seed: i + 3 });
      });
    [[-248, -78, -222, -54, 34], [-214, -74, -188, -54, 30], [-180, -80, -154, -56, 38], [-146, -76, -120, -54, 32]]
      .forEach(function (b, i) { aptSlab(b[0], b[1], b[2], b[3], b[4], '#C7D3E4', i + 1); });

    /* 9로 동측 북쪽 상가 */
    [[74, -18, 104, 4], [108, -18, 138, 2], [142, -18, 172, 4], [176, -18, 206, 2]]
      .forEach(function (b, i) {
        building(b[0], b[1], b[2], b[3], 9.4 + (i % 3) * 2.6, shopT[i % 3], { windows: false, seed: i + 7 });
      });
    [[108, 10, 138, 38, 20], [142, 12, 172, 36, 14], [176, 12, 204, 38, 16]]
      .forEach(function (b, i) {
        building(b[0], b[1], b[2], b[3], b[4], shopT[(i + 2) % 3], { windows: false, seed: i + 9 });
      });
    /* 8로 남측 동쪽 아파트 */
    [[84, -70, 112, -52, 32], [116, -74, 144, -56, 36], [148, -68, 176, -50, 30]]
      .forEach(function (b, i) { aptSlab(b[0], b[1], b[2], b[3], b[4], '#C4D0E1', i + 2); });
    [[84, -50, 120, -42, 12], [124, -50, 160, -42, 13]]
      .forEach(function (b, i) {
        building(b[0], b[1], b[2], b[3], b[4], shopT[i % 3], { windows: false, seed: i + 11 });
      });

    /* 역 뒤쪽 블록 */
    [[-104, 76, -68, 94, 12], [-60, 76, -24, 94, 15], [62, 74, 96, 92, 18], [100, 76, 134, 94, 12]]
      .forEach(function (b, i) {
        building(b[0], b[1], b[2], b[3], b[4], shopT[(i + 1) % 3], { windows: false, seed: i + 13 });
      });

    /* ---------- 바닥 글자 ---------- */
    labels.push({ t: '김포한강9로', x: 34, y: 16, z: 0.07, axis: 'y', px: 10.5, color: 'rgba(214,224,238,.62)' });
    labels.push({ t: '김포한강8로', x: -80, y: -29, z: 0.07, axis: 'x', px: 10.5, color: 'rgba(214,224,238,.62)' });
    labels.push({ t: '김포한강8로', x: 62, y: -29, z: 0.07, axis: 'x', px: 10.5, color: 'rgba(214,224,238,.62)' });

    /* ---------- 화면 고정 이름표 ---------- */
    tag(-4, -18.3, 3.9, '1F 신한은행', { px: 10, color: '#FFFFFF', bg: '#0C46C4', line: '#0A379E', dx: 0, dy: 0 });
    tag(-34, -40.4, 6, '나비마을 아파트촌', { px: 10.5, color: '#16274A', bg: 'rgba(255,255,255,.97)', line: 'rgba(22,39,74,.16)', dx: 0, dy: 12 });
    tag(50, 48, 13.4, '구래역', { px: 10.5, color: '#16274A', bg: 'rgba(255,255,255,.97)', line: 'rgba(22,39,74,.16)', dx: 22, dy: -10 });
  }

  function buildCar(m, dt) {
    var vert = m.axis === 'y';
    if (vert) {
      m.y += m.dir * m.speed * dt;
      if (m.dir > 0 && m.y > GROUND.y1 + 12) { m.y = GROUND.y0 - 12; }
      if (m.dir < 0 && m.y < GROUND.y0 - 12) { m.y = GROUND.y1 + 12; }
    } else {
      m.x += m.dir * m.speed * dt;
      if (m.dir > 0 && m.x > GROUND.x1 + 12) { m.x = GROUND.x0 - 12; }
      if (m.dir < 0 && m.x < GROUND.x0 - 12) { m.x = GROUND.x1 + 12; }
    }
    var u = m.u;
    u.faces.length = 0;
    cur = u;
    u.dc[0] = m.x; u.dc[1] = m.y; u.dc[2] = m.h * 0.5;
    var hl = m.len / 2, hw = m.w / 2;
    var x0 = m.x - (vert ? hw : hl), x1 = m.x + (vert ? hw : hl);
    var y0 = m.y - (vert ? hl : hw), y1 = m.y + (vert ? hl : hw);
    box(x0, y0, x1, y1, 0.14, m.h, m.color, { top: 1.1, south: 0.86, west: 0.74 });
    var inx = vert ? 0.15 : m.len * 0.24;
    var iny = vert ? m.len * 0.24 : 0.15;
    box(x0 + inx, y0 + iny, x1 - inx, y1 - iny, m.h, m.h + 0.55, '#D9E6F5', { top: 1.05 });
  }

  /* ============================================================
     4. 렌더링
     ============================================================ */
  function drawFace(f) {
    var n = f.n;
    if (n) {
      if (n[0] * NCX + n[1] * NCY + n[2] * NCZ <= 0.0001) { return; }
    }
    var p = f.pts, i, X, Y;
    ctx.beginPath();
    X = px(p[0][0], p[0][1]);
    Y = py(p[0][0], p[0][1], p[0][2]);
    ctx.moveTo(X, Y);
    for (i = 1; i < p.length; i++) {
      ctx.lineTo(px(p[i][0], p[i][1]), py(p[i][0], p[i][1], p[i][2]));
    }
    ctx.closePath();
    if (f.alpha != null) { ctx.globalAlpha = f.alpha; }
    ctx.fillStyle = f.fill;
    ctx.fill();
    ctx.globalAlpha = 1;
    if (f.n) {
      ctx.strokeStyle = 'rgba(26,42,68,.11)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  }

  function drawFlat(f) {
    var p = f.pts, i;
    ctx.beginPath();
    ctx.moveTo(px(p[0][0], p[0][1]), py(p[0][0], p[0][1], p[0][2]));
    for (i = 1; i < p.length; i++) {
      ctx.lineTo(px(p[i][0], p[i][1]), py(p[i][0], p[i][1], p[i][2]));
    }
    ctx.closePath();
    if (f.alpha != null) { ctx.globalAlpha = f.alpha; }
    ctx.fillStyle = f.fill;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawBackdrop() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#FBFCFE');
    g.addColorStop(0.42, '#F1F4F9');
    g.addColorStop(1, '#E4E9F2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawShadows() {
    ctx.fillStyle = 'rgba(18,39,76,0.08)';
    for (var i = 0; i < shadows.length; i++) {
      var p = shadows[i];
      ctx.beginPath();
      ctx.moveTo(px(p[0][0], p[0][1]), py(p[0][0], p[0][1], 0.1));
      for (var k = 1; k < p.length; k++) {
        ctx.lineTo(px(p[k][0], p[k][1]), py(p[k][0], p[k][1], 0.1));
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  /* ---------- 경로 ---------- */
  var segLen = [];
  (function () {
    for (var i = 0; i < ROUTE.length - 1; i++) {
      var dx = ROUTE[i + 1][0] - ROUTE[i][0];
      var dy = ROUTE[i + 1][1] - ROUTE[i][1];
      segLen.push(Math.sqrt(dx * dx + dy * dy));
    }
  })();
  var ROUTE_LEN = segLen.reduce(function (a, b) { return a + b; }, 0);
  var CROSS_D = segLen[0];
  var ACROSS_D = CROSS_D + segLen[1];
  var STEP_D = [CROSS_D, ACROSS_D];

  var sim = { on: false, done: false, t: 0, dist: 0 };
  var TIMELINE = [
    { t: 0.0, d: 0 }, { t: 3.0, d: CROSS_D }, { t: 4.0, d: CROSS_D },
    { t: 6.0, d: ACROSS_D }, { t: 6.8, d: ACROSS_D }, { t: 9.4, d: ROUTE_LEN }
  ];
  var SIM_END = 10.0;

  function pointAt(d) {
    var acc = 0;
    for (var i = 0; i < segLen.length; i++) {
      if (d <= acc + segLen[i] || i === segLen.length - 1) {
        var t = segLen[i] ? Math.max(0, Math.min(1, (d - acc) / segLen[i])) : 0;
        return [
          ROUTE[i][0] + (ROUTE[i + 1][0] - ROUTE[i][0]) * t,
          ROUTE[i][1] + (ROUTE[i + 1][1] - ROUTE[i][1]) * t
        ];
      }
      acc += segLen[i];
    }
    return ROUTE[ROUTE.length - 1];
  }

  function routeTo(limit) {
    var pts = [], acc = 0, i;
    pts.push([ROUTE[0][0], ROUTE[0][1]]);
    if (limit == null) {
      for (i = 1; i < ROUTE.length; i++) { pts.push(ROUTE[i]); }
      return pts;
    }
    for (i = 0; i < segLen.length; i++) {
      if (limit >= acc + segLen[i]) {
        pts.push(ROUTE[i + 1]);
        acc += segLen[i];
      } else {
        var t = Math.max(0, (limit - acc) / segLen[i]);
        pts.push([
          ROUTE[i][0] + (ROUTE[i + 1][0] - ROUTE[i][0]) * t,
          ROUTE[i][1] + (ROUTE[i + 1][1] - ROUTE[i][1]) * t
        ]);
        return pts;
      }
    }
    return pts;
  }

  function strokePath(pts, z) {
    ctx.beginPath();
    ctx.moveTo(px(pts[0][0], pts[0][1]), py(pts[0][0], pts[0][1], z));
    for (var i = 1; i < pts.length; i++) {
      ctx.lineTo(px(pts[i][0], pts[i][1]), py(pts[i][0], pts[i][1], z));
    }
  }

  function drawRoute(now) {
    var z = 0.3;
    var k = cam.s / baseScale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(18,39,76,0.18)';
    ctx.lineWidth = Math.max(5, 16 * k);
    ctx.stroke();

    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(184,234,56,0.35)';
    ctx.lineWidth = Math.max(9, 28 * k);
    ctx.stroke();

    strokePath(routeTo(null), z);
    ctx.strokeStyle = '#A8DB2B';
    ctx.lineWidth = Math.max(5, 15 * k);
    ctx.stroke();

    strokePath(routeTo(null), z);
    ctx.strokeStyle = '#26340A';
    ctx.lineWidth = Math.max(2.2, 6.5 * k);
    ctx.stroke();

    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1.4, 3 * k);
    if (ctx.setLineDash) {
      ctx.setLineDash([Math.max(2, 5 * k), Math.max(7, 14 * k)]);
      ctx.lineDashOffset = -(now * 0.03) % 1000;
    }
    ctx.stroke();
    if (ctx.setLineDash) { ctx.setLineDash([]); }

    if (sim.on && sim.dist > 0.2) {
      var pts = routeTo(sim.dist);
      strokePath(pts, z + 0.02);
      ctx.strokeStyle = 'rgba(184,234,56,0.55)';
      ctx.lineWidth = Math.max(7, 24 * k);
      ctx.stroke();
      strokePath(pts, z + 0.03);
      ctx.strokeStyle = '#5E8400';
      ctx.lineWidth = Math.max(3, 9 * k);
      ctx.stroke();
    }
  }

  function drawMarker(now) {
    if (!sim.on && sim.dist <= 0) { return; }
    var k = cam.s / baseScale;
    var p = pointAt(sim.dist);
    var X = px(p[0], p[1]), Y = py(p[0], p[1], 0.35);
    var pulse = 1 + Math.sin(now * 0.006) * 0.16;
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(7, 15 * k) * pulse, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(184,234,56,0.35)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(5, 9.4 * k), 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(3.2, 7 * k), 0, Math.PI * 2);
    ctx.fillStyle = '#26340A';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(1.7, 3 * k), 0, Math.PI * 2);
    ctx.fillStyle = '#B8EA38';
    ctx.fill();
  }

  function drawLabels() {
    for (var i = 0; i < labels.length; i++) {
      var L = labels[i];
      var X = px(L.x, L.y), Y = py(L.x, L.y, L.z);
      if (X < -140 || X > W + 140 || Y < -80 || Y > H + 80) { continue; }
      var ax = L.axis === 'x' ? [CY, -SY * SP] : [-SY, -CY * SP];
      var ang = Math.atan2(ax[1], ax[0]);
      var kk = cam.s / baseScale;
      var size = Math.max(8, L.px ? L.px * kk : L.size * cam.s);
      ctx.save();
      ctx.translate(X, Y);
      ctx.rotate(ang);
      ctx.font = '800 ' + size.toFixed(1) + 'px Pretendard, "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (L.halo) {
        ctx.lineWidth = Math.max(2, size * 0.28);
        ctx.strokeStyle = L.halo;
        ctx.lineJoin = 'round';
      }
      ctx.fillStyle = L.color;
      var chars = L.t.split('');
      var widths = chars.map(function (c) { return ctx.measureText(c).width; });
      var total = widths.reduce(function (a, b) { return a + b; }, 0) + (chars.length - 1) * size * 0.16;
      var cx0 = -total / 2;
      for (var c2 = 0; c2 < chars.length; c2++) {
        if (L.halo) { ctx.strokeText(chars[c2], cx0 + widths[c2] / 2, 0); }
        ctx.fillText(chars[c2], cx0 + widths[c2] / 2, 0);
        cx0 += widths[c2] + size * 0.16;
      }
      ctx.restore();
    }
  }

  function drawWallLabels() {
    if (cam.s < 2.3) { return; }
    var angX = Math.atan2(-SY * SP, CY);
    var angY = Math.atan2(-CY * SP, -SY);
    for (var i = 0; i < wallLabels.length; i++) {
      var L = wallLabels[i];
      var X = px(L.x, L.y), Y = py(L.x, L.y, L.z);
      if (X < -160 || X > W + 160 || Y < -100 || Y > H + 100) { continue; }
      var size = Math.max(6, L.size * cam.s);
      ctx.save();
      ctx.translate(X, Y);
      ctx.rotate(L.axis === 'y' ? angY : angX);
      ctx.font = '800 ' + size.toFixed(1) + 'px Pretendard, "Noto Sans KR", sans-serif';
      ctx.textAlign = L.align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = L.color;
      ctx.fillText(L.t, 0, 0);
      ctx.restore();
    }
  }

  function roundBox(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawTags(dt) {
    for (var i = 0; i < tags.length; i++) {
      var T = tags[i], o = T.o;
      var X = px(T.x, T.y), Y = py(T.x, T.y, T.z);
      if (X < -60 || X > W + 60 || Y < -30 || Y > H + 30) { continue; }
      var fz = o.px || 10;
      ctx.font = '900 ' + fz + 'px Pretendard, "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var tw2 = ctx.measureText(T.t).width;
      var bw = tw2 + 15, bh = fz + 9;
      var ndx = o.dx || 0, ndy = o.dy || 0;
      var bx = X + ndx - bw / 2, by = Y + ndy - bh / 2;
      if (o.leader) {
        ctx.beginPath();
        ctx.moveTo(X, Y);
        ctx.lineTo(X + ndx, Y + ndy);
        ctx.strokeStyle = o.bg || '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(X, Y, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = o.bg || '#fff';
        ctx.fill();
      }
      ctx.save();
      ctx.shadowColor = 'rgba(17,24,39,.2)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 2;
      roundBox(bx, by, bw, bh, bh / 2);
      ctx.fillStyle = o.bg || 'rgba(255,255,255,.97)';
      ctx.fill();
      ctx.restore();
      if (o.line) {
        roundBox(bx, by, bw, bh, bh / 2);
        ctx.strokeStyle = o.line;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.fillStyle = o.color || '#14213A';
      ctx.fillText(T.t, bx + bw / 2, by + bh / 2 + 0.5);
    }
  }

  /* 실제 방향을 보여주는 작은 나침반 (북쪽 = 화면 위 기준으로 회전) */
  function drawCompass() {
    if (W < 240) { return; }
    var r = 13, cx = W - 30, cy = 84;
    var nx = -SY, ny = -CY * SP;
    var len = Math.sqrt(nx * nx + ny * ny) || 1;
    nx /= len; ny /= len;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(17,24,39,.12)';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - nx * r * 0.55, cy - ny * r * 0.55);
    ctx.lineTo(cx + nx * r * 0.82, cy + ny * r * 0.82);
    ctx.strokeStyle = '#12274C';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + nx * r * 0.82, cy + ny * r * 0.82, 2.1, 0, Math.PI * 2);
    ctx.fillStyle = '#B8EA38';
    ctx.fill();
    ctx.font = '900 8.5px Pretendard, ' + '"Noto Sans KR", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#3F4E66';
    ctx.fillText('N', cx - nx * (r + 2), cy - ny * (r + 2));
    ctx.restore();
  }

  function edgeFog() {
    var fw = W * 0.10, fh = H * 0.10, g;
    g = ctx.createLinearGradient(0, 0, fw, 0);
    g.addColorStop(0, 'rgba(244,246,250,0.9)'); g.addColorStop(1, 'rgba(244,246,250,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, fw, H);
    g = ctx.createLinearGradient(W, 0, W - fw, 0);
    g.addColorStop(0, 'rgba(241,244,249,0.9)'); g.addColorStop(1, 'rgba(241,244,249,0)');
    ctx.fillStyle = g; ctx.fillRect(W - fw, 0, fw, H);
    g = ctx.createLinearGradient(0, 0, 0, fh);
    g.addColorStop(0, 'rgba(251,252,254,0.92)'); g.addColorStop(1, 'rgba(251,252,254,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, fh);
    g = ctx.createLinearGradient(0, H, 0, H - fh * 1.5);
    g.addColorStop(0, 'rgba(228,233,242,0.92)'); g.addColorStop(1, 'rgba(228,233,242,0)');
    ctx.fillStyle = g; ctx.fillRect(0, H - fh * 1.5, W, fh * 1.5);
  }

  function drawUnitsOf(list) {
    var i, u;
    for (i = 0; i < list.length; i++) {
      u = list[i];
      u._d = pdepth(u.dc[0], u.dc[1], u.dc[2]);
    }
    list.sort(function (a, b) { return a._d - b._d; });
    for (i = 0; i < list.length; i++) {
      u = list[i];
      var f, fcs = u.faces;
      for (f = 0; f < fcs.length; f++) { drawFace(fcs[f]); }
      for (f = 0; f < u.circles.length; f++) {
        var cc = u.circles[f];
        var X = px(cc.x, cc.y), Y = py(cc.x, cc.y, cc.z);
        var r = cc.r * cam.s;
        var g2 = ctx.createRadialGradient(X - r * 0.35, Y - r * 0.4, r * 0.1, X, Y, r);
        if (cc.c1) {
          g2.addColorStop(0, cc.c1);
          g2.addColorStop(1, cc.c2 || cc.c1);
        } else {
          g2.addColorStop(0, '#B7CFA0');
          g2.addColorStop(0.62, C.tree);
          g2.addColorStop(1, C.treeDark);
        }
        ctx.beginPath();
        ctx.arc(X, Y, Math.max(1, r), 0, Math.PI * 2);
        ctx.fillStyle = g2;
        ctx.fill();
      }
    }
  }

  function render(now) {
    prepCam();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawBackdrop();
    for (var i = 0; i < flats.length; i++) { drawFlat(flats[i]); }
    drawShadows();
    drawUnitsOf(walkUnits);
    drawRoute(now);
    drawUnitsOf(units);
    drawWallLabels();
    drawMarker(now);
    drawLabels();
    drawTags();
    drawCompass();
    edgeFog();
    updatePins();
    if (openPin) { placeBubble(openPin); }
  }

  /* ============================================================
     5. 핀
     ============================================================ */
  var PINS = [
    {
      id: 'exit', x: 48, y: 22, z: 7.4, n: '1',
      label: '구래역 4번 출구', tag: '출발',
      title: '구래역 4번 출구',
      desc: '김포골드라인 구래역 4번 출구입니다. 출구에서 나와 김포한강9로 동측 보도를 따라 남쪽으로 내려온 뒤, 횡단보도를 건너면 됩니다. 도보 약 6분, 346m입니다.'
    },
    {
      id: 'cross', x: 33, y: -8, z: 0.7, n: '2',
      label: '횡단보도', tag: '2단계',
      title: '김포한강9로 횡단보도',
      desc: '김포한강9로를 신호에 맞춰 건넙니다. 길 건너편에 신한은행이 있는 김포센트럴프라자와 그 뒤로 나비마을 아파트촌이 보입니다.'
    },
    {
      id: 'daiso', x: -52, y: -18.6, z: 10.4, n: '3', compact: true,
      label: '다이소', tag: '이정표',
      title: '다이소 구래점',
      desc: '다이소 건물 바로 옆이 김포센트럴프라자입니다. 1층 신한은행이 있어 건물을 찾기 쉽습니다.'
    },
    {
      id: 'tower', x: -8, y: -18, z: 37.2, n: '4',
      label: '김포센트럴프라자', tag: '도착',
      title: '김포센트럴프라자 6F, 9F',
      desc: '6층 606호 공드림, 9층 904호, 905호 목동키입니다. 1층 신한은행이 있는 건물이며, 엘리베이터로 올라오시면 됩니다.'
    }
  ];

  var openPin = null;

  function pinById(id) {
    for (var i = 0; i < PINS.length; i++) { if (PINS[i].id === id) { return PINS[i]; } }
    return null;
  }

  function updatePins() {
    for (var i = 0; i < PINS.length; i++) {
      var p = PINS[i], el = p.el;
      if (!el) { continue; }
      var X = px(p.x, p.y), Y = py(p.x, p.y, p.z);
      var inside = X > -24 && X < W + 24 && Y > -24 && Y < H + 24;
      var cx2 = Math.max(4, Math.min(W - 4, X));
      var cy2 = Math.max(4, Math.min(H - 4, Y));
      el.style.transform = 'translate3d(' + cx2.toFixed(1) + 'px,' + cy2.toFixed(1) + 'px,0)';
      el.style.visibility = inside ? 'visible' : 'hidden';
    }
  }

  function placeBubble(p) {
    if (!bubble) { return; }
    var X = px(p.x, p.y), Y = py(p.x, p.y, p.z);
    var bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    bubble.classList.remove('side', 'sheet');
    if (W < 700) {
      bubble.classList.add('sheet');
      stage.classList.add('bubble-open');
      bubble.style.left = '10px';
      bubble.style.top = Math.max(58, H - bh - 12) + 'px';
      return;
    }
    stage.classList.remove('bubble-open');
    var left = X - bw / 2;
    var top = Y - bh - 26;
    if (top < pads.t - 4) {
      var gx = X + 78;
      if (gx + bw > W - 10) { gx = X - 78 - bw; }
      left = gx;
      top = Math.max(pads.t + 2, Math.min(H - bh - 96, Y - bh * 0.4));
      bubble.classList.add('side');
    } else {
      left = Math.max(12, Math.min(W - bw - 12, left));
      var ax = Math.max(20, Math.min(bw - 20, X - left));
      bubble.style.setProperty('--ax', ax + 'px');
    }
    left = Math.max(10, Math.min(W - bw - 10, left));
    bubble.style.left = left + 'px';
    bubble.style.top = top + 'px';
  }

  function openPinBubble(p, focus) {
    openPin = p;
    for (var i = 0; i < PINS.length; i++) {
      PINS[i].el.classList.toggle('is-active', PINS[i] === p);
    }
    bubble.querySelector('.bubble-tag').textContent = p.tag;
    bubble.querySelector('.bubble-title').textContent = p.title;
    bubble.querySelector('.bubble-desc').textContent = p.desc;
    bubble.classList.add('show');
    bubble.setAttribute('aria-hidden', 'false');
    placeBubble(p);
    if (focus !== false) {
      goal.fx = p.x; goal.fy = p.y;
      goal.cx = focusCx; goal.cy = focusCy;
      goal.zoom = Math.min(2.5, Math.max(1.5, cam.zoom));
      goal.pitch = Math.min(0.72, Math.max(0.44, view.pitch));
    }
  }

  function closeBubble() {
    openPin = null;
    stage.classList.remove('bubble-open');
    if (bubble) {
      bubble.classList.remove('show');
      bubble.setAttribute('aria-hidden', 'true');
    }
    for (var i = 0; i < PINS.length; i++) { PINS[i].el.classList.remove('is-active'); }
  }

  function resetView(keepSim) {
    closeBubble();
    if (!keepSim) { stopSim(); }
    goal.fx = (FIT.x0 + FIT.x1) / 2;
    goal.fy = (FIT.y0 + FIT.y1) / 2;
    goal.cx = baseCx; goal.cy = baseCy;
    goal.zoom = 1;
    view.yaw = baseYaw; view.pitch = basePitch;
    goal.yaw = baseYaw; goal.pitch = basePitch;
  }

  /* ============================================================
     6. 카메라 조작
     ============================================================ */
  var drag = null, inertia = 0, lastInteract = 0;
  var hoverX = 0, hoverY = 0;
  var pointers = {};
  var pinch = null;

  function onDown(e) {
    if (e.target.closest('button, a, .map-bubble')) { return; }
    lastInteract = Date.now();
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(pointers);
    if (ids.length === 2) {
      var a = pointers[ids[0]], b = pointers[ids[1]];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: cam.zoom };
      drag = null;
      return;
    }
    drag = {
      id: e.pointerId, x: e.clientX, y: e.clientY,
      yaw: view.yaw, pitch: view.pitch
    };
    stage.classList.add('is-dragging');
    if (stage.setPointerCapture) {
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    if (hintEl) { hintEl.classList.add('is-off'); }
  }

  function onMove(e) {
    if (pointers[e.pointerId]) { pointers[e.pointerId] = { x: e.clientX, y: e.clientY }; }
    if (pinch && Object.keys(pointers).length >= 2) {
      var ids = Object.keys(pointers);
      var a = pointers[ids[0]], b = pointers[ids[1]];
      var d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 10 && pinch.d > 10) {
        goal.zoom = Math.max(1, Math.min(3, pinch.zoom * (d / pinch.d)));
      }
      return;
    }
    if (drag && drag.id === e.pointerId) {
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      view.yaw = Math.max(baseYaw - YAW_RANGE, Math.min(baseYaw + YAW_RANGE, drag.yaw + dx * 0.0042));
      view.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, drag.pitch - dy * 0.0034));
      goal.yaw = view.yaw;
      goal.pitch = view.pitch;
      inertia = dx * 0.00016;
      return;
    }
    if (e.pointerType === 'mouse') {
      var r = stage.getBoundingClientRect();
      hoverX = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
      hoverY = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
      lastInteract = Date.now();
      if (hintEl) { hintEl.classList.add('is-off'); }
    }
  }

  function onUp(e) {
    delete pointers[e.pointerId];
    if (drag && drag.id === e.pointerId) {
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < 6 && openPin) {
        closeBubble();
      }
      drag = null;
      stage.classList.remove('is-dragging');
    }
    if (Object.keys(pointers).length < 2) { pinch = null; }
  }

  function onLeave() {
    hoverX = 0; hoverY = 0;
  }

  function onWheel(e) {
    e.preventDefault();
    var z = goal.zoom * Math.exp(-e.deltaY * 0.0013);
    goal.zoom = Math.max(1, Math.min(3, z));
    lastInteract = Date.now();
    if (hintEl) { hintEl.classList.add('is-off'); }
  }

  /* ============================================================
     7. 길안내 시뮬레이션
     ============================================================ */
  var STEP_TEXT = [
    '구래역 4번 출구에서 나와 김포한강9로 동측 보도를 따라 남쪽으로 내려옵니다.',
    '김포한강9로 횡단보도를 건너 신한은행이 있는 쪽으로 이동합니다.',
    '김포센트럴프라자 도착. 길 건너편이 나비마을 아파트촌입니다.'
  ];
  var IDLE_TEXT = '구래역 4번 출구에서 346m, 도보 약 6분 거리입니다.';
  var DONE_TEXT = '도착했습니다. 1층 신한은행이 있는 김포센트럴프라자입니다. 엘리베이터로 6층 공드림, 9층 목동키에 오르시면 됩니다.';

  function simDist(t) {
    for (var i = 0; i < TIMELINE.length - 1; i++) {
      var a = TIMELINE[i], b = TIMELINE[i + 1];
      if (t <= b.t || i === TIMELINE.length - 2) {
        var k = b.t === a.t ? 1 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
        return a.d + (b.d - a.d) * k;
      }
    }
    return ROUTE_LEN;
  }

  function setStepUI(step) {
    for (var i = 0; i < simSteps.length; i++) {
      var s = parseInt(simSteps[i].getAttribute('data-step'), 10);
      simSteps[i].classList.toggle('on', s === step);
      simSteps[i].classList.toggle('done', s < step);
    }
  }

  function startSim() {
    sim.on = true;
    sim.done = false;
    sim.t = 0;
    sim.dist = 0;
    closeBubble();
    if (simBtnLabel) { simBtnLabel.textContent = '안내 중'; }
    if (simBtn) { simBtn.classList.add('is-playing'); }
    goal.zoom = Math.min(2.2, Math.max(1.5, cam.zoom));
    goal.pitch = 0.52;
    view.pitch = 0.52;
    setStepUI(1);
    if (simText) {
      simText.textContent = STEP_TEXT[0];
      simText.classList.add('is-live');
    }
  }

  function stopSim() {
    sim.on = false;
    sim.done = false;
    sim.t = 0;
    sim.dist = 0;
    if (simBtn) { simBtn.classList.remove('is-playing'); }
    if (simBtnLabel) { simBtnLabel.textContent = '도보 6분 입체 길안내 시작'; }
    setStepUI(0);
    if (simText) {
      simText.textContent = IDLE_TEXT;
      simText.classList.remove('is-live');
    }
  }

  function finishSim() {
    sim.on = false;
    sim.done = true;
    sim.dist = ROUTE_LEN;
    if (simBtnLabel) { simBtnLabel.textContent = '다시 보기'; }
    if (simBtn) { simBtn.classList.remove('is-playing'); }
    if (simText) { simText.textContent = DONE_TEXT; }
    setStepUI(4);
    var p = pinById('tower');
    if (p) {
      goal.fx = p.x; goal.fy = p.y;
      goal.cx = focusCx; goal.cy = focusCy;
      goal.zoom = 2.3;
      goal.pitch = 0.48;
    }
  }

  function tickSim(dt) {
    if (!sim.on) { return; }
    sim.t += dt;
    sim.dist = simDist(sim.t);
    var step = sim.dist <= STEP_D[0] ? 1 : (sim.dist <= STEP_D[1] ? 2 : 3);
    setStepUI(step);
    if (simText) { simText.textContent = STEP_TEXT[step - 1]; }

    var p = pointAt(sim.dist);
    goal.fx = p[0];
    goal.fy = p[1];
    goal.cx = focusCx;
    goal.cy = focusCy;
    if (sim.t > SIM_END) { finishSim(); }
  }

  /* ============================================================
     8. 루프와 초기화
     ============================================================ */
  function fit() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    if (!W || !H) { return; }
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';

    if (W >= 900) { pads = { l: 56, r: 56, t: 62, b: 104 }; }
    else if (W >= 620) { pads = { l: 36, r: 36, t: 56, b: 110 }; }
    else { pads = { l: 10, r: 10, t: 52, b: 122 }; }

    var ratio = W / Math.max(1, H);
    if (ratio >= 1.7) { FIT = FIT_WIDE; baseYaw = -0.33; basePitch = 0.52; }
    else if (ratio >= 1.15) { FIT = FIT_MID; baseYaw = -0.36; basePitch = 0.58; }
    else { FIT = FIT_TALL; baseYaw = -0.24; basePitch = 0.68; }
    var cyw = Math.cos(baseYaw), syw = Math.sin(baseYaw);
    var spw = Math.sin(basePitch), cpw = Math.cos(basePitch);
    var fx = (FIT.x0 + FIT.x1) / 2, fy = (FIT.y0 + FIT.y1) / 2;
    var xs = [FIT.x0, FIT.x1], ys = [FIT.y0, FIT.y1], zs = [0, FIT.z1];
    var minA = 1e9, maxA = -1e9, minB = 1e9, maxB = -1e9;
    for (var i = 0; i < 2; i++) {
      for (var j = 0; j < 2; j++) {
        for (var k = 0; k < 2; k++) {
          var dx = xs[i] - fx, dy = ys[j] - fy;
          var a = dx * cyw - dy * syw;
          var b = dx * syw + dy * cyw;
          var sy = -(b * spw + zs[k] * cpw);
          if (a < minA) { minA = a; } if (a > maxA) { maxA = a; }
          if (sy < minB) { minB = sy; } if (sy > maxB) { maxB = sy; }
        }
      }
    }
    var spanW = Math.max(1, maxA - minA), spanH = Math.max(1, maxB - minB);
    var availW = Math.max(40, W - pads.l - pads.r);
    var availH = Math.max(40, H - pads.t - pads.b);
    baseScale = Math.min(availW / spanW, availH / spanH);
    if (W < 640) { baseScale *= 1.06; }
    baseCx = pads.l + availW / 2 - ((minA + maxA) / 2) * baseScale;
    baseCy = pads.t + availH / 2 - ((minB + maxB) / 2) * baseScale;
    focusCx = pads.l + availW / 2;
    focusCy = pads.t + availH / 2;

    cam.fx = fx; cam.fy = fy;
    if (!openPin && !sim.on) {
      goal.fx = fx; goal.fy = fy;
      goal.cx = baseCx; goal.cy = baseCy;
      if (!drag) {
        view.yaw = baseYaw; view.pitch = basePitch;
        goal.yaw = baseYaw; goal.pitch = basePitch;
      }
    } else {
      goal.cx = focusCx; goal.cy = focusCy;
    }
    cam.s = baseScale * cam.zoom;
    cam.cx = goal.cx; cam.cy = goal.cy;
  }

  var lastT = 0, running = true, visible = true;
  function loop(ts) {
    if (!running) { return; }
    var now = ts || performance.now();
    var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
    lastT = now;

    if (!REDUCE) {
      for (var m = 0; m < movers.length; m++) { buildCar(movers[m], dt); }
    }

    var idle = Date.now() - lastInteract > 4200;
    var drift = idle && !drag ? Math.sin(now * 0.00022) * 0.05 : 0;
    if (!drag) {
      goal.yaw = view.yaw + hoverX * 0.085 + drift;
      goal.pitch = view.pitch + hoverY * 0.05;
    }

    if (inertia) {
      goal.yaw += inertia;
      inertia *= 0.92;
      if (Math.abs(inertia) < 0.00002) { inertia = 0; }
    }

    var ease = drag ? 0.42 : 0.10;
    cam.yaw += (goal.yaw - cam.yaw) * ease;
    cam.pitch += (goal.pitch - cam.pitch) * ease;
    cam.zoom += (goal.zoom - cam.zoom) * 0.12;
    cam.fx += (goal.fx - cam.fx) * 0.12;
    cam.fy += (goal.fy - cam.fy) * 0.12;
    cam.cx += (goal.cx - cam.cx) * 0.12;
    cam.cy += (goal.cy - cam.cy) * 0.12;
    cam.s = baseScale * cam.zoom;

    tickSim(dt);
    render(now);

    requestAnimationFrame(loop);
  }

  /* ---------- 초기화 ---------- */
  buildScene();

  for (var pi = 0; pi < PINS.length; pi++) {
    (function (p) {
      p.el = stage.querySelector('.locpin[data-pin="' + p.id + '"]');
      if (p.el) {
        p.el.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          if (openPin === p) { closeBubble(); resetView(); } else { openPinBubble(p); }
        });
      }
    })(PINS[pi]);
  }

  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  stage.addEventListener('pointerleave', onLeave);
  stage.addEventListener('wheel', onWheel, { passive: false });

  var closeBtn = document.getElementById('mapBubbleClose');
  if (closeBtn) {
    closeBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      closeBubble();
    });
  }

  var resetBtn = document.getElementById('mapReset');
  if (resetBtn) {
    resetBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      resetView();
    });
  }

  if (simBtn) {
    simBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (sim.on) { return; }
      startSim();
    });
  }

  if (simText) { simText.textContent = IDLE_TEXT; }

  if ('ResizeObserver' in window) {
    new ResizeObserver(function () { fit(); }).observe(stage);
  } else {
    window.addEventListener('resize', fit);
  }
  window.addEventListener('orientationchange', function () { setTimeout(fit, 120); });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting;
      if (visible && !running) { running = true; requestAnimationFrame(loop); }
    }, { threshold: 0.02 }).observe(stage);
  }

  fit();
  stage.classList.add('is-ready');
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { fit(); });
  }
  requestAnimationFrame(loop);

  /* 검증용 */
  window.__map3d = {
    cam: cam, goal: goal, view: view, sim: sim,
    pins: PINS, startSim: startSim, reset: resetView,
    routeLen: ROUTE_LEN,
    stageW: function () { return W; },
    stageH: function () { return H; }
  };
})();
