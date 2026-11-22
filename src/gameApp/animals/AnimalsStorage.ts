import { Animal } from './Animal';
import { Animals } from './Animals';
import { Deer } from './Deer';
import { Hare } from './Hare';
import { SmokeSpider } from './SmokeSpider';
import { Wolf, SavedPetOrder } from './Wolf';
import { ObservableSavedValue } from '../../models/common/ObservableSavedValue';
import { ObjectScale } from '../../models/objects/ObjectScale';
import { TabSync } from '../gameSystems/TabSync';
import { DayNight } from '../gameSystems/DayNight';
import { AnimalsNight } from './AnimalsNight';

type SavedAnimalType = 'deer' | 'hare' | 'wolf' | 'smokespider';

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
    carcassMs?: number; //сколько туша уже пролежала без дела
    respawnQueued?: boolean; //туша, для которой таймер респавна уже идёт
    tameProgress?: number; //волк: сколько раз накормлен мясом
    isTamed?: boolean; //волк: домашний
    pet?: SavedPetOrder; //домашний волк: приказ (стоять в точке / охранять жителя)
    nightHidden?: boolean; //спрятался на ночь
    nightSpawn?: boolean; //дымный паук, пришедший ночью: утром погибнет, не возрождается
}

/** Погибший зверь, ждущий появления заново в своей точке */
interface PendingRespawn {
    type: SavedAnimalType;
    spawnX: number;
    spawnY: number;
    radius: number;
    scale: number;
    at: number; //когда появится (Date.now(), мс) — по реальному времени: идёт и при свёрнутой вкладке, паузе, закрытой игре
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
    private static readonly _savedPets = new ObservableSavedValue<SavedAnimal[]>('animals_pets', []); //домашние волки, пережившие сброс зверей (карту сохранили в редакторе)
    private static saveMs: number = 0;
    private static isLoaded: boolean = false; //сохраняем только после загрузки в игре (редактор карты не пишет)
    private static respawns: PendingRespawn[] = [];
    private static roster: Omit<PendingRespawn, 'at'>[] = []; //все звери с карты (их точки появления) — для проверки пропавших

    static init(): void {
        AnimalsStorage.saveMs = 0;
        AnimalsStorage.isLoaded = false;
        AnimalsStorage.respawns = [];
        AnimalsStorage.roster = [];
        Animals.onKilled = AnimalsStorage.queueRespawn;
        window.removeEventListener('beforeunload', AnimalsStorage.save);
        window.addEventListener('beforeunload', AnimalsStorage.save);
    }

    /** Сбросить сохранение (карта изменена в редакторе — звери снова берутся с неё). Домашние волки остаются */
    static reset(): void {
        const pets = (AnimalsStorage._saved.value ?? []).filter(a => a && a.type === 'wolf' && a.isTamed && !a.isDowned);
        if (pets.length) {
            AnimalsStorage._savedPets.value = [...(AnimalsStorage._savedPets.value ?? []), ...pets];
        }
        AnimalsStorage.isLoaded = false;
        AnimalsStorage.respawns = [];
        AnimalsStorage.roster = [];
        AnimalsStorage._saved.value = null;
        AnimalsStorage._savedRespawn.value = [];
    }

    /** Заменить зверей с карты сохранёнными (если сохранение есть) и начать сохранять */
    static loadSaved(): void {
        const saved = AnimalsStorage._saved.value;
        AnimalsStorage.respawns = [];
        AnimalsStorage.roster = Animals.all.map(a => AnimalsStorage.toRespawn(a, 0)).filter((r): r is PendingRespawn => r !== null)
            .map(({ at, ...r }) => r); //сейчас на карте звери из редактора — это и есть полный состав
        if (Array.isArray(saved)) {
            Animals.all.forEach(a => {
                a.isRemoved = true;
                a.destroy();
            });
            Animals.all = [];
            saved.forEach(item => {
                try {
                    const animal = AnimalsStorage.spawn(item);
                    if (animal && item.nightHidden && DayNight.isNight) {
                        AnimalsNight.addHidden(animal); //ещё ночь — остаётся спрятанным
                    }
                    else if (animal) {
                        Animals.add(animal);
                    }
                }
                catch (error) {
                    console.error('AnimalsStorage.loadSaved error', error);
                }
            });
            AnimalsStorage.respawns = (AnimalsStorage._savedRespawn.value ?? [])
                .map(r => (r && !Number.isFinite(r.at) && Number.isFinite((r as any).ms) ? { ...r, at: Date.now() + (r as any).ms } : r)) //старый формат: мс до появления
                .filter(r => r && [r.spawnX, r.spawnY, r.at].every(Number.isFinite))
                .map(({ ms, ...r }: PendingRespawn & { ms?: number }) => ({ ...r, at: Math.min(r.at, Date.now() + AnimalsStorage.RESPAWN_MS) }));
        }
        else {
            AnimalsStorage.restorePets(); //звери взяты с карты — возвращаем к ним домашних волков (ключ чистится при первой записи)
        }
        AnimalsStorage.isLoaded = true;
        AnimalsStorage.queueMissing();
    }

    private static restorePets(): void {
        (AnimalsStorage._savedPets.value ?? []).forEach(item => {
            try {
                const animal = AnimalsStorage.spawn(item);
                if (animal) {
                    Animals.add(animal);
                }
            }
            catch (error) {
                console.error('AnimalsStorage.restorePets error', error);
            }
        });
    }

    /** Зверь с карты пропал (нет ни живого, ни туши, ни таймера) — ставим таймер респавна */
    private static queueMissing(): void {
        const used = new Set<Animal>();
        const usedRespawns = new Set<PendingRespawn>();
        AnimalsStorage.roster.forEach(r => {
            const same = (t: SavedAnimalType, x: number, y: number) => t === r.type && Math.abs(x - r.spawnX) <= 1 && Math.abs(y - r.spawnY) <= 1;
            const animal = [...Animals.all, ...AnimalsNight.hiddenAnimals].find(a => !used.has(a) && !a.isRespawnQueued && same(AnimalsStorage.typeOf(a) as SavedAnimalType, a.spawnX, a.spawnY));
            if (animal) {
                used.add(animal);
                return;
            }
            const pending = AnimalsStorage.respawns.find(p => !usedRespawns.has(p) && same(p.type, p.spawnX, p.spawnY));
            if (pending) {
                usedRespawns.add(pending);
                return;
            }
            const added: PendingRespawn = { ...r, at: Date.now() + AnimalsStorage.RESPAWN_MS };
            AnimalsStorage.respawns.push(added);
            usedRespawns.add(added);
        });
    }

    private static toRespawn(animal: Animal, at: number): PendingRespawn | null {
        const type = AnimalsStorage.typeOf(animal);
        if (!type || (animal instanceof SmokeSpider && animal.isNightSpawn)) { //ночные пауки не возрождаются — придут следующей ночью
            return null;
        }
        return {
            type,
            spawnX: Math.round(animal.spawnX),
            spawnY: Math.round(animal.spawnY),
            radius: (animal as Hare | Deer | Wolf | SmokeSpider).radius,
            scale: animal.scale,
            at,
        };
    }

    static logic(drawsDiffMs: number): void {
        AnimalsStorage.respawnLogic();

        AnimalsStorage.saveMs += drawsDiffMs;
        if (AnimalsStorage.saveMs >= AnimalsStorage.SAVE_INTERVAL_MS) {
            AnimalsStorage.saveMs = 0;
            AnimalsStorage.queueMissing();
            AnimalsStorage.save();
        }
    }

    static save(): void {
        if (!AnimalsStorage.isLoaded || !TabSync.isActive) { //спящая вкладка не затирает сохранение активной
            return;
        }
        AnimalsStorage._saved.value = AnimalsStorage.serialize();
        if (AnimalsStorage._savedPets.value?.length) {
            AnimalsStorage._savedPets.value = []; //домашние волки теперь в основном сохранении
        }
        AnimalsStorage._savedRespawn.value = AnimalsStorage.respawns.map(r => ({ ...r, at: Math.round(r.at) }));
    }

    /** Состояние всех зверей (включая спрятанных на ночь) — для сохранения игры и песочницы */
    static serialize(): SavedAnimal[] {
        const saved: SavedAnimal[] = [];
        [...Animals.all, ...AnimalsNight.hiddenAnimals].forEach(a => {
            const type = AnimalsStorage.typeOf(a);
            const isNightHidden = AnimalsNight.isHidden(a);
            if (!type || (a.isRemoved && !isNightHidden) || a.isDead) {
                return;
            }
            saved.push({
                type,
                spawnX: Math.round(a.spawnX),
                spawnY: Math.round(a.spawnY),
                x: Math.round(a.x),
                y: Math.round(a.y),
                radius: (a as Hare | Deer | Wolf | SmokeSpider).radius,
                scale: a.scale,
                isLeft: a.isLeft,
                health: Math.round(a.health * 100) / 100,
                isDowned: a.isDowned,
                butcherClicks: a.butcherClicks,
                carcassMs: Math.round(a.carcassMs),
                respawnQueued: a.isRespawnQueued,
                ...(isNightHidden ? { nightHidden: true } : {}),
                ...(a instanceof SmokeSpider && a.isNightSpawn ? { nightSpawn: true } : {}),
                ...(a instanceof Wolf && (a.tameProgress > 0 || a.isTamed) ? { tameProgress: a.tameProgress, isTamed: a.isTamed } : {}),
                ...(a instanceof Wolf ? AnimalsStorage.petOrderOf(a) : {}),
            });
        });
        return saved;
    }

    private static petOrderOf(wolf: Wolf): { pet?: SavedPetOrder } {
        const pet = wolf.toSavedPetOrder();
        return pet ? { pet } : {};
    }

    /** Зверь погиб — через RESPAWN_MS появится такой же в своей точке */
    private static queueRespawn(animal: Animal): void {
        const respawn = AnimalsStorage.toRespawn(animal, Date.now() + AnimalsStorage.RESPAWN_MS);
        if (AnimalsStorage.isLoaded && respawn) {
            AnimalsStorage.respawns.push(respawn);
        }
    }

    private static respawnLogic(): void {
        if (!AnimalsStorage.respawns.length) {
            return;
        }
        const now = Date.now();
        const ready = AnimalsStorage.respawns.filter(r => r.at <= now);
        if (!ready.length) {
            return;
        }
        AnimalsStorage.respawns = AnimalsStorage.respawns.filter(r => r.at > now);
        ready.forEach(r => {
            try {
                const animal = AnimalsStorage.create(r.type, r.spawnX, r.spawnY, r.radius);
                if (animal) {
                    animal.scale = ObjectScale.clamp(Number.isFinite(r.scale) ? r.scale : 1);
                    animal.isLeft = Math.random() < 0.5;
                    if (DayNight.isNight) {
                        AnimalsNight.addHidden(animal); //ночью появится только утром
                    }
                    else {
                        Animals.add(animal);
                    }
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
        if (animal instanceof SmokeSpider) {
            return 'smokespider';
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
            case 'smokespider':
                SmokeSpider.init();
                return new SmokeSpider(spawnX, spawnY, Number.isFinite(radius) ? radius : SmokeSpider.DEFAULT_RADIUS);
            default:
                return null;
        }
    }

    /** Создать зверя из сохранённого состояния (null — данные повреждены) */
    static spawn(item: SavedAnimal): Animal | null {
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
        if (animal instanceof Wolf) {
            animal.restoreTame(Number(item.tameProgress) || 0, !!item.isTamed); //до здоровья: у ручного волка больше максимум хп
        }
        animal.restoreSaved(Number.isFinite(item.health) ? item.health : animal.healthMax, !!item.isDowned, Number(item.butcherClicks) || 0);
        animal.carcassMs = Math.max(0, Number(item.carcassMs) || 0);
        animal.isRespawnQueued = !!item.respawnQueued; //старые сохранения: туша без флага получит таймер при первом же тике
        if (animal instanceof SmokeSpider) {
            animal.isNightSpawn = !!item.nightSpawn;
        }
        if (animal instanceof Wolf) {
            animal.restoreSavedPetOrder(item.pet);
        }
        return animal;
    }
}
