import * as THREE from 'three';

function createCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for procedural texture.');
  }
  return { canvas, ctx };
}

export function createStorefrontSignTexture(cafeName: string): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(1024, 256);

  // Dark walnut backing with subtle warm rim
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#2b1b12');
  grad.addColorStop(1, '#1a100b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#d99a4e';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);

  // Coffee cup icon on left
  ctx.fillStyle = '#f5c27b';
  ctx.beginPath();
  ctx.roundRect(62, 92, 68, 72, [6, 6, 22, 22]);
  ctx.fill();
  ctx.strokeStyle = '#f5c27b';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(134, 126, 18, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();

  // Steam waves
  ctx.lineWidth = 5;
  for (let i = 0; i < 3; i += 1) {
    const sx = 78 + i * 18;
    ctx.beginPath();
    ctx.moveTo(sx, 80);
    ctx.quadraticCurveTo(sx - 8, 66, sx + 4, 52);
    ctx.stroke();
  }

  // Café name text
  const label = cafeName.trim().toUpperCase() || 'OAK & EMBER CAFÉ';
  ctx.fillStyle = '#fff5e4';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  let fontSize = 78;
  ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
  while (ctx.measureText(label).width > 760 && fontSize > 38) {
    fontSize -= 4;
    ctx.font = `800 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
  }
  ctx.shadowColor = 'rgba(245, 194, 123, 0.55)';
  ctx.shadowBlur = 18;
  ctx.fillText(label, 182, 118);

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#d99a4e';
  ctx.font = '600 28px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('SPECIALTY COFFEE  •  ROASTERY  •  LOUNGE', 184, 186);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createMenuBoardTexture(cafeName: string): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(768, 384);

  ctx.fillStyle = '#18181b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#c28a4f';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

  ctx.fillStyle = '#f5c27b';
  ctx.font = '700 32px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText((cafeName.trim() || 'Café Menu').toUpperCase(), 38, 60);

  ctx.fillStyle = '#71717a';
  ctx.fillRect(38, 78, canvas.width - 76, 3);

  const items: Array<[string, string]> = [
    ['Flat White', '$12'],
    ['Vanilla Latte', '$14'],
    ['Cappuccino', '$11'],
    ['Caramel Mocha', '$15'],
    ['Cortado', '$10'],
    ['Iced Americano', '$11'],
  ];

  ctx.font = '600 26px ui-monospace, monospace';
  items.forEach(([name, price], i) => {
    const col = i < 3 ? 0 : 1;
    const row = i % 3;
    const x = col === 0 ? 44 : 408;
    const y = 138 + row * 72;
    ctx.fillStyle = '#f4f4f5';
    ctx.textAlign = 'left';
    ctx.fillText(name, x, y);
    ctx.fillStyle = '#f5c27b';
    ctx.textAlign = 'right';
    ctx.fillText(price, x + 310, y);
  });

  ctx.fillStyle = '#a1a1aa';
  ctx.font = '500 20px "Segoe UI", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Freshly brewed downstairs  •  Manager Office upstairs ↑', canvas.width / 2, 344);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createPcScreenTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 320);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header bar
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, canvas.width, 46);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('CAFÉ OS  •  HQ', 20, 30);

  // KPI cards
  const cards = [
    { x: 20, c: '#34d399', label: 'CASH' },
    { x: 180, c: '#f59e0b', label: 'POP' },
    { x: 340, c: '#38bdf8', label: 'MULT' },
  ];
  for (const card of cards) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(card.x, 66, 146, 84);
    ctx.fillStyle = card.c;
    ctx.fillRect(card.x, 66, 146, 6);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 16px system-ui, sans-serif';
    ctx.fillText(card.label, card.x + 14, 98);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 24px ui-monospace, monospace';
    ctx.fillText('LIVE', card.x + 14, 132);
  }

  // Mini bar chart
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(20, 172, 466, 126);
  const heights = [36, 52, 48, 76, 88, 72, 98, 108];
  heights.forEach((h, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? '#38bdf8' : '#0ea5e9';
    ctx.fillRect(46 + idx * 54, 282 - h, 34, h);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createWoodFloorTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.fillStyle = '#a47548';
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  const tones = ['#9d6f44', '#ab7c4e', '#94673f', '#b28355'];
  for (let row = 0; row < 8; row += 1) {
    const offset = (row % 2) * 128;
    for (let col = -1; col < 3; col += 1) {
      ctx.fillStyle = tones[(row * 3 + col + 4) % tones.length] ?? '#a47548';
      ctx.fillRect(col * 256 + offset, row * plankH, 254, plankH - 2);
      ctx.fillStyle = 'rgba(55, 32, 16, 0.22)';
      ctx.fillRect(col * 256 + offset, row * plankH + plankH - 2, 256, 2);
      ctx.fillRect(col * 256 + offset + 254, row * plankH, 2, plankH);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 4);
  return texture;
}

export function createOfficeFloorTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#3b4a5e';
  ctx.fillRect(2, 2, 124, 124);
  ctx.fillRect(130, 130, 124, 124);
  ctx.fillStyle = '#2d3b4d';
  ctx.fillRect(130, 2, 124, 124);
  ctx.fillRect(2, 130, 124, 124);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 3);
  return texture;
}

export function createDeliverySpotTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Soft yellow hazard apron so the staging zone pops against the sidewalk.
  ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
  ctx.beginPath();
  ctx.roundRect(20, 14, 472, 372, 36);
  ctx.fill();

  // Dark-outlined yellow dashed perimeter.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.setLineDash([30, 22]);
  ctx.strokeStyle = '#0b1324';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.roundRect(20, 14, 472, 372, 36);
  ctx.stroke();
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(20, 14, 472, 372, 36);
  ctx.stroke();
  ctx.restore();

  // Corner arrows pointing into the drop grid.
  ctx.save();
  ctx.strokeStyle = '#0b1324';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const arrowCorners: Array<[number, number, number, number]> = [
    [66, 66, 1, 1],
    [446, 66, -1, 1],
    [66, 330, 1, -1],
    [446, 330, -1, -1],
  ];
  for (const [ax, ay, sx, sy] of arrowCorners) {
    ctx.beginPath();
    ctx.moveTo(ax - 18 * sx, ay);
    ctx.lineTo(ax + 12 * sx, ay);
    ctx.lineTo(ax, ay + 12 * sy);
    ctx.moveTo(ax + 12 * sx, ay);
    ctx.lineTo(ax, ay - 12 * sy);
    ctx.stroke();
  }
  ctx.restore();

  // Bold outlined label plate along the street-facing edge.
  ctx.save();
  ctx.fillStyle = 'rgba(11, 19, 36, 0.9)';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.roundRect(42, 402, 428, 86, 26);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 48px "Avenir Next", "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#0b1324';
  ctx.strokeText('DELIVERY SPOT', 256, 446, 380);
  ctx.fillStyle = '#fde047';
  ctx.fillText('DELIVERY SPOT', 256, 446, 380);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createRestockZoneTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 384);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(56, 189, 248, 0.1)';
  ctx.beginPath();
  ctx.roundRect(14, 12, 484, 360, 30);
  ctx.fill();

  ctx.save();
  ctx.lineCap = 'round';
  ctx.setLineDash([24, 18]);
  ctx.strokeStyle = '#0b1324';
  ctx.lineWidth = 16;
  ctx.beginPath();
  ctx.roundRect(14, 12, 484, 360, 30);
  ctx.stroke();
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.roundRect(14, 12, 484, 360, 30);
  ctx.stroke();
  ctx.restore();

  // Downward chevrons indicating where boxes get unpacked.
  ctx.save();
  ctx.strokeStyle = '#0b1324';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 2; i += 1) {
    const cy = 80 + i * 48;
    ctx.beginPath();
    ctx.moveTo(196, cy);
    ctx.lineTo(256, cy + 34);
    ctx.lineTo(316, cy);
    ctx.stroke();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(196, cy);
    ctx.lineTo(256, cy + 34);
    ctx.lineTo(316, cy);
    ctx.stroke();
    ctx.strokeStyle = '#0b1324';
    ctx.lineWidth = 12;
  }
  ctx.restore();

  ctx.save();
  ctx.fillStyle = 'rgba(11, 19, 36, 0.86)';
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(84, 260, 344, 86, 24);
  ctx.fill();
  ctx.stroke();

  ctx.font = '900 52px "Avenir Next", "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#0b1324';
  ctx.strokeText('RESTOCK', 256, 305, 300);
  ctx.fillStyle = '#fef08a';
  ctx.fillText('RESTOCK', 256, 305, 300);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createDeliveryBoxLabelTexture(label: string): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 160);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Cream packing sticker with chunky dark outline.
  ctx.fillStyle = '#fff3d6';
  ctx.strokeStyle = '#3b2412';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(6, 6, 244, 148, 18);
  ctx.fill();
  ctx.stroke();

  // Small package glyph on the left.
  ctx.save();
  ctx.translate(56, 80);
  ctx.fillStyle = '#f0b56a';
  ctx.strokeStyle = '#3b2412';
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-24, -10);
  ctx.lineTo(0, -22);
  ctx.lineTo(24, -10);
  ctx.lineTo(24, 20);
  ctx.lineTo(0, 32);
  ctx.lineTo(-24, 20);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-24, -10);
  ctx.lineTo(0, 2);
  ctx.lineTo(24, -10);
  ctx.moveTo(0, 2);
  ctx.lineTo(0, 32);
  ctx.stroke();
  ctx.restore();

  // Fit the short label on one or two lines beside the icon.
  const words = label.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const lines = words.length > 1 ? words.slice(0, 2) : words;
  let fontSize = lines.length > 1 ? 31 : 40;
  const maxWidth = 136;
  const setFont = (): void => {
    ctx.font = `900 ${fontSize}px "Avenir Next", "Trebuchet MS", system-ui, sans-serif`;
  };
  setFont();
  while (fontSize > 20 && lines.some((line) => ctx.measureText(line).width > maxWidth)) {
    fontSize -= 1;
    setFont();
  }
  ctx.fillStyle = '#3b2412';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const lineHeight = fontSize + 6;
  const startY = 80 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, 104, startY + idx * lineHeight, maxWidth);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createGoldenGlowTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
  grad.addColorStop(0.32, 'rgba(253, 224, 71, 0.62)');
  grad.addColorStop(0.68, 'rgba(245, 158, 11, 0.22)');
  grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createWoodSlatLabelTexture(text: string): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 128);
  ctx.fillStyle = '#241811';
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = '#d99a4e';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.fillStyle = '#fef3c7';
  ctx.font = '700 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 64);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createBrassNameplateTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 96);
  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0, '#f3d27a');
  grad.addColorStop(0.5, '#c9963f');
  grad.addColorStop(1, '#8f6420');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#5b3b10';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, canvas.width - 10, canvas.height - 10);
  ctx.fillStyle = '#31200a';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('OWNER', canvas.width / 2, canvas.height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
