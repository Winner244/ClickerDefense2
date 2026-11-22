import {Animal} from './Animal';

import {Gamer} from '../gamer/Gamer';
import {Cursor} from '../gamer/Cursor';

import {AudioSystem} from '../gameSystems/AudioSystem';

import {ResourceCollected} from '../resources/collected/ResourceCollected';
import { ResourceMined } from '../resources/mined/ResourceMined';
import { Labels } from '../labels/Labels';
import { Arrows } from '../units/Arrows';
import { Villager } from '../units/Villager';
import { Wolf } from './Wolf';
import { AnimalsNight } from './AnimalsNight';

import takeSound from '../../assets/sounds/take.mp3';
import swordAttackSound from '../../assets/sounds/sword_attack.mp3';



/** Система управления всеми животными - единичный статичный класс */
export class Animals{
	static all: Animal[] = []; //все животные
	static readonly CARCASS_LIFE_MS: number = 60 * 1000; //через сколько исчезает туша, которую никто не разделывает
	static onKilled: ((animal: Animal) => void) | null = null; //зверь погиб (убит/съеден/разделан) — для респавна; редактор и стройка не считаются

	static init(){
		Animals.all = [];
		AnimalsNight.reset();
		AudioSystem.load(takeSound);
		AudioSystem.load(swordAttackSound);
		Arrows.findAnimalAt = (x, y) => Animals.getAt(x, y, true); //стрелы попадают в животных по непрозрачным пикселям
	}

	/**
	 * Животное под курсором, ближнее к камере — первым.
	 * По умолчанию — по рамке кадра без пустых краёв (наведение/клик), isPixel — по непрозрачным пикселям (попадание стрелы)
	 */
	static getAt(mouseX: number, mouseY: number, isPixel: boolean = false): Animal | null {
		const sorted = [...Animals.all].sort((a, b) => (b.y + b.height) - (a.y + a.height));
		for (const animal of sorted) {
			if (animal.isRemoved) {
				continue;
			}
			if (mouseX > animal.x && mouseX < animal.x + animal.width && mouseY > animal.y && mouseY < animal.y + animal.height
				&& (isPixel
					? animal.containsPoint(mouseX - animal.x, mouseY - animal.y)
					: animal.containsPointBounds(mouseX - animal.x, mouseY - animal.y))) {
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
				animal.carcassMs = 0; //игрок разделывает — туша не исчезает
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

		// домашнего волка не трогаем (выделяется в Units)
		if(animal.isTamed){
			Cursor.setPointer();
			return true;
		}

		// хищника игрок рубит мечом
		if(animal.isPredator){
			Cursor.setCustomCursor(Cursor.sword);
			if(isClick){
				Cursor.rotateCustomCursor(Cursor.sword, -40, 260);
				AudioSystem.playAt(mouseX, mouseY, swordAttackSound, 100, 1, true);
				animal.onMeleeHit(1, mouseX, mouseY, null);
			}
			return true;
		}

		Cursor.setCustomCursor(Cursor.bow);
		if(isClick){
			Cursor.rotateCustomCursor(Cursor.bow, -25, 150);
			// стрела летит по линии от центра экрана к курсору — туда же, куда нацелен лук-курсор
			const aim = Cursor.getAimAngle();
			const fromX = mouseX - Math.cos(aim) * 220;
			const fromY = mouseY - Math.sin(aim) * 220;
			Arrows.shoot(fromX, fromY, animal);
		}
		return true;
	}

	/** Туша разделана: мясо в ресурсы, надпись "+N", животное убирается */
	static harvest(animal: Animal, labelX: number, labelY: number): void{
		Gamer.addFood(animal.meatAmount);
		AudioSystem.playAt(labelX, labelY, takeSound, 100, 1, true);
		Labels.createResourceLabel(labelX, labelY, 200, 50, 0, 50, 0, 0, `+ ${animal.meatAmount}`, Cursor.meat);
		Animals.kill(animal);
	}

	/** Зверь погиб и убирается с карты (в отличие от removeById — потом появится снова) */
	static kill(animal: Animal): void{
		if(Animals.removeById(animal.id)){
			Animals.notifyKilled(animal);
		}
	}

	/** Гибель учитывается один раз — в момент падения, а не когда тушу уберут (туша может лежать сколько угодно) */
	private static notifyKilled(animal: Animal): void{
		if(animal.isRespawnQueued){
			return;
		}
		animal.isRespawnQueued = true;
		Animals.onKilled?.(animal);
	}

	static logic(drawsDiffMs: number, resourcesCollected: ResourceCollected[], resourcesMined: ResourceMined[]): void{
		AnimalsNight.logic(drawsDiffMs, Animals.all, resourcesMined); //ночью звери прячутся у деревьев/кустов или за краем экрана
		if(Animals.all.length){
			for(let i = 0; i < Animals.all.length; i++){
				let animal = Animals.all[i];
				if (animal.isDead){
					animal.isRemoved = true;
					animal.destroy();
					Animals.all.splice(i, 1);
					i--;
					Animals.notifyKilled(animal);
				}
				else if (animal.isDowned){
					Animals.notifyKilled(animal); //упал тушей — таймер респавна идёт сразу
					if (!Animals.isCarcassInUse(animal)){
						animal.carcassMs += drawsDiffMs;
						if (animal.carcassMs >= Animals.CARCASS_LIFE_MS){
							Animals.kill(animal); //никто не разделал — туша исчезает
							i--;
						}
					}
				}
			}

            //логика передвижения
			// под ручным управлением (песочница) своя логика не работает; туша — обычная логика (падение)
			Animals.all.forEach(animal => animal.manual && !animal.isDowned
				? animal.manualLogic(drawsDiffMs)
				: animal.logic(drawsDiffMs, resourcesCollected, resourcesMined));
		}
	}

	/** Тушу разделывает житель или ест волк — пока так, она не исчезает */
	private static isCarcassInUse(animal: Animal): boolean{
		const hunter = animal.huntedBy;
		if (hunter instanceof Villager && !hunter.isDead){
			return true;
		}
		return Animals.all.some(a => a instanceof Wolf && a.isEating(animal));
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