import { ResourceCost } from '../gamer/Gamer';
import { BuildingType } from './Building';
import { ObservableSavedValue } from '../../models/common/ObservableSavedValue';

/** Что даёт строение после постройки */
export interface BuildingGives {
    population?: number;
}

/** Настраиваемые параметры строения */
export interface BuildingConfig {
    cost: ResourceCost;
    gives: BuildingGives;
}

/**
 * Настройки строений (стоимость и бонусы).
 * Значения по умолчанию берутся из описания типа, правки со страницы /buildings хранятся в localStorage.
 */
export class BuildingSettings {
    private static readonly _overrides = new ObservableSavedValue<{ [key: string]: BuildingConfig }>('buildingSettings', {});

    static getDefault(type: BuildingType): BuildingConfig {
        return { cost: { ...type.cost }, gives: { population: type.population } };
    }

    static get(type: BuildingType): BuildingConfig {
        if (type.baseType) {
            return BuildingSettings.get(type.baseType); //повёрнутый вариант стоит столько же
        }
        const def = BuildingSettings.getDefault(type);
        const o = (BuildingSettings._overrides.value ?? {})[type.key];
        if (!o) {
            return def;
        }
        return { cost: { ...def.cost, ...o.cost }, gives: { ...def.gives, ...o.gives } };
    }

    static set(type: BuildingType, config: BuildingConfig): void {
        BuildingSettings._overrides.value = { ...(BuildingSettings._overrides.value ?? {}), [type.key]: config };
    }

    static reset(type: BuildingType): void {
        const all = { ...(BuildingSettings._overrides.value ?? {}) };
        delete all[type.key];
        BuildingSettings._overrides.value = all;
    }

    static isOverridden(type: BuildingType): boolean {
        return !!(BuildingSettings._overrides.value ?? {})[type.key];
    }

    static subscribe(listener: () => void): () => void {
        return BuildingSettings._overrides.subscribe(() => listener(), false);
    }
}
