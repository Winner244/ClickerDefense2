import { ObservableSavedValue } from "../../models/common/ObservableSavedValue";

/** Стоимость в ресурсах */
export interface ResourceCost {
	wood?: number;
	food?: number;
	stone?: number;
}

/** Данные Игрока - единичный статичный класс */
export class Gamer{
	static cursorDamage: number = 1; //урон кликом
	static woodCount = new ObservableSavedValue<number>('gamer_woodCount', 0); //количество собранного дерева
	static foodCount = new ObservableSavedValue<number>('gamer_foodCount', 0); //количество собранной еды
	static stoneCount = new ObservableSavedValue<number>('gamer_stoneCount', 0); //количество добытого камня
	static populationCount = new ObservableSavedValue<number>('gamer_populationCount', 0); //население (количество жителей)

	static readonly VILLAGER_FOOD_COST: number = 5; //сколько еды (мяса) стоит появление одного жителя

    static wooodClicksRequired: number = 1; //количество кликов по дереву для получения древесины
    static stoneClicksRequired: number = 2; //количество кликов по камню для получения куска камня
    static fruiteClicksRequired: number = 1; //количество кликов по фруктовому дереву для получения еды

	/** Ресурсы и население не меняются (песочница: ничего не сохраняем) */
	static isFrozen: boolean = false;

	static init(): void{
		Gamer.cursorDamage = 1;
	}

	private static apply(resource: 'wood' | 'food' | 'stone', amount: number): void{
		const safeAmount = Math.max(0, Math.floor(amount));
		if(!safeAmount || Gamer.isFrozen){
			return;
		}

		switch(resource){
			case 'wood':
				Gamer.woodCount.value = Gamer.woodCount.value + safeAmount;
				return;
			case 'food':
				Gamer.foodCount.value = Gamer.foodCount.value + safeAmount;
				return;
			case 'stone':
				Gamer.stoneCount.value = (Gamer.stoneCount.value ?? 0) + safeAmount;
				return;
		}
	}

	/** Хватает ли ресурсов на стоимость */
	static canAfford(cost: ResourceCost): boolean{
		return (cost.wood ?? 0) <= Gamer.woodCount.value
			&& (cost.food ?? 0) <= Gamer.foodCount.value
			&& (cost.stone ?? 0) <= Gamer.stoneCount.value;
	}

	/** Списать стоимость. false — если ресурсов не хватает (ничего не списывается) */
	static spend(cost: ResourceCost): boolean{
		if(!Gamer.canAfford(cost)){
			return false;
		}
		if(cost.wood){
			Gamer.woodCount.value = Gamer.woodCount.value - cost.wood;
		}
		if(cost.food){
			Gamer.foodCount.value = Gamer.foodCount.value - cost.food;
		}
		if(cost.stone){
			Gamer.stoneCount.value = Gamer.stoneCount.value - cost.stone;
		}
		return true;
	}

	static addPopulation(amount: number): void{
		if(amount && !Gamer.isFrozen){
			Gamer.populationCount.value = Math.max(0, Gamer.populationCount.value + amount);
		}
	}

    static addWood(amount: number): void{
		Gamer.apply('wood', amount);
    }

	static addFood(amount: number): void{
		Gamer.apply('food', amount);
	}

	static addStone(amount: number): void{
		Gamer.apply('stone', amount);
	}
}