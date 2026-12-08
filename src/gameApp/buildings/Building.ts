import { Draw } from '../gameSystems/Draw';
import { Helper } from '../helpers/Helper';
import { ResourceCost } from '../gamer/Gamer';

export type Rect = { left: number; top: number; right: number; bottom: number };

/** Описание типа строения (для меню и режима размещения) */
export interface BuildingType {
    key: string;
    imageUrl: string;
    image: HTMLImageElement;
    cellsW: number; //ширина основания в клетках сетки
    cellsH: number; //глубина основания в клетках сетки
    displayWidth: number; //ширина картинки на карте (px мира)
    cost: ResourceCost; //стоимость постройки
    population: number; //сколько жителей добавляет
    acceptsResources?: boolean; //жители сдают сюда ресурсы (по умолчанию да)
    lights?: BuildingLight[]; //источники света ночью (по умолчанию — огонь у входа)
    watchtower?: WatchtowerSpot; //смотровая вышка: ночью сюда поднимается стрелок
    healthMax?: number; //прочность (по умолчанию Building.HEALTH_MAX)
    blocksShots?: boolean; //сквозь строение не стреляют с земли (частокол); с вышки — можно
    shootsAdjacentOnly?: boolean; //сквозь строение стреляют с земли только по цели вплотную у него (шипастая баррикада)
    thornsDamage?: number; //урон монстру за каждый его удар по строению (шипы)
    /**
     * Слой на земле вокруг основания (поле у мельницы): по нему ходят все, рисуется под всеми объектами и не просвечивает.
     * cellsW/cellsH — размер в клетках, центр совпадает с центром основания; на нём нельзя ставить другие строения и сажать деревья.
     */
    ground?: { image: HTMLImageElement; cellsW: number; cellsH: number };
    foodPerSecond?: number; //сколько еды приносит в секунду (поле)
    rotated?: BuildingType; //то же строение в другом положении (R при размещении)
    baseType?: BuildingType; //повёрнутый вариант: цена, настройки и название — от этого типа
    /** Дорисовка поверх картинки (анимация), координаты мира; seed — сдвиг фазы для разных строений */
    drawOverlay?(left: number, top: number, width: number, height: number, seed: number): void;
    create(col: number, row: number): Building;
}

/**
 * Площадка вышки (пиксели картинки при displayWidth): standX, standY — где ноги стрелка;
 * parapet — верхний край перил перед ним (ломаная слева направо): ниже неё стрелка не видно
 */
export interface WatchtowerSpot {
    standX: number;
    standY: number;
    parapet: [number, number][];
    capacity: number; //сколько стрелков помещается на площадке (идущие к вышке тоже считаются)
}

/** Источник света строения: dx, dy — смещение от центра низа основания (px мира) */
export interface BuildingLight {
    dx: number;
    dy: number;
    height: number;
    radius: number;
    color: [number, number, number];
    intensity: number;
    flicker: number;
    glow: number;
}

/** Базовый класс строения: стоит на клетках сетки, основание непроходимо */
export class Building {
    static readonly CELL_SIZE: number = 40; //размер клетки сетки строительства (px мира)
    static readonly HEALTH_MAX: number = 20; //прочность: столько урона выдерживает, потом разрушается (монстры)
    /** Ремонт всей прочности стоит такую долю древесины от стоимости строения; за часть — пропорционально */
    static readonly REPAIR_COST_SHARE: number = 0.5;

    readonly id: string = Helper.generateUid();
    type: BuildingType; //меняется при переносе повёрнутого частокола (rotated)

    /** Полная прочность строения этого типа */
    static healthMaxOf(type: BuildingType): number {
        return type.healthMax ?? Building.HEALTH_MAX;
    }

    get healthMax(): number {
        return Building.healthMaxOf(this.type);
    }
    col: number;
    row: number;
    isMoving: boolean = false; //строение сейчас переносят (рисуется призраком на старом месте)
    health: number; //прочность (сохраняется в Buildings.serialize)
    repairWoodDebt: number = 0; //накопленная дробная часть древесины за ремонт (списывается целыми единицами)

    private static _alphaCache: Map<HTMLImageElement, ImageData> = new Map();

    constructor(type: BuildingType, col: number, row: number) {
        this.type = type;
        this.col = col;
        this.health = Building.healthMaxOf(type);
        this.row = row;
    }

    /** Основание (занятые клетки) в координатах мира */
    get footprint(): Rect {
        return Building.getFootprint(this.type, this.col, this.row);
    }

    get width(): number {
        return this.type.displayWidth;
    }

    get height(): number {
        const img = this.type.image;
        return img.width > 0 ? this.width / img.width * img.height : this.width;
    }

    /** Левый верх картинки: картинка по центру основания, низ картинки чуть ниже низа основания */
    get x(): number {
        const f = this.footprint;
        return (f.left + f.right) / 2 - this.width / 2;
    }

    get y(): number {
        return this.footprint.bottom + Building.CELL_SIZE * 0.25 - this.height;
    }

    /** Глубина для сортировки отрисовки: низ основания, а не низ картинки (картинка свисает ниже основания) */
    get sortY(): number {
        return this.footprint.bottom;
    }

    static getFootprint(type: BuildingType, col: number, row: number): Rect {
        const c = Building.CELL_SIZE;
        return { left: col * c, top: row * c, right: (col + type.cellsW) * c, bottom: (row + type.cellsH) * c };
    }

    /** Масштаб картинки на карте относительно координат type.watchtower (картинка = размер на карте, обычно 1) */
    private get imageScale(): number {
        const img = this.type.image;
        return img.width > 0 ? this.width / img.width : 1;
    }

    /** Где стоят ноги стрелка на вышке (мир); null — не вышка */
    get towerStand(): { x: number; y: number } | null {
        const w = this.type.watchtower;
        if (!w) {
            return null;
        }
        const k = this.imageScale;
        return { x: this.x + w.standX * k, y: this.y + w.standY * k };
    }

    /** Верхний край перил вышки (мир), слева направо */
    get towerParapet(): { x: number; y: number }[] {
        const w = this.type.watchtower;
        const k = this.imageScale;
        return w ? w.parapet.map(([px, py]) => ({ x: this.x + px * k, y: this.y + py * k })) : [];
    }

    /** Вся занятая строением площадь: слой на земле (поле) или основание */
    get area(): Rect {
        return Building.getArea(this.type, this.col, this.row);
    }

    static getArea(type: BuildingType, col: number, row: number): Rect {
        const g = type.ground;
        if (!g) {
            return Building.getFootprint(type, col, row);
        }
        const c = Building.CELL_SIZE;
        const left = col + (type.cellsW - g.cellsW) / 2;
        const top = row + (type.cellsH - g.cellsH) / 2;
        return { left: left * c, top: top * c, right: (left + g.cellsW) * c, bottom: (top + g.cellsH) * c };
    }

    /** Слой на земле (поле) — рисуется до всех объектов мира */
    static drawGround(type: BuildingType, col: number, row: number, alpha: number = 1): void {
        const img = type.ground?.image;
        if (!img || !img.complete || img.width <= 0) {
            return;
        }
        const a = Building.getArea(type, col, row);
        Draw.ctx.save();
        Draw.ctx.globalAlpha *= alpha;
        Draw.ctx.drawImage(img, a.left, a.top, a.right - a.left, a.bottom - a.top);
        Draw.ctx.restore();
    }

    drawGround(): void {
        Building.drawGround(this.type, this.col, this.row, this.isMoving ? 0.3 : 1);
    }

    containsPoint(px: number, py: number): boolean {
        const f = this.footprint;
        return px >= f.left && px <= f.right && py >= f.top && py <= f.bottom;
    }

    static drawImage(type: BuildingType, col: number, row: number, alpha: number = 1): void {
        const img = type.image;
        if (!img.complete || img.width <= 0) {
            return;
        }
        const f = Building.getFootprint(type, col, row);
        const w = type.displayWidth;
        const h = w / img.width * img.height;
        Draw.ctx.save();
        Draw.ctx.globalAlpha *= alpha;
        const left = (f.left + f.right) / 2 - w / 2;
        const top = f.bottom + Building.CELL_SIZE * 0.25 - h;
        Draw.ctx.drawImage(img, left, top, w, h);
        type.drawOverlay?.(left, top, w, h, col * 31 + row * 17);
        Draw.ctx.restore();
    }

    /** Точное попадание по непрозрачному пикселю картинки строения (координаты мира) */
    containsImagePoint(px: number, py: number): boolean {
        const img = this.type.image;
        if (!img.complete || img.width <= 0 || px < this.x || px > this.x + this.width || py < this.y || py > this.y + this.height) {
            return false;
        }
        let data = Building._alphaCache.get(img);
        if (!data) {
            const canvas = document.createElement('canvas');
            canvas.width = img.width;
            canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                return true;
            }
            ctx.drawImage(img, 0, 0);
            data = ctx.getImageData(0, 0, img.width, img.height);
            Building._alphaCache.set(img, data);
        }
        const ix = Math.min(img.width - 1, Math.floor((px - this.x) / this.width * img.width));
        const iy = Math.min(img.height - 1, Math.floor((py - this.y) / this.height * img.height));
        return data.data[(iy * img.width + ix) * 4 + 3] > 100;
    }

    private static _rowsCache: Map<HTMLImageElement, ([number, number] | null)[]> = new Map();

    /** Видимые границы картинки по строкам (px картинки): [minX, maxX] или null */
    private getSilhouetteRows(): ([number, number] | null)[] | null {
        const img = this.type.image;
        if (!img.complete || img.width <= 0) {
            return null;
        }
        let rows = Building._rowsCache.get(img);
        if (!rows) {
            this.containsImagePoint(this.x, this.y); //заполняет _alphaCache
            const data = Building._alphaCache.get(img);
            if (!data) {
                return null;
            }
            rows = [];
            for (let y = 0; y < img.height; y++) {
                let min = -1;
                let max = -1;
                for (let x = 0; x < img.width; x++) {
                    if (data.data[(y * img.width + x) * 4 + 3] > 100) {
                        if (min < 0) {
                            min = x;
                        }
                        max = x;
                    }
                }
                rows.push(min < 0 ? null : [min, max]);
            }
            Building._rowsCache.set(img, rows);
        }
        return rows;
    }

    /** Расстояние от точки мира до видимой (непрозрачной) части картинки строения */
    distanceToImage(px: number, py: number): number {
        const rows = this.getSilhouetteRows();
        const img = this.type.image;
        if (!rows) {
            const f = this.footprint;
            return Math.hypot(Math.max(f.left - px, 0, px - f.right), Math.max(f.top - py, 0, py - f.bottom));
        }
        const sx = this.width / img.width;
        const sy = this.height / img.height;
        let best = Infinity;
        for (let y = 0; y < rows.length; y++) {
            const r = rows[y];
            if (!r) {
                continue;
            }
            const wy = this.y + (y + 0.5) * sy;
            const left = this.x + r[0] * sx;
            const right = this.x + (r[1] + 1) * sx;
            const d = Math.hypot(Math.max(left - px, 0, px - right), wy - py);
            if (d < best) {
                best = d;
            }
        }
        return best;
    }

    draw(drawsDiffMs: number): void {
        Building.drawImage(this.type, this.col, this.row, this.isMoving ? 0.3 : 1);
        if (this.health < this.healthMax && this.health > 0 && !this.isMoving) {
            Draw.drawHealth(this.x + this.width * 0.15, this.y - 4, this.width * 0.7, this.healthMax, this.health, 'red', 'orange', 'black');
        }
    }
}
