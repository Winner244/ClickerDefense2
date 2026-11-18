import {Animal} from './Animal';

import {Gamer} from '../gamer/Gamer';
import {Cursor} from '../gamer/Cursor';

import {AudioSystem} from '../gameSystems/AudioSystem';

import {ResourceCollected} from '../resources/collected/ResourceCollected';
import { ResourceMined } from '../resources/mined/ResourceMined';
import { Labels } from '../labels/Labels';
import { Arrows } from '../units/Arrows';

import takeSound from '../../assets/sounds/take.mp3';



/** Система управления всеми животными - единичный статичный класс */
export class Animals{
	static all: Animal[] = []; //все животные
	static onKilled: ((animal: Animal) => void) | null = null; //зверь погиб (убит/съеден/разделан) — для респавна; редактор и стройка не считаются

	static init(){
		Animals.all = [];
		AudioSystem.load(takeSound);
	}

	/** Животное под курсором (по непрозрачным пикселям), ближнее к камере — первым */
	static getAt(mouseX: number, mouseY: number): Animal | null {
		const sorted = [...Animals.all].sort((a, b) => (b.y + b.height) - (a.y + a.height));
		for (const animal of sorted) {
			if (animal.isRemoved) {
				continue;
			}
			if (mouseX > animal.x && mouseX < animal.x + animal.width && mouseY > animal.y && mouseY < animal.y + animal.height
				&& animal.containsPoint(mouseX - animal.x, mouseY - animal.y)) {
				return animal;
			}
		}
		return null;
	}

	/** Охота игроком: клик выпускает стрелу; по упавшему животному — разделка (5 кликов) */
	static mouseLogic(mouseX: number, mouseY: number, isClick: boolean, isHoverFound: boolean): boolean{
		if(!isHoverFound){
			return false;
		}

		const animal = Animals.getAt(mouseX, mouseY);
		if(!animal){
			return false;
		}

		if(animal.isDowned){
			Cursor.setCustomCursor(Cursor.meat);
			if(isClick){
				if(animal.butcherClick()){
					Animals.harvest(animal, mouseX, mouseY);
					return true;
				}
			}
			if(animal.butcherClicks > 0){
				Cursor.setCursorProgress(animal.butcherClicks, Animal.BUTCHER_CLICKS);
			}
			return true;
		}

		// хищника игрок рубит мечом
		if(animal.isPredator){
			Cursor.setCustomCursor(Cursor.sword);
			if(isClick){
				Cursor.rotateCustomCursor(Cursor.sword, -40, 260);
				animal.onMeleeHit(1, mouseX, mouseY, null);
			}
			return true;
		}

		Cursor.setCustomCursor(Cursor.bow);
		if(isClick){
			Cursor.rotateCustomCursor(Cursor.bow, -25, 150);
			const fromX = mouseX - 140;
			const fromY = mouseY + 170;
			Arrows.shoot(fromX, fromY, animal, hit => animal.onArrowHit(hit.x, hit.y, hit.angle, fromX, fromY));
		}
		return true;
	}

	/** Туша разделана: мясо в ресурсы, надпись "+N", животное убирается */
	static harvest(animal: Animal, labelX: number, labelY: number): void{
		Gamer.addFood(animal.meatAmount);
		AudioSystem.play(labelX, takeSound, 100, 1, true);
		Labels.createResourceLabel(labelX, labelY, 200, 50, 0, 50, 0, 0, `+ ${animal.meatAmount}`, Cursor.meat);
		Animals.kill(animal);
	}

	/** Зверь погиб и убирается с карты (в отличие от removeById — потом появится снова) */
	static kill(animal: Animal): void{
		if(Animals.removeById(animal.id)){
			Animals.onKilled?.(animal);
		}
	}

	static logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void{
		if(Animals.all.length){
			for(let i = 0; i < Animals.all.length; i++){
				let animal = Animals.all[i];
				if (animal.isDead){
					animal.isRemoved = true;
					animal.destroy();
					Animals.all.splice(i, 1);
					i--;
					Animals.onKilled?.(animal);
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
		Animals.all[index].isRemoved = true;
		Animals.all[index].destroy();
		Animals.all.splice(index, 1);
		return true;
	}
}