import { Camera } from '../gameSystems/Camera';

import grassUrl from '../../assets/img/ground/grass.jpg';
import grassDarkUrl from '../../assets/img/ground/grass_dark.jpg';
import grassDryUrl from '../../assets/img/ground/grass_dry.jpg';
import dirtUrl from '../../assets/img/ground/dirt.jpg';
import sandUrl from '../../assets/img/ground/sand.jpg';
import sandWetUrl from '../../assets/img/ground/sand_wet.jpg';
import gravelUrl from '../../assets/img/ground/gravel.jpg';
import pebblesUrl from '../../assets/img/ground/pebbles.jpg';
import cobblestoneUrl from '../../assets/img/ground/cobblestone.jpg';
import stoneSlabsUrl from '../../assets/img/ground/stone_slabs.jpg';
import rockUrl from '../../assets/img/ground/rock.jpg';
import mudUrl from '../../assets/img/ground/mud.jpg';
import swampUrl from '../../assets/img/ground/swamp.jpg';
import mossUrl from '../../assets/img/ground/moss.jpg';
import cloverUrl from '../../assets/img/ground/clover.jpg';
import meadowFlowersUrl from '../../assets/img/ground/meadow_flowers.jpg';
import leavesAutumnUrl from '../../assets/img/ground/leaves_autumn.jpg';
import pineNeedlesUrl from '../../assets/img/ground/pine_needles.jpg';
import snowUrl from '../../assets/img/ground/snow.jpg';
import iceUrl from '../../assets/img/ground/ice.jpg';
import grassFrostUrl from '../../assets/img/ground/grass_frost.jpg';
import plowedFieldUrl from '../../assets/img/ground/plowed_field.jpg';
import clayUrl from '../../assets/img/ground/clay.jpg';
import earthCrackedUrl from '../../assets/img/ground/earth_cracked.jpg';
import ashUrl from '../../assets/img/ground/ash.jpg';
import volcanicUrl from '../../assets/img/ground/volcanic.jpg';
import waterShallowUrl from '../../assets/img/ground/water_shallow.jpg';
import waterDeepUrl from '../../assets/img/ground/water_deep.jpg';
import planksUrl from '../../assets/img/ground/planks.jpg';
import strawUrl from '../../assets/img/ground/straw.jpg';
import sandRedUrl from '../../assets/img/ground/sand_red.jpg';
import pathTrampledUrl from '../../assets/img/ground/path_trampled.jpg';
import grassTallUrl from '../../assets/img/ground/grass_tall.jpg';
import stonesMossyUrl from '../../assets/img/ground/stones_mossy.jpg';

type ChunkCanvas = OffscreenCanvas;
type ChunkEntry = { canvas: ChunkCanvas; lastUsed: number; isDirty: boolean };
export type GroundSnapshot = { originX: number; originY: number; cols: number; rows: number; cells: Uint8Array };

/**
 * Поверхность земли большой карты (texture splatting).
 *
 * Мир делится на клетки CELL×CELL, у каждой клетки — тип поверхности (трава, тёмная трава, сухая трава, земля).
 * Отрисовка: бесшовные текстуры смешиваются по маске типов с «рваными» краями (шум),
 * результат кэшируется кусками CHUNK×CHUNK в нескольких разрешениях (LOD) — рисуются только видимые куски.
 */
export class Ground {
    static readonly CELL: number = 32;
    static readonly CHUNK: number = 1024;
    /** Стартовый мир: ±16 клеток от (0,0) — 1024×1024 px с центром в начале координат */
    static readonly INITIAL_HALF_CELLS: number = 16;
    /** На сколько клеток (минимум) расширяется мир, когда камера подходит к краю */
    static readonly EXPAND_CELLS: number = 32;
    /** Максимальный размер бесшовной текстуры, px (мелкие структуры — камни, доски — 256) */
    static readonly TEXTURE_SIZE: number = 512;

    static readonly TYPE_GRASS: number = 0;
    static readonly TYPE_GRASS_DARK: number = 1;
    static readonly TYPE_GRASS_DRY: number = 2;
    static readonly TYPE_DIRT: number = 3;
    /** «Очистка»: клетка без поверхности — прозрачна, под ней видно то, что лежит под поверхностью */
    static readonly TYPE_EMPTY: number = 255;
    /** Текстуры по типам поверхности (индекс = тип, порядок не менять — он хранится в сохранённых картах) */
    static readonly TEXTURE_URLS: string[] = [
        grassUrl, grassDarkUrl, grassDryUrl, dirtUrl,
        sandUrl,
        sandWetUrl,
        gravelUrl,
        pebblesUrl,
        cobblestoneUrl,
        stoneSlabsUrl,
        rockUrl,
        mudUrl,
        swampUrl,
        mossUrl,
        cloverUrl,
        meadowFlowersUrl,
        leavesAutumnUrl,
        pineNeedlesUrl,
        snowUrl,
        iceUrl,
        grassFrostUrl,
        plowedFieldUrl,
        clayUrl,
        earthCrackedUrl,
        ashUrl,
        volcanicUrl,
        waterShallowUrl,
        waterDeepUrl,
        planksUrl,
        strawUrl,
        sandRedUrl,
        pathTrampledUrl,
        grassTallUrl,
        stonesMossyUrl,
    ];
    static readonly DEFAULT_SEED: number = 1337;

    /** Порядок наложения слоёв */
    private static readonly LAYER_ORDER: number[] = [
        Ground.TYPE_GRASS, Ground.TYPE_GRASS_DRY, Ground.TYPE_GRASS_DARK, Ground.TYPE_DIRT,
        ...Ground.TEXTURE_URLS.map((_, type) => type).slice(Ground.TYPE_DIRT + 1),
    ];
    /** Уровни детализации: кусок рисуется в CHUNK >> level пикселей */
    private static readonly LEVELS: number = 4;
    /** Разрешение маски на кусок (без полей) — 8 px мира на пиксель маски */
    private static readonly MASK_RES: number = 128;
    /** Смещение краёв шумом, px мира */
    private static readonly WARP_PX: number = 56;
    private static readonly CACHE_BUDGET_PX: number = 40 * 1024 * 1024;
    private static readonly FRAME_BUDGET_MS: number = 6;
    private static readonly OUTSIDE_COLOR: string = '#1f2716';
    /** Цвет мира там, где поверхность очищена */
    private static readonly EMPTY_COLOR: string = '#2c2a22';

    /**
     * Сетка клеток: cells[(gy - originY) * cols + (gx - originX)], gx/gy — глобальные индексы клеток
     * (клетка gx занимает мир [gx*CELL, (gx+1)*CELL)). Мир растёт в любую сторону — меняются origin и размер.
     */
    static cells: Uint8Array = new Uint8Array(0);
    static originX: number = 0;
    static originY: number = 0;
    static cols: number = 0;
    static rows: number = 0;

    /** В редакторе карты мир расширяется, когда камеру ведут к краю */
    static isExpandable: boolean = false;
    /** Вызывается после расширения мира (редактор сохраняет карту) */
    static onBoundsChanged: (() => void) | null = null;
    private static lastCameraX: number | null = null;
    private static lastCameraY: number | null = null;
    private static lastZoom: number | null = null;

    /** Картинки грузятся лениво — только типы, которые есть на карте или выбраны в редакторе */
    private static images: Array<HTMLImageElement | undefined> = [];
    /** textures[type][level] — текстура, уменьшенная под уровень детализации */
    private static textures: Array<ChunkCanvas[] | undefined> = [];
    private static averageColors: number[][] = [];
    private static cache: Map<string, ChunkEntry> = new Map();
    private static frame: number = 0;
    private static overview: ChunkCanvas | null = null;
    private static overviewData: ImageData | null = null;
    private static isOverviewDirty: boolean = true;
    private static isOverviewPutPending: boolean = true;
    private static scratch: ChunkCanvas | null = null;

    static init(): void {
        Ground.ensureTexture(Ground.TYPE_GRASS);
    }

    static get isReady(): boolean {
        return Ground.textures[Ground.TYPE_GRASS] !== undefined;
    }

    /** Начать загрузку текстуры типа (если ещё не начата); true — уже готова */
    static ensureTexture(type: number): boolean {
        if (Ground.textures[type]) {
            return true;
        }
        if (Ground.images[type] || type < 0 || type >= Ground.TEXTURE_URLS.length) {
            return false;
        }
        const img = new Image();
        img.onload = () => Ground.onImageLoaded(type, img);
        img.src = Ground.TEXTURE_URLS[type];
        Ground.images[type] = img;
        return false;
    }

    /** Загрузить текстуры всех типов, которые есть на карте */
    private static preloadPresentTypes(): void {
        const present = new Set<number>(Ground.cells);
        present.forEach(type => Ground.ensureTexture(type));
    }

    private static onImageLoaded(type: number, img: HTMLImageElement): void {
        const levels: ChunkCanvas[] = [];
        for (let level = 0; level < Ground.LEVELS; level++) {
            // размер плитки в мире = размер картинки (256 или 512; CHUNK должен на него делиться)
            const size = Math.max(1, Math.min(img.width, Ground.TEXTURE_SIZE) >> level);
            // уменьшаем поэтапно с предыдущего уровня — так меньше ряби
            const source = level === 0 ? img : levels[level - 1];
            const canvas = new OffscreenCanvas(size, size);
            const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(source, 0, 0, size, size);
            levels.push(canvas);
        }
        Ground.textures[type] = levels;

        const smallest = levels[Ground.LEVELS - 1];
        const data = (smallest.getContext('2d') as OffscreenCanvasRenderingContext2D)
            .getImageData(0, 0, smallest.width, smallest.height).data;
        const sum = [0, 0, 0];
        for (let i = 0; i < data.length; i += 4) {
            sum[0] += data[i];
            sum[1] += data[i + 1];
            sum[2] += data[i + 2];
        }
        Ground.averageColors[type] = sum.map(v => Math.round(v / (data.length / 4)));
        Ground.isOverviewDirty = true;
    }

    // ---------- данные ----------

    static get left(): number { return Ground.originX * Ground.CELL; }
    static get top(): number { return Ground.originY * Ground.CELL; }
    static get right(): number { return (Ground.originX + Ground.cols) * Ground.CELL; }
    static get bottom(): number { return (Ground.originY + Ground.rows) * Ground.CELL; }

    /** Тип клетки по глобальным индексам; за краем — ближайшая клетка края */
    private static cellAt(gx: number, gy: number): number {
        const x = Math.min(Ground.cols - 1, Math.max(0, gx - Ground.originX));
        const y = Math.min(Ground.rows - 1, Math.max(0, gy - Ground.originY));
        return Ground.cells[y * Ground.cols + x];
    }

    static getType(worldX: number, worldY: number): number {
        return Ground.cellAt(Math.floor(worldX / Ground.CELL), Math.floor(worldY / Ground.CELL));
    }

    /** Новая карта: стартовый мир 1024×1024 с центром в (0,0) */
    static reset(): void {
        const half = Ground.INITIAL_HALF_CELLS;
        Ground.setGrid(-half, -half, half * 2, half * 2, Ground.generateCells(-half, -half, half * 2, half * 2));
    }

    private static setGrid(originX: number, originY: number, cols: number, rows: number, cells: Uint8Array): void {
        Ground.originX = originX;
        Ground.originY = originY;
        Ground.cols = cols;
        Ground.rows = rows;
        Ground.cells = cells;
        Ground.overview = null; // размер сетки мог измениться
        Ground.preloadPresentTypes();
        Ground.invalidateAll();
    }

    /** Процедурная поверхность клетки — зависит только от её координат, поэтому новые края стыкуются с картой */
    private static generateCell(gx: number, gy: number): number {
        const seed = Ground.DEFAULT_SEED;
        const wx = (gx + 0.5) * Ground.CELL;
        const wy = (gy + 0.5) * Ground.CELL;
        const moisture = Ground.fbm(wx / 2600, wy / 2600, seed, 4);
        const dirt = Ground.fbm(wx / 800, wy / 800, seed + 17, 4);
        if (dirt > 0.67) {
            return Ground.TYPE_DIRT;
        }
        if (moisture > 0.6) {
            return Ground.TYPE_GRASS_DARK;
        }
        if (moisture < 0.4) {
            return Ground.TYPE_GRASS_DRY;
        }
        return Ground.TYPE_GRASS;
    }

    private static generateCells(originX: number, originY: number, cols: number, rows: number): Uint8Array {
        const cells = new Uint8Array(cols * rows);
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                cells[y * cols + x] = Ground.generateCell(originX + x, originY + y);
            }
        }
        return cells;
    }

    /** Расширить мир на заданное число клеток с каждой стороны; новые клетки — процедурные */
    static expand(addLeft: number, addTop: number, addRight: number, addBottom: number): void {
        if (addLeft <= 0 && addTop <= 0 && addRight <= 0 && addBottom <= 0) {
            return;
        }
        const originX = Ground.originX - Math.max(0, addLeft);
        const originY = Ground.originY - Math.max(0, addTop);
        const cols = Ground.cols + Math.max(0, addLeft) + Math.max(0, addRight);
        const rows = Ground.rows + Math.max(0, addTop) + Math.max(0, addBottom);
        const cells = new Uint8Array(cols * rows);
        const shiftX = Ground.originX - originX;
        const shiftY = Ground.originY - originY;
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const oldX = x - shiftX;
                const oldY = y - shiftY;
                cells[y * cols + x] = oldX >= 0 && oldY >= 0 && oldX < Ground.cols && oldY < Ground.rows
                    ? Ground.cells[oldY * Ground.cols + oldX]
                    : Ground.generateCell(originX + x, originY + y);
            }
        }
        Ground.setGrid(originX, originY, cols, rows, cells);
        Ground.onBoundsChanged?.();
    }

    /** Снимок для отмены (Ctrl+Z) */
    static snapshot(): GroundSnapshot {
        return { originX: Ground.originX, originY: Ground.originY, cols: Ground.cols, rows: Ground.rows, cells: Ground.cells.slice() };
    }

    /** Вернуть клетки из снимка; мир не уменьшается — клетки, добавленные расширением позже, остаются */
    static restore(snapshot: GroundSnapshot): void {
        for (let y = 0; y < snapshot.rows; y++) {
            const localY = snapshot.originY + y - Ground.originY;
            if (localY < 0 || localY >= Ground.rows) {
                continue;
            }
            for (let x = 0; x < snapshot.cols; x++) {
                const localX = snapshot.originX + x - Ground.originX;
                if (localX >= 0 && localX < Ground.cols) {
                    Ground.cells[localY * Ground.cols + localX] = snapshot.cells[y * snapshot.cols + x];
                }
            }
        }
        Ground.preloadPresentTypes();
        Ground.invalidateAll();
    }

    /** Закрасить круг типом поверхности */
    static paintCircle(worldX: number, worldY: number, radius: number, type: number): void {
        Ground.ensureTexture(type);
        const cell = Ground.CELL;
        const gx0 = Math.max(Ground.originX, Math.floor((worldX - radius) / cell));
        const gx1 = Math.min(Ground.originX + Ground.cols - 1, Math.floor((worldX + radius) / cell));
        const gy0 = Math.max(Ground.originY, Math.floor((worldY - radius) / cell));
        const gy1 = Math.min(Ground.originY + Ground.rows - 1, Math.floor((worldY + radius) / cell));
        if (gx0 > gx1 || gy0 > gy1) {
            return;
        }

        const r2 = radius * radius;
        let isChanged = false;
        for (let gy = gy0; gy <= gy1; gy++) {
            for (let gx = gx0; gx <= gx1; gx++) {
                const dx = (gx + 0.5) * cell - worldX;
                const dy = (gy + 0.5) * cell - worldY;
                const localX = gx - Ground.originX;
                const localY = gy - Ground.originY;
                const index = localY * Ground.cols + localX;
                if (dx * dx + dy * dy <= r2 && Ground.cells[index] !== type) {
                    Ground.cells[index] = type;
                    Ground.setOverviewPixel(localX, localY, type);
                    isChanged = true;
                }
            }
        }

        if (isChanged) {
            const margin = Ground.WARP_PX + cell * 2;
            Ground.invalidateRect(worldX - radius - margin, worldY - radius - margin, worldX + radius + margin, worldY + radius + margin);
        }
    }

    // ---------- сохранение: JSON с границами + клетки в RLE/base64 ----------

    static serialize(): string {
        const bytes: number[] = [];
        const cells = Ground.cells;
        let i = 0;
        while (i < cells.length) {
            const value = cells[i];
            let count = 1;
            while (i + count < cells.length && cells[i + count] === value && count < 255) {
                count++;
            }
            bytes.push(value, count);
            i += count;
        }

        let binary = '';
        for (let j = 0; j < bytes.length; j += 0x8000) {
            binary += String.fromCharCode.apply(null, bytes.slice(j, j + 0x8000));
        }
        return JSON.stringify({ v: 2, x: Ground.originX, y: Ground.originY, w: Ground.cols, h: Ground.rows, d: btoa(binary) });
    }

    /** Загрузить сохранённую поверхность; false — данных нет или старый формат (карта 15000 от 0,0) */
    static loadSerialized(data: string): boolean {
        try {
            const parsed = JSON.parse(data);
            if (!parsed || parsed.v !== 2) {
                return false;
            }
            const { x, y, w, h, d } = parsed;
            if (![x, y, w, h].every(Number.isInteger) || w <= 0 || h <= 0 || typeof d !== 'string') {
                return false;
            }
            const binary = atob(d);
            const cells = new Uint8Array(w * h);
            let index = 0;
            for (let i = 0; i + 1 < binary.length; i += 2) {
                const value = binary.charCodeAt(i);
                const count = binary.charCodeAt(i + 1);
                const isKnownType = value < Ground.TEXTURE_URLS.length || value === Ground.TYPE_EMPTY;
                if (!isKnownType || index + count > cells.length) {
                    return false;
                }
                cells.fill(value, index, index + count);
                index += count;
            }
            if (index !== cells.length) {
                return false;
            }
            Ground.setGrid(x, y, w, h, cells);
            return true;
        }
        catch (error) {
            return false; // старый формат (просто base64) или повреждённые данные
        }
    }

    // ---------- отрисовка ----------

    private static toScreenX(worldX: number): number {
        return Math.round((worldX - Camera.x) * Camera.zoom);
    }

    private static toScreenY(worldY: number): number {
        return Math.round((worldY - Camera.y) * Camera.zoom);
    }

    /** Фон под поверхностью: за краем мира и на очищенных клетках (рисуется до декалей «под поверхностью») */
    static drawBackground(ctx: CanvasRenderingContext2D): void {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = Ground.OUTSIDE_COLOR;
        ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        const left = Ground.toScreenX(Ground.left);
        const top = Ground.toScreenY(Ground.top);
        ctx.fillStyle = Ground.EMPTY_COLOR;
        ctx.fillRect(left, top, Ground.toScreenX(Ground.right) - left, Ground.toScreenY(Ground.bottom) - top);
        ctx.restore();
    }

    /** Рисует видимую часть поверхности (в экранных координатах, без трансформации камеры) */
    static draw(ctx: CanvasRenderingContext2D): void {
        Ground.init();
        if (!Ground.isReady) {
            return;
        }

        const width = ctx.canvas.width;
        const height = ctx.canvas.height;
        const zoom = Camera.zoom;
        Ground.expandToView(width / zoom, height / zoom);
        const toScreenX = Ground.toScreenX;
        const toScreenY = Ground.toScreenY;

        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        Ground.frame++;

        // за краем мира ничего не рисуем
        const worldLeft = toScreenX(Ground.left);
        const worldTop = toScreenY(Ground.top);
        ctx.beginPath();
        ctx.rect(worldLeft, worldTop, toScreenX(Ground.right) - worldLeft, toScreenY(Ground.bottom) - worldTop);
        ctx.clip();
        ctx.imageSmoothingEnabled = true;
        const overview = Ground.getOverview();
        const cellsPerChunk = Ground.CHUNK / Ground.CELL;

        const level = Ground.chooseLevel(zoom);
        const cx0 = Math.floor(Math.max(Ground.left, Camera.x) / Ground.CHUNK);
        const cy0 = Math.floor(Math.max(Ground.top, Camera.y) / Ground.CHUNK);
        const cx1 = Math.floor((Math.min(Ground.right, Camera.x + width / zoom) - 1) / Ground.CHUNK);
        const cy1 = Math.floor((Math.min(Ground.bottom, Camera.y + height / zoom) - 1) / Ground.CHUNK);
        const deadline = performance.now() + Ground.FRAME_BUDGET_MS;

        // сначала куски ближе к центру экрана
        const centerX = (Camera.x + width / zoom / 2) / Ground.CHUNK;
        const centerY = (Camera.y + height / zoom / 2) / Ground.CHUNK;
        const visible: Array<[number, number]> = [];
        for (let cy = cy0; cy <= cy1; cy++) {
            for (let cx = cx0; cx <= cx1; cx++) {
                visible.push([cx, cy]);
            }
        }
        visible.sort((a, b) =>
            Math.hypot(a[0] + 0.5 - centerX, a[1] + 0.5 - centerY) - Math.hypot(b[0] + 0.5 - centerX, b[1] + 0.5 - centerY));

        visible.forEach(([cx, cy]) => {
            const canvas = Ground.getChunk(cx, cy, level, deadline);
            const sx = toScreenX(cx * Ground.CHUNK);
            const sy = toScreenY(cy * Ground.CHUNK);
            const ex = toScreenX((cx + 1) * Ground.CHUNK);
            const ey = toScreenY((cy + 1) * Ground.CHUNK);
            if (canvas) {
                ctx.drawImage(canvas, sx, sy, ex - sx, ey - sy);
                return;
            }
            // кусок ещё не готов — временно рисуем его по обзорной карте (1 px на клетку)
            ctx.drawImage(overview, cx * cellsPerChunk - Ground.originX, cy * cellsPerChunk - Ground.originY,
                cellsPerChunk, cellsPerChunk, sx, sy, ex - sx, ey - sy);
        });

        ctx.restore();
        Ground.evictCache();
    }

    /**
     * Редактор: если камеру ведут к краю и край мира уже на экране — мир растёт только с этой стороны.
     * Зум расширения не вызывает (иначе отдаление раздувало бы карту во все стороны).
     */
    private static expandToView(viewWidth: number, viewHeight: number): void {
        const isZoomChanged = Ground.lastZoom !== null && Ground.lastZoom !== Camera.zoom;
        const moveX = Ground.lastCameraX === null ? 0 : Camera.x - Ground.lastCameraX;
        const moveY = Ground.lastCameraY === null ? 0 : Camera.y - Ground.lastCameraY;
        Ground.lastCameraX = Camera.x;
        Ground.lastCameraY = Camera.y;
        Ground.lastZoom = Camera.zoom;
        if (!Ground.isExpandable || isZoomChanged || !Ground.cols) {
            return;
        }

        const cell = Ground.CELL;
        const grow = (overshoot: number) => Math.ceil(Math.max(0, overshoot) / cell) + Ground.EXPAND_CELLS;
        const viewRight = Camera.x + viewWidth;
        const viewBottom = Camera.y + viewHeight;
        Ground.expand(
            moveX < 0 && Camera.x <= Ground.left ? grow(Ground.left - Camera.x) : 0,
            moveY < 0 && Camera.y <= Ground.top ? grow(Ground.top - Camera.y) : 0,
            moveX > 0 && viewRight >= Ground.right ? grow(viewRight - Ground.right) : 0,
            moveY > 0 && viewBottom >= Ground.bottom ? grow(viewBottom - Ground.bottom) : 0,
        );
    }

    private static chooseLevel(zoom: number): number {
        let level = 0;
        while (level < Ground.LEVELS - 1 && zoom <= 0.5 / (1 << level)) {
            level++;
        }
        return level;
    }

    private static key(cx: number, cy: number, level: number): string {
        return level + ':' + cx + ':' + cy;
    }

    /** Кусок нужного уровня; если не успели отрисовать — любой готовый уровень этого куска */
    private static getChunk(cx: number, cy: number, level: number, deadline: number): ChunkCanvas | null {
        const entry = Ground.cache.get(Ground.key(cx, cy, level));
        if (entry && !entry.isDirty) {
            entry.lastUsed = Ground.frame;
            return entry.canvas;
        }

        if (performance.now() < deadline) {
            const canvas = Ground.renderChunk(cx, cy, level);
            if (canvas) {
                Ground.cache.set(Ground.key(cx, cy, level), { canvas, lastUsed: Ground.frame, isDirty: false });
                return canvas;
            }
        }

        if (entry) {
            entry.lastUsed = Ground.frame;
            return entry.canvas; // устаревший, но лучше, чем дырка
        }

        for (let other = 0; other < Ground.LEVELS; other++) {
            const fallback = Ground.cache.get(Ground.key(cx, cy, other));
            if (fallback) {
                fallback.lastUsed = Ground.frame;
                return fallback.canvas;
            }
        }
        return null;
    }

    /** null — ещё не загружены текстуры типов этого куска (загрузка запущена) */
    private static renderChunk(cx: number, cy: number, level: number): ChunkCanvas | null {
        const presentTypes = Ground.getTypesNear(cx, cy);
        let isAllLoaded = true;
        presentTypes.forEach(type => {
            if (type !== Ground.TYPE_EMPTY) {
                isAllLoaded = Ground.ensureTexture(type) && isAllLoaded;
            }
        });
        if (!isAllLoaded) {
            return null;
        }

        const res = Ground.CHUNK >> level;
        const canvas = new OffscreenCanvas(res, res);
        const ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
        const texture = (type: number) => (Ground.textures[type] as ChunkCanvas[])[level];

        const layers = Ground.LAYER_ORDER.filter(type => presentTypes.has(type));
        if (!layers.length) {
            return canvas; // кусок целиком очищен
        }
        if (layers.length === 1 && !presentTypes.has(Ground.TYPE_EMPTY)) {
            // один тип без переходов — просто заливка
            ctx.fillStyle = ctx.createPattern(texture(layers[0]), 'repeat') as CanvasPattern;
            ctx.fillRect(0, 0, res, res);
            return canvas;
        }

        const masks = Ground.buildMasks(cx, cy, layers, Array.from(presentTypes));
        const maskSize = Ground.MASK_RES + 2;
        const maskCanvas = new OffscreenCanvas(maskSize, maskSize);
        const maskCtx = maskCanvas.getContext('2d') as OffscreenCanvasRenderingContext2D;
        // маска с полем в 1 пиксель — чтобы сглаживание на стыке кусков брало соседей, а не край
        const pixel = res / Ground.MASK_RES;

        if (!Ground.scratch || Ground.scratch.width !== res) {
            Ground.scratch = new OffscreenCanvas(res, res);
        }
        const layerCtx = Ground.scratch.getContext('2d') as OffscreenCanvasRenderingContext2D;
        ctx.imageSmoothingEnabled = true;
        layerCtx.imageSmoothingEnabled = true;

        layers.forEach(type => {
            maskCtx.putImageData(masks.alpha.get(type) as ImageData, 0, 0);

            layerCtx.globalCompositeOperation = 'source-over';
            layerCtx.clearRect(0, 0, res, res);
            layerCtx.fillStyle = layerCtx.createPattern(texture(type), 'repeat') as CanvasPattern;
            layerCtx.fillRect(0, 0, res, res);
            layerCtx.globalCompositeOperation = 'destination-in';
            layerCtx.drawImage(maskCanvas, -pixel, -pixel, res + pixel * 2, res + pixel * 2);
            layerCtx.globalCompositeOperation = 'source-over';
            ctx.drawImage(Ground.scratch as ChunkCanvas, 0, 0);

            const rim = masks.rim.get(type);
            if (rim) {
                maskCtx.putImageData(rim, 0, 0);
                ctx.drawImage(maskCanvas, -pixel, -pixel, res + pixel * 2, res + pixel * 2);
            }
        });

        return canvas;
    }

    private static getTypesNear(cx: number, cy: number): Set<number> {
        const margin = 3;
        const per = Ground.CHUNK / Ground.CELL;
        const gx0 = Math.max(Ground.originX, cx * per - margin);
        const gy0 = Math.max(Ground.originY, cy * per - margin);
        const gx1 = Math.min(Ground.originX + Ground.cols - 1, (cx + 1) * per + margin);
        const gy1 = Math.min(Ground.originY + Ground.rows - 1, (cy + 1) * per + margin);
        const types = new Set<number>();
        for (let gy = gy0; gy <= gy1; gy++) {
            for (let gx = gx0; gx <= gx1; gx++) {
                types.add(Ground.cells[(gy - Ground.originY) * Ground.cols + (gx - Ground.originX)]);
            }
        }
        return types;
    }

    /**
     * Маски слоёв для куска: доля клетки нужного типа (билинейно), координаты искажены шумом —
     * края получаются неровными, а не по сетке клеток. Для земли — ещё тёмная кромка.
     */
    private static buildMasks(cx: number, cy: number, layers: number[], presentTypes: number[]): { alpha: Map<number, ImageData>; rim: Map<number, ImageData> } {
        const size = Ground.MASK_RES + 2;
        const step = Ground.CHUNK / Ground.MASK_RES;
        const alpha = new Map<number, ImageData>();
        const rim = new Map<number, ImageData>();
        layers.forEach(type => {
            alpha.set(type, new ImageData(size, size));
            if (type === Ground.TYPE_DIRT) {
                rim.set(type, new ImageData(size, size));
            }
        });

        const cell = Ground.CELL;
        // индекс = значение клетки (включая TYPE_EMPTY = 255)
        const coverage = new Float32Array(256);
        const sharp = new Float32Array(256);
        const empty = Ground.TYPE_EMPTY;
        const hasEmpty = presentTypes.includes(empty);

        for (let py = 0; py < size; py++) {
            for (let px = 0; px < size; px++) {
                const wx = cx * Ground.CHUNK + (px - 0.5) * step;
                const wy = cy * Ground.CHUNK + (py - 0.5) * step;

                const warpX = (Ground.fbm(wx / 180, wy / 180, 501, 3) - 0.5) * 2 * Ground.WARP_PX;
                const warpY = (Ground.fbm(wx / 180, wy / 180, 907, 3) - 0.5) * 2 * Ground.WARP_PX;
                const fine = (Ground.valueNoise(wx / 40, wy / 40, 77) - 0.5) * 0.2;

                // билинейная доля типов по центрам клеток
                const fx = (wx + warpX) / cell - 0.5;
                const fy = (wy + warpY) / cell - 0.5;
                const gx = Math.floor(fx);
                const gy = Math.floor(fy);
                const tx = fx - gx;
                const ty = fy - gy;
                for (let i = 0; i < presentTypes.length; i++) {
                    coverage[presentTypes[i]] = 0;
                }
                Ground.addCoverage(coverage, gx, gy, (1 - tx) * (1 - ty));
                Ground.addCoverage(coverage, gx + 1, gy, tx * (1 - ty));
                Ground.addCoverage(coverage, gx, gy + 1, (1 - tx) * ty);
                Ground.addCoverage(coverage, gx + 1, gy + 1, tx * ty);

                const offset = (py * size + px) * 4;

                // Резкость краёв: доля каждого типа через smoothstep, затем нормировка в сумму 1 —
                // иначе на стыке двух слоёв (напр. земля и грязь) оба полупрозрачны и между ними просвечивает фон.
                // «Пусто» тоже участвует: его вес = прозрачность итога.
                if (hasEmpty) {
                    sharp[empty] = Ground.smoothstep(0.32, 0.68, coverage[empty] + fine);
                }
                let total = hasEmpty ? sharp[empty] : 0;
                layers.forEach(type => {
                    sharp[type] = Ground.smoothstep(0.32, 0.68, coverage[type] + fine);
                    total += sharp[type];
                });
                const useCoverage = total < 1e-4; // стык трёх типов, где все доли малы — берём долю как есть
                const weights = useCoverage ? coverage : sharp;
                if (useCoverage) {
                    total = hasEmpty ? coverage[empty] : 0;
                    layers.forEach(type => total += coverage[type]);
                }
                total = Math.max(total, 1e-6);

                // Слои кладутся по очереди на прозрачный кусок; чтобы итог был ровно смесью весов,
                // прозрачность слоя = его вес / накопленный вес («пусто» + все слои до него включительно).
                let accumulated = hasEmpty ? weights[empty] / total : 0;
                layers.forEach(type => {
                    const weight = weights[type] / total;
                    accumulated += weight;
                    const a = accumulated > 1e-6 ? weight / accumulated : 0;
                    const data = (alpha.get(type) as ImageData).data;
                    data[offset] = 255;
                    data[offset + 1] = 255;
                    data[offset + 2] = 255;
                    data[offset + 3] = a * 255;

                    const rimData = rim.get(type)?.data;
                    if (rimData) {
                        const value = coverage[type] + fine;
                        const r = Math.max(0, 1 - Math.abs(value - 0.45) / 0.09);
                        rimData[offset] = 74;
                        rimData[offset + 1] = 46;
                        rimData[offset + 2] = 22;
                        rimData[offset + 3] = r * 150;
                    }
                });
            }
        }

        return { alpha, rim };
    }

    private static addCoverage(coverage: Float32Array, gx: number, gy: number, weight: number): void {
        coverage[Ground.cellAt(gx, gy)] += weight;
    }

    // ---------- обзорная подложка ----------

    private static getOverview(): ChunkCanvas {
        if (!Ground.overview) {
            Ground.overview = new OffscreenCanvas(Math.max(1, Ground.cols), Math.max(1, Ground.rows));
            Ground.overviewData = new ImageData(Math.max(1, Ground.cols), Math.max(1, Ground.rows));
            Ground.isOverviewDirty = true;
        }
        const data = Ground.overviewData as ImageData;
        if (Ground.isOverviewDirty) {
            for (let i = 0; i < Ground.cells.length; i++) {
                Ground.writeOverviewColor(data.data, i, Ground.cells[i]);
            }
            Ground.isOverviewDirty = false;
            Ground.isOverviewPutPending = true;
        }
        if (Ground.isOverviewPutPending) {
            (Ground.overview.getContext('2d') as OffscreenCanvasRenderingContext2D).putImageData(data, 0, 0);
            Ground.isOverviewPutPending = false;
        }
        return Ground.overview;
    }

    /** localX/localY — индексы в сетке (без origin) */
    private static setOverviewPixel(localX: number, localY: number, type: number): void {
        if (Ground.overview && Ground.overviewData && !Ground.isOverviewDirty) {
            Ground.writeOverviewColor(Ground.overviewData.data, localY * Ground.cols + localX, type);
            Ground.isOverviewPutPending = true;
        }
    }

    private static writeOverviewColor(data: Uint8ClampedArray, index: number, type: number): void {
        if (type === Ground.TYPE_EMPTY) {
            data[index * 4 + 3] = 0;
            return;
        }
        const color = Ground.averageColors[type] ?? [60, 90, 30];
        data[index * 4] = color[0];
        data[index * 4 + 1] = color[1];
        data[index * 4 + 2] = color[2];
        data[index * 4 + 3] = 255;
    }

    // ---------- кэш ----------

    private static invalidateAll(): void {
        Ground.cache.forEach(entry => entry.isDirty = true);
        Ground.isOverviewDirty = true;
    }

    private static invalidateRect(left: number, top: number, right: number, bottom: number): void {
        const cx0 = Math.floor(left / Ground.CHUNK);
        const cy0 = Math.floor(top / Ground.CHUNK);
        const cx1 = Math.floor(right / Ground.CHUNK);
        const cy1 = Math.floor(bottom / Ground.CHUNK);
        for (let cy = cy0; cy <= cy1; cy++) {
            for (let cx = cx0; cx <= cx1; cx++) {
                for (let level = 0; level < Ground.LEVELS; level++) {
                    const entry = Ground.cache.get(Ground.key(cx, cy, level));
                    if (entry) {
                        entry.isDirty = true;
                    }
                }
            }
        }
    }

    private static evictCache(): void {
        let total = 0;
        Ground.cache.forEach(entry => total += entry.canvas.width * entry.canvas.height);
        if (total <= Ground.CACHE_BUDGET_PX) {
            return;
        }

        const entries = Array.from(Ground.cache.entries())
            .filter(([, entry]) => entry.lastUsed < Ground.frame)
            .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
        for (const [key, entry] of entries) {
            if (total <= Ground.CACHE_BUDGET_PX) {
                break;
            }
            total -= entry.canvas.width * entry.canvas.height;
            Ground.cache.delete(key);
        }
    }

    // ---------- шум ----------

    private static hash(x: number, y: number, seed: number): number {
        let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        h ^= h >>> 16;
        return (h >>> 0) / 4294967295;
    }

    private static valueNoise(x: number, y: number, seed: number): number {
        const xi = Math.floor(x);
        const yi = Math.floor(y);
        const xf = x - xi;
        const yf = y - yi;
        const u = xf * xf * (3 - 2 * xf);
        const v = yf * yf * (3 - 2 * yf);
        const a = Ground.hash(xi, yi, seed);
        const b = Ground.hash(xi + 1, yi, seed);
        const c = Ground.hash(xi, yi + 1, seed);
        const d = Ground.hash(xi + 1, yi + 1, seed);
        return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
    }

    private static fbm(x: number, y: number, seed: number, octaves: number): number {
        let sum = 0;
        let amplitude = 0.5;
        let frequency = 1;
        let norm = 0;
        for (let i = 0; i < octaves; i++) {
            sum += amplitude * Ground.valueNoise(x * frequency, y * frequency, seed + i * 101);
            norm += amplitude;
            amplitude *= 0.5;
            frequency *= 2;
        }
        return sum / norm;
    }

    private static smoothstep(edge0: number, edge1: number, x: number): number {
        const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
        return t * t * (3 - 2 * t);
    }
}
