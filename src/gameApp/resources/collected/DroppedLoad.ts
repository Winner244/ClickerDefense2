import {ResourceCollected} from "./ResourceCollected";

import {Gamer} from "../../gamer/Gamer";
import {Cursor} from "../../gamer/Cursor";
import {Draw} from "../../gameSystems/Draw";
import {Labels} from "../../labels/Labels";
import {ImageHandler} from "../../ImageHandler";

/** Ноша, которую житель бросил на землю (получил другое задание). Лежит, пока игрок не заберёт её кликом */
export class DroppedLoad extends ResourceCollected{
	private static readonly imageHandler: ImageHandler = new ImageHandler(); //картинки ноши уже загружены жителем

	readonly kind: 'wood' | 'food' | 'stone';
	readonly amount: number;
	readonly count: number; //сколько иконок рисовать (как в руках)
	private readonly iconSize: number; //ширина одной иконки (px мира)

	/** centerX, topY — откуда падает (руки жителя), bottomY — земля */
	constructor(kind: 'wood' | 'food' | 'stone', amount: number, icon: HTMLImageElement, count: number, iconSize: number,
		centerX: number, topY: number, bottomY: number)
	{
		super(0, topY, bottomY, 1, DroppedLoad.name, icon, DroppedLoad.imageHandler, 0, 0);
		this.kind = kind;
		this.amount = amount;
		this.count = Math.max(1, count);
		this.iconSize = iconSize;
		this.x = centerX - this.width / 2;
		this.cursorHover = Cursor.hand;
		this.lifeTime = null; //не исчезает сама
	}

	private get iconHeight(): number {
		return this.image.width > 0 ? this.iconSize / this.image.width * this.image.height : this.iconSize;
	}

	get width(): number {
		return this.iconSize + (this.count - 1) * this.iconSize * 0.7;
	}

	get height(): number {
		return this.iconHeight * (this.count > 1 ? 1.5 : 1); //средняя иконка приподнята
	}

	containsPoint(x: number, y: number): boolean {
		return x >= 0 && x <= this.width && y >= 0 && y <= this.height;
	}

	onClicked(damage: number, mouseX: number, mouseY: number): void{
		if(this.kind === 'wood'){
			Gamer.addWood(this.amount);
		}
		else if(this.kind === 'stone'){
			Gamer.addStone(this.amount);
		}
		else{
			Gamer.addFood(this.amount);
		}
		Labels.createResourceLabel(mouseX, mouseY, 200, 50, 0, 50, 0, 0, `+ ${this.amount}`, this.image);
		super.onClicked(damage, mouseX, mouseY);
	}

	draw(drawsDiffMs: number): void{
		const icon = this.image;
		if(!icon.complete || icon.width <= 0){
			return;
		}
		const size = this.iconSize;
		const ih = this.iconHeight;
		const bottom = this.y + this.height;
		for(let i = 0; i < this.count; i++){
			const left = this.x + i * size * 0.7;
			const lift = this.count > 1 && i === 1 ? ih * 0.5 : 0;
			Draw.ctx.drawImage(icon, left, bottom - ih - lift, size, ih);
		}
	}
}
Object.defineProperty(DroppedLoad, "name", { value: 'DroppedLoad', writable: false }); //fix production minification class names
