import { Animal } from './Animal';
import { Animals } from './Animals';
import { Deer } from './Deer';
import { Hare } from './Hare';
import { Wolf } from './Wolf';
import { ObservableSavedValue } from '../../models/common/ObservableSavedValue';
import { ObjectScale } from '../../models/objects/ObjectScale';

type SavedAnimalType = 'deer' | 'hare' | 'wolf';

/** Сохранённое состояние животного в игре (не путать с картой редактора) */
export interface SavedAnimal {
    type: SavedAnimalType;
    spawnX: number; //точка появления с карты (дом зайца/оленя)
    spawnY: number;
    x: number; //текущее место
    y: number;
    radius: number;
    scale: number;
    isLeft: boolean;
    health: number;
    isDowned: boolean;
    butcherClicks: number;
}

/** Погибший зверь, ждущий появления заново в своей точке */
interface PendingRespawn {
    type: SavedAnimalType;
    spawnX: number;
    spawnY: number;
    radius: number;
    scale: number;
    ms: number; //сколько мс осталось до появления
}

/**
 * Сохранение зверей во время игры: место и здоровье (и лежащие туши).
 * null в хранилище — сохранения нет, звери берутся с карты.
 * Пустой массив — все звери перебиты, с карты их не возвращаем (вернутся через респавн).
 */
export class AnimalsStorage {
    static readonly RESPAWN_MS: number = 5 * 60 * 1000; //через сколько погибший зверь появляется снова в своей точке
    private static readonly SAVE_INTERVAL_MS: number = 1000;
    private static readonly _saved = new ObservableSavedValue<SavedAnimal[] | null>('animals', null);
    private static readonly _savedRespawn = new ObservableSavedValue<PendingRespawn[]>('animals_respawn', []);
    private static saveMs: number = 0;
    private static isLoaded: boolean = false; //сохраняем только после загрузки в игре (редактор карты не пишет)
    private static respawns: PendingRespawn[] = [];

    static init(): void {
        AnimalsStorage.saveMs = 0;
        AnimalsStorage.isLoaded = false;
        AnimalsStorage.respawns = [];
        Animals.onKilled = AnimalsStorage.queueRespawn;
        window.removeEventListener('beforeunload', AnimalsStorage.save);
        window.addEventListener('beforeunload', AnimalsStorage.save);
    }

    /** Сбросить сохранение (карта изменена в редакторе — звери снова берутся с неё) */
    static reset(): void {
        AnimalsStorage.isLoaded = false;
        AnimalsStorage.respawns = [];
        AnimalsStorage._saved.value = null;
        AnimalsStorage._savedRespawn.value = [];
    }

    /** Заменить зверей с карты сохранёнными (если сохранение есть) и начать сохранять */
    static loadSaved(): void {
        const saved = AnimalsStorage._saved.value;
        AnimalsStorage.respawns = [];
        if (Array.isArray(saved)) {
            Animals.all.forEach(a => {
                a.isRemoved = true;
                a.destroy();
            });
            Animals.all = [];
            saved.forEach(item => {
                try {
                    const animal = AnimalsStorage.spawn(item);
                    if (animal) {
                        Animals.add(animal);
                    }
                }
                catch (error) {
                    console.error('AnimalsStorage.loadSaved error', error);
                }
            });
            AnimalsStorage.respawns = (AnimalsStorage._savedRespawn.value ?? [])
                .filter(r => r && [r.spawnX, r.spawnY, r.ms].every(Number.isFinite))
                .map(r => ({ ...r, ms: Math.min(Math.max(0, r.ms), AnimalsStorage.RESPAWN_MS) }));
        }
        AnimalsStorage.isLoaded = true;
    }

    static logic(drawsDiffMs: number): void {
        AnimalsStorage.respawnLogic(drawsDiffMs);

        AnimalsStorage.saveMs += drawsDiffMs;
        if (AnimalsStorage.saveMs >= AnimalsStorage.SAVE_INTERVAL_MS) {
            AnimalsStorage.saveMs = 0;
            AnimalsStorage.save();
        }
    }

    static save(): void {
        if (!AnimalsStorage.isLoaded) {
            return;
        }
        const saved: SavedAnimal[] = [];
        Animals.all.forEach(a => {
            const type = AnimalsStorage.typeOf(a);
            if (!type || a.isRemoved || a.isDead) {
                return;
            }
            saved.push({
                type,
                spawnX: Math.round(a.spawnX),
                spawnY: Math.round(a.spawnY),
                x: Math.round(a.x),
                y: Math.round(a.y),
                radius: (a as Hare | Deer | Wolf).radius,
                scale: a.scale,
                isLeft: a.isLeft,
                health: Math.round(a.health * 100) / 100,
                isDowned: a.isDowned,
                butcherClicks: a.butcherClicks,
            });
        });
        AnimalsStorage._saved.value = saved;
        AnimalsStorage._savedRespawn.value = AnimalsStorage.respawns.map(r => ({ ...r, ms: Math.round(r.ms) }));
    }

    /** Зверь погиб — через RESPAWN_MS появится такой же в своей точке */
    private static queueRespawn(animal: Animal): void {
        const type = AnimalsStorage.typeOf(animal);
        if (!AnimalsStorage.isLoaded || !type) {
            return;
        }
        AnimalsStorage.respawns.push({
            type,
            spawnX: Math.round(animal.spawnX),
            spawnY: Math.round(animal.spawnY),
            radius: (animal as Hare | Deer | Wolf).radius,
            scale: animal.scale,
            ms: AnimalsStorage.RESPAWN_MS,
        });
    }

    private static respawnLogic(drawsDiffMs: number): void {
        if (!AnimalsStorage.respawns.length) {
            return;
        }
        AnimalsStorage.respawns.forEach(r => r.ms -= drawsDiffMs);
        const ready = AnimalsStorage.respawns.filter(r => r.ms <= 0);
        if (!ready.length) {
            return;
        }
        AnimalsStorage.respawns = AnimalsStorage.respawns.filter(r => r.ms > 0);
        ready.forEach(r => {
            try {
                const animal = AnimalsStorage.create(r.type, r.spawnX, r.spawnY, r.radius);
                if (animal) {
                    animal.scale = ObjectScale.clamp(Number.isFinite(r.scale) ? r.scale : 1);
                    animal.isLeft = Math.random() < 0.5;
                    Animals.add(animal);
                }
            }
            catch (error) {
                console.error('AnimalsStorage.respawn error', error);
            }
        });
    }

    private static typeOf(animal: Animal): SavedAnimalType | null {
        if (animal instanceof Wolf) {
            return 'wolf';
        }
        if (animal instanceof Hare) {
            return 'hare';
        }
        if (animal instanceof Deer) {
            return 'deer';
        }
        return null;
    }

    private static create(type: SavedAnimalType, spawnX: number, spawnY: number, radius: number): Animal | null {
        switch (type) {
            case 'wolf':
                Wolf.init();
                return new Wolf(spawnX, spawnY, Number.isFinite(radius) ? radius : Wolf.DEFAULT_RADIUS);
            case 'hare':
                Hare.init();
                return new Hare(spawnX, spawnY, Number.isFinite(radius) ? radius : Hare.DEFAULT_RADIUS);
            case 'deer':
                Deer.init();
                return new Deer(spawnX, spawnY, Number.isFinite(radius) ? radius : Deer.DEFAULT_RADIUS);
            default:
                return null;
        }
    }

    private static spawn(item: SavedAnimal): Animal | null {
        if (!item || ![item.spawnX, item.spawnY, item.x, item.y].every(Number.isFinite)) {
            return null;
        }
        const animal = AnimalsStorage.create(item.type, item.spawnX, item.spawnY, item.radius);
        if (!animal) {
            return null;
        }
        animal.scale = ObjectScale.clamp(Number.isFinite(item.scale) ? item.scale : 1);
        animal.x = item.x;
        animal.y = item.y;
        animal.isLeft = !!item.isLeft;
        animal.restoreSaved(Number.isFinite(item.health) ? item.health : animal.healthMax, !!item.isDowned, Number(item.butcherClicks) || 0);
        return animal;
    }
}
