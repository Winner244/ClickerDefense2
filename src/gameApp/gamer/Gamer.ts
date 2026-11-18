import { ObservableSavedValue } from "../../models/common/ObservableSavedValue";

/** Данные Игрока - единичный статичный класс */
export class Gamer{
	static cursorDamage: number = 1; //урон кликом
	static woodCount = new ObservableSavedValue<number>('gamer_woodCount', 0); //количество собранного дерева
	static foodCount = new ObservableSavedValue<number>('gamer_foodCount', 0); //количество собранной еды
	static populationCount = new ObservableSavedValue<number>('gamer_populationCount', 0); //население (количество жителей)

    static wooodClicksRequired: number = 5; //количество кликов по дереву для получения древесины
    static fruiteClicksRequired: number = 5; //количество кликов по фруктовому дереву для получения еды

	static init(): void{
		Gamer.cursorDamage = 1;
	}

	private static apply(resource: 'wood' | 'food', amount: number): void{
		const safeAmount = Math.max(0, Math.floor(amount));
		if(!safeAmount){
			return;
		}

		switch(resource){
			case 'wood':
				Gamer.woodCount.value = Gamer.woodCount.value + safeAmount;
				return;
			case 'food':
				Gamer.foodCount.value = Gamer.foodCount.value + safeAmount;
				return;
		}
	}

    static addWood(amount: number): void{
		Gamer.apply('wood', amount);
    }

	static addFood(amount: number): void{
		Gamer.apply('food', amount);
	}
}