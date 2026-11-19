import { Animal } from '../animals/Animal';
import { Villager } from '../units/Villager';

export type CreatureInfoTarget = Animal | Villager;

/** Окно информации о существе (ПКМ по животному или жителю) - единичный статичный класс */
export class CreatureInfo {
    static target: CreatureInfoTarget | null = null;

    private static readonly _listeners: Set<() => void> = new Set();

    /** Подписка на открытие/закрытие окна (для React) */
    static subscribe(listener: () => void): () => void {
        CreatureInfo._listeners.add(listener);
        return () => CreatureInfo._listeners.delete(listener);
    }

    static open(target: CreatureInfoTarget | null): void {
        if (CreatureInfo.target === target) {
            return;
        }
        CreatureInfo.target = target;
        CreatureInfo._listeners.forEach(l => l());
    }

    static close(): void {
        CreatureInfo.open(null);
    }

    /** Существо пропало с карты (погиб житель, убрана туша) — закрываем окно */
    static logic(): void {
        const t = CreatureInfo.target;
        if (!t) {
            return;
        }
        if (t instanceof Villager ? t.isDead : t.isRemoved) {
            CreatureInfo.close();
        }
    }
}
