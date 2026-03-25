import {Animal} from './Animal';

import {Gamer} from '../gamer/Gamer';
import {Cursor} from '../gamer/Cursor';

import {AudioSystem} from '../gameSystems/AudioSystem';

import {ResourceCollected} from '../resources/collected/ResourceCollected';
import { ResourceMined } from '../resources/mined/ResourceMined';



/** Система управления всеми животными - единичный статичный класс */
export class Animals{
	static all: Animal[] = []; //все животные

	static init(){
		Animals.all = [];
        //AudioSystem.load(BowAttackSound); TODO
	}

	static mouseLogic(mouseX: number, mouseY: number, isClick: boolean, isHoverFound: boolean): boolean{
		if(!isHoverFound){
			return false; 
		}

		for(let i = Animals.all.length - 1; i >= 0; i--){ //в обратном порядке, что бы кликался сперва тот - который виден первым 
			let animal = Animals.all[i];
			if(mouseX > animal.x && 
				mouseX < animal.x + animal.width &&
				mouseY > animal.y && 
				mouseY < animal.y + animal.height)
			{
				if (animal.containsPoint(mouseX - animal.x, mouseY - animal.y)) 
				{
					//Cursor.setCursor(Cursor.bow); //TODO

					//игрок наносит урон по животному
					if(isClick){
						animal.onClicked(Gamer.cursorDamage, mouseX, mouseY - 10);
						//Cursor.setCursor(Cursor.bowRed); TODO
						//AudioSystem.play(mouseX, BowAttackSound, -2, 1, true); TODO
					}

					return true;
				}
			}
		}

		return false;
	}

	static logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void{
		if(Animals.all.length){
			for(let i = 0; i < Animals.all.length; i++){
				let animal = Animals.all[i];
				if (animal.isDead){
					animal.destroy();
					Animals.all.splice(i, 1);
					i--;
				}
			}

            //логика передвижения
			Animals.all.forEach(animal => animal.logic(drawsDiffMs, resourcesCollected, resourcesMined));
		}
	}

	static draw(drawsDiffMs: number): void{
		Animals.all.forEach(animal => animal.draw(drawsDiffMs));
	}

	static add(animal: Animal): void{
		Animals.all.push(animal);
	}

	static removeById(id: string): boolean {
		const index = Animals.all.findIndex(a => a.id === id);
		if (index === -1) {
			return false;
		}
		Animals.all[index].destroy();
		Animals.all.splice(index, 1);
		return true;
	}
}