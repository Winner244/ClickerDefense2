import { Villager, SavedVillager, VillagerOrder, VillagerCorpse } from './Villager';
import { Arrows } from './Arrows';
import { Heroes } from './heroes/Heroes';

import { Buildings } from '../buildings/Buildings';
import { Building } from '../buildings/Building';
import { BuildingSettings } from '../buildings/BuildingSettings';
import { Cursor } from '../gamer/Cursor';
import { Animals } from '../animals/Animals';
import { Wolf, PetOrder } from '../animals/Wolf';
import { Gamer } from '../gamer/Gamer';
import { Resources } from '../resources/Resources';
import { ResourceCollected } from '../resources/collected/ResourceCollected';
import { Tree } from '../resources/mined/Tree';
import { Rock } from '../resources/mined/Rock';
import { FruitTree } from '../resources/mined/FruitTree';
import { Bush } from '../resources/mined/Bush';
import { ObservableSavedValue } from '../../models/common/ObservableSavedValue';
import { Mouse } from '../gamer/Mouse';
import { Camera } from '../gameSystems/Camera';
import { Draw } from '../gameSystems/Draw';
import { TabSync } from '../gameSystems/TabSync';

type SavedRespawn = { homeCol: number; homeRow: number; ms: number };

type ScreenPoint = { x: number; y: number };

/** Состояние перед последним приказом (для отмены) */
type OrderSnapshot = {
    /** Время ещё не шло: можно вернуть всё как было (поля жителей и зверей, лежащие ресурсы) */
    isFresh: boolean;
    objects: { target: object; props: Record<string, unknown> }[];
    collected: ResourceCollected[];
    /** Прежние задания получивших приказ — если время уже шло, возвращаем только их */
    villagerOrders: { villager: Villager; order: VillagerOrder; isDropChecked: boolean }[];
    petOrders: { pet: Wolf; order: PetOrder }[];
    selected: Villager[];
    selectedPets: Wolf[];
};

/** Жители (юниты игрока): появление у строений, выделение (кликом или рамкой) и приказы мышью - единичный статичный класс */
export class Units {
    static villagers: Villager[] = [];
    /** Тела погибших жителей: доигрывают падение и лежат, потом исчезают (не сохраняются) */
    static corpses: VillagerCorpse[] = [];
    /** Выделенные жители */
    static selected: Villager[] = [];
    /** Выделенные домашние волки (слушаются приказов «идти» и «атаковать») */
    static selectedPets: Wolf[] = [];

    /** Начало рамки выделения (px canvas) — ЛКМ зажата на пустом месте */
    private static boxStart: ScreenPoint | null = null;
    /** Рамка растянута дальше порога — при отпускании выделяем, а не отдаём приказ */
    private static isBoxDragging: boolean = false;
    /** Шаг между жителями, идущими группой в одну точку */
    private static readonly GROUP_SPACING: number = 75;

    private static readonly _listeners: Set<() => void> = new Set();

    /** Подписка на смену выделенного жителя (для React) */
    static subscribe(listener: () => void): () => void {
        Units._listeners.add(listener);
        return () => Units._listeners.delete(listener);
    }

    private static notify(): void {
        Units._listeners.forEach(l => l());
    }

    private static _lastOrder: OrderSnapshot | null = null; //отменить можно только один, последний приказ

    /** Есть ли приказ, который можно отменить */
    static get canUndoOrder(): boolean {
        return Units._lastOrder !== null;
    }

    /** Копия значения: массивы и простые объекты (задания) копируются вглубь, экземпляры классов — по ссылке */
    private static copyValue(value: unknown, depth: number): unknown {
        if (depth <= 0 || !value || typeof value !== 'object') {
            return value;
        }
        if (Array.isArray(value)) {
            return value.map(v => Units.copyValue(v, depth - 1));
        }
        if (Object.getPrototypeOf(value) !== Object.prototype) {
            return value;
        }
        const copy: Record<string, unknown> = {};
        Object.keys(value as object).forEach(key => copy[key] = Units.copyValue((value as Record<string, unknown>)[key], depth - 1));
        return copy;
    }

    private static copyProps(obj: object): Record<string, unknown> {
        const props: Record<string, unknown> = {};
        Object.keys(obj).forEach(key => props[key] = Units.copyValue((obj as Record<string, unknown>)[key], 4));
        return props;
    }

    /** Запомнить состояние перед приказом выделенным */
    private static recordOrder(): void {
        Units.selected.forEach(v => v.lastDroppedLoad = null);
        Units._lastOrder = {
            isFresh: true,
            objects: [...Units.villagers, ...Animals.all].map(target => ({ target, props: Units.copyProps(target) })),
            collected: [...Resources.allCollected],
            villagerOrders: Units.selected.map(villager => ({ villager, order: villager.getOrder(), isDropChecked: false })),
            petOrders: Units.selectedPets.map(pet => ({ pet, order: pet.getPetOrder() })),
            selected: [...Units.selected],
            selectedPets: [...Units.selectedPets],
        };
        Units.notify();
    }

    /** Запомнить ношу, брошенную жителями из-за приказа (приказ уже выполнен в этом кадре) */
    private static checkOrderDrops(order: OrderSnapshot): void {
        order.villagerOrders.forEach(o => {
            if (!o.isDropChecked) {
                o.isDropChecked = true;
                o.order.droppedLoad = o.villager.lastDroppedLoad;
            }
        });
    }

    /** Время пошло: вернуть всё как было уже нельзя, только прежние задания */
    private static ageOrder(drawsDiffMs: number): void {
        const order = Units._lastOrder;
        if (!order) {
            return;
        }
        Units.checkOrderDrops(order);
        if (drawsDiffMs > 0 && order.isFresh) {
            order.isFresh = false;
            order.objects = [];
            order.collected = [];
        }
    }

    /**
     * Отменить последний приказ: получившие его возвращаются к прежним заданиям, выделение — как было до приказа.
     * Время после приказа не шло — всё возвращается как было; шло — жители остаются на месте и продолжают прежнее дело.
     */
    static undoOrder(): boolean {
        const order = Units._lastOrder;
        if (!order) {
            return false;
        }
        Units._lastOrder = null;
        Units.checkOrderDrops(order);
        if (order.isFresh) {
            order.objects.forEach(o => Object.assign(o.target, o.props));
            Resources.allCollected = order.collected; //брошенная при приказе ноша снова в руках
        }
        else {
            order.villagerOrders.filter(o => !o.villager.isDead).forEach(o => o.villager.restoreOrder(o.order));
            order.petOrders.filter(o => Units.isPetAlive(o.pet)).forEach(o => o.pet.restorePetOrder(o.order));
        }
        Units.selectMany(order.selected.filter(v => !v.isDead), order.selectedPets.filter(p => Units.isPetAlive(p)));
        return true;
    }

    static readonly RESPAWN_MS: number = 60000; //через сколько строение даёт нового жителя взамен погибшего (по одному)
    private static respawnMs: { [homeId: string]: number } = {}; //таймеры восстановления жителей по строениям
    private static readonly _savedRespawn = new ObservableSavedValue<SavedRespawn[]>('villagers_respawn', []);

    private static readonly SAVE_INTERVAL_MS: number = 1000; //как часто сохраняем жителей
    private static readonly _saved = new ObservableSavedValue<SavedVillager[]>('villagers', []);
    private static saveMs: number = 0;
    private static isLoaded: boolean = false; //сохраняем только после загрузки, чтобы не затереть сохранение

    static init(): void {
        Units.villagers = [];
        Units.corpses = [];
        Units.selected = [];
        Units.selectedPets = [];
        Units.boxStart = null;
        Units.isBoxDragging = false;
        Units._lastOrder = null;
        Units.notify();
        Units.respawnMs = {};
        Units.saveMs = 0;
        Units.isLoaded = false;
        Villager.init();
        Arrows.init();
        Heroes.init();
        window.removeEventListener('beforeunload', Units.save);
        window.addEventListener('beforeunload', Units.save);
    }

    /** Больше не писать жителей в сохранение (редактор карты: жители в нём — устаревшая копия), до следующего loadSaved */
    static stopSaving(): void {
        Units.isLoaded = false;
        Heroes.stopSaving();
    }

    /** Восстановить жителей (после загрузки карты и строений): место, здоровье, груз и текущее дело */
    static loadSaved(): void {
        Units.villagers = [];
        Units.corpses = [];
        (Units._saved.value ?? []).forEach(item => {
            if (!Number.isFinite(item.footX) || !Number.isFinite(item.footY)) {
                return;
            }
            // жилище не найдено или уже заполнено — житель остаётся бездомным
            let home = Buildings.all.find(b => b.col === item.homeCol && b.row === item.homeRow) ?? null;
            if (home && Units.villagers.filter(v => v.homeId === home!.id).length >= (BuildingSettings.get(home.type).gives.population ?? 0)) {
                home = null;
            }
            const villager = new Villager(home?.id ?? null, item.footX, item.footY);
            try {
                villager.applySaved(item);
            }
            catch (error) {
                console.error('Units.loadSaved error', error);
            }
            Units.villagers.push(villager);
        });
        Units.respawnMs = {};
        (Units._savedRespawn.value ?? []).forEach(item => {
            const home = Buildings.all.find(b => b.col === item.homeCol && b.row === item.homeRow);
            if (home && Number.isFinite(item.ms)) {
                Units.respawnMs[home.id] = Math.min(Math.max(0, item.ms), Units.RESPAWN_MS);
            }
        });
        Units.isLoaded = true;
        Heroes.loadSaved(); //герой — после жителей (он тоже в списке жителей)
    }

    static save(): void {
        if (!Units.isLoaded || !TabSync.isActive) { //спящая вкладка не затирает сохранение активной
            return;
        }
        const saved: SavedVillager[] = [];
        Heroes.save();
        Units.villagers.forEach(v => {
            if (!v.isDead && v.isWorker) { //герой сохраняется отдельно
                saved.push(v.toSaved(Buildings.all.find(b => b.id === v.homeId) ?? null));
            }
        });
        Units._saved.value = saved;

        const respawn: SavedRespawn[] = [];
        Object.keys(Units.respawnMs).forEach(id => {
            const home = Buildings.all.find(b => b.id === id);
            if (home) {
                respawn.push({ homeCol: home.col, homeRow: home.row, ms: Units.respawnMs[id] });
            }
        });
        Units._savedRespawn.value = respawn;
    }

    /** Место появления жителя перед строением */
    private static spawnPoint(building: Building, index: number): { x: number; y: number } {
        const f = building.footprint;
        return { x: (f.left + f.right) / 2 + 130 + index * 70, y: f.bottom + 20 };
    }

    /**
     * Количество жителей у каждого строения = сколько жителей оно даёт.
     * Жители снесённого строения остаются бездомными; строение с нехваткой жителей сначала заселяет бездомных.
     * Новое строение заселяется сразу; погибших строение восполняет по одному раз в RESPAWN_MS.
     */
    private static sync(): void {
        const alive = new Set<string>(Buildings.all.map(b => b.id));
        Units.villagers.filter(v => v.homeId !== null && !alive.has(v.homeId)).forEach(v => v.homeId = null);

        Buildings.all.forEach(b => {
            const need = BuildingSettings.get(b.type).gives.population ?? 0;
            let own = Units.villagers.filter(v => v.homeId === b.id);
            if (own.length < need) {
                const f = b.footprint;
                const cx = (f.left + f.right) / 2;
                Units.villagers
                    .filter(v => v.homeId === null && !v.isDead && v.isWorker)
                    .sort((a, c) => Math.hypot(a.footX - cx, a.footY - f.bottom) - Math.hypot(c.footX - cx, c.footY - f.bottom))
                    .slice(0, need - own.length)
                    .forEach(v => v.homeId = b.id);
                own = Units.villagers.filter(v => v.homeId === b.id);
            }
            if (b.id in Units.respawnMs) {
                if (own.length >= need) {
                    delete Units.respawnMs[b.id]; //население восстановлено
                }
                else if (Units.respawnMs[b.id] <= 0) {
                    if (!Gamer.isFrozen && !Gamer.spend({ food: Gamer.VILLAGER_FOOD_COST })) {
                        return; //мяса нет — жителя не будет, ждём, пока оно появится
                    }
                    const p = Units.spawnPoint(b, own.length);
                    Units.villagers.push(new Villager(b.id, p.x, p.y));
                    if (own.length + 1 < need) {
                        Units.respawnMs[b.id] = Units.RESPAWN_MS; //следующий — ещё через минуту
                    }
                    else {
                        delete Units.respawnMs[b.id];
                    }
                }
                return;
            }
            for (let i = own.length; i < need; i++) {
                const p = Units.spawnPoint(b, i);
                Units.villagers.push(new Villager(b.id, p.x, p.y));
            }
            own.slice(need).forEach(v => v.homeId = null); //лишние жители становятся бездомными
        });
        Object.keys(Units.respawnMs).filter(id => !alive.has(id)).forEach(id => delete Units.respawnMs[id]);
    }

    private static remove(villager: Villager): void {
        villager.stop();
        Units.villagers = Units.villagers.filter(v => v !== villager);
        if (Units.selected.includes(villager)) {
            villager.isSelected = false;
            Units.selected = Units.selected.filter(v => v !== villager);
            Units.notify();
        }
    }

    static logic(drawsDiffMs: number): void {
        Units.ageOrder(drawsDiffMs);
        Object.keys(Units.respawnMs).forEach(id => {
            Units.respawnMs[id] -= drawsDiffMs;
        });
        Units.villagers.filter(v => v.isDead).forEach(v => {
            if (Heroes.isHero(v)) {
                Heroes.onHeroDied(v); //на месте гибели героя — статуя, тела нет
                Units.remove(v);
                return;
            }
            if (v.homeId !== null && !(v.homeId in Units.respawnMs)) {
                Units.respawnMs[v.homeId] = Units.RESPAWN_MS; //уже идущий таймер не сбрасываем
            }
            Units.corpses.push(v.makeCorpse());
            Units.remove(v);
        });
        Units.corpses.forEach(c => c.logic(drawsDiffMs));
        Units.corpses = Units.corpses.filter(c => !c.isDone);
        Units.sync();
        const population = Units.villagers.filter(v => v.isWorker).length;
        if (!Gamer.isFrozen && Gamer.populationCount.value !== population) {
            Gamer.populationCount.value = population; //население = живые жители, включая бездомных (герой не считается)
        }
        Villager.crowd = Units.villagers;
        Units.villagers.forEach(v => v.logic(drawsDiffMs));
        Arrows.logic(drawsDiffMs);
        Heroes.logic(drawsDiffMs);
        if (Units.selectedPets.some(p => !Units.isPetAlive(p))) {
            Units.selectMany(Units.selected, Units.selectedPets.filter(p => Units.isPetAlive(p)));
        }

        Units.saveMs += drawsDiffMs;
        if (Units.saveMs >= Units.SAVE_INTERVAL_MS) {
            Units.saveMs = 0;
            Units.save();
        }
    }

    /** Клавиши управления выделенными (пока что-то выделено, камеру ими не двигаем) */
    static readonly CONTROL_KEYS: Set<string> = new Set(['w', 'a', 's', 'd']);
    private static readonly NO_KEYS: Set<string> = new Set();
    /** Домашние волки, которых сейчас ведут с клавиатуры */
    private static keyDrivenPets: Wolf[] = [];

    /** До Camera.update: при выделении WASD управляют юнитами, а не камерой */
    static updateCameraKeys(): void {
        Camera.ignoredKeys = Units.hasSelection ? Units.CONTROL_KEYS : Units.NO_KEYS;
    }

    /**
     * Управление выделенными жителями и домашними волками клавишами WASD (Shift — бегом),
     * камера держит их в центре. Вызывать после Units.logic.
     */
    static keyControl(drawsDiffMs: number, isEnabled: boolean): void {
        const isKey = (k: string) => isEnabled && Camera.isKeyDown(k);
        const dx = (isKey('d') ? 1 : 0) - (isKey('a') ? 1 : 0);
        const dy = (isKey('s') ? 1 : 0) - (isKey('w') ? 1 : 0);
        const isRun = isKey('Shift');
        const villagers = Units.selected.filter(v => !v.isDead);
        const pets = (dx || dy) ? Units.selectedPets.filter(p => Units.isPetAlive(p)) : [];
        // отпустили клавиши или сняли выделение — волк остаётся там, куда его привели
        Units.keyDrivenPets.filter(p => !pets.includes(p)).forEach(p => {
            p.setManual(false);
            if (Units.isPetAlive(p)) {
                p.commandWalk(p.centerX, p.centerY + p.height * 0.35);
            }
        });
        Units.keyDrivenPets = pets;
        if (!dx && !dy) {
            return;
        }
        villagers.forEach(v => v.manualMove(dx, dy, drawsDiffMs, isRun, true));
        pets.forEach(p => {
            p.setManual(true);
            p.manual!.keyDX = dx;
            p.manual!.keyDY = dy;
            p.manual!.isRun = isRun;
        });
        const points = [
            ...villagers.map(v => ({ x: v.x + v.width / 2, y: v.y + v.height / 2 })),
            ...pets.map(p => ({ x: p.centerX, y: p.centerY })),
        ];
        if (points.length) {
            Camera.followPoint(
                points.reduce((s, p) => s + p.x, 0) / points.length,
                points.reduce((s, p) => s + p.y, 0) / points.length,
                drawsDiffMs);
        }
    }

    static getAt(worldX: number, worldY: number): Villager | null {
        const hits = Units.villagers.filter(v => v.containsPoint(worldX, worldY));
        hits.sort((a, b) => b.footY - a.footY);
        return hits[0] ?? null;
    }

    static get hasSelection(): boolean {
        return Units.selected.length > 0 || Units.selectedPets.length > 0;
    }

    private static isPetAlive(p: Wolf): boolean {
        return p.isTamed && !p.isDowned && !p.isRemoved;
    }

    /** Домашний волк под курсором */
    static getPetAt(worldX: number, worldY: number): Wolf | null {
        const animal = Animals.getAt(worldX, worldY);
        return animal instanceof Wolf && Units.isPetAlive(animal) ? animal : null;
    }

    /** Живые жители без дела, которые сейчас не выделены */
    static getIdleUnselected(): Villager[] {
        return Units.villagers.filter(v => !v.isDead && v.isIdle && !v.isSelected && v.isWorker);
    }

    /** Выделить одного жителя (null — снять выделение) */
    static select(villager: Villager | null): void {
        Units.selectMany(villager ? [villager] : []);
    }

    static selectMany(villagers: Villager[], pets: Wolf[] = []): void {
        Units.selected.forEach(v => v.isSelected = false);
        Units.selectedPets.forEach(p => p.isSelected = false);
        Units.selected = [...villagers];
        Units.selectedPets = [...pets];
        Units.selected.forEach(v => v.isSelected = true);
        Units.selectedPets.forEach(p => p.isSelected = true);
        Units.notify();
    }

    /** Начать рамку выделения с текущей позиции мыши (нажата Ctrl+ЛКМ) */
    static startBox(): void {
        Units.boxStart = { x: Mouse.canvasX, y: Mouse.canvasY };
        Units.isBoxDragging = false;
    }

    private static getBoxRect(): { left: number; top: number; right: number; bottom: number } | null {
        if (!Units.boxStart || !Units.isBoxDragging) {
            return null;
        }
        const x = Mouse.canvasX;
        const y = Mouse.canvasY;
        return {
            left: Math.min(Units.boxStart.x, x),
            top: Math.min(Units.boxStart.y, y),
            right: Math.max(Units.boxStart.x, x),
            bottom: Math.max(Units.boxStart.y, y),
        };
    }

    /**
     * Рамка выделения: пока Ctrl+ЛКМ зажата — растягиваем, при отпускании выделяем жителей в рамке;
     * если мышь почти не двигалась — это был Ctrl-клик: снимаем выделение.
     * true — мышь обработана.
     */
    static handleBox(): boolean {
        const start = Units.boxStart;
        if (!start) {
            return false;
        }
        if (!Units.isBoxDragging
            && Math.hypot(Mouse.canvasX - start.x, Mouse.canvasY - start.y) >= Mouse.DRAG_THRESHOLD) {
            Units.isBoxDragging = true;
        }
        Cursor.setCursor(Cursor.default);
        if (Mouse.isLeftDown) {
            return true;
        }

        const rect = Units.getBoxRect();
        Units.boxStart = null;
        Units.isBoxDragging = false;
        if (rect) {
            const z = Camera.zoom;
            // существо попадает, если рамка задевает его по вертикали от головы до ног
            const isInRect = (footX: number, footY: number, topY: number) => {
                const sx = (footX - Camera.x) * z;
                return sx >= rect.left && sx <= rect.right && (footY - Camera.y) * z >= rect.top && (topY - Camera.y) * z <= rect.bottom;
            };
            Units.selectMany(
                Units.villagers.filter(v => !v.isDead && isInRect(v.footX, v.footY, v.y)),
                Animals.all.filter((a): a is Wolf => a instanceof Wolf && Units.isPetAlive(a) && isInRect(a.footX, a.footY, a.y)),
            );
        }
        else {
            Units.select(null);
        }
        return true;
    }

    /** Группа идёт в точку: жители встают рядом друг с другом, а не в одну точку */
    private static commandWalkGroup(worldX: number, worldY: number): void {
        const list: (Villager | Wolf)[] = [...Units.selected, ...Units.selectedPets];
        const cols = Math.ceil(Math.sqrt(list.length));
        list.forEach((v, i) => {
            const col = i % cols - (cols - 1) / 2;
            const row = Math.floor(i / cols);
            v.commandWalk(worldX + col * Units.GROUP_SPACING, worldY + row * Units.GROUP_SPACING * 0.6);
        });
    }

    /** Путь и кругляш точки приказа у выделенных жителей (в мире, под объектами) */
    /** Тела погибших жителей — на земле, под живыми */
    static drawCorpses(): void {
        Units.corpses.forEach(c => c.draw());
    }

    static drawOrdersGround(timeMs: number): void {
        Units.selected.forEach(v => v.drawWalkGround(timeMs));
        Units.selectedPets.forEach(p => p.drawWalkGround(timeMs));
    }

    /** Стрелки над точками приказа у выделенных жителей (в мире, поверх объектов) */
    static drawOrdersArrows(timeMs: number): void {
        Units.selected.forEach(v => v.drawWalkArrow(timeMs));
        Units.selectedPets.forEach(p => p.drawWalkArrow(timeMs));
    }

    /** Рамка выделения поверх карты (в координатах экрана) */
    static drawBox(): void {
        const rect = Units.getBoxRect();
        if (!rect) {
            return;
        }
        const ctx = Draw.ctx;
        ctx.save();
        ctx.fillStyle = 'rgba(255, 230, 140, 0.12)';
        ctx.strokeStyle = 'rgba(255, 230, 140, 0.9)';
        ctx.lineWidth = 1;
        ctx.fillRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top);
        ctx.strokeRect(rect.left + 0.5, rect.top + 0.5, rect.right - rect.left, rect.bottom - rect.top);
        ctx.restore();
    }

    /**
     * Мышь: клик по жителю выделяет его; у выделенных жителей клик — приказ
     * (дерево — рубить, плоды/ягоды — собирать, животное — охотиться, земля — идти).
     * true — мышь обработана.
     */
    static handleMouse(worldX: number, worldY: number, isClick: boolean): boolean {
        const hovered = Units.getAt(worldX, worldY);
        if (hovered && Units.selectedPets.length && !Units.selected.length) {
            // выделены только волки + клик по жителю — охранять его и следовать за ним
            Cursor.setCustomCursor(Cursor.shield);
            if (isClick) {
                Units.recordOrder();
                Units.selectedPets.forEach(p => p.commandGuard(hovered));
                Units.select(null); //задание выдано — выделение снимаем
            }
            return true;
        }
        if (hovered) {
            Cursor.setPointer();
            if (isClick) {
                const isOnlyThis = Units.selected.length === 1 && Units.selected[0] === hovered && Units.selectedPets.length === 0;
                Units.select(isOnlyThis ? null : hovered);
            }
            return true;
        }
        const hoveredPet = Units.getPetAt(worldX, worldY);
        if (hoveredPet) {
            Cursor.setPointer();
            if (isClick) {
                const isOnlyThis = Units.selectedPets.length === 1 && Units.selectedPets[0] === hoveredPet && Units.selected.length === 0;
                Units.selectMany([], isOnlyThis ? [] : [hoveredPet]);
            }
            return true;
        }

        const selected = Units.selected;
        const pets = Units.selectedPets;
        if (selected.length === 0 && pets.length === 0) {
            return false;
        }

        // ресурс на земле (бревно, брошенная ноша): выделенный житель идёт, подбирает и несёт в шалаш
        const collected = Resources.getCollectedAt(worldX, worldY);
        if (collected) {
            if (!selected.length || !Villager.canPickup(collected)) {
                return false; //волки или неподбираемый ресурс — игрок забирает кликом сам
            }
            Cursor.setCustomCursor(Cursor.hand);
            if (isClick) {
                Units.recordOrder();
                selected.forEach(v => v.commandPickup(collected));
                Units.select(null);
            }
            return true;
        }

        const animal = Animals.getAt(worldX, worldY);
        // житель с мясом в руках + дикий волк — кормить (приручение), а не охотиться
        const feeders = selected.filter(v => v.isCarryingMeat);
        if (animal instanceof Wolf && animal.canBeFed && feeders.length) {
            Cursor.setCustomCursor(Cursor.meat);
            if (isClick) {
                Units.recordOrder();
                feeders.forEach(v => v.commandFeed(animal));
                Units.select(null);
            }
            return true;
        }
        if (animal && !(animal.isTamed && !animal.isDowned)) {
            const canShoot = selected.some(v => v.canShoot); //только бойцы ближнего боя (герои) — меч, а не лук
            Cursor.setCustomCursor(animal.isDowned ? Cursor.meat : (canShoot && !animal.isNocturnal ? Cursor.bow : Cursor.sword)); //на ночного монстра — меч
            if (isClick) {
                if (Cursor.customCursor === Cursor.bow) {
                    Arrows.playShotSound(worldX, worldY); //клик игрока луком-курсором — звук сразу, жители выстрелят сами
                }
                Units.recordOrder();
                selected.forEach(v => v.orderHunt(animal));
                pets.forEach(p => p.commandAttack(animal));
                if (!(animal.isNocturnal && !animal.isDowned)) {
                    Units.select(null); //задание выдано — выделение снимаем (на монстра — оставляем, чтобы переводить отряд с цели на цель)
                }
            }
            return true;
        }
        if (selected.length === 0) {
            // только волки: деревья и кусты им ни к чему — просто идут в точку
            if (Buildings.getBuildingAt(worldX, worldY)) {
                return false;
            }
            Cursor.setCursor(Cursor.default);
            if (isClick) {
                Units.recordOrder();
                Units.commandWalkGroup(worldX, worldY);
            }
            return true;
        }

        // житель с ношей + клик по строению — отнести ношу туда (окно строения не открываем)
        const building = Buildings.getBuildingAt(worldX, worldY);
        const carriers = selected.filter(v => v.isCarrying);
        // смотровая вышка — первый выделенный житель поднимается и стоит на ней днём и ночью
        if (building && building.type.watchtower && !building.isMoving && !(Buildings.isRepairTime && Buildings.needsRepair(building))) {
            Cursor.setCustomCursor(Cursor.tower);
            if (isClick) {
                Units.recordOrder();
                const free = selected.filter(v => !v.isCarrying);
                (free[0] ?? selected[0]).commandTower(building);
                Units.select(null);
            }
            return true;
        }

        if (building && carriers.length) {
            Cursor.setCustomCursor(Cursor.hand);
            if (isClick) {
                Units.recordOrder();
                carriers.forEach(v => v.commandDeliver(building));
                Units.select(null);
            }
            return true;
        }

        // повреждённое строение после ночи — чинить именно его
        if (building && Buildings.isRepairTime && Buildings.needsRepair(building)) {
            Cursor.setCustomCursor(Cursor.hammer);
            if (isClick) {
                Units.recordOrder();
                selected.forEach(v => v.commandRepair(building));
                Units.select(null);
            }
            return true;
        }

        const resource = Resources.getMinedAt(worldX, worldY);
        if (resource instanceof FruitTree && resource.isFruitPoint(worldX - resource.x, worldY - resource.y)) {
            Cursor.setCustomCursor(Cursor.hand);
            if (isClick) {
                Units.recordOrder();
                selected.forEach(v => v.commandGather(resource));
                Units.select(null);
            }
            return true;
        }
        if (resource instanceof Tree || resource instanceof Rock) {
            Cursor.setCustomCursor(resource instanceof Rock ? Rock.cursorPickaxe : Tree.cursorAxe);
            if (isClick) {
                Units.recordOrder();
                selected.forEach(v => v.commandChop(resource));
                Units.select(null);
            }
            return true;
        }
        if (resource instanceof Bush && resource.isBerry) {
            Cursor.setCustomCursor(Cursor.hand);
            if (isClick) {
                Units.recordOrder();
                selected.forEach(v => v.commandGather(resource));
                Units.select(null);
            }
            return true;
        }

        // строения открывают своё окно как обычно
        if (Buildings.getBuildingAt(worldX, worldY)) {
            return false;
        }

        Cursor.setCursor(Cursor.default);
        if (isClick) {
            Units.recordOrder();
            Units.commandWalkGroup(worldX, worldY);
        }
        return true;
    }
}
