import { Cursor } from "../gamer/Cursor";
import { Gamer } from "../gamer/Gamer";
import { ResourceCollected } from "./collected/ResourceCollected";
import { ResourceMined } from "./mined/ResourceMined";
import { AttackedObject } from "../../models/objects/AttackedObject";

/** Система управления всеми ресурсами - единичный статичный класс */
export class Resources
{
	static allCollected: ResourceCollected[] = []; //все собираемые ресурсы на карте
	static allMined: ResourceMined[] = []; //все добываемые ресурсы на карте
    
    static AddResource(resource: ResourceMined | ResourceCollected): void{
        if(resource instanceof ResourceCollected){
            Resources.allCollected.push(resource);
        }
        else if(resource instanceof ResourceMined){
            Resources.allMined.push(resource);
            Resources.allMined.sort((a, b) => (a.y + a.height) - (b.y + b.height));
        }
    }

	/** Убран посаженный игроком ресурс (Planting обновляет сохранение) */
	static onPlantedRemoved: (() => void) | null = null;

    static DestroyResource(resourceId: string): void{
        this.allCollected = this.allCollected.filter(r => r.id !== resourceId);
        const wasPlanted = this.allMined.some(r => r.id === resourceId && r.isPlanted);
        this.allMined = this.allMined.filter(r => r.id !== resourceId);
        if(wasPlanted){
            Resources.onPlantedRemoved?.();
        }
    }

	static clear(): void{
		Resources.allCollected = [];
		Resources.allMined = [];
	}

	static resortMined(): void{
		Resources.allMined.sort((a, b) => (a.y + a.height) - (b.y + b.height));
	}

    static logic(drawsDiffMs: number): void{
        Resources.allCollected.forEach(resource => resource.logic(drawsDiffMs));
    }

	/** Добываемый ресурс под курсором (по непрозрачным пикселям), ближний к камере — первым */
	static getMinedAt(mouseX: number, mouseY: number): ResourceMined | null {
		for(let i = Resources.allMined.length - 1; i >= 0; i--){
			const r = Resources.allMined[i];
			if(mouseX > r.x && mouseX < r.x + r.width && mouseY > r.y && mouseY < r.y + r.height
				&& r.containsPoint(mouseX - r.x, mouseY - r.y)){
				return r;
			}
		}
		return null;
	}

	/** Дерево или куст под курсором по всей картинке (ПКМ — окно растения), ближний к камере — первым */
	static getPlantAt(mouseX: number, mouseY: number): ResourceMined | null {
		for(let i = Resources.allMined.length - 1; i >= 0; i--){
			const r = Resources.allMined[i];
			// containsPoint у дерева — только ствол, у обычного куста — нет; берём проверку по пикселям картинки
			if(mouseX > r.x && mouseX < r.x + r.width && mouseY > r.y && mouseY < r.y + r.height
				&& AttackedObject.prototype.containsPoint.call(r, mouseX - r.x, mouseY - r.y)){
				return r;
			}
		}
		return null;
	}

	/** Собираемый ресурс под курсором (бревно, брошенная ноша) */
	static getCollectedAt(mouseX: number, mouseY: number): ResourceCollected | null {
		for(let i = Resources.allCollected.length - 1; i >= 0; i--){
			const r = Resources.allCollected[i];
			if(Resources.isPointInBounds(r, mouseX, mouseY) && r.containsPoint(mouseX - r.x, mouseY - r.y)){
				return r;
			}
		}
		return null;
	}

	private static isPointInBounds(resource: ResourceCollected|ResourceMined, mouseX: number, mouseY: number): boolean {
		if(resource.currentCanvas){
			const left = resource.centerX - resource.currentCanvas.width / 2;
			const right = resource.centerX + resource.currentCanvas.width / 2;
			const top = resource.centerY - resource.currentCanvas.height / 2;
			const bottom = resource.centerY + resource.currentCanvas.height / 2;
			return mouseX > left && mouseX < right && mouseY > top && mouseY < bottom;
		}
		return mouseX > resource.x && mouseX < resource.x + resource.width &&
			mouseY > resource.y && mouseY < resource.y + resource.height;
	}

	static mouseLogic(mouseX: number, mouseY: number, isClick: boolean, isHoverFound: boolean): boolean{
		if(!isHoverFound){
			return false; 
		}

		const isPointInResourceBounds = (resource: ResourceCollected|ResourceMined): boolean =>
			Resources.isPointInBounds(resource, mouseX, mouseY);

		for(let i = 0; i < Resources.allCollected.length; i++)
        {
            const resource = Resources.allCollected[i];
            //проверяем попадание клика по ресурсу
			if (isPointInResourceBounds(resource))
			{
				if (resource.containsPoint(mouseX - resource.x, mouseY - resource.y)) 
				{
                    if(resource.cursorHover !== null)
                        if (resource.cursorHover instanceof HTMLImageElement)
					        Cursor.setCustomCursor(resource.cursorHover);
                        else
                            Cursor.setCursor(resource.cursorHover);

					//игрок кликает по ресурсу
					if(isClick){
						resource.onClicked(Gamer.cursorDamage, mouseX, mouseY);
					}

					return true;
				}
			}
		}

		for(let i = 0; i < Resources.allMined.length; i++)
        {
            const resource = Resources.allMined[i];
            //проверяем попадание клика по ресурсу
			if (isPointInResourceBounds(resource))
			{
				if (resource.containsPoint(mouseX - resource.x, mouseY - resource.y)) 
				{
					if(resource.cursorHover !== null){
						if (resource.cursorHover instanceof HTMLImageElement){
							Cursor.setCustomCursor(resource.cursorHover);
						}
						else{
							Cursor.setCursor(resource.cursorHover);
						}
					}

					const cursorProgress = resource.getCursorProgress?.();
					if(cursorProgress){
						Cursor.setCursorProgress(
							cursorProgress.current,
							cursorProgress.max,
							cursorProgress.color,
							cursorProgress.borderColor,
							cursorProgress.backgroundColor,
						);
					}

					//игрок кликает по ресурсу
					if(isClick){
						// Capture the cursor state BEFORE onClicked(), because some resources
						// (e.g. FruitTree) may change cursorHover during click handling.
						// Rotation animation should reflect what the player used on this click.
						const clickCursor = resource.cursorHover;
						resource.onClicked(Gamer.cursorDamage, mouseX, mouseY);
						if (clickCursor instanceof HTMLImageElement){
							if(clickCursor !== Cursor.hand)
                            {
								Cursor.rotateCustomCursor(clickCursor, -50, 200);
							}
						}
					}

					return true;
				}
			}
		}


		return false;
	}
    
	static draw(drawsDiffMs: number): void{
		Resources.allMined.forEach(resource => resource.draw(drawsDiffMs)); 
		Resources.allCollected.forEach(resource => resource.draw(drawsDiffMs)); 
	}
}