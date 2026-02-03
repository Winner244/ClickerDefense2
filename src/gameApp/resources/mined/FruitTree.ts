import { ResourceMined } from "./ResourceMined";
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
export class FruitTree extends ResourceMined {
	static readonly imageHandler: ImageHandler = new ImageHandler();
	static readonly EDITOR_IMAGE_URL: string = AppleTreeImage;
	private static readonly images: HTMLImageElement[] = [];
	private static readonly apple: HTMLImageElement = new Image();

	static readonly HEALTH_MAX: number = 1;

    readonly variant: number;
	private fruitClicksProgress: number = 0;

	private readonly clickFruitOffset: ClickOffsetVariant = { xMin: 0.1, xMax: 0.9, yMin: 0.05, yMax: 0.5 };

	constructor(x: number, y: number, variant: number = 0) {
		super(
			x,
			y,
			FruitTree.HEALTH_MAX,
			FruitTree.name,
			FruitTree.images[variant] ?? new Image(),
			FruitTree.imageHandler,
			0,
			0,
		);

		// show pointer cursor like Wood (before collecting)
		this.cursorHover = Cursor.hand;
        this.variant = variant;
	}

	static init(): void {
		if (FruitTree.imageHandler.isEmpty) {
			FruitTree.imageHandler.add(FruitTree.images).src = AppleTreeImage;
			FruitTree.imageHandler.new(FruitTree.apple).src = AppleImage;
			AudioSystem.load(takeSound);
		}
	}

	static getEditorImage(): HTMLImageElement | null {
		if (!FruitTree.images.length) {
			return null;
		}
		return FruitTree.images[0] ?? null;
	}

	containsPoint(mouseX: number, mouseY: number): boolean {
		const result = super.containsPoint(mouseX, mouseY);
		if (result) {
			const offset = this.clickFruitOffset;
			return mouseX > this.width * offset.xMin && mouseX < this.width * offset.xMax &&
				mouseY > this.height * offset.yMin && mouseY < this.height * offset.yMax;
		}
		return result;
	}

	onClicked(damage: number, mouseX: number, mouseY: number): void {
		const required = Math.max(1, Math.floor(Gamer.fruiteClicksRequired));
		this.fruitClicksProgress = Math.min(required, this.fruitClicksProgress + 1);

		if (this.fruitClicksProgress >= required) {
			this.fruitClicksProgress = 0;
			AudioSystem.play(mouseX, takeSound, 100, 1, true);

			const amount = Math.max(1, Math.floor(damage));
			Gamer.apply('food', amount);
			Labels.createResourceLabel(mouseX, mouseY, 200, 50, 0, 50, 0, 0, `+ ${amount}`, FruitTree.apple);
		}
	}

	getCursorProgress(): { current: number; max: number; color?: string; borderColor?: string; backgroundColor?: string } | null {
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
