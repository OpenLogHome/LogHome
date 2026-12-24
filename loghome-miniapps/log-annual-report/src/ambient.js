const MOODS = {
	cover: {
		accent: [232, 168, 73],
		secondary: [142, 201, 106],
		glow: [232, 168, 73, 0.14],
		glowPos: [0.5, 0.28],
		style: 'dust',
		speed: 1,
	},
	journey: {
		accent: [142, 201, 106],
		secondary: [232, 168, 73],
		glow: [142, 201, 106, 0.13],
		glowPos: [0.5, 0.4],
		style: 'sprout',
		speed: 1.15,
	},
	reading: {
		accent: [109, 187, 214],
		secondary: [242, 234, 217],
		glow: [109, 187, 214, 0.14],
		glowPos: [0.5, 0.26],
		style: 'bokeh',
		speed: 0.75,
	},
	color: {
		accent: [120, 210, 190],
		secondary: [245, 215, 140],
		glow: [120, 210, 190, 0.18],
		glowPos: [0.5, 0.35],
		style: 'bokeh',
		speed: 0.65,
	},
	peaktime: {
		accent: [255, 186, 102],
		secondary: [255, 235, 190],
		glow: [255, 174, 88, 0.18],
		glowPos: [0.5, 0.32],
		style: 'dust',
		speed: 0.65,
	},
	latenight: {
		accent: [155, 180, 255],
		secondary: [246, 232, 195],
		glow: [155, 180, 255, 0.12],
		glowPos: [0.5, 0.22],
		style: 'stars',
		speed: 0.25,
	},
	cento: {
		accent: [236, 212, 170],
		secondary: [155, 190, 220],
		glow: [236, 212, 170, 0.11],
		glowPos: [0.5, 0.38],
		style: 'dust',
		speed: 0.55,
	},
	topbook: {
		accent: [215, 166, 255],
		secondary: [232, 168, 73],
		glow: [215, 166, 255, 0.16],
		glowPos: [0.5, 0.34],
		style: 'bokeh',
		speed: 0.72,
		fireworks: true,
	},
	writing: {
		accent: [235, 169, 68],
		secondary: [200, 109, 59],
		glow: [235, 169, 68, 0.14],
		glowPos: [0.5, 0.32],
		style: 'dust',
		speed: 0.85,
	},
	calendar: {
		accent: [142, 201, 106],
		secondary: [235, 169, 68],
		glow: [142, 201, 106, 0.11],
		glowPos: [0.5, 0.35],
		style: 'dust',
		speed: 0.7,
	},
	community: {
		accent: [235, 132, 150],
		secondary: [232, 168, 73],
		glow: [235, 132, 150, 0.13],
		glowPos: [0.5, 0.42],
		style: 'echo',
		speed: 0.8,
	},
	forest: {
		accent: [126, 212, 137],
		secondary: [232, 93, 86],
		glow: [126, 212, 137, 0.13],
		glowPos: [0.5, 0.3],
		style: 'forest',
		speed: 0.95,
	},
	secret: {
		accent: [242, 178, 92],
		secondary: [126, 212, 137],
		glow: [242, 178, 92, 0.14],
		glowPos: [0.5, 0.36],
		style: 'forest',
		speed: 0.85,
	},
	honors: {
		accent: [245, 202, 102],
		secondary: [215, 166, 255],
		glow: [245, 202, 102, 0.16],
		glowPos: [0.5, 0.28],
		style: 'bokeh',
		speed: 0.8,
	},
	summary: {
		accent: [238, 186, 88],
		secondary: [142, 201, 106],
		glow: [238, 186, 88, 0.16],
		glowPos: [0.5, 0.24],
		style: 'dust',
		speed: 0.9,
		fireworks: true,
	},
};

function hexToRgb(hex) {
	if (!hex || typeof hex !== 'string') return null;
	const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
	if (!m) return null;
	const n = parseInt(m[1], 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function makeSprite(size, innerStop) {
	const c = document.createElement('canvas');
	c.width = c.height = size;
	const ctx = c.getContext('2d');
	const half = size / 2;
	const g = ctx.createRadialGradient(half, half, 0, half, half, half);
	g.addColorStop(0, 'rgba(255,255,255,1)');
	g.addColorStop(innerStop, 'rgba(255,255,255,0.42)');
	g.addColorStop(1, 'rgba(255,255,255,0)');
	ctx.fillStyle = g;
	ctx.fillRect(0, 0, size, size);
	return c;
}

export function createAmbient(canvas, getContainer) {
	const compact = window.innerWidth < 600 || !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
	const dpr = Math.min(window.devicePixelRatio || 1, compact ? 1.25 : 1.75);
	const frameInterval = compact ? 1000 / 30 : 0;
	const ctx = canvas.getContext('2d');
	const softSprite = makeSprite(64, 0.22);
	const bokehSprite = makeSprite(96, 0.55);

	let cw = 0;
	let ch = 0;
	let mode = 'cover';
	let customAccent = null;
	let curAccent = [...MOODS.cover.accent];
	let curSecondary = [...MOODS.cover.secondary];
	let curGlow = [...MOODS.cover.glow];
	let curGlowPos = [...MOODS.cover.glowPos];
	let shooting = null;
	let lastShoot = 0;
	let lastT = 0;
	let bursts = [];
	let lastBurst = 0;
	let dirty = true;

	const particles = [];
	const count = compact ? 28 : 48;
	for (let i = 0; i < count; i++) {
		particles.push({
			x: Math.random(),
			y: Math.random(),
			r: 0.8 + Math.random() * 2.2,
			vx: (Math.random() - 0.5) * 0.00014,
			vy: -0.000035 - Math.random() * 0.0001,
			phase: Math.random() * Math.PI * 2,
			pulse: 0.35 + Math.random() * 0.75,
			tint: Math.random(),
			depth: 0.4 + Math.random() * 0.8,
			angle: Math.random() * Math.PI * 2,
			spin: (Math.random() - 0.5) * 0.0012,
		});
	}

	function resize() {
		const root = getContainer();
		if (!canvas || !root) return;
		cw = root.clientWidth;
		ch = root.clientHeight;
		canvas.width = Math.round(cw * dpr);
		canvas.height = Math.round(ch * dpr);
		canvas.style.width = cw + 'px';
		canvas.style.height = ch + 'px';
		dirty = true;
	}

	function spawnBurst(cx, cy, rgb) {
		const sparks = [];
		const n = 26;
		for (let i = 0; i < n; i++) {
			const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.16;
			const spd = 0.06 + Math.random() * 0.12;
			sparks.push({ ang, spd, size: 1.2 + Math.random() * 1.6 });
		}
		bursts.push({ cx, cy, rgb, born: performance.now(), dur: 1700, sparks });
		if (bursts.length > 4) bursts.shift();
	}

	function setMode(kind, accentHex) {
		mode = MOODS[kind] ? kind : 'cover';
		customAccent = hexToRgb(accentHex);
		dirty = true;
		const m = MOODS[mode];
		if (m && m.fireworks && cw && ch) {
			spawnBurst(0.26 + Math.random() * 0.48, 0.16 + Math.random() * 0.18, customAccent || m.accent);
			lastBurst = performance.now();
		}
	}

	function lerpArr(cur, target, rate) {
		for (let i = 0; i < cur.length; i++) {
			cur[i] += (target[i] - cur[i]) * rate;
		}
	}

	function render(t, reducedMotion) {
		if (!canvas || !cw || !ch) return;
		const elapsed = lastT ? t - lastT : 16.67;
		if (reducedMotion && lastT && !dirty) return;
		if (!reducedMotion && frameInterval && lastT && elapsed < frameInterval - 1) return;
		const dt = lastT ? Math.min(48, elapsed) : 16;
		lastT = t;
		dirty = false;
		const step = reducedMotion ? 0 : dt / 16.67;

		const mood = MOODS[mode] || MOODS.cover;
		const targetAccent = customAccent || mood.accent;
		const targetGlow = customAccent ? [customAccent[0], customAccent[1], customAccent[2], mood.glow[3]] : mood.glow;
		const lerpRate = reducedMotion ? 1 : Math.min(1, 0.05 * step);
		lerpArr(curAccent, targetAccent, lerpRate);
		lerpArr(curSecondary, mood.secondary, lerpRate);
		lerpArr(curGlow, targetGlow, lerpRate);
		lerpArr(curGlowPos, mood.glowPos, lerpRate);

		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, cw, ch);

		const breathe = reducedMotion ? 1 : 0.9 + 0.1 * Math.sin(t * 0.0007);
		const gx = curGlowPos[0] * cw;
		const gy = curGlowPos[1] * ch;
		const gr = Math.max(cw, ch) * 0.58 * breathe;
		const glowGrad = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
		glowGrad.addColorStop(0, `rgba(${Math.round(curGlow[0])},${Math.round(curGlow[1])},${Math.round(curGlow[2])},${curGlow[3].toFixed(3)})`);
		glowGrad.addColorStop(0.55, `rgba(${Math.round(curGlow[0])},${Math.round(curGlow[1])},${Math.round(curGlow[2])},${(curGlow[3] * 0.24).toFixed(3)})`);
		glowGrad.addColorStop(1, 'rgba(0,0,0,0)');
		ctx.fillStyle = glowGrad;
		ctx.fillRect(0, 0, cw, ch);

		ctx.globalCompositeOperation = 'lighter';
		const style = mood.style;
		const speed = mood.speed;

		for (let i = 0; i < particles.length; i++) {
			const p = particles[i];
			if (!reducedMotion) {
				if (style === 'forest') {
					const isRedstone = p.tint > 0.78;
					p.x += (p.vx * 1.4 + Math.sin(t * 0.0007 + p.phase) * 0.00018) * step;
					p.y += (isRedstone ? p.vy * 1.1 : Math.abs(p.vy) * 0.9) * speed * step;
					p.angle += p.spin * dt;
				} else if (style === 'stars') {
					p.x += p.vx * 0.16 * step;
					p.y += p.vy * 0.14 * step;
				} else if (style === 'bokeh') {
					p.x += (p.vx * 0.7 + Math.sin(t * 0.0003 + p.phase) * 0.00007) * step;
					p.y += p.vy * 0.65 * speed * step;
				} else {
					p.x += (p.vx + Math.sin(t * 0.00045 + p.phase) * 0.00009) * step;
					p.y += p.vy * speed * step;
				}
				if (p.y < -0.06) { p.y = 1.06; p.x = Math.random(); }
				else if (p.y > 1.06) { p.y = -0.06; p.x = Math.random(); }
				if (p.x < -0.06) p.x = 1.06;
				else if (p.x > 1.06) p.x = -0.06;
			}

			const twinkle = 0.5 + 0.5 * Math.sin(t * (style === 'stars' ? 0.0022 : 0.0011) * p.pulse + p.phase);
			const alpha = (style === 'stars' ? 0.15 + 0.75 * twinkle : 0.18 + 0.44 * twinkle) * p.depth;
			const useSecondary = style === 'forest' ? (p.tint > 0.78 ? 1 : 0.12) : p.tint * 0.45;
			const rr = Math.round(curAccent[0] * (1 - useSecondary) + curSecondary[0] * useSecondary);
			const gg = Math.round(curAccent[1] * (1 - useSecondary) + curSecondary[1] * useSecondary);
			const bb = Math.round(curAccent[2] * (1 - useSecondary) + curSecondary[2] * useSecondary);

			const px = p.x * cw;
			const py = p.y * ch;

			if (style === 'bokeh' && i % 3 === 0) {
				const size = p.r * 13 * p.depth;
				ctx.globalAlpha = alpha * 0.32;
				ctx.drawImage(bokehSprite, px - size / 2, py - size / 2, size, size);
			} else if (style === 'forest' && p.tint <= 0.78 && i % 2 === 0) {
				ctx.save();
				ctx.translate(px, py);
				ctx.rotate(p.angle);
				ctx.globalAlpha = alpha * 0.65;
				ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
				ctx.beginPath();
				ctx.ellipse(0, 0, p.r * 2.1, p.r * 0.8, 0, 0, Math.PI * 2);
				ctx.fill();
				ctx.restore();
			} else if (style === 'stars') {
				const glowSize = p.r * 5.5;
				ctx.globalAlpha = alpha * 0.55;
				ctx.drawImage(softSprite, px - glowSize / 2, py - glowSize / 2, glowSize, glowSize);
				ctx.globalAlpha = Math.min(1, alpha + 0.2);
				ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
				ctx.beginPath();
				ctx.arc(px, py, Math.max(0.7, p.r * 0.55), 0, Math.PI * 2);
				ctx.fill();
			} else {
				const size = p.r * 7.5;
				ctx.globalAlpha = alpha * 0.52;
				ctx.drawImage(softSprite, px - size / 2, py - size / 2, size, size);
				ctx.globalAlpha = Math.min(1, alpha * 0.82);
				ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
				ctx.beginPath();
				ctx.arc(px, py, Math.max(0.8, p.r * 0.62), 0, Math.PI * 2);
				ctx.fill();
			}
		}

		// Celebration fireworks on topbook / summary
		if (!reducedMotion && mood.fireworks && t - lastBurst > 3400) {
			spawnBurst(0.18 + Math.random() * 0.64, 0.14 + Math.random() * 0.22, Math.random() > 0.5 ? curAccent : curSecondary);
			lastBurst = t;
		}
		if (!reducedMotion && bursts.length) {
			const now = performance.now();
			bursts = bursts.filter(b => now - b.born < b.dur);
			for (const b of bursts) {
				const p = (now - b.born) / b.dur;
				const ease = 1 - Math.pow(1 - p, 3);
				const fade = p < 0.2 ? p / 0.2 : Math.max(0, 1 - (p - 0.2) / 0.8);
				const ox = b.cx * cw;
				const oy = b.cy * ch;
				const radiusBase = Math.min(cw, ch) * 0.22;
				for (const sp of b.sparks) {
					const dist = ease * sp.spd * radiusBase * 6;
					const sx = ox + Math.cos(sp.ang) * dist;
					const sy = oy + Math.sin(sp.ang) * dist + p * p * 24;
					const tx = ox + Math.cos(sp.ang) * (dist * 0.72);
					const ty = oy + Math.sin(sp.ang) * (dist * 0.72) + p * p * 16;
					ctx.globalAlpha = fade * 0.7;
					ctx.strokeStyle = `rgb(${Math.round(b.rgb[0])},${Math.round(b.rgb[1])},${Math.round(b.rgb[2])})`;
					ctx.lineWidth = sp.size * 0.85;
					ctx.lineCap = 'round';
					ctx.beginPath();
					ctx.moveTo(tx, ty);
					ctx.lineTo(sx, sy);
					ctx.stroke();
				}
			}
		}

		// Shooting star
		if (!reducedMotion) {
			const interval = style === 'stars' ? 4200 : 9500;
			const chance = style === 'stars' ? 0.012 : 0.0035;
			if (!shooting && t - lastShoot > interval && Math.random() < chance) {
				shooting = {
					x: Math.random() * 0.55 + 0.15,
					y: Math.random() * 0.24 + 0.04,
					dx: 0.2 + Math.random() * 0.12,
					dy: 0.11 + Math.random() * 0.07,
					born: t,
				};
				lastShoot = t;
			}
			if (shooting) {
				const age = (t - shooting.born) / 950;
				if (age >= 1) {
					shooting = null;
				} else {
					const sx = (shooting.x + age * shooting.dx) * cw;
					const sy = (shooting.y + age * shooting.dy) * ch;
					const tx = sx - shooting.dx * cw * 0.22;
					const ty = sy - shooting.dy * ch * 0.22;
					const grad = ctx.createLinearGradient(sx, sy, tx, ty);
					const a = Math.sin(age * Math.PI) * (style === 'stars' ? 0.9 : 0.6);
					grad.addColorStop(0, `rgba(246, 238, 218, ${a.toFixed(3)})`);
					grad.addColorStop(1, 'rgba(246, 238, 218, 0)');
					ctx.globalAlpha = 1;
					ctx.strokeStyle = grad;
					ctx.lineWidth = 1.5;
					ctx.lineCap = 'round';
					ctx.beginPath();
					ctx.moveTo(sx, sy);
					ctx.lineTo(tx, ty);
					ctx.stroke();
				}
			}
		}

		ctx.globalAlpha = 1;
		ctx.globalCompositeOperation = 'source-over';
	}

	return { resize, setMode, render };
}
