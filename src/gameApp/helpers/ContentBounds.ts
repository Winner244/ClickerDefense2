/** Прямоугольник непрозрачной части картинки (px картинки) */
export interface ContentRect {
	x: number;
	y: number;
	w: number;
	h: number;
}

type Source = HTMLImageElement | OffscreenCanvas | HTMLCanvasElement;

/**
 * Рамка содержимого картинки без пустых прозрачных полей по краям.
 * Считается один раз на картинку/участок (кэш), дальше наведение — простая проверка прямоугольника.
 */
export class ContentBounds {
	private static readonly ALPHA_MIN: number = 40;
	private static readonly _cache: WeakMap<object, Map<string, ContentRect | null>> = new WeakMap();

	/** Рамка содержимого участка (sx, sy, sw, sh) картинки в координатах этого участка; null — участок пустой */
	static get(source: Source, sx: number = 0, sy: number = 0, sw: number = source.width, sh: number = source.height): ContentRect | null {
		let bySource = ContentBounds._cache.get(source);
		if (!bySource) {
			bySource = new Map();
			ContentBounds._cache.set(source, bySource);
		}
		const key = Math.round(sx) + ',' + Math.round(sy) + ',' + Math.round(sw) + ',' + Math.round(sh);
		if (bySource.has(key)) {
			return bySource.get(key) ?? null;
		}
		const rect = ContentBounds.compute(source, sx, sy, sw, sh);
		// пока картинка не загружена — не кэшируем
		if (source.width > 0) {
			bySource.set(key, rect);
		}
		return rect;
	}

	private static compute(source: Source, sx: number, sy: number, sw: number, sh: number): ContentRect | null {
		const w = Math.max(1, Math.round(sw));
		const h = Math.max(1, Math.round(sh));
		if (!source.width || !source.height) {
			return null;
		}
		const canvas = new OffscreenCanvas(w, h);
		const ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null;
		if (!ctx) {
			return { x: 0, y: 0, w: sw, h: sh };
		}
		ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
		const data = ctx.getImageData(0, 0, w, h).data;
		let minX = w, minY = h, maxX = -1, maxY = -1;
		for (let py = 0; py < h; py++) {
			for (let px = 0; px < w; px++) {
				if (data[(py * w + px) * 4 + 3] > ContentBounds.ALPHA_MIN) {
					if (px < minX) minX = px;
					if (px > maxX) maxX = px;
					if (py < minY) minY = py;
					if (py > maxY) maxY = py;
				}
			}
		}
		if (maxX < 0) {
			return null;
		}
		const kx = sw / w;
		const ky = sh / h;
		return { x: minX * kx, y: minY * ky, w: (maxX - minX + 1) * kx, h: (maxY - minY + 1) * ky };
	}
}
