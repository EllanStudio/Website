/* 运营团队：可动的 3D Minecraft 形象
   使用 skinview3d（MIT，见 vendor/LICENSE-skinview3d），皮肤取自三位成员的正版账号并存于 img/skins/。
   不支持 WebGL 或开启“减少动态效果”时保留静态 PNG。 */
(function () {
	'use strict';

	var row = document.querySelector('[data-team-3d]');
	if (!row) return;
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

	var probe = document.createElement('canvas');
	if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) return;

	var LIB = 'js/vendor/skinview3d.bundle.js?v=3.4.2';

	// 每个人一套性格：站姿朝向、待机小动作、招手用哪只手。
	var PERSONA = {
		caesar: { turn: 0.32, quirk: 'wave', arm: 'right', every: 6.5, offset: 1.2 },
		typetheory: { turn: 0, quirk: 'hop', arm: 'left', every: 5.5, offset: 3.4 },
		arbousier: { turn: -0.32, quirk: 'tilt', arm: 'left', every: 7, offset: 0.4 }
	};

	var pointer = { x: 0, y: 0, active: false };
	var figures = [];

	function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
	function approach(cur, target, k, dt) { return cur + (target - cur) * (1 - Math.exp(-k * dt)); }

	function loadLib() {
		if (window.skinview3d) return Promise.resolve(window.skinview3d);
		return new Promise(function (resolve, reject) {
			var s = document.createElement('script');
			s.src = LIB;
			s.async = true;
			s.onload = function () { window.skinview3d ? resolve(window.skinview3d) : reject(new Error('skinview3d missing')); };
			s.onerror = reject;
			document.head.appendChild(s);
		});
	}

	function build(sv, el) {
		var key = el.getAttribute('data-skin');
		var persona = PERSONA[key] || PERSONA.typetheory;
		var canvas = document.createElement('canvas');
		canvas.className = 'member-canvas';
		canvas.setAttribute('aria-hidden', 'true');
		el.appendChild(canvas);

		var w = el.clientWidth || 220;
		var h = el.clientHeight || 280;
		var viewer = new sv.SkinViewer({
			canvas: canvas,
			width: w,
			height: h,
			pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
			model: el.getAttribute('data-model') === 'slim' ? 'slim' : 'default',
			zoom: 0.76,
			fov: 38,
			renderPaused: true
		});
		viewer.globalLight.intensity = 3.6;
		viewer.cameraLight.intensity = 0.6;
		viewer.controls.enableZoom = false;
		viewer.controls.enablePan = false;
		// 触屏上不接管拖动，免得挡住页面滚动；鼠标可拖动转身
		var coarse = window.matchMedia('(pointer: coarse)').matches;
		viewer.controls.enableRotate = !coarse;
		if (coarse) canvas.style.touchAction = 'pan-y';
		viewer.controls.minPolarAngle = Math.PI * 0.32;
		viewer.controls.maxPolarAngle = Math.PI * 0.62;
		viewer.camera.position.set(0, 6, 60);
		viewer.controls.update();

		var st = {
			el: el, viewer: viewer, persona: persona,
			hover: false, dragging: false, visible: false,
			turn: persona.turn, headX: 0, headY: 0, headZ: 0,
			wave: 0, hop: 0, hopT: -1, idleT: persona.offset, quirkT: -1
		};

		var cape = el.getAttribute('data-cape');
		var jobs = [viewer.loadSkin(el.getAttribute('data-src'), { model: el.getAttribute('data-model') === 'slim' ? 'slim' : 'default' })];
		if (cape) jobs.push(viewer.loadCape(cape));

		viewer.animation = new sv.FunctionAnimation(function (player, progress, delta) { animate(st, player, delta); });

		Promise.all(jobs).then(function () {
			el.classList.add('is-3d');
			st.visible && (viewer.renderPaused = false);
			// 先渲染一帧，避免切换时空白
			viewer.render();
		}).catch(function () {
			viewer.dispose();
			canvas.remove();
		});

		el.addEventListener('pointerenter', function () { st.hover = true; });
		el.addEventListener('pointerleave', function () { st.hover = false; });
		canvas.addEventListener('pointerdown', function () { st.dragging = true; });
		window.addEventListener('pointerup', function () {
			if (!st.dragging) return;
			st.dragging = false;
		});
		el.addEventListener('click', function () { if (st.hopT < 0) st.hopT = 0; });

		figures.push(st);
		return st;
	}

	function animate(st, player, dt) {
		dt = Math.min(dt, 0.1);
		var p = st.persona;
		var s = player.skin;
		st.idleT += dt;
		var t = st.idleT;

		// 呼吸与手臂自然摆动
		var breathe = Math.sin(t * 2);
		s.leftArm.rotation.z = Math.PI * 0.03 + Math.cos(t * 2) * 0.035;
		s.rightArm.rotation.z = -Math.PI * 0.03 - Math.cos(t * 2) * 0.035;
		s.leftArm.rotation.x = Math.sin(t * 1.1) * 0.06;
		s.rightArm.rotation.x = -Math.sin(t * 1.1) * 0.06;
		s.leftLeg.rotation.x = 0;
		s.rightLeg.rotation.x = 0;
		// 身体默认位于 y=-6（头部为 0），只在默认位置上叠加起伏
		s.body.position.y = -6 + breathe * 0.12;
		s.head.position.y = breathe * 0.18;

		// 周期性小动作
		if (st.quirkT < 0 && (t % p.every) < dt) st.quirkT = 0;
		var quirk = 0;
		if (st.quirkT >= 0) {
			st.quirkT += dt;
			var len = p.quirk === 'wave' ? 2.4 : p.quirk === 'hop' ? 0.9 : 2.6;
			quirk = Math.sin(Math.PI * clamp(st.quirkT / len, 0, 1));
			if (p.quirk === 'hop' && st.hopT < 0 && st.quirkT < dt * 1.5) st.hopT = 0;
			if (st.quirkT > len) st.quirkT = -1;
		}

		// 招手：悬停时一直招手，否则只在自己的小动作里招
		var waveTarget = st.hover ? 1 : (p.quirk === 'wave' ? quirk : 0);
		st.wave = approach(st.wave, waveTarget, 7, dt);
		var arm = p.arm === 'right' ? s.rightArm : s.leftArm;
		var side = p.arm === 'right' ? -1 : 1;
		if (st.wave > 0.001) {
			arm.rotation.x = arm.rotation.x * (1 - st.wave) + (-Math.PI * 0.92) * st.wave;
			arm.rotation.z = arm.rotation.z * (1 - st.wave) + (side * 0.25 + Math.sin(t * 9) * 0.38) * st.wave;
		}

		// 小跳
		if (st.hopT >= 0) {
			st.hopT += dt;
			var hp = st.hopT / 0.55;
			player.position.y = hp < 1 ? Math.sin(Math.PI * hp) * 2.4 : 0;
			var tuck = hp < 1 ? Math.sin(Math.PI * hp) : 0;
			s.leftLeg.rotation.x = -tuck * 0.35;
			s.rightLeg.rotation.x = tuck * 0.35;
			if (hp >= 1) st.hopT = -1;
		} else {
			player.position.y = 0;
		}

		// 视线：悬停或鼠标在团队区域内时看向鼠标，否则四处张望
		var hx, hy, hz = 0;
		if (pointer.active) {
			var r = st.el.getBoundingClientRect();
			var cx = r.left + r.width / 2;
			var cy = r.top + r.height * 0.28;
			hx = clamp((pointer.y - cy) / 420, -0.45, 0.4);
			hy = clamp((pointer.x - cx) / 380, -0.75, 0.75) - st.turn;
		} else {
			hx = Math.sin(t * 0.37 + p.offset) * 0.08;
			hy = Math.sin(t * 0.23 + p.offset * 2) * 0.45;
		}
		if (p.quirk === 'tilt') hz = quirk * 0.28;
		st.headX = approach(st.headX, hx, 6, dt);
		st.headY = approach(st.headY, clamp(hy, -0.9, 0.9), 6, dt);
		st.headZ = approach(st.headZ, hz, 5, dt);
		s.head.rotation.x = st.headX;
		s.head.rotation.y = st.headY;
		s.head.rotation.z = st.headZ;

		// 身体朝向：悬停时转向观众
		st.turn = approach(st.turn, st.hover ? 0 : p.turn, 4, dt);
		player.rotation.y = st.turn;

		// 披风随动作飘动
		player.cape.rotation.x = Math.PI * 0.07 + Math.sin(t * 1.6) * 0.03 + st.wave * 0.08 + (st.hopT >= 0 ? 0.25 : 0);

		// 松手后镜头慢慢回正
		if (!st.dragging) {
			var c = st.viewer.controls;
			var az = c.getAzimuthalAngle();
			if (Math.abs(az) > 0.002) {
				var pos = st.viewer.camera.position;
				var radius = Math.hypot(pos.x, pos.z);
				var na = approach(az, 0, 3, dt);
				pos.x = Math.sin(na) * radius;
				pos.z = Math.cos(na) * radius;
				c.update();
			}
		}
	}

	function resize() {
		figures.forEach(function (st) {
			var w = st.el.clientWidth, h = st.el.clientHeight;
			if (w && h) { st.viewer.width = w; st.viewer.height = h; }
		});
	}

	function start(sv) {
		var els = row.querySelectorAll('[data-skin]');
		var io = new IntersectionObserver(function (entries) {
			entries.forEach(function (en) {
				var st = figures.filter(function (f) { return f.el === en.target; })[0];
				if (!st) return;
				st.visible = en.isIntersecting;
				if (st.el.classList.contains('is-3d')) st.viewer.renderPaused = !st.visible;
			});
		});
		Array.prototype.forEach.call(els, function (el) { io.observe(build(sv, el).el); });

		var section = row.closest('section') || row;
		section.addEventListener('pointermove', function (e) { pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true; });
		section.addEventListener('pointerleave', function () { pointer.active = false; });
		var rt;
		window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(resize, 120); });
		document.addEventListener('visibilitychange', function () {
			figures.forEach(function (st) { st.viewer.renderPaused = document.hidden || !st.visible || !st.el.classList.contains('is-3d'); });
		});
	}

	// 靠近团队区再加载 3D 库，不拖慢首屏
	var lazy = new IntersectionObserver(function (entries) {
		if (!entries.some(function (e) { return e.isIntersecting; })) return;
		lazy.disconnect();
		loadLib().then(start).catch(function () { /* 保留静态图 */ });
	}, { rootMargin: '600px 0px' });
	lazy.observe(row);
})();
