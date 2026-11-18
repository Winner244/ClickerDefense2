import { Building, BuildingType, Rect } from './Building';
import { ShalashType, initShalash } from './Shalash';

import { Draw } from '../gameSystems/Draw';
import { Camera } from '../gameSystems/Camera';
import { Resources } from '../resources/Resources';
import { ResourceMined } from '../resources/mined/ResourceMined';
import { Animals } from '../animals/Animals';
import { Animal } from '../animals/Animal';

/** Система строений и режима их размещения - единичный статичный класс */
export class Buildings {
    static all: Building[] = [];

    /** Строения, доступные игроку для постройки */
    static readonly available: BuildingType[] = [ShalashType];

    /** Тип строения, которое сейчас размещаем (null — режим размещения выключен) */
    static placing: BuildingType | null = null;

    private static readonly GRID_RADIUS_CELLS: number = 7; //радиус видимой сетки вокруг курсора
    private static _pointer: { x: number; y: number } | null = null;
    private static _listeners: Set<() => void> = new Set();

    static init(): void {
        Buildings.all = [];
        Buildings.placing = null;
        Buildings._pointer = null;
        initShalash();
    }

    static get isPlacing(): boolean {
        return Buildings.placing !== null;
    }

    /** Подписка на вход/выход из режима размещения (для React) */
    static subscribe(listener: () => void): () => void {
        Buildings._listeners.add(listener);
        return () => Buildings._listeners.delete(listener);
    }

    private static notify(): void {
        Buildings._listeners.forEach(l => l());
    }

    static startPlacing(type: BuildingType): void {
        Buildings.placing = type;
        Buildings._pointer = null;
        Buildings.notify();
    }

    static cancelPlacing(): void {
        if (!Buildings.placing) {
            return;
        }
        Buildings.placing = null;
        Buildings._pointer = null;
        Buildings.notify();
    }

    /** Точка непроходима для животных (внутри основания строения) */
    static isPointBlocked(px: number, py: number): boolean {
        return Buildings.all.some(b => b.containsPoint(px, py));
    }

    // ---------- размещение ----------

    private static getCell(type: BuildingType, worldX: number, worldY: number): { col: number; row: number } {
        const c = Building.CELL_SIZE;
        return {
            col: Math.round(worldX / c - type.cellsW / 2),
            row: Math.round(worldY / c - type.cellsH / 2),
        };
    }

    private static intersects(a: Rect, b: Rect): boolean {
        return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }

    /** Непроходимая часть дерева (низ ствола) — та же, что у животных при обходе */
    private static getResourceBase(r: ResourceMined): Rect {
        const w = r.width / 2;
        const h = r.height / 5;
        const left = r.x + (r.width - w) / 2;
        return { left, top: r.y + r.height - h, right: left + w, bottom: r.y + r.height };
    }

    /** Тело животного (нижняя половина спрайта) */
    private static getAnimalBody(a: Animal): Rect {
        return { left: a.x + a.width * 0.25, top: a.y + a.height * 0.5, right: a.x + a.width * 0.75, bottom: a.y + a.height };
    }

    private static canPlace(footprint: Rect): boolean {
        return !Buildings.all.some(b => Buildings.intersects(b.footprint, footprint));
    }

    private static getResourcesUnder(footprint: Rect): ResourceMined[] {
        return Resources.allMined.filter(r => Buildings.intersects(Buildings.getResourceBase(r), footprint));
    }

    private static getAnimalsUnder(footprint: Rect): Animal[] {
        return Animals.all.filter(a => Buildings.intersects(Buildings.getAnimalBody(a), footprint));
    }

    /** Обработка мыши в режиме размещения. Возвращает true, если режим активен. */
    static handleMouse(worldX: number, worldY: number, isClick: boolean, isRightClick: boolean): boolean {
        const type = Buildings.placing;
        if (!type) {
            return false;
        }

        Buildings._pointer = { x: worldX, y: worldY };

        if (isRightClick) {
            Buildings.cancelPlacing();
            return true;
        }

        if (isClick) {
            const { col, row } = Buildings.getCell(type, worldX, worldY);
            const footprint = Building.getFootprint(type, col, row);
            if (Buildings.canPlace(footprint)) {
                Buildings.getResourcesUnder(footprint).forEach(r => Resources.DestroyResource(r.id));
                Buildings.getAnimalsUnder(footprint).forEach(a => Animals.removeById(a.id));
                Buildings.all.push(type.create(col, row));
                Buildings.cancelPlacing();
            }
        }

        return true;
    }

    /** Сетка, подсветка основания и полупрозрачный призрак строения (в координатах мира) */
    static drawPlacement(): void {
        const type = Buildings.placing;
        const pointer = Buildings._pointer;
        if (!type || !pointer) {
            return;
        }

        const c = Building.CELL_SIZE;
        const { col, row } = Buildings.getCell(type, pointer.x, pointer.y);
        const footprint = Building.getFootprint(type, col, row);
        const isAllowed = Buildings.canPlace(footprint);
        const ctx = Draw.ctx;

        // сетка вокруг основания, затухает к краям
        const centerCol = col + type.cellsW / 2;
        const centerRow = row + type.cellsH / 2;
        const R = Buildings.GRID_RADIUS_CELLS;
        ctx.save();
        ctx.lineWidth = 1 / Camera.zoom;
        for (let gc = Math.floor(centerCol - R); gc <= Math.ceil(centerCol + R); gc++) {
            for (let gr = Math.floor(centerRow - R); gr <= Math.ceil(centerRow + R); gr++) {
                const dist = Math.hypot(gc + 0.5 - centerCol, gr + 0.5 - centerRow);
                const alpha = Math.max(0, 1 - dist / R) * 0.45;
                if (alpha <= 0) {
                    continue;
                }
                ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
                ctx.strokeRect(gc * c, gr * c, c, c);
            }
        }

        // занятые основания других строений
        ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
        Buildings.all.forEach(b => {
            const f = b.footprint;
            ctx.fillRect(f.left, f.top, f.right - f.left, f.bottom - f.top);
        });

        // основание нового строения
        ctx.fillStyle = isAllowed ? 'rgba(80, 220, 90, 0.35)' : 'rgba(230, 50, 40, 0.4)';
        ctx.strokeStyle = isAllowed ? 'rgba(120, 255, 130, 0.9)' : 'rgba(255, 80, 70, 0.9)';
        ctx.lineWidth = 2 / Camera.zoom;
        ctx.fillRect(footprint.left, footprint.top, footprint.right - footprint.left, footprint.bottom - footprint.top);
        ctx.strokeRect(footprint.left, footprint.top, footprint.right - footprint.left, footprint.bottom - footprint.top);

        // что будет убрано при постройке
        if (isAllowed) {
            ctx.strokeStyle = 'rgba(255, 170, 40, 0.95)';
            ctx.setLineDash([6 / Camera.zoom, 4 / Camera.zoom]);
            [
                ...Buildings.getResourcesUnder(footprint).map(r => Buildings.getResourceBase(r)),
                ...Buildings.getAnimalsUnder(footprint).map(a => Buildings.getAnimalBody(a)),
            ].forEach(r => ctx.strokeRect(r.left, r.top, r.right - r.left, r.bottom - r.top));
        }
        ctx.restore();

        Building.drawImage(type, col, row, isAllowed ? 0.75 : 0.45);
    }
}
