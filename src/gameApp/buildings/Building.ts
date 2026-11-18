import { Draw } from '../gameSystems/Draw';
import { Helper } from '../helpers/Helper';

export type Rect = { left: number; top: number; right: number; bottom: number };

/** Описание типа строения (для меню и режима размещения) */
export interface BuildingType {
    key: string;
    imageUrl: string;
    image: HTMLImageElement;
    cellsW: number; //ширина основания в клетках сетки
    cellsH: number; //глубина основания в клетках сетки
    displayWidth: number; //ширина картинки на карте (px мира)
    create(col: number, row: number): Building;
}

/** Базовый класс строения: стоит на клетках сетки, основание непроходимо */
export class Building {
    static readonly CELL_SIZE: number = 40; //размер клетки сетки строительства (px мира)

    readonly id: string = Helper.generateUid();
    readonly type: BuildingType;
    readonly col: number;
    readonly row: number;

    constructor(type: BuildingType, col: number, row: number) {
        this.type = type;
        this.col = col;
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

    draw(drawsDiffMs: number): void {
        Building.drawImage(this.type, this.col, this.row);
    }
}
