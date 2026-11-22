import { PlantType } from '../resources/Planting';

/** Окно информации о дереве/кусте (ПКМ по растению на карте) - единичный статичный класс */
export class PlantInfo {
    static target: PlantType | null = null;

    private static readonly _listeners: Set<() => void> = new Set();

    /** Подписка на открытие/закрытие окна (для React) */
    static subscribe(listener: () => void): () => void {
        PlantInfo._listeners.add(listener);
        return () => PlantInfo._listeners.delete(listener);
    }

    static open(target: PlantType | null): void {
        if (PlantInfo.target === target) {
            return;
        }
        PlantInfo.target = target;
        PlantInfo._listeners.forEach(l => l());
    }

    static close(): void {
        PlantInfo.open(null);
    }
}
