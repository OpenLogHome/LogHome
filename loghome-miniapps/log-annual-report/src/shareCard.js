function drawRoundRect(ctx, x, y, w, h, r) {
	ctx.beginPath();
	ctx.moveTo(x + r, y);
	ctx.arcTo(x + w, y, x + w, y + h, r);
	ctx.arcTo(x + w, y + h, x, y + h, r);
	ctx.arcTo(x, y + h, x, y, r);
	ctx.arcTo(x, y, x + w, y, r);
	ctx.closePath();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
	const chars = Array.from(String(text || ''));
	let line = '';
	let lines = 0;
	for (let i = 0; i < chars.length; i++) {
		const test = line + chars[i];
		if (ctx.measureText(test).width > maxWidth && line) {
			lines++;
			if (lines >= maxLines) {
				ctx.fillText(line.slice(0, -1) + '…', x, y);
				return y + lineHeight;
			}
			ctx.fillText(line, x, y);
			line = chars[i];
			y += lineHeight;
		} else {
			line = test;
		}
	}
	if (line) ctx.fillText(line, x, y);
	return y + lineHeight;
}

function drawCoverImage(ctx, img, x, y, w, h) {
	const ir = img.width / img.height;
	const tr = w / h;
	let sx = 0, sy = 0, sw = img.width, sh = img.height;
	if (ir > tr) {
		sw = img.height * tr;
		sx = (img.width - sw) / 2;
	} else {
		sh = img.width / tr;
		sy = (img.height - sh) / 2;
	}
	ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

export function renderShareCard({
	theme = 'night',
	year,
	userName,
	userInitial,
	avatar,
	topBookCover,
	topBookName,
	readingColor,
	readingColorName,
	highlightQuote,
	personaTitle,
	personaSubtitle,
	stats,
	cardBrand,
	cardFooter,
	cardKicker,
	tileLabels,
}) {
	const W = 750;
	const H = 1334;
	const canvas = document.createElement('canvas');
	canvas.width = W;
	canvas.height = H;
	const ctx = canvas.getContext('2d');

	const isPaper = theme === 'paper';
	const isAurora = theme === 'aurora';
	const accentHex = (readingColor && readingColor.hex) || '#e8a849';
	const secondaryHex = (readingColor && readingColor.secondary_hex) || '#508991';

	// 1. Theme Background
	const bg = ctx.createLinearGradient(0, 0, W * 0.45, H);
	if (isPaper) {
		bg.addColorStop(0, '#f7f1e3');
		bg.addColorStop(0.55, '#efe4ce');
		bg.addColorStop(1, '#e5d5b7');
	} else if (isAurora) {
		bg.addColorStop(0, '#0f1620');
		bg.addColorStop(0.38, secondaryHex);
		bg.addColorStop(0.76, '#141923');
		bg.addColorStop(1, '#0c1016');
	} else {
		bg.addColorStop(0, '#0b1218');
		bg.addColorStop(0.45, '#10201a');
		bg.addColorStop(0.84, '#1c150d');
		bg.addColorStop(1, '#100d09');
	}
	ctx.fillStyle = bg;
	ctx.fillRect(0, 0, W, H);

	// Soft top ambient glow
	const glow = ctx.createRadialGradient(580, 180, 10, 580, 180, 460);
	if (isPaper) {
		glow.addColorStop(0, 'rgba(200,130,50,0.14)');
		glow.addColorStop(1, 'rgba(200,130,50,0)');
	} else if (isAurora) {
		glow.addColorStop(0, accentHex + '55');
		glow.addColorStop(1, 'rgba(0,0,0,0)');
	} else {
		glow.addColorStop(0, 'rgba(232,168,73,0.18)');
		glow.addColorStop(1, 'rgba(0,0,0,0)');
	}
	ctx.fillStyle = glow;
	ctx.fillRect(0, 0, W, H);

	const inkMain = isPaper ? '#1e1912' : '#f2ead9';
	const inkSub = isPaper ? '#675a48' : '#a8b6c4';
	const inkAccent = isPaper ? '#b8681f' : (isAurora ? accentHex : '#e8a849');
	const borderSoft = isPaper ? 'rgba(80,58,30,0.18)' : 'rgba(242,234,217,0.15)';
	const tileBg = isPaper ? 'rgba(255,252,244,0.72)' : 'rgba(12,18,24,0.52)';

	// Paper grain speckles
	let seed = year * 7919 + (isPaper ? 97 : 31);
	const rand = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
	for (let i = 0; i < 140; i++) {
		ctx.fillStyle = isPaper ? `rgba(90,65,30,${(0.02 + rand() * 0.05).toFixed(3)})` : `rgba(242,234,217,${(0.02 + rand() * 0.07).toFixed(3)})`;
		ctx.beginPath();
		ctx.arc(rand() * W, rand() * H, 0.8 + rand() * 1.5, 0, Math.PI * 2);
		ctx.fill();
	}

	// Outer double editorial border
	ctx.strokeStyle = isPaper ? 'rgba(184,104,31,0.28)' : 'rgba(232,168,73,0.28)';
	ctx.lineWidth = 1.2;
	drawRoundRect(ctx, 26, 26, W - 52, H - 52, 22);
	ctx.stroke();

	const serif = 'Georgia, "Noto Serif SC", "Songti SC", "SimSun", serif';
	const sans = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

	// 2. Header: User + Year + Title
	const ay = 104;
	ctx.save();
	ctx.beginPath(); ctx.arc(92, ay, 30, 0, Math.PI * 2); ctx.closePath();
	ctx.fillStyle = isPaper ? 'rgba(184,104,31,0.14)' : 'rgba(232,168,73,0.16)';
	ctx.fill();
	ctx.clip();
	if (avatar) {
		try { drawCoverImage(ctx, avatar, 62, ay - 30, 60, 60); } catch (e) {}
	} else {
		ctx.fillStyle = inkAccent;
		ctx.font = 'bold 28px ' + sans;
		ctx.textAlign = 'center';
		ctx.fillText(userInitial, 92, ay + 10);
		ctx.textAlign = 'left';
	}
	ctx.restore();
	ctx.beginPath(); ctx.arc(92, ay, 30, 0, Math.PI * 2);
	ctx.strokeStyle = inkAccent; ctx.lineWidth = 1.8; ctx.stroke();

	ctx.fillStyle = inkMain;
	ctx.font = '600 28px ' + sans;
	ctx.fillText(userName, 138, ay - 2);
	ctx.fillStyle = inkSub;
	ctx.font = '20px ' + sans;
	ctx.fillText(cardBrand, 138, ay + 26);

	ctx.fillStyle = inkAccent;
	ctx.font = 'bold 54px ' + serif;
	ctx.textAlign = 'right';
	ctx.fillText(String(year), W - 64, ay + 16);
	ctx.textAlign = 'left';

	// 3. 2x2 Editorial Four-Grid ("年度文学四格")
	const gx = 58;
	const gy = 178;
	const gap = 18;
	const tw = (W - gx * 2 - gap) / 2;
	const th = 310;

	const labels = tileLabels || {
		book: '年度最长情',
		color: '年度阅读色',
		persona: '年度关键词',
		quote: '心动书摘',
	};

	// Tile 1 (Top-Left): Top Book Cover or Spine
	ctx.save();
	drawRoundRect(ctx, gx, gy, tw, th, 20);
	ctx.fillStyle = tileBg;
	ctx.fill();
	ctx.clip();
	if (topBookCover) {
		try {
			drawCoverImage(ctx, topBookCover, gx, gy, tw, th);
			const scrim = ctx.createLinearGradient(0, gy + th * 0.35, 0, gy + th);
			scrim.addColorStop(0, 'rgba(10,14,18,0.08)');
			scrim.addColorStop(1, 'rgba(10,14,18,0.88)');
			ctx.fillStyle = scrim;
			ctx.fillRect(gx, gy, tw, th);
		} catch (e) {}
	} else {
		const sp = ctx.createLinearGradient(gx, gy, gx + tw, gy + th);
		sp.addColorStop(0, isPaper ? '#3a2c1d' : '#2b203c');
		sp.addColorStop(1, '#14101c');
		ctx.fillStyle = sp;
		ctx.fillRect(gx, gy, tw, th);
		ctx.fillStyle = 'rgba(232,168,73,0.16)';
		ctx.font = 'bold 148px ' + serif;
		ctx.textAlign = 'center';
		ctx.fillText((topBookName || '木').slice(0, 1), gx + tw / 2, gy + 190);
		ctx.textAlign = 'left';
	}
	ctx.fillStyle = 'rgba(242,234,217,0.78)';
	ctx.font = '600 18px ' + sans;
	ctx.fillText(labels.book, gx + 20, gy + 36);
	ctx.fillStyle = '#f8f2e4';
	ctx.font = 'bold 28px ' + serif;
	wrapText(ctx, topBookName ? `《${topBookName}》` : cardBrand, gx + 20, gy + th - 58, tw - 40, 34, 2);
	ctx.restore();
	ctx.strokeStyle = borderSoft;
	ctx.lineWidth = 1;
	drawRoundRect(ctx, gx, gy, tw, th, 20);
	ctx.stroke();

	// Tile 2 (Top-Right): Annual Reading Color Swatch
	const t2x = gx + tw + gap;
	ctx.save();
	drawRoundRect(ctx, t2x, gy, tw, th, 20);
	const cg = ctx.createLinearGradient(t2x, gy, t2x + tw, gy + th);
	cg.addColorStop(0, accentHex);
	cg.addColorStop(1, secondaryHex);
	ctx.fillStyle = cg;
	ctx.fill();
	ctx.clip();
	// Subtle concentric ring watermark inside color card
	for (let r = 1; r <= 4; r++) {
		ctx.beginPath();
		ctx.arc(t2x + tw - 24, gy + 34, 26 + r * 28, 0, Math.PI * 2);
		ctx.strokeStyle = 'rgba(255,255,255,0.22)';
		ctx.lineWidth = 1.2;
		ctx.stroke();
	}
	const cScrim = ctx.createLinearGradient(0, gy + th * 0.45, 0, gy + th);
	cScrim.addColorStop(0, 'rgba(0,0,0,0)');
	cScrim.addColorStop(1, 'rgba(0,0,0,0.45)');
	ctx.fillStyle = cScrim;
	ctx.fillRect(t2x, gy, tw, th);
	ctx.fillStyle = 'rgba(255,255,255,0.88)';
	ctx.font = '600 18px ' + sans;
	ctx.fillText(labels.color, t2x + 20, gy + 36);
	ctx.fillStyle = '#ffffff';
	ctx.font = 'bold 34px ' + serif;
	ctx.fillText(readingColorName || accentHex.toUpperCase(), t2x + 20, gy + th - 56);
	ctx.fillStyle = 'rgba(255,255,255,0.8)';
	ctx.font = '20px ' + serif;
	ctx.fillText(accentHex.toUpperCase(), t2x + 20, gy + th - 24);
	ctx.restore();
	ctx.strokeStyle = borderSoft;
	drawRoundRect(ctx, t2x, gy, tw, th, 20);
	ctx.stroke();

	// Tile 3 (Bottom-Left): Persona Keyword & Seal
	const t3y = gy + th + gap;
	ctx.save();
	drawRoundRect(ctx, gx, t3y, tw, th, 20);
	ctx.fillStyle = tileBg;
	ctx.fill();
	ctx.clip();
	// Mini woodcut seal
	ctx.beginPath(); ctx.arc(gx + tw - 54, t3y + 58, 36, 0, Math.PI * 2);
	ctx.strokeStyle = inkAccent; ctx.lineWidth = 1.5; ctx.stroke();
	ctx.beginPath(); ctx.arc(gx + tw - 54, t3y + 58, 28, 0, Math.PI * 2);
	ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
	ctx.fillStyle = inkAccent; ctx.font = 'bold 18px ' + serif; ctx.textAlign = 'center';
	ctx.fillText(String(year), gx + tw - 54, t3y + 64); ctx.textAlign = 'left';

	ctx.fillStyle = inkSub;
	ctx.font = '600 18px ' + sans;
	ctx.fillText(labels.persona, gx + 20, t3y + 36);
	ctx.fillStyle = inkAccent;
	ctx.font = 'bold 42px ' + serif;
	wrapText(ctx, personaTitle, gx + 20, t3y + 152, tw - 40, 48, 2);
	ctx.fillStyle = inkSub;
	ctx.font = '21px ' + sans;
	wrapText(ctx, personaSubtitle, gx + 20, t3y + 224, tw - 40, 30, 3);
	ctx.restore();
	ctx.strokeStyle = borderSoft;
	drawRoundRect(ctx, gx, t3y, tw, th, 20);
	ctx.stroke();

	// Tile 4 (Bottom-Right): Highlight Quote or Kicker
	ctx.save();
	drawRoundRect(ctx, t2x, t3y, tw, th, 20);
	ctx.fillStyle = tileBg;
	ctx.fill();
	ctx.clip();
	ctx.fillStyle = inkSub;
	ctx.font = '600 18px ' + sans;
	ctx.fillText(labels.quote, t2x + 20, t3y + 36);
	ctx.fillStyle = inkAccent;
	ctx.font = 'bold 58px ' + serif;
	ctx.fillText('“', t2x + 18, t3y + 104);
	ctx.fillStyle = inkMain;
	ctx.font = '24px ' + serif;
	wrapText(ctx, highlightQuote || personaSubtitle, t2x + 24, t3y + 136, tw - 46, 36, 4);
	ctx.restore();
	ctx.strokeStyle = borderSoft;
	drawRoundRect(ctx, t2x, t3y, tw, th, 20);
	ctx.stroke();

	// 4. Ticket Perforation Divider
	const divY = 856;
	ctx.save();
	ctx.strokeStyle = isPaper ? 'rgba(184,104,31,0.34)' : 'rgba(232,168,73,0.32)';
	ctx.lineWidth = 1.4;
	ctx.setLineDash([7, 7]);
	ctx.beginPath();
	ctx.moveTo(58, divY);
	ctx.lineTo(W - 58, divY);
	ctx.stroke();
	ctx.setLineDash([]);
	ctx.restore();

	// 5. 3x2 Clean Editorial Stats Matrix
	const sx = 64;
	const sy = 900;
	const colW = (W - 128) / 3;
	const rowH = 136;

	ctx.strokeStyle = borderSoft;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(sx, sy + rowH);
	ctx.lineTo(W - sx, sy + rowH);
	ctx.stroke();
	for (let c = 1; c < 3; c++) {
		ctx.beginPath();
		ctx.moveTo(sx + c * colW, sy + 10);
		ctx.lineTo(sx + c * colW, sy + rowH * 2 - 14);
		ctx.stroke();
	}

	stats.slice(0, 6).forEach((s, i) => {
		const col = i % 3;
		const row = Math.floor(i / 3);
		const x = sx + col * colW + (col > 0 ? 18 : 2);
		const y = sy + row * rowH;

		ctx.fillStyle = i === 0 || i === 2 ? inkAccent : inkMain;
		ctx.font = 'bold 34px ' + serif;
		ctx.fillText(s[0], x, y + 58);

		ctx.fillStyle = inkSub;
		ctx.font = '20px ' + sans;
		ctx.fillText(s[1], x, y + 96);
	});

	// 6. Footer Colophon
	const footY = 1218;
	ctx.strokeStyle = borderSoft;
	ctx.lineWidth = 1;
	ctx.beginPath();
	ctx.moveTo(58, footY);
	ctx.lineTo(W - 58, footY);
	ctx.stroke();

	ctx.beginPath(); ctx.arc(72, footY + 46, 10, 0, Math.PI * 2);
	ctx.strokeStyle = inkAccent; ctx.lineWidth = 2; ctx.stroke();
	ctx.beginPath(); ctx.arc(72, footY + 46, 4.5, 0, Math.PI * 2);
	ctx.strokeStyle = isPaper ? '#5e8c45' : 'rgba(142,201,106,0.85)'; ctx.lineWidth = 1.2; ctx.stroke();

	ctx.fillStyle = inkMain;
	ctx.font = '24px ' + sans;
	ctx.fillText(cardFooter, 96, footY + 54);

	ctx.fillStyle = inkSub;
	ctx.font = '19px ' + sans;
	ctx.textAlign = 'right';
	ctx.fillText(cardKicker || 'miniapps.loghome.ink/log-annual-report', W - 58, footY + 53);
	ctx.textAlign = 'left';

	return canvas.toDataURL('image/png');
}
