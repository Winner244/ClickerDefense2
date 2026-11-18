import { Draw } from '../gameSystems/Draw';
import { Helper } from '../helpers/Helper';
import { ResourceCost } from '../gamer/Gamer';
import { Villager } from '../units/Villager';
import { BuildingSettings } from './BuildingSettings';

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
    create(col: number, row: number): Building;
}

/** Базовый класс строения: стоит на клетках сетки, основание непроходимо */
export class Building {
    static readonly CELL_SIZE: number = 40; //размер клетки сетки строительства (px мира)

    readonly id: string = Helper.generateUid();
    readonly type: BuildingType;
    col: number;
    row: number;
    isMoving: boolean = false; //строение сейчас переносят (рисуется призраком на старом месте)

    private _residents: Villager[] = [];

    private static _alphaCache: Map<HTMLImageElement, ImageData> = new Map();

    constructor(type: BuildingType, col: number, row: number) {
        this.type = type;
        this.col = col;
        this.row = row;
    }

    /** Основание (занятые клетки) в координатах мира */
    get footprint(): Rect {
        return Building.getFootprint(this.type, this.col, this.row);
    }

    /** Жители строения — стоят перед входом (по одному на каждого жителя, которого даёт строение) */
    get residents(): Villager[] {
        if (this.isMoving) {
            return [];
        }
        const count = BuildingSettings.get(this.type).gives.population ?? 0;
        while (this._residents.length < count) {
            this._residents.push(new Villager(0, 0, this._residents.length % 2 ? 'frontRight' : 'frontLeft'));
        }
        this._residents.length = count;
        const f = this.footprint;
        const centerX = (f.left + f.right) / 2;
        const step = Villager.HEIGHT * 0.45;
        this._residents.forEach((v, i) => {
            v.footX = centerX + Building.CELL_SIZE * 2 + (i - (count - 1) / 2) * step;
            v.footY = f.bottom + Building.CELL_SIZE * 0.5;
        });
        return this._residents;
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

    static getFootprint(type: BuildingType, col: number, row: number): Rect {
        const c = Building.CELL_SIZE;
        return { left: col * c, top: row * c, right: (col + type.cellsW) * c, bottom: (row + type.cellsH) * c };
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
        Draw.ctx.globalAlpha = alpha;
        Draw.ctx.drawImage(img, (f.left + f.right) / 2 - w / 2, f.bottom + Building.CELL_SIZE * 0.25 - h, w, h);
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

    draw(drawsDiffMs: number): void {
        Building.drawImage(this.type, this.col, this.row, this.isMoving ? 0.3 : 1);
    }
}
