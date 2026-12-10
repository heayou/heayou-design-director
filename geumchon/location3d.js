/* 금촌녹십자약국 3D 오시는 길
   Canvas 2D 아이소메트릭(정사영) 렌더러
   - 금촌역 1번 출구 -> 새꽃로/중앙로 횡단보도 -> 약국 166m 도보 동선
   - 드래그 회전, 기울이기, 확대, 핀 포커스, 도보 길안내 시뮬레이션
*/
(function () {
  'use strict';

  var stage = document.getElementById('stage3d');
  if (!stage) { return; }
  var canvas = document.getElementById('stage3dCanvas');
  var ctx = canvas.getContext('2d');
  if (!ctx) { return; }

  var bubble = document.getElementById('stageBubble');
  var hintEl = document.getElementById('stageHint');
  var simBtn = document.getElementById('simBtn');
  var simBtnLabel = simBtn ? simBtn.querySelector('.simbtn-label') : null;
  var simText = document.getElementById('simText');
  var simSteps = [].slice.call(document.querySelectorAll('.simstep'));
  var pinEls = [].slice.call(document.querySelectorAll('.locpin'));

  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ============================================================
     1. 무대 좌표와 카메라
     x = 동쪽, y = 북쪽, z = 높이 (단위 m)
     ============================================================ */
  var BASE_YAW = 0.62;
  var BASE_PITCH = 0.60;
  var PITCH_MIN = 0.30;
  var PITCH_MAX = 1.12;
  var YAW_RANGE = 0.62;

  /* 금촌역 1번 출구 -> 중앙로 보도 -> 새꽃로 횡단 -> 약국 (합계 166m) */
  var ROUTE = [
    [-30, -23], [-30, -9.5], [60, -9.5], [72, -9.5], [72, 9.5], [103.5, 9.5]
  ];
  var TOTAL = 166;
  var STEP_D = [103.5, 134.5];   /* 1단계 끝, 2단계 끝 */

  var FIT = { x0: -44, x1: 118, y0: -37, y1: 35, z1: 12.8 };
  var GROUND = { x0: -300, x1: 360, y0: -280, y1: 280 };

  var cam = { yaw: BASE_YAW, pitch: BASE_PITCH, zoom: 1, fx: 0, fy: 0, cx: 0, cy: 0 };
  var goal = { yaw: BASE_YAW, pitch: BASE_PITCH, zoom: 1, fx: 0, fy: 0, cx: 0, cy: 0 };
  var view = { yaw: BASE_YAW, pitch: BASE_PITCH };
  var baseScale = 4;
  var baseCx = 0, baseCy = 0, focusCx = 0, focusCy = 0;
  var W = 0, H = 0, DPR = 1;
  var pads = { l: 40, r: 40, t: 56, b: 104 };

  var CY = 1, SY = 0, SP = 0, CP = 1;      /* 프레임마다 갱신 */
  var NCX = 0, NCY = 0, NCZ = 1;           /* 카메라 방향 */

  function prepCam() {
    CY = Math.cos(cam.yaw); SY = Math.sin(cam.yaw);
    SP = Math.sin(cam.pitch); CP = Math.cos(cam.pitch);
    NCX = -SY * CP; NCY = -CY * CP; NCZ = SP;
  }
  function px(x, y, z) {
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
    ground: '#E9F1EC',
    block: '#EFF5F1',
    road: '#5E6965',
    roadLine: '#D8E2DC',
    walk: '#DFE9E3',
    plaza: '#E4EDE7',
    pharmacy: '#EAF0EA',
    pharmacyDeep: '#0E4D3A',
    cross: '#D2433A',
    glass: '#D2E7DC',
    station: '#DAE3E9',
    stationRoof: '#C3D0D9',
    blue: '#2F6FB0',
    pink: '#F0DBE0',
    tree: '#7FB79A',
    treeDark: '#5E9A7C'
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
  function shade(hex, f) {
    if (hex.charAt(0) !== '#') { return hex; }
    return shadeHex(hex, f);
  }

  /* ============================================================
     3. 장면 구성
     ============================================================ */
  var flats = [];        /* 바닥(도로, 보도 윗면, 횡단보도) */
  var shadows = [];
  var units = [];        /* 입체 오브젝트 */
  var walkUnits = [];    /* 보도: 경로선 아래에 깔리는 유닛 */
  var labels = [];       /* 바닥 글자 */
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
    cur.faces.push({
      pts: pts, fill: fill, n: n || null,
      alpha: o && o.alpha != null ? o.alpha : null
    });
  }
  function box(x0, y0, x1, y1, z0, z1, color, o) {
    o = o || {};
    var ft = o.top == null ? 1 : o.top;
    var fs = o.south == null ? 0.83 : o.south;
    var fw = o.west == null ? 0.71 : o.west;
    var fn = o.north == null ? 0.66 : o.north;
    var fe = o.east == null ? 0.58 : o.east;
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], shade(color, ft), N_TOP, o);
    face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], shade(color, fs), N_S, o);
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade(color, fn), N_N, o);
    face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], shade(color, fw), N_W, o);
    face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], shade(color, fe), N_E, o);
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
        var wx0 = x0 + c * cw + cw * 0.26;
        var wx1 = wx0 + cw * 0.46;
        var wz0 = z0 + r * rh + rh * 0.16;
        var wz1 = wz0 + rh * 0.48;
        var t = (seed * 3 + r * 7 + c * 13) % 6;
        if (t === 2) { continue; }
        face([[wx0, y, wz0], [wx1, y, wz0], [wx1, y, wz1], [wx0, y, wz1]],
          t === 0 ? '#E4F0E9' : color, N_S);
      }
    }
  }
  function building(x0, y0, x1, y1, h, color, o) {
    o = o || {};
    var u = unit((x0 + x1) / 2, (y0 + y1) / 2, h * 0.5);
    box(x0, y0, x1, y1, 0, h, color, o);
    if (o.windows !== false) {
      var cols = Math.max(1, Math.round((x1 - x0) / 3.6));
      var rows = Math.max(1, Math.floor((h - 1.6) / 3.1));
      facadeWindows(x0 + 0.5, x1 - 0.5, y0 - 0.07, 1.7, h - 0.8, cols, rows, o.win || '#F0F7F2', o.seed || 1);
    }
    if (o.roof !== false) {
      box(x0 + 0.4, y0 + 0.4, x1 - 0.4, y1 - 0.4, h, h + 0.55, shadeHex(color, 1.06));
    }
    shadow(x0, y0, x1, y1, 2.2, -2.0);
    return u;
  }
  function tree(x, y, z, r) {
    var u = unit(x, y, z * 0.55);
    box(x - 0.28, y - 0.28, x + 0.28, y + 0.28, 0, z * 0.62, '#A08D77');
    u.circles.push({ x: x, y: y, z: z, r: r });
  }

  function buildScene() {
    /* ---------- 바닥 ---------- */
    rect(GROUND.x0, GROUND.y0, GROUND.x1, GROUND.y1, 0, C.ground);
    /* 블록 */
    rect(GROUND.x0, 12, 56, GROUND.y1, 0.01, C.block);
    rect(72, 12, GROUND.x1, GROUND.y1, 0.01, C.block);
    rect(GROUND.x0, GROUND.y0, 56, -12, 0.01, C.block);
    rect(72, GROUND.y0, GROUND.x1, -12, 0.01, C.block);

    /* ---------- 도로 ---------- */
    rect(GROUND.x0, -7, GROUND.x1, 7, 0.03, C.road);      /* 중앙로 */
    rect(58, GROUND.y0, 70, GROUND.y1, 0.04, C.road);     /* 새꽃로 */

    /* 중앙로 차선 */
    for (var x = GROUND.x0 + 2; x < GROUND.x1 - 4; x += 7.5) {
      if (x > 54 && x < 72) { continue; }
      rect(x, -0.22, x + 3.6, 0.22, 0.05, C.roadLine, { alpha: 0.55 });
    }
    /* 새꽃로 차선 */
    for (var y = 14; y < GROUND.y1 - 4; y += 7.5) { rect(63.8, y, 64.2, y + 3.6, 0.05, C.roadLine, { alpha: 0.5 }); }
    for (var y2 = GROUND.y0 + 3; y2 < -14; y2 += 7.5) { rect(63.8, y2, 64.2, y2 + 3.6, 0.05, C.roadLine, { alpha: 0.5 }); }

    /* 횡단보도: 새꽃로 (동서 방향 보행) */
    for (var cx = 58.6; cx < 69.5; cx += 1.6) { rect(cx, -11.3, cx + 0.75, -8.1, 0.06, '#F2F7F4', { alpha: 0.9 }); }
    /* 횡단보도: 중앙로 (남북 방향 보행) */
    for (var cy = -6.5; cy < 6.6; cy += 1.6) { rect(71.3, cy, 75.1, cy + 0.75, 0.06, '#F2F7F4', { alpha: 0.9 }); }

    /* ---------- 보도 (살짝 높인 상자) ---------- */
    function walkway(x0, y0, x1, y1) {
      var u = unit((x0 + x1) / 2, (y0 + y1) / 2, 0.09, true);
      box(x0, y0, x1, y1, 0, 0.19, C.walk, { top: 1, south: 0.86, west: 0.74 });
      return u;
    }
    walkway(GROUND.x0, -12, 58, -7);
    walkway(70, -12, GROUND.x1, -7);
    walkway(GROUND.x0, 7, 58, 12);
    walkway(70, 7, GROUND.x1, 12);
    walkway(53, 12, 58, GROUND.y1);
    walkway(70, 12, 75, GROUND.y1);
    walkway(53, GROUND.y0, 58, -12);
    walkway(70, GROUND.y0, 75, -12);

    /* 역 앞 광장 */
    rect(-54, -30, -4, -12, 0.02, C.plaza);
    rect(93, 10, 119, 34, 0.028, '#DDF0E5');

    /* ---------- 금촌역 ---------- */
    var st = unit(-29, -33.5, 2.8);
    box(-50, -40, -8, -27, 0, 5.6, '#CFDCE4');
    /* 유리 커튼월 + 기둥 */
    face([[-48, -27.07, 0.45], [-10, -27.07, 0.45], [-10, -27.07, 3.9], [-48, -27.07, 3.9]], '#D5E8F0', N_S);
    for (var mx = -45.5; mx < -10; mx += 3.4) {
      face([[mx, -27.03, 0.45], [mx + 0.4, -27.03, 0.45], [mx + 0.4, -27.03, 3.9], [mx, -27.03, 3.9]], '#B6D0DD', N_S);
    }
    box(-48.6, -27.6, -9.4, -27.06, 3.9, 5.25, C.blue, { top: 1.06 });
    box(-51, -41, -7, -26, 5.6, 6.2, '#B7C6D0');
    box(-49.6, -40.2, -8.4, -26.8, 6.2, 6.55, '#C4D1D9');
    box(-24, -38, -16, -31, 6.2, 7.3, '#CBD7DE');
    box(-48, -40, -40, -34, 6.2, 6.8, shadeHex(C.stationRoof, 1.08));
    shadow(-50, -40, -8, -27, 2.4, -2.2);

    /* 1번 출구 */
    var ex = unit(-30, -25, 2.3);
    box(-35, -27, -25, -23, 0, 4.6, '#EEF3F6');
    box(-35.4, -27.4, -24.6, -22.6, 4.6, 5.3, C.blue, { top: 1.05 });
    /* 남쪽 유리면 */
    face([[-33.8, -23.07, 0.15], [-26.2, -23.07, 0.15], [-26.2, -23.07, 3.9], [-33.8, -23.07, 3.9]], '#CBE2EC', N_S);
    face([[-33.8, -23.07, 0.15], [-30.2, -23.07, 0.15], [-30.2, -23.07, 3.9], [-33.8, -23.07, 3.9]], '#B7D6E4', N_S);
    /* 서쪽 유리면 */
    face([[-35.07, -26.4, 0.15], [-35.07, -23.8, 0.15], [-35.07, -23.8, 3.9], [-35.07, -26.4, 3.9]], '#CBE2EC', N_W);
    shadow(-35, -27, -25, -23, 1.8, -1.6);

    /* 역 앞 광장 바닥재 */
    rect(-52, -27, -6, -12, 0.025, '#E7EFE9');
    /* 광장 가로수 */
    tree(-44, -22, 4.2, 1.7);
    tree(-16, -22, 4.0, 1.6);

    /* ---------- 북측 상가 ---------- */
    building(-78, 12, -58, 32, 8.6, '#C9D8D0', { seed: 3 });
    building(-56, 12, -34, 33, 11.4, '#D9C9B4', { seed: 5 });
    building(-32, 12, -8, 30, 7.4, '#C4D2CA', { seed: 2 });
    building(-6, 12, 18, 32, 9.8, '#DAD3C6', { seed: 4 });
    building(20, 12, 40, 29, 6.9, '#CBD7CF', { seed: 6 });
    building(42, 12, 56, 32, 10.9, '#C6D3D8', { seed: 1 });
    building(72, 12, 93, 31, 8.5, '#CBD7D1', { seed: 3 });
    building(119, 12, 139, 30, 7.8, C.pink, { seed: 2 });
    building(141, 12, 152, 32, 9.4, '#C9D3CC', { seed: 5, windows: false });

    /* ---------- 남측 상가 ---------- */
    building(-80, -30, -56, -13, 7.4, '#CCD8D0', { seed: 4 });
    building(76, -32, 94, -14, 9.6, '#D8C9B8', { seed: 3 });
    building(96, -27, 118, -14, 6.8, '#C9D5CE', { seed: 5 });

    /* 화면 밖으로 이어지는 주변 블록 (지도 밀도) */
    var fillN = [[-266, -240, 9.6], [-236, -212, 7.2], [-208, -184, 11.2], [-180, -154, 8.4],
      [-150, -124, 6.4], [-120, -94, 9.8], [160, 186, 8.6], [192, 218, 10.4],
      [224, 252, 7.4], [258, 284, 9.2], [290, 316, 6.6], [322, 344, 8.8]];
    fillN.forEach(function (b, i) {
      building(b[0], 12, b[1], 30, b[2], i % 2 ? '#D2DBD4' : '#C9D6CF', { windows: false, seed: 2 });
    });
    var fillS = [[-268, -238, 8.2], [-232, -204, 6.6], [-198, -168, 9.4], [-164, -134, 7.0],
      [122, 146, 7.6], [152, 180, 9.0], [188, 216, 6.4], [224, 254, 8.2], [260, 288, 7.0], [294, 322, 9.6]];
    fillS.forEach(function (b, i) {
      building(b[0], -32, b[1], -14, b[2], i % 2 ? '#CDD8D1' : '#D6CEC1', { windows: false, seed: 3 });
    });
    /* 새꽃로 양쪽 블록 */
    var lane = [[40, 56], [74, 90]];
    for (var li = 0; li < lane.length; li++) {
      var lx0 = lane[li][0], lx1 = lane[li][1];
      [[40, 70, 7.2], [76, 108, 9.4], [114, 146, 6.8], [-72, -44, 8.6], [-112, -80, 6.4]].forEach(function (b, i) {
        building(lx0, b[0], lx1, b[1], b[2], i % 2 ? '#D3DCD5' : '#CBD8D1', { windows: false, seed: li + i });
      });
    }

    /* ---------- 금촌녹십자약국 ---------- */
    var ph = unit(106, 22.5, 5.3);
    box(95, 12, 117, 33, 0, 10.6, '#F1F6F0');
    /* 1층 초록 스토어프론트 */
    face([[95.2, 11.9, 0], [116.8, 11.9, 0], [116.8, 11.9, 4.3], [95.2, 11.9, 4.3]], C.pharmacyDeep, N_S);
    /* 유리창 두 칸 */
    face([[96.6, 11.86, 1.05], [104.2, 11.86, 1.05], [104.2, 11.86, 3.5], [96.6, 11.86, 3.5]], C.glass, N_S);
    face([[107.4, 11.86, 1.05], [115.4, 11.86, 1.05], [115.4, 11.86, 3.5], [107.4, 11.86, 3.5]], C.glass, N_S);
    /* 출입문 */
    face([[104.6, 11.82, 0.05], [107.1, 11.82, 0.05], [107.1, 11.82, 3.55], [104.6, 11.82, 3.55]], '#C6E3D4', N_S);
    /* 간판 밴드 */
    box(95.4, 11.25, 116.6, 12.0, 4.35, 6.7, '#0A3A2C', { top: 1.12 });
    /* 빨간 약국 십자가 */
    face([[104.9, 11.92, 6.9], [107.3, 11.92, 6.9], [107.3, 11.92, 10.3], [104.9, 11.92, 10.3]], C.cross, N_S);
    face([[103.8, 11.9, 7.85], [108.4, 11.9, 7.85], [108.4, 11.9, 9.25], [103.8, 11.9, 9.25]], C.cross, N_S);
    /* 출입구 차양 */
    box(100.6, 11.0, 110.6, 11.9, 3.62, 3.95, '#0A3A2C', { top: 1.12 });
    /* 옥상 */
    box(99, 16, 105, 22, 10.6, 11.3, '#DCE6E0');
    facadeWindows(97, 103.6, 11.93, 7.1, 9.9, 3, 1, '#E3EFE8', 4);
    facadeWindows(109.2, 115.6, 11.93, 7.1, 9.9, 3, 1, '#E3EFE8', 5);
    shadow(95, 12, 117, 33, 2.4, -2.4);
    /* 배스킨라빈스 표시 띠 */
    var bk = unit(129, 21, 4.6);
    face([[119.4, 11.9, 3.6], [138.6, 11.9, 3.6], [138.6, 11.9, 5.4], [119.4, 11.9, 5.4]], '#E7A7B4', N_S);

    /* ---------- 가로수 ---------- */
    [[-50, -11.2], [-16, -11.4], [8, -11.4], [36, -11.4], [78, -11.4], [98, -11.4],
      [-42, 11.3], [-2, 11.3], [30, 11.3], [50, 11.3], [88, 11.3], [122, 11.3]]
      .forEach(function (p, i) {
        tree(p[0], p[1], 4.4 + (i % 3) * 0.5, 1.75 + (i % 2) * 0.25);
      });

    /* ---------- 버스 정류장 ---------- */
    var bs = unit(5, -10.8, 1.5);
    box(1.6, -11.7, 8.4, -10.3, 0, 0.18, '#D6E2DC');
    box(1.8, -11.55, 8.2, -11.2, 0.18, 2.6, '#CFE0E8', { top: 1, south: 0.9 });
    box(1.4, -11.9, 8.6, -10.1, 2.6, 2.95, C.blue);

    /* ---------- 주차장 표시 ---------- */
    for (var pz = 0; pz < 4; pz++) {
      rect(120 + pz * 3.1, -26, 122.4 + pz * 3.1, -20, 0.04, '#DCE7E1');
    }

    /* ---------- 도로 위 차량 ---------- */
    var car1 = unit(-60, 4, 0.7);
    movers.push({ u: car1, x: -60, y: 4, dir: 1, speed: 8.2, color: '#5F8F7C', len: 4.6, w: 2.1, h: 1.5 });
    var car2 = unit(60, -4, 0.7);
    movers.push({ u: car2, x: 60, y: -4, dir: -1, speed: 6.4, color: '#9AA7A0', len: 4.4, w: 2.0, h: 1.45 });
    var bus1 = unit(-40, 2.4, 1.4);
    movers.push({ u: bus1, x: -40, y: 2.4, dir: 1, speed: 5.2, color: '#2C7A5D', len: 9.4, w: 2.5, h: 2.9 });

    /* ---------- 바닥 글자 ---------- */
    labels.push({ t: '중앙로', x: 20, y: 0, z: 0, axis: 'x', size: 3.4, color: 'rgba(232,240,235,.72)' });
    labels.push({ t: '새꽃로', x: 64, y: 24, z: 0, axis: 'y', size: 3.0, color: 'rgba(232,240,235,.72)' });
  }

  function buildCar(m, dt) {
    m.x += m.dir * m.speed * dt;
    if (m.dir > 0 && m.x > GROUND.x1 + 12) { m.x = GROUND.x0 - 12; }
    if (m.dir < 0 && m.x < GROUND.x0 - 12) { m.x = GROUND.x1 + 12; }
    var u = m.u;
    u.faces.length = 0;
    u.dc[0] = m.x; u.dc[1] = m.y; u.dc[2] = m.h * 0.5;
    var x0 = m.x - m.len / 2, x1 = m.x + m.len / 2;
    var y0 = m.y - m.w / 2, y1 = m.y + m.w / 2;
    box(x0, y0, x1, y1, 0.12, m.h, m.color, { top: 1.12, south: 0.85, west: 0.72 });
    box(x0 + m.len * 0.22, y0 + 0.15, x1 - m.len * 0.22, y1 - 0.15, m.h, m.h + 0.55, '#DCEEE6', { top: 1.05 });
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
    X = px(p[0][0], p[0][1], p[0][2]);
    Y = py(p[0][0], p[0][1], p[0][2]);
    ctx.moveTo(X, Y);
    for (i = 1; i < p.length; i++) {
      ctx.lineTo(px(p[i][0], p[i][1], p[i][2]), py(p[i][0], p[i][1], p[i][2]));
    }
    ctx.closePath();
    if (f.alpha != null) { ctx.globalAlpha = f.alpha; }
    ctx.fillStyle = f.fill;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawFlat(f) {
    var p = f.pts, i;
    ctx.beginPath();
    ctx.moveTo(px(p[0][0], p[0][1], p[0][2]), py(p[0][0], p[0][1], p[0][2]));
    for (i = 1; i < p.length; i++) {
      ctx.lineTo(px(p[i][0], p[i][1], p[i][2]), py(p[i][0], p[i][1], p[i][2]));
    }
    ctx.closePath();
    if (f.alpha != null) { ctx.globalAlpha = f.alpha; }
    ctx.fillStyle = f.fill;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawBackdrop() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#F8FCF9');
    g.addColorStop(0.45, '#EFF6F2');
    g.addColorStop(1, '#E1EBE5');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawShadows() {
    ctx.fillStyle = 'rgba(22,52,40,0.075)';
    for (var i = 0; i < shadows.length; i++) {
      var p = shadows[i];
      ctx.beginPath();
      ctx.moveTo(px(p[0][0], p[0][1], 0.1), py(p[0][0], p[0][1], 0.1));
      for (var k = 1; k < p.length; k++) {
        ctx.lineTo(px(p[k][0], p[k][1], 0.1), py(p[k][0], p[k][1], 0.1));
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  /* ---------- 경로 ---------- */
  var sim = { on: false, done: false, t: 0, dist: 0 };
  var TIMELINE = [
    { t: 0.0, d: 0 }, { t: 3.3, d: 103.5 }, { t: 4.2, d: 103.5 },
    { t: 5.9, d: 134.5 }, { t: 6.6, d: 134.5 }, { t: 8.4, d: 166 }
  ];
  var SIM_END = 9.4;

  ROUTE.forEach(function () { });

  var segLen = [];
  (function () {
    for (var i = 0; i < ROUTE.length - 1; i++) {
      var dx = ROUTE[i + 1][0] - ROUTE[i][0];
      var dy = ROUTE[i + 1][1] - ROUTE[i][1];
      segLen.push(Math.sqrt(dx * dx + dy * dy));
    }
  })();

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

  function routeTo(ctx2, limit) {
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
    ctx.moveTo(px(pts[0][0], pts[0][1], z), py(pts[0][0], pts[0][1], z));
    for (var i = 1; i < pts.length; i++) {
      ctx.lineTo(px(pts[i][0], pts[i][1], z), py(pts[i][0], pts[i][1], z));
    }
  }

  function drawRoute(now) {
    var z = 0.3;
    var k = cam.s / baseScale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 바닥 그림자 */
    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(14,77,58,0.16)';
    ctx.lineWidth = Math.max(3, 11 * k);
    ctx.save();
    ctx.translate(0, 2.5);
    ctx.stroke();
    ctx.restore();

    /* 발광 */
    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(127,211,174,0.45)';
    ctx.lineWidth = Math.max(8, 24 * k);
    ctx.stroke();

    /* 민트 본선 */
    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(127,211,174,1)';
    ctx.lineWidth = Math.max(5, 15 * k);
    ctx.stroke();

    /* 짙은 초록 심 */
    strokePath(routeTo(null), z);
    ctx.strokeStyle = '#0E4D3A';
    ctx.lineWidth = Math.max(2.4, 7.5 * k);
    ctx.stroke();

    /* 흐르는 흰 점선 */
    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(255,255,255,0.95)';
    ctx.lineWidth = Math.max(1.4, 3 * k);
    if (ctx.setLineDash) {
      ctx.setLineDash([Math.max(2, 5 * k), Math.max(6, 13 * k)]);
      ctx.lineDashOffset = -(now * 0.035) % 1000;
    }
    ctx.stroke();
    if (ctx.setLineDash) { ctx.setLineDash([]); }

    if (sim.on) {
      var d = sim.dist;
      if (d > 0.2) {
        var pts = routeTo(d);
        strokePath(pts, z + 0.02);
        ctx.strokeStyle = 'rgba(127,211,174,0.5)';
        ctx.lineWidth = Math.max(6, 22 * k);
        ctx.stroke();
        strokePath(pts, z + 0.03);
        ctx.strokeStyle = '#2C7A5D';
        ctx.lineWidth = Math.max(3, 9 * k);
        ctx.stroke();
      }
    }
  }

  function drawMarker(now) {
    if (!sim.on && sim.dist <= 0) { return; }
    var k = cam.s / baseScale;
    var p = pointAt(sim.dist);
    var X = px(p[0], p[1], 0.35), Y = py(p[0], p[1], 0.35);
    var pulse = 1 + Math.sin(now * 0.006) * 0.16;
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(6, 13 * k) * pulse, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(127,211,174,0.28)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(4.4, 8.4 * k), 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(3, 6.4 * k), 0, Math.PI * 2);
    ctx.fillStyle = '#0E4D3A';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(1.6, 2.8 * k), 0, Math.PI * 2);
    ctx.fillStyle = '#7FD3AE';
    ctx.fill();
  }

  function drawLabels() {
    for (var i = 0; i < labels.length; i++) {
      var L = labels[i];
      var X = px(L.x, L.y, L.z), Y = py(L.x, L.y, L.z);
      if (X < -100 || X > W + 100 || Y < -60 || Y > H + 60) { continue; }
      var ax = L.axis === 'x' ? [CY, -SY * SP] : [-SY, -CY * SP];
      var ang = Math.atan2(ax[1], ax[0]);
      var size = Math.max(8, L.size * cam.s);
      ctx.save();
      ctx.translate(X, Y);
      ctx.rotate(ang);
      ctx.font = '700 ' + size.toFixed(1) + 'px Pretendard, "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = L.color;
      var chars = L.t.split('');
      var widths = chars.map(function (c) { return ctx.measureText(c).width; });
      var total = widths.reduce(function (a, b) { return a + b; }, 0) + (chars.length - 1) * size * 0.18;
      var cx0 = -total / 2;
      for (var c2 = 0; c2 < chars.length; c2++) {
        ctx.fillText(chars[c2], cx0 + widths[c2] / 2, 0);
        cx0 += widths[c2] + size * 0.18;
      }
      ctx.restore();
    }
  }

  function edgeFog() {
    var fw = W * 0.10, fh = H * 0.10;
    var g;
    g = ctx.createLinearGradient(0, 0, fw, 0);
    g.addColorStop(0, 'rgba(243,249,245,0.82)'); g.addColorStop(1, 'rgba(243,249,245,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, fw, H);
    g = ctx.createLinearGradient(W, 0, W - fw, 0);
    g.addColorStop(0, 'rgba(240,247,243,0.82)'); g.addColorStop(1, 'rgba(240,247,243,0)');
    ctx.fillStyle = g; ctx.fillRect(W - fw, 0, fw, H);
    g = ctx.createLinearGradient(0, 0, 0, fh);
    g.addColorStop(0, 'rgba(248,252,249,0.86)'); g.addColorStop(1, 'rgba(248,252,249,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, fh);
    g = ctx.createLinearGradient(0, H, 0, H - fh * 1.5);
    g.addColorStop(0, 'rgba(230,240,234,0.86)'); g.addColorStop(1, 'rgba(230,240,234,0)');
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
        var X = px(cc.x, cc.y, cc.z), Y = py(cc.x, cc.y, cc.z);
        var r = cc.r * cam.s;
        var g2 = ctx.createRadialGradient(X - r * 0.35, Y - r * 0.4, r * 0.1, X, Y, r);
        g2.addColorStop(0, '#A6D6BB');
        g2.addColorStop(0.62, C.tree);
        g2.addColorStop(1, C.treeDark);
        ctx.beginPath();
        ctx.arc(X, Y, r, 0, Math.PI * 2);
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
    drawMarker(now);
    drawLabels();
    edgeFog();
    updatePins();
    if (openPin) { placeBubble(openPin); }
  }

  /* ============================================================
     5. 핀
     ============================================================ */
  var PINS = [
    {
      id: 'station', x: -30, y: -23, z: 5.5, n: '1', tone: 'blue',
      label: '금촌역 1번 출구', tag: '출발',
      title: '금촌역 1번 출구',
      desc: '경의중앙선 금촌역 1번 출구입니다. 출구에서 나와 중앙로 방향으로 166m, 도보 약 2분 거리입니다.'
    },
    {
      id: 'cross', x: 72, y: -1, z: 0.6, n: '2', tone: 'gray',
      label: '중앙로 횡단보도', tag: '2단계',
      title: '새꽃로, 중앙로 횡단보도',
      desc: '새꽃로를 먼저 건넌 뒤 중앙로 횡단보도를 이용합니다. 신호를 확인하고 건너면 약국 간판이 바로 보입니다.'
    },
    {
      id: 'bus', x: 5, y: -10.8, z: 3.6, n: '3', tone: 'blue',
      label: '버스 정류장', tag: '교통',
      title: '금촌역 앞 버스 정류장',
      desc: '금촌역 앞 정류장에서 내리면 1번 출구 방향으로 나와 횡단보도를 건너주세요. 노선과 정류장 위치는 지도 앱에서 확인하실 수 있습니다.'
    },
    {
      id: 'baskin', x: 133, y: 11.6, z: 8.4, n: '4', tone: 'pink',
      label: '배스킨라빈스', tag: '이정표',
      title: '배스킨라빈스 옆 1층',
      desc: '약국은 배스킨라빈스 바로 옆 1층입니다. 간판과 함께 초록색 약국 십자가를 보고 들어오시면 됩니다.'
    },
    {
      id: 'pharm', x: 107, y: 21, z: 13.4, n: '5', tone: 'green',
      label: '금촌녹십자약국', tag: '도착',
      title: '금촌녹십자약국 1층',
      desc: '경기도 파주시 중앙로 325 1층, 배스킨라빈스 옆입니다. 평일 09:00 - 20:00, 공휴일은 밤 9시까지 운영합니다.'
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
      var X = px(p.x, p.y, p.z), Y = py(p.x, p.y, p.z);
      var inside = X > -24 && X < W + 24 && Y > -24 && Y < H + 24;
      var cx2 = Math.max(4, Math.min(W - 4, X));
      var cy2 = Math.max(4, Math.min(H - 4, Y));
      el.style.transform = 'translate3d(' + cx2.toFixed(1) + 'px,' + cy2.toFixed(1) + 'px,0)';
      el.style.visibility = inside ? 'visible' : 'hidden';
    }
  }

  function placeBubble(p) {
    if (!bubble) { return; }
    var X = px(p.x, p.y, p.z), Y = py(p.x, p.y, p.z);
    var bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    bubble.classList.remove('side', 'below', 'sheet');
    if (W < 700) {
      /* 모바일: 하단 카드로 띄우고 조작 줄은 잠시 숨긴다 */
      bubble.classList.add('sheet');
      stage.classList.add('bubble-open');
      bubble.style.left = '10px';
      bubble.style.top = Math.max(60, H - bh - 12) + 'px';
      return;
    }
    stage.classList.remove('bubble-open');
    var left = X - bw / 2;
    var top = Y - bh - 24;
    if (top < pads.t - 4) {
      var gx = X + 76;
      if (gx + bw > W - 10) { gx = X - 76 - bw; }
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
      goal.zoom = Math.min(2.5, Math.max(1.55, cam.zoom));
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
    view.yaw = BASE_YAW; view.pitch = BASE_PITCH;
    goal.yaw = BASE_YAW; goal.pitch = BASE_PITCH;
  }

  /* ============================================================
     6. 카메라 조작
     ============================================================ */
  var drag = null, inertia = 0, lastInteract = 0;
  var hoverX = 0, hoverY = 0;
  var pointers = {};
  var pinch = null;

  function onDown(e) {
    if (e.target.closest('button, a, .bubble')) { return; }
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
      yaw: view.yaw, pitch: view.pitch, vx: 0, t: performance.now()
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
      view.yaw = Math.max(BASE_YAW - YAW_RANGE, Math.min(BASE_YAW + YAW_RANGE, drag.yaw + dx * 0.0042));
      view.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, drag.pitch - dy * 0.0034));
      goal.yaw = view.yaw;
      goal.pitch = view.pitch;
      inertia = dx * 0.00016;
      return;
    }
    /* 마우스 패럴랙스 */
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
    '금촌역 1번 출구에서 나와 중앙로 방향으로 직진합니다.',
    '새꽃로를 건너 중앙로 횡단보도로 이동합니다.',
    '횡단보도를 건너 왼쪽 1층, 금촌녹십자약국입니다.'
  ];
  var IDLE_TEXT = '금촌역 1번 출구에서 166m, 도보 약 2분 거리입니다.';
  var DONE_TEXT = '도착했습니다. 1층 매장으로 들어오시면 약사가 안내합니다.';

  function simDist(t) {
    for (var i = 0; i < TIMELINE.length - 1; i++) {
      var a = TIMELINE[i], b = TIMELINE[i + 1];
      if (t <= b.t || i === TIMELINE.length - 2) {
        var k = b.t === a.t ? 1 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
        return a.d + (b.d - a.d) * k;
      }
    }
    return TOTAL;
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
    simBtn.classList.add('is-playing');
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
    if (simBtnLabel) { simBtnLabel.textContent = '도보 2분 입체 길안내 시작'; }
    setStepUI(0);
    if (simText) {
      simText.textContent = IDLE_TEXT;
      simText.classList.remove('is-live');
    }
  }

  function finishSim() {
    sim.on = false;
    sim.done = true;
    sim.dist = TOTAL;
    if (simBtnLabel) { simBtnLabel.textContent = '다시 보기'; }
    simBtn.classList.remove('is-playing');
    if (simText) { simText.textContent = DONE_TEXT; }
    setStepUI(4);
    var p = pinById('pharm');
    if (p) {
      goal.fx = p.x; goal.fy = p.y;
      goal.cx = focusCx; goal.cy = focusCy;
      goal.zoom = 2.35;
      goal.pitch = 0.46;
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

    if (W >= 900) { pads = { l: 64, r: 64, t: 66, b: 108 }; }
    else if (W >= 620) { pads = { l: 40, r: 40, t: 58, b: 112 }; }
    else { pads = { l: 12, r: 12, t: 54, b: 122 }; }

    var cyw = Math.cos(BASE_YAW), syw = Math.sin(BASE_YAW);
    var spw = Math.sin(BASE_PITCH), cpw = Math.cos(BASE_PITCH);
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
    if (W < 640) { baseScale *= 1.1; }
    baseCx = pads.l + availW / 2 - ((minA + maxA) / 2) * baseScale;
    baseCy = pads.t + availH / 2 - ((minB + maxB) / 2) * baseScale;
    focusCx = pads.l + availW / 2;
    focusCy = pads.t + availH / 2;

    cam.fx = fx; cam.fy = fy;
    if (!openPin && !sim.on) {
      goal.fx = fx; goal.fy = fy;
      goal.cx = baseCx; goal.cy = baseCy;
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

    /* 목표값 계산 */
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

    /* 부드럽게 이동 */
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

  var closeBtn = document.getElementById('bubbleClose');
  if (closeBtn) {
    closeBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      closeBubble();
    });
  }

  var resetBtn = document.getElementById('stageReset');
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
      if (sim.done) { startSim(); } else { startSim(); }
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

  /* 디버그용 (검증 스크립트에서 사용) */
  window.__stage3d = {
    cam: cam, goal: goal, view: view, sim: sim,
    pins: PINS, startSim: startSim, reset: resetView,
    routeLen: segLen.reduce(function (a, b) { return a + b; }, 0),
    stageW: function () { return W; },
    stageH: function () { return H; }
  };
})();
