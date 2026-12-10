import { fontName } from '@stage-labs/kit/tokens';
import type { InteriorKind } from './catalog';

export const SIGN_ROW = 170;
export const SIGN_WIDTH = 1024;
export const SIGN_ROWS: readonly InteriorKind[] = ['guns', 'market', 'club', 'lobby', 'garage', 'bank', 'barber'];

const HEAD = fontName.head;
const SANS = fontName.sans;

export async function loadSignFonts(): Promise<void> {
  try {
    await Promise.race([
      Promise.all([document.fonts.load(`96px ${HEAD}`), document.fonts.load(`48px ${SANS}`)]),
      new Promise((resolve) => {
        window.setTimeout(resolve, 2500);
      }),
    ]);
  } catch {
    return;
  }
}

function fit(context: CanvasRenderingContext2D, text: string, font: string, size: number, max: number): number {
  let current = size;
  context.font = `${current}px ${font}`;
  while (context.measureText(text).width > max && current > 12) {
    current -= 2;
    context.font = `${current}px ${font}`;
  }
  return current;
}

function board(context: CanvasRenderingContext2D, y: number, fill: string | CanvasGradient, edge: string): void {
  context.fillStyle = fill;
  context.beginPath();
  context.roundRect(6, y + 6, SIGN_WIDTH - 12, SIGN_ROW - 12, 14);
  context.fill();
  context.lineWidth = 6;
  context.strokeStyle = edge;
  context.stroke();
}

function glowText(context: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, blur: number): void {
  context.save();
  context.shadowColor = color;
  for (const amount of [blur, blur * 0.5, blur * 0.2]) {
    context.shadowBlur = amount;
    context.fillStyle = color;
    context.fillText(text, x, y);
  }
  context.shadowBlur = 0;
  context.fillStyle = '#ffffff';
  context.globalAlpha = 0.85;
  context.fillText(text, x, y);
  context.restore();
}

export function paintSignAtlas(context: CanvasRenderingContext2D): void {
  context.clearRect(0, 0, SIGN_WIDTH, SIGN_ROW * SIGN_ROWS.length);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const [row, kind] of SIGN_ROWS.entries()) {
    const y = row * SIGN_ROW;
    const middle = y + SIGN_ROW / 2;
    if (kind === 'guns') {
      board(context, y, '#5c1014', '#2a0709');
      context.strokeStyle = '#ffffff';
      context.lineWidth = 7;
      context.beginPath();
      context.arc(120, middle, 42, 0, Math.PI * 2);
      context.moveTo(120, middle - 60);
      context.lineTo(120, middle + 60);
      context.moveTo(60, middle);
      context.lineTo(180, middle);
      context.stroke();
      fit(context, 'SUNSET ARMS', HEAD, 96, 700);
      glowText(context, 'SUNSET ARMS', 570, middle + 4, '#ffe9d6', 6);
    } else if (kind === 'market') {
      board(context, y, '#14773f', '#0b4424');
      context.fillStyle = '#ffffff';
      fit(context, '24/7', HEAD, 120, 300);
      context.fillText('24/7', 250, middle + 6);
      context.fillStyle = '#ffd400';
      fit(context, 'MARKET', HEAD, 84, 440);
      context.fillText('MARKET', 680, middle + 4);
    } else if (kind === 'club') {
      board(context, y, '#120a14', '#ff3d9a');
      context.save();
      context.translate(SIGN_WIDTH / 2, middle + 6);
      context.transform(1, 0, -0.18, 1, 0, 0);
      fit(context, 'Flamingo', HEAD, 120, 760);
      glowText(context, 'Flamingo', 0, 0, '#ff3d9a', 26);
      context.restore();
    } else if (kind === 'lobby') {
      board(context, y, '#1f1d1b', '#b8925c');
      const gold = context.createLinearGradient(0, y, 0, y + SIGN_ROW);
      gold.addColorStop(0, '#f6d79c');
      gold.addColorStop(0.5, '#c8a062');
      gold.addColorStop(1, '#f2cf8e');
      context.fillStyle = gold;
      fit(context, 'THE PALMS', HEAD, 92, 720);
      context.fillText('THE PALMS', SIGN_WIDTH / 2, middle - 10);
      context.font = `34px ${SANS}`;
      context.fillText('RESIDENCES', SIGN_WIDTH / 2, middle + 48);
    } else if (kind === 'garage') {
      board(context, y, '#161616', '#ffb000');
      context.save();
      context.beginPath();
      context.roundRect(6, y + 6, SIGN_WIDTH - 12, SIGN_ROW - 12, 14);
      context.clip();
      context.fillStyle = '#ffb000';
      for (let x = -200; x < SIGN_WIDTH; x += 70) {
        context.beginPath();
        context.moveTo(x, y + SIGN_ROW);
        context.lineTo(x + 35, y + SIGN_ROW);
        context.lineTo(x + 95, y);
        context.lineTo(x + 60, y);
        context.fill();
      }
      context.restore();
      context.fillStyle = '#161616';
      context.fillRect(180, y + 22, SIGN_WIDTH - 360, SIGN_ROW - 44);
      context.fillStyle = '#ffffff';
      fit(context, 'GARAGE', HEAD, 100, 560);
      context.fillText('GARAGE', SIGN_WIDTH / 2, middle + 4);
    } else if (kind === 'barber') {
      board(context, y, '#14181f', '#d7263d');
      context.save();
      context.beginPath();
      context.roundRect(70, y + 26, 60, SIGN_ROW - 52, 30);
      context.clip();
      context.fillStyle = '#f4f1ea';
      context.fillRect(70, y + 26, 60, SIGN_ROW - 52);
      for (let stripe = -4; stripe < 10; stripe++) {
        context.fillStyle = stripe % 2 === 0 ? '#d7263d' : '#1f4fa8';
        context.beginPath();
        context.moveTo(70, y + 26 + stripe * 26);
        context.lineTo(130, y + 26 + stripe * 26 - 34);
        context.lineTo(130, y + 26 + stripe * 26 - 22);
        context.lineTo(70, y + 26 + stripe * 26 + 12);
        context.fill();
      }
      context.restore();
      context.fillStyle = '#f4f1ea';
      fit(context, 'SUNSET BARBERS', HEAD, 92, 760);
      context.fillText('SUNSET BARBERS', 590, middle - 6);
      context.fillStyle = '#e9c27a';
      context.font = `32px ${SANS}`;
      context.fillText('CUTS AND SHAVES', 590, middle + 52);
    } else {
      const stone = context.createLinearGradient(0, y, 0, y + SIGN_ROW);
      stone.addColorStop(0, '#f1ece2');
      stone.addColorStop(1, '#d9d1c3');
      board(context, y, stone, '#9b8f7d');
      context.fillStyle = '#14233d';
      fit(context, 'PACIFIC BANK', HEAD, 92, 820);
      context.fillText('PACIFIC BANK', SIGN_WIDTH / 2, middle + 4);
    }
  }
}

export function paintClubNeon(context: CanvasRenderingContext2D, width: number, height: number): void {
  context.clearRect(0, 0, width, height);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.save();
  context.translate(width / 2, height / 2 + 8);
  context.transform(1, 0, -0.2, 1, 0, 0);
  fit(context, 'Flamingo', HEAD, 190, width * 0.82);
  glowText(context, 'Flamingo', 0, 0, '#ff3d9a', 40);
  context.restore();
}
