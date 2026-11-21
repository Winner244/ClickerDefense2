type Source = HTMLImageElement | HTMLCanvasElement | OffscreenCanvas | ImageBitmap;

/**
 * Карты нормалей для спрайтов.
 * Для каждой картинки один раз строится карта нормалей (кэш по объекту картинки):
 *  - форма: размытая альфа даёт «выпуклость» — края объекта смотрят наружу, середина к камере;
 *  - детали: яркость пикселей даёт рельеф (кора, шерсть, листья).
 * Кодирование: rgb = n * 0.5 + 0.5, x — вправо по экрану, y — вниз по экрану, z — к камере.
 * Альфа карты = альфа спрайта (чтобы полупрозрачные объекты смешивались так же, как картинка).
 * Отражённый спрайт (ctx.scale(-1, 1)) берёт вариант с инвертированным x.
 */
export class NormalMaps {
    private static readonly _cache: WeakMap<object, OffscreenCanvas> = new WeakMap();
    private static readonly _cacheFlipped: WeakMap<object, OffscreenCanvas> = new WeakMap();

    /** Сила рельефа от формы (края) и от яркости (детали) */
    static shapeStrength: number = 1.1;
    static detailStrength: number = 2.2;

    static get(source: Source, isFlipped: boolean): OffscreenCanvas | null {
        const cache = isFlipped ? NormalMaps._cacheFlipped : NormalMaps._cache;
        let map = cache.get(source);
        if (map) {
            return map;
        }
        const w = (source as HTMLImageElement).naturalWidth || source.width;
        const h = (source as HTMLImageElement).naturalHeight || source.height;
        if (!w || !h || (source instanceof HTMLImageElement && !source.complete)) {
            return null;
        }
        const base = isFlipped ? NormalMaps.get(source, false) : NormalMaps.build(source, w, h);
        if (!base) {
            return null;
        }
        map = isFlipped ? NormalMaps.flipX(base) : base;
        cache.set(source, map);
        return map;
    }

    private static build(source: Source, w: number, h: number): OffscreenCanvas | null {
        const canvas = new OffscreenCanvas(w, h);
        const ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null;
        if (!ctx) {
            return null;
        }
        ctx.drawImage(source as CanvasImageSource, 0, 0, w, h);
        const img = ctx.getImageData(0, 0, w, h);
        const d = img.data;
        const n = w * h;
        const alpha = new Float32Array(n);
        const lum = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const a = d[i * 4 + 3] / 255;
            alpha[i] = a;
            lum[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.55 + d[i * 4 + 2] * 0.15) / 255 * a;
        }

        // «выпуклость»: альфа, размытая дважды (≈ гаусс) — ширина скругления краёв ~ 3.5% размера
        const r = Math.max(2, Math.min(12, Math.round(Math.min(w, h) * 0.035)));
        const shape = NormalMaps.blur(NormalMaps.blur(alpha, w, h, r), w, h, r);
        // детали: слегка размытая яркость, чтобы не шуметь от отдельных пикселей
        const detail = NormalMaps.blur(lum, w, h, 1);

        const ks = NormalMaps.shapeStrength * r;
        const kd = NormalMaps.detailStrength;
        for (let y = 0; y < h; y++) {
            const y0 = y > 0 ? y - 1 : y;
            const y1 = y < h - 1 ? y + 1 : y;
            for (let x = 0; x < w; x++) {
                const i = y * w + x;
                const p = i * 4;
                if (alpha[i] <= 0) {
                    d[p] = 128; d[p + 1] = 128; d[p + 2] = 255; d[p + 3] = 0;
                    continue;
                }
                const x0 = x > 0 ? x - 1 : x;
                const x1 = x < w - 1 ? x + 1 : x;
                const iL = y * w + x0, iR = y * w + x1, iU = y0 * w + x, iD = y1 * w + x;
                const dx = (shape[iR] - shape[iL]) * ks + (detail[iR] - detail[iL]) * kd;
                const dy = (shape[iD] - shape[iU]) * ks + (detail[iD] - detail[iU]) * kd;
                let nx = -dx, ny = -dy, nz = 1;
                const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
                nx /= len; ny /= len; nz /= len;
                d[p] = Math.round((nx * 0.5 + 0.5) * 255);
                d[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
                d[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
                // альфа остаётся исходной
            }
        }
        ctx.putImageData(img, 0, 0);
        return canvas;
    }

    /** Разделимое box-размытие радиуса r */
    private static blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
        const tmp = new Float32Array(src.length);
        const out = new Float32Array(src.length);
        const size = r * 2 + 1;
        for (let y = 0; y < h; y++) {
            const row = y * w;
            let sum = 0;
            for (let k = -r; k <= r; k++) {
                sum += src[row + Math.min(w - 1, Math.max(0, k))];
            }
            for (let x = 0; x < w; x++) {
                tmp[row + x] = sum / size;
                sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
            }
        }
        for (let x = 0; x < w; x++) {
            let sum = 0;
            for (let k = -r; k <= r; k++) {
                sum += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
            }
            for (let y = 0; y < h; y++) {
                out[y * w + x] = sum / size;
                sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
            }
        }
        return out;
    }

    /** Тот же рисунок, но x нормали инвертирован (для отражённого спрайта — сам рисунок отразит ctx) */
    private static flipX(base: OffscreenCanvas): OffscreenCanvas {
        const canvas = new OffscreenCanvas(base.width, base.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
        ctx.drawImage(base, 0, 0);
        const img = ctx.getImageData(0, 0, base.width, base.height);
        const d = img.data;
        for (let p = 0; p < d.length; p += 4) {
            d[p] = 255 - d[p];
        }
        ctx.putImageData(img, 0, 0);
        return canvas;
    }
}
