import { Villager, SavedVillager } from './Villager';
import { Arrows } from './Arrows';

import { Buildings } from '../buildings/Buildings';
import { Building } from '../buildings/Building';
import { BuildingSettings } from '../buildings/BuildingSettings';
import { Cursor } from '../gamer/Cursor';
import { Animals } from '../animals/Animals';
import { Resources } from '../resources/Resources';
import { Tree } from '../resources/mined/Tree';
import { FruitTree } from '../resources/mined/FruitTree';
import { Bush } from '../resources/mined/Bush';
import { ObservableSavedValue } from '../../models/common/ObservableSavedValue';

/** Жители (юниты игрока): появление у строений, выделение и приказы мышью - единичный статичный класс */
export class Units {
    static villagers: Villager[] = [];
    static selected: Villager | null = null;

    private static readonly _listeners: Set<() => void> = new Set();

    /** Подписка на смену выделенного жителя (для React) */
    static subscribe(listener: () => void): () => void {
        Units._listeners.add(listener);
        return () => Units._listeners.delete(listener);
    }

    private static notify(): void {
        Units._listeners.forEach(l => l());
    }

    static readonly RESPAWN_MS: number = 30000; //через сколько строение даёт нового жителя взамен погибшего
    private static respawnMs: { [homeId: string]: number } = {};

    private static readonly SAVE_INTERVAL_MS: number = 1000; //как часто сохраняем жителей
    private static readonly _saved = new ObservableSavedValue<SavedVillager[]>('villagers', []);
    private static saveMs: number = 0;
    private static isLoaded: boolean = false; //сохраняем только после загрузки, чтобы не затереть сохранение

    static init(): void {
        Units.villagers = [];
        Units.selected = null;
        Units.notify();
        Units.respawnMs = {};
        Units.saveMs = 0;
        Units.isLoaded = false;
        Villager.init();
        Arrows.init();
        window.removeEventListener('beforeunload', Units.save);
        window.addEventListener('beforeunload', Units.save);
    }

    /** Восстановить жителей (после загрузки карты и строений): место, здоровье, груз и текущее дело */
    static loadSaved(): void {
        Units.villagers = [];
        (Units._saved.value ?? []).forEach(item => {
            const home = Buildings.all.find(b => b.col === item.homeCol && b.row === item.homeRow);
            if (!home || !Number.isFinite(item.footX) || !Number.isFinite(item.footY)) {
                return;
            }
            const need = BuildingSettings.get(home.type).gives.population ?? 0;
            if (Units.villagers.filter(v => v.homeId === home.id).length >= need) {
                return;
            }
            const villager = new Villager(home.id, item.footX, item.footY);
            try {
                villager.applySaved(item);
            }
            catch (error) {
                console.error('Units.loadSaved error', error);
            }
            Units.villagers.push(villager);
        });
        Units.isLoaded = true;
    }

    static save(): void {
        if (!Units.isLoaded) {
            return;
        }
        const saved: SavedVillager[] = [];
        Units.villagers.forEach(v => {
            const home = Buildings.all.find(b => b.id === v.homeId);
            if (home && !v.isDead) {
                saved.push(v.toSaved(home));
            }
        });
        Units._saved.value = saved;
    }

    /** Место появления жителя перед строением */
    private static spawnPoint(building: Building, index: number): { x: number; y: number } {
        const f = building.footprint;
        return { x: (f.left + f.right) / 2 + 130 + index * 70, y: f.bottom + 20 };
    }

    /** Количество жителей у каждого строения = сколько жителей оно даёт */
    private static sync(): void {
        const alive = new Set<string>();
        Buildings.all.forEach(b => {
            alive.add(b.id);
            const need = BuildingSettings.get(b.type).gives.population ?? 0;
            const own = Units.villagers.filter(v => v.homeId === b.id);
            if ((Units.respawnMs[b.id] ?? 0) > 0 && own.length < need) {
                return; //погибшего жителя заменит позже
            }
            for (let i = own.length; i < need; i++) {
                const p = Units.spawnPoint(b, i);
                Units.villagers.push(new Villager(b.id, p.x, p.y));
            }
            own.slice(need).forEach(v => Units.remove(v));
        });
        Units.villagers.filter(v => !alive.has(v.homeId)).forEach(v => Units.remove(v));
    }

    private static remove(villager: Villager): void {
        villager.stop();
        Units.villagers = Units.villagers.filter(v => v !== villager);
        if (Units.selected === villager) {
            Units.selected = null;
            Units.notify();
        }
    }

    static logic(drawsDiffMs: number): void {
        Object.keys(Units.respawnMs).forEach(id => {
            Units.respawnMs[id] -= drawsDiffMs;
            if (Units.respawnMs[id] <= 0) {
                delete Units.respawnMs[id];
            }
        });
        Units.villagers.filter(v => v.isDead).forEach(v => {
            Units.respawnMs[v.homeId] = Units.RESPAWN_MS;
            Units.remove(v);
        });
        Units.sync();
        Units.villagers.forEach(v => v.logic(drawsDiffMs));
        Arrows.logic(drawsDiffMs);

        Units.saveMs += drawsDiffMs;
        if (Units.saveMs >= Units.SAVE_INTERVAL_MS) {
            Units.saveMs = 0;
            Units.save();
        }
    }

    static getAt(worldX: number, worldY: number): Villager | null {
        const hits = Units.villagers.filter(v => v.containsPoint(worldX, worldY));
        hits.sort((a, b) => b.footY - a.footY);
        return hits[0] ?? null;
    }

    static select(villager: Villager | null): void {
        if (Units.selected) {
            Units.selected.isSelected = false;
        }
        Units.selected = villager;
        if (villager) {
            villager.isSelected = true;
        }
        Units.notify();
    }

    /**
     * Мышь: клик по жителю выделяет его; у выделенного жителя клик — приказ
     * (дерево — рубить, плоды/ягоды — собирать, животное — охотиться, земля — идти), ПКМ — снять выделение.
     * true — мышь обработана.
     */
    static handleMouse(worldX: number, worldY: number, isClick: boolean, isRightClick: boolean): boolean {
        const hovered = Units.getAt(worldX, worldY);
        if (hovered) {
            Cursor.setPointer();
            if (isClick) {
                Units.select(hovered === Units.selected ? null : hovered);
            }
            return true;
        }

        const selected = Units.selected;
        if (!selected) {
            return false;
        }

        if (isRightClick) {
            Units.select(null);
            return true;
        }

        const animal = Animals.getAt(worldX, worldY);
        if (animal) {
            Cursor.setCustomCursor(animal.isDowned ? Cursor.meat : Cursor.bow);
            if (isClick) {
                selected.commandHunt(animal);
            }
            return true;
        }

        const resource = Resources.getMinedAt(worldX, worldY);
        if (resource instanceof FruitTree && resource.isFruitPoint(worldX - resource.x, worldY - resource.y)) {
            Cursor.setCustomCursor(Cursor.hand);
            if (isClick) {
                selected.commandGather(resource);
            }
            return true;
        }
        if (resource instanceof Tree) {
            Cursor.setCustomCursor(Tree.cursorAxe);
            if (isClick) {
                selected.commandChop(resource);
            }
            return true;
        }
        if (resource instanceof Bush && resource.isBerry) {
            Cursor.setCustomCursor(Cursor.hand);
            if (isClick) {
                selected.commandGather(resource);
            }
            return true;
        }

        // строения открывают своё окно как обычно
        if (Buildings.getBuildingAt(worldX, worldY)) {
            return false;
        }

        Cursor.setCursor(Cursor.default);
        if (isClick) {
            selected.commandWalk(worldX, worldY);
        }
        return true;
    }
}
