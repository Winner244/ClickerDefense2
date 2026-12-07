import { Camera } from '../gameSystems/Camera';
import { TabSync } from '../gameSystems/TabSync';

/** Кто ходит по земле: ноги и «вес» шага (заяц топчет слабее жителя) */
export type TrailWalker = { footX: number; footY: number; weight: number };

type TrailChunk = {
    wear: Float32Array; //затоптанность клеток куска (≈ сколько раз прошли)
    canvas: OffscreenCanvas | null; //маска цвета (1 px на клетку), растягивается при отрисовке
    isDirty: boolean;
};

/**
 * Тропинки: где юниты проходят много раз, трава вытаптывается до земли.
 * Не спрайты — сетка затоптанности (клетка CELL px), каждый переход ног в новую клетку добавляет «проход».
 * Видно начинает быть после VISIBLE_FROM проходов, полностью — к FULL_AT; без хождения трава медленно зарастает.
 * Рисуется на слое земли: маска 1 px на клетку растягивается со сглаживанием — мягкие края без текстур.
 */
export class Trails {
    /** Включить тропинки. false — не считаются, не рисуются и не сохраняются (сохранение не трогается) */
    static readonly ENABLED: boolean = false;
    static readonly CELL: number = 8; //px мира на клетку затоптанности
    static readonly CHUNK_CELLS: number = 64; //клеток в стороне куска (кусок 512 px)
    static readonly VISIBLE_FROM: number = 10; //с какого числа проходов появляется тропинка
    static readonly FULL_AT: number = 45; //при скольких проходах тропинка — голая земля
    static readonly MAX_WEAR: number = 60;
    static readonly REGROW_PER_SEC: number = 1 / 40; //зарастание: минус проход за 40 с без хождения
    static readonly MAX_ALPHA: number = 0.72;
    private static readonly SAVE_KEY: string = 'trails';
    private static readonly SAVE_INTERVAL_MS: number = 10000;
    private static readonly REGROW_INTERVAL_MS: number = 1000;

    /** Отпечаток ног вокруг клетки: [dx, dy, доля прохода] — тропа шириной ~3 клетки с мягким краем */
    private static readonly STAMP: Array<[number, number, number]> = [
        [0, 0, 1],
        [1, 0, 0.6], [-1, 0, 0.6], [0, 1, 0.6], [0, -1, 0.6],
        [1, 1, 0.3], [-1, 1, 0.3], [1, -1, 0.3], [-1, -1, 0.3],
    ];

    private static chunks: Map<string, TrailChunk> = new Map();
    private static lastCell: WeakMap<object, { gx: number; gy: number }> = new WeakMap();
    private static regrowMs: number = 0;
    private static saveMs: number = 0;
    private static isChanged: boolean = false;
    private static isSaving: boolean = false; //сохраняем только мир игры (не песочницу/редактор)

    /** Пустые тропинки (песочница, редактор) */
    static reset(): void {
        Trails.chunks = new Map();
        Trails.lastCell = new WeakMap();
        Trails.isSaving = false;
        Trails.isChanged = false;
        window.removeEventListener('beforeunload', Trails.save);
    }

    /** Тропинки игры из сохранения; дальше они сохраняются сами */
    static loadSaved(): void {
        Trails.reset();
        if (!Trails.ENABLED) {
            return;
        }
        try {
            const raw = window.localStorage.getItem(Trails.SAVE_KEY);
            const saved = raw ? JSON.parse(raw) as Record<string, string> : {};
            Object.keys(saved).forEach(key => {
                const bytes = Uint8Array.from(atob(saved[key]), c => c.charCodeAt(0));
                const size = Trails.CHUNK_CELLS * Trails.CHUNK_CELLS;
                if (bytes.length !== size) {
                    return;
                }
                const wear = new Float32Array(size);
                bytes.forEach((b, i) => wear[i] = b / 4);
                Trails.chunks.set(key, { wear, canvas: null, isDirty: true });
            });
        }
        catch (error) {
            console.error('Trails.loadSaved error', error);
        }
        Trails.isSaving = true;
        window.addEventListener('beforeunload', Trails.save);
    }

    static save(): void {
        if (!Trails.isSaving || !Trails.isChanged || !TabSync.isActive) {
            return;
        }
        const saved: Record<string, string> = {};
        Trails.chunks.forEach((chunk, key) => {
            let text = '';
            chunk.wear.forEach(w => text += String.fromCharCode(Math.min(255, Math.round(w * 4))));
            saved[key] = btoa(text);
        });
        try {
            window.localStorage.setItem(Trails.SAVE_KEY, JSON.stringify(saved));
            Trails.isChanged = false;
        }
        catch (error) {
            console.error('Trails.save error', error);
        }
    }

    /** Учесть шаги ходящих и зарастание */
    static logic(drawsDiffMs: number, walkers: Array<{ key: object } & TrailWalker>): void {
        if (!Trails.ENABLED || drawsDiffMs <= 0) {
            return;
        }
        const cell = Trails.CELL;
        walkers.forEach(w => {
            if (!Number.isFinite(w.footX) || !Number.isFinite(w.footY)) {
                return;
            }
            const gx = Math.floor(w.footX / cell);
            const gy = Math.floor(w.footY / cell);
            const last = Trails.lastCell.get(w.key);
            Trails.lastCell.set(w.key, { gx, gy });
            if (!last || (last.gx === gx && last.gy === gy)) {
                return;
            }
            const steps = Math.max(Math.abs(gx - last.gx), Math.abs(gy - last.gy));
            if (steps > 16) {
                return; //перенос (загрузка, телепорт) — не шаги
            }
            // при быстром движении клетки не пропускаем — проходим отрезок по клеткам
            for (let i = 1; i <= steps; i++) {
                Trails.stamp(Math.round(last.gx + (gx - last.gx) * i / steps), Math.round(last.gy + (gy - last.gy) * i / steps), w.weight);
            }
        });

        Trails.regrowMs += drawsDiffMs;
        if (Trails.regrowMs >= Trails.REGROW_INTERVAL_MS) {
            Trails.regrow(Trails.regrowMs / 1000 * Trails.REGROW_PER_SEC);
            Trails.regrowMs = 0;
        }

        Trails.saveMs += drawsDiffMs;
        if (Trails.saveMs >= Trails.SAVE_INTERVAL_MS) {
            Trails.saveMs = 0;
            Trails.save();
        }
    }

    private static stamp(gx: number, gy: number, weight: number): void {
        Trails.STAMP.forEach(([dx, dy, share]) => Trails.addWear(gx + dx, gy + dy, share * weight));
    }

    private static addWear(gx: number, gy: number, amount: number): void {
        const n = Trails.CHUNK_CELLS;
        const cx = Math.floor(gx / n);
        const cy = Math.floor(gy / n);
        const key = cx + ',' + cy;
        let chunk = Trails.chunks.get(key);
        if (!chunk) {
            chunk = { wear: new Float32Array(n * n), canvas: null, isDirty: true };
            Trails.chunks.set(key, chunk);
        }
        const index = (gy - cy * n) * n + (gx - cx * n);
        const before = chunk.wear[index];
        const after = Math.min(Trails.MAX_WEAR, before + amount);
        chunk.wear[index] = after;
        Trails.isChanged = true;
        if (after > Trails.VISIBLE_FROM && before < Trails.FULL_AT) {
            chunk.isDirty = true; //видимая часть изменилась
        }
    }

    private static regrow(amount: number): void {
        Trails.chunks.forEach((chunk, key) => {
            let isEmpty = true;
            const wear = chunk.wear;
            for (let i = 0; i < wear.length; i++) {
                if (wear[i] <= 0) {
                    continue;
                }
                const before = wear[i];
                wear[i] = Math.max(0, before - amount);
                if (before > Trails.VISIBLE_FROM) {
                    chunk.isDirty = true;
                }
                if (wear[i] > 0) {
                    isEmpty = false;
                }
            }
            Trails.isChanged = true;
            if (isEmpty) {
                Trails.chunks.delete(key);
            }
        });
    }

    /** Случайное, но постоянное для клетки число 0..1 — пятнистый край тропы */
    private static noise(gx: number, gy: number): number {
        let h = (gx * 374761393 + gy * 668265263) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    }

    /** Маска куска: цвет утоптанной земли, прозрачность по затоптанности */
    private static renderChunk(cx: number, cy: number, chunk: TrailChunk): void {
        const n = Trails.CHUNK_CELLS;
        if (!chunk.canvas) {
            chunk.canvas = new OffscreenCanvas(n, n);
        }
        const ctx = chunk.canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
        const image = ctx.createImageData(n, n);
        const data = image.data;
        const span = Trails.FULL_AT - Trails.VISIBLE_FROM;
        for (let i = 0; i < n * n; i++) {
            const t = Math.min(1, Math.max(0, (chunk.wear[i] - Trails.VISIBLE_FROM) / span));
            if (t <= 0) {
                continue;
            }
            const gx = cx * n + (i % n);
            const gy = cy * n + Math.floor(i / n);
            const grain = Trails.noise(gx, gy);
            const k = t * t * (3 - 2 * t); //плавное появление
            // свежая тропа — примятая выцветшая трава, натоптанная — светлая сухая земля
            data[i * 4] = Math.round(184 - 12 * k - grain * 14);
            data[i * 4 + 1] = Math.round(168 - 22 * k - grain * 12);
            data[i * 4 + 2] = Math.round(118 - 12 * k - grain * 8);
            data[i * 4 + 3] = Math.round(255 * Trails.MAX_ALPHA * k * (0.78 + 0.22 * grain));
        }
        ctx.putImageData(image, 0, 0);
        chunk.isDirty = false;
    }

    /** Рисует тропинки на слое земли (в экранных координатах, после Ground.draw) */
    static draw(ctx: CanvasRenderingContext2D): void {
        if (!Trails.ENABLED || Trails.chunks.size === 0) {
            return;
        }
        const zoom = Camera.zoom;
        const size = Trails.CHUNK_CELLS * Trails.CELL;
        const viewLeft = Camera.x;
        const viewTop = Camera.y;
        const viewRight = Camera.x + ctx.canvas.width / zoom;
        const viewBottom = Camera.y + ctx.canvas.height / zoom;
        const toScreenX = (x: number) => Math.round((x - Camera.x) * zoom);
        const toScreenY = (y: number) => Math.round((y - Camera.y) * zoom);

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        Trails.chunks.forEach((chunk, key) => {
            const [cx, cy] = key.split(',').map(Number);
            const left = cx * size;
            const top = cy * size;
            // запас в клетку: сглаживание края соседнего куска
            if (left > viewRight || top > viewBottom || left + size < viewLeft || top + size < viewTop) {
                return;
            }
            if (chunk.isDirty || !chunk.canvas) {
                Trails.renderChunk(cx, cy, chunk);
            }
            const sx = toScreenX(left);
            const sy = toScreenY(top);
            ctx.drawImage(chunk.canvas as OffscreenCanvas, sx, sy, toScreenX(left + size) - sx, toScreenY(top + size) - sy);
        });
        ctx.restore();
    }
}

(window as any).__trails = Trails; //отладка: window.__trails
