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

/**
 * Сохранение зверей во время игры: место и здоровье (и лежащие туши).
 * null в хранилище — сохранения нет, звери берутся с карты.
 * Пустой массив — все звери перебиты, с карты их не возвращаем.
 */
export class AnimalsStorage {
    private static readonly SAVE_INTERVAL_MS: number = 1000;
    private static readonly _saved = new ObservableSavedValue<SavedAnimal[] | null>('animals', null);
    private static saveMs: number = 0;
    private static isLoaded: boolean = false; //сохраняем только после загрузки в игре (редактор карты не пишет)

    static init(): void {
        AnimalsStorage.saveMs = 0;
        AnimalsStorage.isLoaded = false;
        window.removeEventListener('beforeunload', AnimalsStorage.save);
        window.addEventListener('beforeunload', AnimalsStorage.save);
    }

    /** Сбросить сохранение (карта изменена в редакторе — звери снова берутся с неё) */
    static reset(): void {
        AnimalsStorage.isLoaded = false;
        AnimalsStorage._saved.value = null;
    }

    /** Заменить зверей с карты сохранёнными (если сохранение есть) и начать сохранять */
    static loadSaved(): void {
        const saved = AnimalsStorage._saved.value;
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
        }
        AnimalsStorage.isLoaded = true;
    }

    static logic(drawsDiffMs: number): void {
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

    private static spawn(item: SavedAnimal): Animal | null {
        if (!item || ![item.spawnX, item.spawnY, item.x, item.y].every(Number.isFinite)) {
            return null;
        }
        let animal: Animal;
        switch (item.type) {
            case 'wolf':
                Wolf.init();
                animal = new Wolf(item.spawnX, item.spawnY, Number.isFinite(item.radius) ? item.radius : Wolf.DEFAULT_RADIUS);
                break;
            case 'hare':
                Hare.init();
                animal = new Hare(item.spawnX, item.spawnY, Number.isFinite(item.radius) ? item.radius : Hare.DEFAULT_RADIUS);
                break;
            case 'deer':
                Deer.init();
                animal = new Deer(item.spawnX, item.spawnY, Number.isFinite(item.radius) ? item.radius : Deer.DEFAULT_RADIUS);
                break;
            default:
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
