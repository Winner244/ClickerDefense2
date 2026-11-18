import { ResourceMined } from "./ResourceMined";
import { ImageHandler } from "../../ImageHandler";
import { Gamer } from "../../gamer/Gamer";
import { Labels } from "../../labels/Labels";
import { Cursor } from "../../gamer/Cursor";
import { AudioSystem } from "../../gameSystems/AudioSystem";

import Bush1Image from '../../../assets/img/resources/bush/bush1.png';
import BerryBush1Image from '../../../assets/img/resources/bush/berry_bush1.png';
import WildBush01Image from '../../../assets/img/resources/bush/wild_bush_01.png';
import WildBush02Image from '../../../assets/img/resources/bush/wild_bush_02.png';
import WildBush03Image from '../../../assets/img/resources/bush/wild_bush_03.png';
import WildBush04Image from '../../../assets/img/resources/bush/wild_bush_04.png';
import WildBush05Image from '../../../assets/img/resources/bush/wild_bush_05.png';
import WildBush06Image from '../../../assets/img/resources/bush/wild_bush_06.png';
import WildBush07Image from '../../../assets/img/resources/bush/wild_bush_07.png';
import WildBush08Image from '../../../assets/img/resources/bush/wild_bush_08.png';
import WildBush09Image from '../../../assets/img/resources/bush/wild_bush_09.png';
import WildBush10Image from '../../../assets/img/resources/bush/wild_bush_10.png';
import AppleImage from '../../../assets/img/apple.png';
import takeSound from '../../../assets/sounds/take.mp3';

/** Ресурс - куст. Обычный куст декоративный, ягодный куст даёт еду (как фруктовое дерево). */
export class Bush extends ResourceMined {
	static readonly imageHandler: ImageHandler = new ImageHandler();

	/** Варианты кустов: индекс = variant */
	static readonly EDITOR_VARIANT_IMAGE_URLS: string[] = [
		Bush1Image,
		BerryBush1Image,
		WildBush01Image,
		WildBush02Image,
		WildBush03Image,
		WildBush04Image,
		WildBush05Image,
		WildBush06Image,
		WildBush07Image,
		WildBush08Image,
		WildBush09Image,
		WildBush10Image,
	];

	/** Варианты, по которым можно собирать еду */
	private static readonly BERRY_VARIANTS: number[] = [1];

	private static readonly images: HTMLImageElement[] = [];
	private static readonly foodIcon: HTMLImageElement = new Image();

	static readonly HEALTH_MAX: number = 1;
	private static readonly HAND_ACTIVE_DELAY_MS: number = 150;

	readonly variant: number;

	private foodClicksProgress: number = 0;
	private handActiveUntilMs: number = 0;

	private static normalizeVariant(variant: number): number {
		return Math.abs(Math.floor(variant)) % Bush.EDITOR_VARIANT_IMAGE_URLS.length;
	}

	constructor(x: number, y: number, variant: number = 0) {
		super(
			x,
			y,
			Bush.HEALTH_MAX,
			Bush.name,
			Bush.images[Bush.normalizeVariant(variant)] ?? new Image(),
			Bush.imageHandler,
			0,
			0,
		);

		this.variant = Bush.normalizeVariant(variant);
		this.cursorHover = this.isBerry ? Cursor.hand : null;
	}

	static isBerryVariant(variant: number): boolean {
		return Bush.BERRY_VARIANTS.includes(Bush.normalizeVariant(variant));
	}

	/** Иконка собранной еды (для надписей и того, что несёт житель) */
	static get foodIconImage(): HTMLImageElement {
		return Bush.foodIcon;
	}

	get isBerry(): boolean {
		return Bush.isBerryVariant(this.variant);
	}

	static init(): void {
		if (Bush.imageHandler.isEmpty) {
			Bush.EDITOR_VARIANT_IMAGE_URLS.forEach(url => {
				Bush.imageHandler.add(Bush.images).src = url;
			});
			Bush.imageHandler.new(Bush.foodIcon).src = AppleImage;
			AudioSystem.load(takeSound);
		}
	}

	static getEditorImage(variant: number): HTMLImageElement | null {
		return Bush.images[Bush.normalizeVariant(variant)] ?? null;
	}

	containsPoint(mouseX: number, mouseY: number): boolean {
		// Обычный куст не интерактивен
		if (!this.isBerry) {
			return false;
		}

		const hit = super.containsPoint(mouseX, mouseY);
		if (hit && (this.cursorHover !== Cursor.handActive || Date.now() >= this.handActiveUntilMs)) {
			this.cursorHover = Cursor.hand;
		}
		return hit;
	}

	onClicked(damage: number, mouseX: number, mouseY: number): void {
		if (!this.isBerry) {
			return;
		}

		this.cursorHover = Cursor.handActive;
		this.handActiveUntilMs = Date.now() + Bush.HAND_ACTIVE_DELAY_MS;

		const required = Math.max(1, Math.floor(Gamer.fruiteClicksRequired));
		this.foodClicksProgress = Math.min(required, this.foodClicksProgress + 1);

		if (this.foodClicksProgress >= required) {
			this.foodClicksProgress = 0;
			AudioSystem.playAt(mouseX, mouseY, takeSound, 100, 1, true);

			const amount = Math.max(1, Math.floor(damage));
			Gamer.addFood(amount);
			Labels.createResourceLabel(mouseX, mouseY, 200, 50, 0, 50, 0, 0, `+ ${amount}`, Bush.foodIcon);
		}
	}

	getCursorProgress(): { current: number; max: number; color?: string; borderColor?: string; backgroundColor?: string } | null {
		if (!this.isBerry || this.foodClicksProgress <= 0) {
			return null;
		}

		return {
			current: this.foodClicksProgress,
			max: Math.max(1, Math.floor(Gamer.fruiteClicksRequired)),
			color: '#0bff2a',
			borderColor: '#053000',
			backgroundColor: 'rgba(0,0,0,0.35)',
		};
	}

	drawHealth(): void {
		// у куста нет полоски здоровья
	}
}
Object.defineProperty(Bush, "name", { value: 'Bush', writable: false }); //fix production minification class names
