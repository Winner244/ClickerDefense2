import { ResourceMined } from "./ResourceMined";
import { Tree } from "./Tree";
import { ImageHandler } from "../../ImageHandler";
import { Gamer } from "../../gamer/Gamer";
import { Labels } from "../../labels/Labels";
import { Cursor } from "../../gamer/Cursor";
import { AudioSystem } from "../../gameSystems/AudioSystem";

import AppleTreeImage from '../../../assets/img/resources/tree/fruit_tree/apple.png';
import AppleImage from '../../../assets/img/apple.png';
import takeSound from '../../../assets/sounds/take.mp3';

type ClickOffsetVariant = { xMin: number; xMax: number; yMin: number; yMax: number };

/** Ресурс - фруктовое дерево (еда) */
export class FruitTree extends Tree {
	static readonly imageHandler: ImageHandler = new ImageHandler();
	static readonly EDITOR_IMAGE_URL: string = AppleTreeImage;
	private static readonly fruitImages: HTMLImageElement[] = [];
	private static readonly apple: HTMLImageElement = new Image();

	static readonly HEALTH_MAX: number = 1;

	private static readonly CLICK_FRUIT_OFFSET: ClickOffsetVariant = { xMin: 0.1, xMax: 0.9, yMin: 0.05, yMax: 0.5 };
	private static readonly CLICK_WOOD_OFFSET: ClickOffsetVariant = { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.8 };
	private static readonly HAND_ACTIVE_DELAY_MS: number = 150;

	private fruitClicksProgress: number = 0;
	private hoverZone: 'fruit' | 'wood' | null = null;
	private handActiveUntilMs: number = 0;

	constructor(x: number, y: number, variant: number = 0) {
		super(x, y, variant, {
			healthMax: FruitTree.HEALTH_MAX,
			name: FruitTree.name,
			image: FruitTree.fruitImages[variant] ?? new Image(),
			imageHandler: FruitTree.imageHandler,
			cursorHover: Cursor.hand,
			clickOffset: FruitTree.CLICK_WOOD_OFFSET,
			variantModulo: Math.max(1, FruitTree.fruitImages.length),
		});
	}

	static init(): void {
		Tree.init();
		if (FruitTree.imageHandler.isEmpty) {
			FruitTree.imageHandler.add(FruitTree.fruitImages).src = AppleTreeImage;
			FruitTree.imageHandler.new(FruitTree.apple).src = AppleImage;
			AudioSystem.load(takeSound);
		}
	}

	/** Иконка собранной еды (для надписей и того, что несёт житель) */
	static get fruitIcon(): HTMLImageElement {
		return FruitTree.apple;
	}

	/** Точка (в координатах картинки) попадает в крону с плодами */
	isFruitPoint(localX: number, localY: number): boolean {
		return localX > this.width * FruitTree.CLICK_FRUIT_OFFSET.xMin && localX < this.width * FruitTree.CLICK_FRUIT_OFFSET.xMax &&
			localY > this.height * FruitTree.CLICK_FRUIT_OFFSET.yMin && localY < this.height * FruitTree.CLICK_FRUIT_OFFSET.yMax;
	}

	static getEditorImage(): HTMLImageElement | null {
		if (!FruitTree.fruitImages.length) {
			return null;
		}
		return FruitTree.fruitImages[0] ?? null;
	}

	containsPoint(mouseX: number, mouseY: number): boolean {
		const alphaHit = ResourceMined.prototype.containsPoint.call(this, mouseX, mouseY) as boolean;
		if (!alphaHit) {
			this.hoverZone = null;
			return false;
		}

		const inFruit = (
			mouseX > this.width * FruitTree.CLICK_FRUIT_OFFSET.xMin && mouseX < this.width * FruitTree.CLICK_FRUIT_OFFSET.xMax &&
			mouseY > this.height * FruitTree.CLICK_FRUIT_OFFSET.yMin && mouseY < this.height * FruitTree.CLICK_FRUIT_OFFSET.yMax
		);
		const inWood = (
			mouseX > this.width * this.clickOffset.xMin && mouseX < this.width * this.clickOffset.xMax &&
			mouseY > this.height * this.clickOffset.yMin && mouseY < this.height * this.clickOffset.yMax
		);

		if (inFruit) {
			this.hoverZone = 'fruit';
			if (this.cursorHover !== Cursor.handActive || Date.now() >= this.handActiveUntilMs) {
				this.cursorHover = Cursor.hand;
			}
			return true;
		}

		if (inWood) {
			this.hoverZone = 'wood';
			this.cursorHover = Tree.cursorAxe;
			return true;
		}

		this.hoverZone = null;
		return false;
	}

	onClicked(damage: number, mouseX: number, mouseY: number): void {
		const localX = mouseX - this.x;
		const localY = mouseY - this.y;
		const isFruitClick = (
			localX > this.width * FruitTree.CLICK_FRUIT_OFFSET.xMin && localX < this.width * FruitTree.CLICK_FRUIT_OFFSET.xMax &&
			localY > this.height * FruitTree.CLICK_FRUIT_OFFSET.yMin && localY < this.height * FruitTree.CLICK_FRUIT_OFFSET.yMax
		);

		if (!isFruitClick) {
			this.hoverZone = 'wood';
			this.cursorHover = Tree.cursorAxe;
			super.onClicked(damage, mouseX, mouseY);
			return;
		}

		this.hoverZone = 'fruit';
		this.cursorHover = Cursor.handActive;
		this.handActiveUntilMs = Date.now() + FruitTree.HAND_ACTIVE_DELAY_MS;
		const required = Math.max(1, Math.floor(Gamer.fruiteClicksRequired));
		this.fruitClicksProgress = Math.min(required, this.fruitClicksProgress + 1);

		if (this.fruitClicksProgress >= required) {
			this.fruitClicksProgress = 0;
			AudioSystem.playAt(mouseX, mouseY, takeSound, 100, 1, true);

			const amount = Math.max(1, Math.floor(damage));
			Gamer.addFood(amount);
			Labels.createResourceLabel(mouseX, mouseY, 200, 50, 0, 50, 0, 0, `+ ${amount}`, FruitTree.apple);
		}
	}

	getCursorProgress(): { current: number; max: number; color?: string; borderColor?: string; backgroundColor?: string } | null {
		if (this.hoverZone === 'wood') {
			return super.getCursorProgress();
		}

		if (this.hoverZone !== 'fruit') {
			return null;
		}

		const required = Math.max(1, Math.floor(Gamer.fruiteClicksRequired));
		if (this.fruitClicksProgress <= 0) {
			return null;
		}

		return {
			current: this.fruitClicksProgress,
			max: required,
            color: '#0bff2a',
            borderColor: '#053000',
            backgroundColor: 'rgba(0,0,0,0.35)',
		};
	}
}
Object.defineProperty(FruitTree, "name", { value: 'FruitTree', writable: false }); //fix production minification class names
