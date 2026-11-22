import { Animals } from '../animals/Animals';
import { AnimalsNight } from '../animals/AnimalsNight';
import { AnimalsStorage, SavedAnimal } from '../animals/AnimalsStorage';
import { Buildings, SavedBuilding } from '../buildings/Buildings';
import { BuildingSettings } from '../buildings/BuildingSettings';
import { Units } from '../units/Units';
import { Villager, SavedVillager } from '../units/Villager';
import { ObservableSavedValue } from '../../models/common/ObservableSavedValue';
import { DayNight } from './DayNight';
import { Lighting } from './Lighting';
import { TabSync } from './TabSync';

/** Сохранённое состояние песочницы: всё, что в ней поставлено, и время суток */
type SandboxState = {
    animals: SavedAnimal[];
    villagers: SavedVillager[];
    buildings: SavedBuilding[];
    time: { ms: number; isRunning: boolean; speed: number };
};

/**
 * Отдельное сохранение песочницы (/sandbox): свой ключ в localStorage, игровые сохранения
 * ('animals', 'villagers', 'buildings' и т.д.) песочница не читает и не пишет.
 * Единичный статичный класс.
 */
export class SandboxStorage {
    private static readonly SAVE_INTERVAL_MS: number = 1000;
    private static readonly _saved = new ObservableSavedValue<SandboxState | null>('sandbox_state', null);
    private static _isLoaded: boolean = false; //пишем только после загрузки, чтобы не затереть сохранение
    private static _lastSaveAt: number = 0;

    /** Есть ли сохранённое состояние песочницы */
    static get hasSaved(): boolean {
        return !!SandboxStorage._saved.value;
    }

    /**
     * Восстановить состояние (после загрузки карты). Сохранения нет — остаётся мир с карты.
     * С этого момента состояние песочницы сохраняется.
     */
    static load(): void {
        const state = SandboxStorage._saved.value;
        if (state && Array.isArray(state.animals) && Array.isArray(state.villagers) && Array.isArray(state.buildings)) {
            try {
                SandboxStorage.apply(state);
            }
            catch (error) {
                console.error('SandboxStorage.load error', error);
            }
        }
        SandboxStorage._isLoaded = true;
        SandboxStorage._lastSaveAt = Date.now();
    }

    private static apply(state: SandboxState): void {
        const time = state.time;
        if (time && Number.isFinite(time.ms)) {
            Lighting.setSandboxMs(time.ms);
            Lighting.isSandboxTimeRunning = false; //при входе в песочницу время всегда стоит
            Lighting.sandboxSpeed = Math.max(1, Math.min(Lighting.SANDBOX_MAX_SPEED, Number(time.speed) || 1));
        }

        Buildings.restore(state.buildings);

        Animals.all.forEach(a => {
            a.isRemoved = true;
            a.destroy();
        });
        Animals.all = [];
        state.animals.forEach(item => {
            const animal = AnimalsStorage.spawn(item);
            if (!animal) {
                return;
            }
            if (item.nightHidden && DayNight.isNight) {
                AnimalsNight.addHidden(animal);
            }
            else {
                Animals.add(animal);
            }
        });

        // жители — после зверей: задание охоты ссылается на зверя по индексу в Animals.all
        Units.villagers = [];
        Units.corpses = [];
        state.villagers.forEach(item => {
            if (!item || !Number.isFinite(item.footX) || !Number.isFinite(item.footY)) {
                return;
            }
            let home = Buildings.all.find(b => b.col === item.homeCol && b.row === item.homeRow) ?? null;
            if (home && Units.villagers.filter(v => v.homeId === home!.id).length >= (BuildingSettings.get(home.type).gives.population ?? 0)) {
                home = null;
            }
            const villager = new Villager(home?.id ?? null, item.footX, item.footY);
            try {
                villager.applySaved(item);
            }
            catch (error) {
                console.error('SandboxStorage villager error', error);
            }
            Units.villagers.push(villager);
        });
    }

    /** Записать состояние песочницы (по таймеру, при выходе и закрытии вкладки) */
    static save = (): void => {
        if (!SandboxStorage._isLoaded || !TabSync.isActive) { //спящая вкладка не затирает сохранение активной
            return;
        }
        SandboxStorage._lastSaveAt = Date.now();
        SandboxStorage._saved.value = {
            animals: AnimalsStorage.serialize(),
            villagers: Units.villagers
                .filter(v => !v.isDead)
                .map(v => v.toSaved(Buildings.all.find(b => b.id === v.homeId) ?? null)),
            buildings: Buildings.serialize(),
            time: { ms: Lighting.currentMs, isRunning: Lighting.isSandboxTimeRunning, speed: Lighting.sandboxSpeed },
        };
    };

    /** Периодическое сохранение: вызывать каждый кадр (по реальному времени, не зависит от скорости песочницы) */
    static tick(): void {
        if (Date.now() - SandboxStorage._lastSaveAt >= SandboxStorage.SAVE_INTERVAL_MS) {
            SandboxStorage.save();
        }
    }

    /** Песочница закрывается: после этого ничего не пишем, пока не вызван load */
    static close(): void {
        SandboxStorage.save();
        SandboxStorage._isLoaded = false;
    }

    /** Стереть сохранение песочницы (игровые не трогаем) */
    static clear(): void {
        SandboxStorage._saved.value = null;
    }
}
