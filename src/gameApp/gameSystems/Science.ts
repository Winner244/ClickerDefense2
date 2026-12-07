import { Gamer, ResourceCost } from '../gamer/Gamer';
import { ObservableSavedValue } from '../../models/common/ObservableSavedValue';

/** Ключ технологии (название и описание — в локали ActionsPanel.Science.<key>) */
export type TechKey = 'herbalism' | 'farming';

export type Tech = { key: TechKey; cost: ResourceCost };

/** Наука: изученные технологии - единичный статичный класс */
export class Science {
    /** Все технологии в порядке показа */
    static readonly techs: Tech[] = [
        { key: 'herbalism', cost: { food: 100 } }, //Травоведчество: посадка деревьев и кустов
        { key: 'farming', cost: { food: 200, wood: 100, stone: 20 } }, //Земледелие: строения класса земледелия (поле)
    ];

    private static readonly _researched = new ObservableSavedValue<TechKey[]>('science_researched', []);

    static has(key: TechKey): boolean {
        return (Science._researched.value ?? []).includes(key);
    }

    /** Изучить технологию за ресурсы. false — уже изучена или не хватает ресурсов */
    static research(key: TechKey): boolean {
        const tech = Science.techs.find(t => t.key === key);
        if (!tech || Science.has(key) || !Gamer.spend(tech.cost)) {
            return false;
        }
        Science._researched.value = [...(Science._researched.value ?? []), key];
        return true;
    }

    /** Подписка на изучение (в том числе в другой вкладке) */
    static subscribe(listener: () => void): () => void {
        return Science._researched.subscribe(() => listener(), false);
    }
}
