import { Building, BuildingType, Rect } from './Building';
import { ShalashType, initShalash } from './Shalash';
import { TorchType, initTorch } from './Torch';
import { WatchtowerType, initWatchtower } from './Watchtower';
import { PalisadeType, PalisadeVType, initPalisade } from './Palisade';
import { SpikeBarricadeType, SpikeBarricadeVType, initSpikeBarricade } from './SpikeBarricade';
import { WheatFieldType, initWheatField } from './WheatField';

import { Draw } from '../gameSystems/Draw';
import { Camera } from '../gameSystems/Camera';
import { Resources } from '../resources/Resources';
import { ResourceMined } from '../resources/mined/ResourceMined';
import { Animals } from '../animals/Animals';
import { Animal } from '../animals/Animal';
import { Gamer, ResourceCost } from '../gamer/Gamer';
import { BuildingSettings } from './BuildingSettings';
import { DayNight } from '../gameSystems/DayNight';
import { Cursor } from '../gamer/Cursor';
import { Labels } from '../labels/Labels';
import { Planting, PlantType } from '../resources/Planting';
import { Bush } from '../resources/mined/Bush';
import { AudioSystem } from '../gameSystems/AudioSystem';
import WoodImage from '../../assets/img/resources/wood/wood1.png';
import StoneImage from '../../assets/img/resources/stone/stone1.png';
import placingSound from '../../assets/sounds/placing.mp3';
import repairHammerSound from '../../assets/sounds/repair_hammer.mp3';
import { ObservableSavedValue } from '../../models/common/ObservableSavedValue';

export type SavedBuilding = { type: string; col: number; row: number; health?: number }; //health — только у повреждённых

/** Система строений и режима их размещения - единичный статичный класс */
export class Buildings {
    static all: Building[] = [];

    /** Строения, доступные игроку для постройки */
    static readonly available: BuildingType[] = [ShalashType, TorchType, WatchtowerType, PalisadeType, SpikeBarricadeType];

    /** Строения класса земледелия: открываются наукой «Земледелие» */
    static readonly farming: BuildingType[] = [WheatFieldType];

    /** Все строения для постройки (песочница, настройки) */
    static readonly buildable: BuildingType[] = [...Buildings.available, ...Buildings.farming];

    /** Все типы строений (с повёрнутыми вариантами) — для загрузки сохранений */
    static readonly allTypes: BuildingType[] = [...Buildings.buildable, PalisadeVType, SpikeBarricadeVType];

    /** Сколько игрового времени (мс) накопили поля до следующей выдачи еды */
    private static _foodTimers: Map<string, number> = new Map();
    private static readonly FOOD_TICK_MS: number = 1000;

    /** Тип строения, которое сейчас размещаем (null — режим размещения выключен) */
    static placing: BuildingType | null = null;

    /** Строение, которое переносим (режим размещения без оплаты) */
    static moving: Building | null = null;

    /** Строение, по которому кликнули (открыто окно строения) */
    static selected: Building | null = null;

    /** Песочница: строим бесплатно и подряд, ничего не сохраняем */
    static isSandbox: boolean = false;

    /** Доля ресурсов, возвращаемая при сносе */
    static readonly DEMOLISH_REFUND: number = 0.5;

    private static readonly GRID_RADIUS_CELLS: number = 7; //радиус видимой сетки вокруг курсора
    private static _pointer: { x: number; y: number } | null = null;
    private static _listeners: Set<() => void> = new Set();
    private static readonly _saved = new ObservableSavedValue<SavedBuilding[]>('buildings', []);

    static init(): void {
        Buildings.all = [];
        Buildings.placing = null;
        Buildings.moving = null;
        Buildings.selected = null;
        Buildings._pointer = null;
        initShalash();
        initTorch();
        initWatchtower();
        initPalisade();
        initSpikeBarricade();
        initWheatField();
        Buildings._foodTimers = new Map();
        AudioSystem.load(placingSound);
        AudioSystem.load(repairHammerSound);
    }

    /** Строение или растение поставлено: звук и (если за плату) поднимающиеся над ним потраченные ресурсы */
    private static onPlaced(building: { x: number; y: number; width: number; height: number }, cost: ResourceCost | null): void {
        const centerX = building.x + building.width / 2;
        AudioSystem.playAt(centerX, building.y + building.height / 2, placingSound, 100, 1, false);
        if (!cost) {
            return;
        }
        const spent: [number, HTMLImageElement][] = [
            [cost.wood ?? 0, Buildings.woodIcon],
            [cost.food ?? 0, Bush.foodIconImage],
            [cost.stone ?? 0, Buildings.stoneIcon],
        ];
        let y = building.y;
        spent.filter(([amount]) => amount > 0).forEach(([amount, icon]) => {
            const text = `- ${amount}`;
            Labels.createResourceLabel(centerX - 12, y, 200, 50, 0, 50, 0, 0, text, icon);
            y -= 18; //второй ресурс — строкой выше
        });
    }

    /** Восстановить сохранённые строения (после загрузки карты): убираем деревья/животных под ними */
    static loadSaved(): void {
        Buildings.restore(Buildings._saved.value ?? []);
    }

    /** Расставить строения из списка (убирает деревья/животных под ними) */
    static restore(items: SavedBuilding[]): void {
        Buildings.all = [];
        items.forEach(item => {
            const type = Buildings.allTypes.find(t => t.key === item.type);
            if (type && Number.isFinite(item.col) && Number.isFinite(item.row)) {
                const b = Buildings.addBuilding(type, item.col, item.row, true);
                if (Number.isFinite(item.health)) {
                    b.health = Math.max(1, Math.min(b.healthMax, item.health!));
                }
            }
        });
    }

    /** Текущие строения в сохраняемом виде */
    static serialize(): SavedBuilding[] {
        return Buildings.all.map(b => ({
            type: b.type.key, col: b.col, row: b.row,
            ...(b.health < b.healthMax ? { health: Math.round(b.health * 100) / 100 } : {}),
        }));
    }

    private static save(): void {
        if (Buildings.isSandbox) {
            return; //песочница сохраняется отдельно (SandboxStorage)
        }
        Buildings._saved.value = Buildings.serialize();
    }

    /** Деревья и кусты на слое земли строения (поле) убираются; звери по полю ходят — их не трогаем */
    private static clearResourcesOnGround(type: BuildingType, col: number, row: number): void {
        if (type.ground) {
            Buildings.getResourcesUnder(Building.getArea(type, col, row)).forEach(r => Resources.DestroyResource(r.id));
        }
    }

    /** Слои на земле (поля) — до всех объектов мира: по ним ходят, они не просвечивают */
    static drawGrounds(): void {
        Buildings.all.forEach(b => b.drawGround());
    }

    private static clearUnder(footprint: Rect, isRestore: boolean = false): void {
        Buildings.getResourcesUnder(footprint).forEach(r => Resources.DestroyResource(r.id));
        Buildings.getAnimalsUnder(footprint).forEach(a => {
            if (isRestore) {
                //загрузка сохранения: зверь стоял вплотную к строению (например, домашний волк упёрся в шалаш) — выталкиваем вниз, а не удаляем
                a.y += footprint.bottom + 2 - Buildings.getAnimalBody(a).top;
            }
            else {
                Animals.removeById(a.id);
            }
        });
    }

    private static addBuilding(type: BuildingType, col: number, row: number, isRestore: boolean = false): Building {
        Buildings.clearUnder(Building.getFootprint(type, col, row), isRestore);
        Buildings.clearResourcesOnGround(type, col, row);
        const b = type.create(col, row);
        Buildings.all.push(b);
        return b;
    }

    private static readonly woodIcon: HTMLImageElement = (() => {
        const img = new Image();
        img.src = WoodImage;
        return img;
    })();

    private static readonly stoneIcon: HTMLImageElement = (() => {
        const img = new Image();
        img.src = StoneImage;
        return img;
    })();

    /** Поля приносят еду: раз в секунду игрового времени, над полем всплывает «+N». Только днём: вечером, ночью и утром — нет */
    static logic(drawsDiffMs: number): void {
        if (DayNight.phase !== 'day') {
            return;
        }
        Buildings.all.forEach(b => {
            const perSecond = b.type.foodPerSecond ?? 0;
            if (perSecond <= 0) {
                return;
            }
            let t = (Buildings._foodTimers.get(b.id) ?? 0) + drawsDiffMs;
            while (t >= Buildings.FOOD_TICK_MS) {
                t -= Buildings.FOOD_TICK_MS;
                Gamer.addFood(perSecond);
                Labels.createResourceLabel(b.x + b.width / 2 - 12, b.y + b.height * 0.3, 200, 50, 0, 50, 0, 0, `+ ${perSecond}`, Bush.foodIconImage);
            }
            Buildings._foodTimers.set(b.id, t);
        });
    }

    /** Чинить можно только после ночи (рассвет и день) */
    /** Звук удара молотком при починке (клик игрока и житель) */
    static readonly repairSound: string = repairHammerSound;

    static get isRepairTime(): boolean {
        return DayNight.phase === 'dawn' || DayNight.phase === 'day';
    }

    /**
     * Игрок наводит на повреждённое строение — молоток, клик чинит часть прочности за древесину.
     * true — курсор над таким строением (событие обработано).
     */
    static playerRepairMouse(building: Building | null, worldX: number, worldY: number, isClick: boolean): boolean {
        if (!building || !Buildings.isRepairTime || !Buildings.needsRepair(building)) {
            return false;
        }
        Cursor.setCustomCursor(Cursor.hammer);
        if (isClick) {
            // клик тратит 1 древесину и чинит столько, сколько жители починили бы на неё
            if (Gamer.spend({ wood: 1 })) {
                AudioSystem.playAt(worldX, worldY, repairHammerSound, 100, 1, true);
                const perHealth = Buildings.repairWoodPerHealth(building.type);
                building.health = perHealth > 0 ? Math.min(building.healthMax, building.health + 1 / perHealth) : building.healthMax;
                Buildings.save();
                Labels.createResourceLabel(worldX, worldY, 200, 50, 0, 50, 0, 0, '- 1', Buildings.woodIcon);
            }
            else {
                Labels.createResourceLabel(worldX, worldY, 220, 30, 30, 60, 0, 0, '0', Buildings.woodIcon); //древесины нет
            }
        }
        return true;
    }

    /** Строение повреждено (стоит на месте, прочность неполная) */
    static needsRepair(building: Building): boolean {
        return !building.isMoving && building.health < building.healthMax && Buildings.all.includes(building);
    }

    /** Сколько древесины стоит ремонт одной единицы прочности */
    static repairWoodPerHealth(type: BuildingType): number {
        const wood = BuildingSettings.get(type).cost.wood ?? 0;
        return wood * Building.REPAIR_COST_SHARE / Building.healthMaxOf(type);
    }

    /** Строение повреждено и его можно чинить (хватает древесины хотя бы на ближайший удар) */
    static canRepair(building: Building): boolean {
        if (!Buildings.needsRepair(building)) {
            return false;
        }
        const debt = building.repairWoodDebt + Buildings.repairWoodPerHealth(building.type);
        return debt < 1 || Gamer.canAfford({ wood: 1 });
    }

    /**
     * Удар молотком: +amount прочности, древесина списывается целыми единицами по мере накопления.
     * false — не хватило древесины (прочность не прибавилась).
     */
    static repair(building: Building, amount: number): boolean {
        const add = Math.min(amount, building.healthMax - building.health);
        if (add <= 0) {
            return true;
        }
        const debt = building.repairWoodDebt + Buildings.repairWoodPerHealth(building.type) * add;
        const whole = Math.floor(debt);
        if (whole > 0 && !Gamer.spend({ wood: whole })) {
            return false;
        }
        building.repairWoodDebt = debt - whole;
        building.health = Math.min(building.healthMax, building.health + add);
        Buildings.save();
        return true;
    }

    /** Урон строению (монстр): прочность сохраняется, на нуле строение разрушается */
    static damage(building: Building, damage: number): void {
        building.health = Math.max(0, building.health - damage);
        if (building.health <= 0) {
            Buildings.destroy(building);
            return;
        }
        Buildings.save();
    }

    /** Размещаем строение или сажаем растение */
    static get isPlacing(): boolean {
        return Buildings.placing !== null || Planting.placing !== null;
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
        Buildings.cancelPlacing();
        Buildings.selected = null;
        Buildings.placing = type;
        Buildings._pointer = null;
        Buildings.notify();
    }

    /** Посадка дерева/куста (режим размещения, как у строений) */
    static startPlanting(type: PlantType): void {
        Buildings.cancelPlacing();
        Buildings.selected = null;
        Planting.startPlacing(type);
        Buildings.notify();
    }

    /** Повернуть размещаемое строение (R): частокол поперёк ↔ вдоль экрана. true — повернули */
    static rotatePlacing(): boolean {
        const rotated = Buildings.placing?.rotated;
        if (!rotated) {
            return false;
        }
        Buildings.placing = rotated;
        Buildings.notify();
        return true;
    }

    static cancelPlacing(): void {
        if (Planting.placing) {
            Planting.cancelPlacing();
            Buildings.notify();
        }
        if (!Buildings.placing) {
            return;
        }
        if (Buildings.moving) {
            Buildings.moving.isMoving = false;
            Buildings.moving = null;
        }
        Buildings.placing = null;
        Buildings._pointer = null;
        Buildings.notify();
    }

    // ---------- выбор / снос / перенос ----------

    /** Верхнее строение под курсором (по непрозрачным пикселям картинки) */
    static getBuildingAt(worldX: number, worldY: number): Building | null {
        const hits = Buildings.all.filter(b => !b.isMoving && b.containsImagePoint(worldX, worldY));
        hits.sort((a, b) => b.footprint.bottom - a.footprint.bottom);
        return hits[0] ?? null;
    }

    static select(building: Building | null): void {
        Buildings.selected = building;
        Buildings.notify();
    }

    /** Сколько ресурсов вернётся при сносе */
    static getRefund(type: BuildingType): ResourceCost {
        const { cost } = BuildingSettings.get(type);
        return {
            wood: Math.floor((cost.wood ?? 0) * Buildings.DEMOLISH_REFUND),
            food: Math.floor((cost.food ?? 0) * Buildings.DEMOLISH_REFUND),
        };
    }

    /** Снести строение: возврат части ресурсов, жители остаются бездомными */
    static demolish(building: Building): void {
        const index = Buildings.all.indexOf(building);
        if (index === -1) {
            return;
        }
        const refund = Buildings.getRefund(building.type);
        Gamer.addWood(refund.wood ?? 0);
        Gamer.addFood(refund.food ?? 0);
        Buildings.all.splice(index, 1);
        if (Buildings.selected === building) {
            Buildings.selected = null;
        }
        Buildings.save();
        Buildings.notify();
    }

    /** Строение разрушено (монстром): без возврата ресурсов, жители остаются бездомными */
    static destroy(building: Building): void {
        const index = Buildings.all.indexOf(building);
        if (index === -1) {
            return;
        }
        Buildings.all.splice(index, 1);
        if (Buildings.selected === building) {
            Buildings.selected = null;
        }
        if (Buildings.moving === building) {
            Buildings.moving = null;
        }
        Buildings.save();
        Buildings.notify();
    }

    /** Начать перенос строения на другое место */
    static startMoving(building: Building): void {
        Buildings.startPlacing(building.type);
        Buildings.moving = building;
        building.isMoving = true;
    }

    /**
     * Выстрел с земли из (x1, y1) в (x2, y2) (точки на земле: ноги стрелка и цели) упирается в частокол.
     * Стрелок или цель вплотную у стены — отрезок задевает её основание, значит тоже нельзя.
     */
    static isShotBlocked(x1: number, y1: number, x2: number, y2: number): boolean {
        return Buildings.all.some(b => {
            if (b.isMoving || !Buildings.segmentHitsRect(x1, y1, x2, y2, b.footprint)) {
                return false;
            }
            if (b.type.blocksShots) {
                return true;
            }
            //шипастая баррикада: сквозь неё — только по цели вплотную у кольев
            return !!b.type.shootsAdjacentOnly && Buildings.distanceToRect(x2, y2, b.footprint) > Buildings.ADJACENT_SHOT_DISTANCE;
        });
    }

    /** Цель ближе этого к основанию шипастой баррикады — по ней стреляют сквозь баррикаду (px мира) */
    static readonly ADJACENT_SHOT_DISTANCE: number = Building.CELL_SIZE * 1.5;

    private static distanceToRect(px: number, py: number, r: Rect): number {
        return Math.hypot(Math.max(r.left - px, 0, px - r.right), Math.max(r.top - py, 0, py - r.bottom));
    }

    /** Отрезок пересекает прямоугольник (отсечение Лианга — Барски) */
    private static segmentHitsRect(x1: number, y1: number, x2: number, y2: number, r: Rect): boolean {
        const dx = x2 - x1;
        const dy = y2 - y1;
        let t0 = 0;
        let t1 = 1;
        const clip = (p: number, q: number): boolean => {
            if (p === 0) {
                return q >= 0;
            }
            const t = q / p;
            if (p < 0) {
                if (t > t1) return false;
                if (t > t0) t0 = t;
            }
            else {
                if (t < t0) return false;
                if (t < t1) t1 = t;
            }
            return true;
        };
        return clip(-dx, x1 - r.left) && clip(dx, r.right - x1) && clip(-dy, y1 - r.top) && clip(dy, r.bottom - y1);
    }

    /** Точка непроходима для животных (внутри основания строения) */
    static isPointBlocked(px: number, py: number): boolean {
        return Buildings.all.some(b => !b.isMoving && b.containsPoint(px, py));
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
        return r.obstacleRect;
    }

    /** Тело животного (нижняя половина спрайта) */
    private static getAnimalBody(a: Animal): Rect {
        return { left: a.x + a.width * 0.25, top: a.y + a.height * 0.5, right: a.x + a.width * 0.75, bottom: a.y + a.height };
    }

    /** Площадь нового строения (с полем) не пересекает площади остальных */
    private static canPlace(area: Rect): boolean {
        return !Buildings.all.some(b => b !== Buildings.moving && Buildings.intersects(b.area, area));
    }

    private static getResourcesUnder(footprint: Rect): ResourceMined[] {
        return Resources.allMined.filter(r => Buildings.intersects(Buildings.getResourceBase(r), footprint));
    }

    private static getAnimalsUnder(footprint: Rect): Animal[] {
        return Animals.all.filter(a => Buildings.intersects(Buildings.getAnimalBody(a), footprint));
    }

    /** Обработка мыши в режиме размещения. Возвращает true, если режим активен. */
    static handleMouse(worldX: number, worldY: number, isClick: boolean, isRightClick: boolean): boolean {
        const plant = Planting.placing;
        if (plant) {
            if (isRightClick) {
                Buildings.cancelPlacing();
            }
            else {
                const planted = Planting.handleMouse(worldX, worldY, isClick, Buildings.all.map(b => b.area), Buildings.isSandbox);
                if (planted) {
                    Buildings.onPlaced(planted, Buildings.isSandbox ? null : plant.cost);
                    if (!Buildings.isSandbox && !Gamer.canAfford(plant.cost)) {
                        Buildings.cancelPlacing(); //на следующее растение ресурсов не хватает
                    }
                }
            }
            return true;
        }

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
            const area = Building.getArea(type, col, row);
            const config = BuildingSettings.get(type);
            const moving = Buildings.moving;
            if (moving) {
                // перенос: без оплаты, место под новым основанием расчищается
                if (Buildings.canPlace(area)) {
                    Buildings.clearUnder(footprint);
                    Buildings.clearResourcesOnGround(type, col, row);
                    moving.col = col;
                    moving.row = row;
                    moving.type = type; //частокол могли повернуть (R)
                    Buildings.onPlaced(moving, null);
                    Buildings.save();
                    Buildings.cancelPlacing();
                }
            }
            else if (Buildings.isSandbox) {
                if (Buildings.canPlace(area)) {
                    Buildings.onPlaced(Buildings.addBuilding(type, col, row), null); //режим остаётся включённым — можно ставить подряд
                }
            }
            else if (!Gamer.canAfford(config.cost)) {
                Buildings.cancelPlacing(); //ресурсы закончились
            }
            else if (Buildings.canPlace(area) && Gamer.spend(config.cost)) {
                Buildings.onPlaced(Buildings.addBuilding(type, col, row), config.cost);
                Buildings.save();
                Buildings.cancelPlacing();
            }
        }

        return true;
    }

    /** Призрак размещаемого строения: тип и клетка под курсором (null — не размещаем строение) */
    static get placingGhost(): { type: BuildingType; col: number; row: number } | null {
        const type = Buildings.placing;
        const pointer = Buildings._pointer;
        return type && pointer ? { type, ...Buildings.getCell(type, pointer.x, pointer.y) } : null;
    }

    /** Сетка, подсветка основания и полупрозрачный призрак строения (в координатах мира) */
    static drawPlacement(): void {
        if (Planting.placing) {
            Planting.drawPlacement(Buildings.all.map(b => b.area));
            return;
        }
        const type = Buildings.placing;
        const pointer = Buildings._pointer;
        if (!type || !pointer) {
            return;
        }

        const c = Building.CELL_SIZE;
        const { col, row } = Buildings.getCell(type, pointer.x, pointer.y);
        const footprint = Building.getFootprint(type, col, row);
        const area = Building.getArea(type, col, row);
        const isAllowed = Buildings.canPlace(area);
        const ctx = Draw.ctx;
        Building.drawGround(type, col, row, isAllowed ? 0.75 : 0.45); //поле — под сеткой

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
        Buildings.all.filter(b => b !== Buildings.moving).forEach(b => {
            const f = b.area;
            ctx.fillRect(f.left, f.top, f.right - f.left, f.bottom - f.top);
        });

        // основание нового строения
        ctx.fillStyle = isAllowed ? 'rgba(80, 220, 90, 0.35)' : 'rgba(230, 50, 40, 0.4)';
        ctx.strokeStyle = isAllowed ? 'rgba(120, 255, 130, 0.9)' : 'rgba(255, 80, 70, 0.9)';
        ctx.lineWidth = 2 / Camera.zoom;
        if (type.ground) {
            ctx.strokeRect(area.left, area.top, area.right - area.left, area.bottom - area.top); //граница поля
        }
        ctx.fillRect(footprint.left, footprint.top, footprint.right - footprint.left, footprint.bottom - footprint.top);
        ctx.strokeRect(footprint.left, footprint.top, footprint.right - footprint.left, footprint.bottom - footprint.top);

        // что будет убрано при постройке
        if (isAllowed) {
            ctx.strokeStyle = 'rgba(255, 170, 40, 0.95)';
            ctx.setLineDash([6 / Camera.zoom, 4 / Camera.zoom]);
            [
                ...Buildings.getResourcesUnder(area).map(r => Buildings.getResourceBase(r)),
                ...Buildings.getAnimalsUnder(footprint).map(a => Buildings.getAnimalBody(a)),
            ].forEach(r => ctx.strokeRect(r.left, r.top, r.right - r.left, r.bottom - r.top));
        }
        ctx.restore();

        Building.drawImage(type, col, row, isAllowed ? 0.75 : 0.45);
    }
}

