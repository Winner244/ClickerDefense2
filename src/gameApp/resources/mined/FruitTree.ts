import { ResourceMined } from "./ResourceMined";
import { ImageHandler } from "../../ImageHandler";
import { Gamer } from "../../gamer/Gamer";
import { Labels } from "../../labels/Labels";
import { Cursor } from "../../gamer/Cursor";
import { Resources } from "../Resources";
import { Wood } from "../collected/Wood";
import { AudioSystem } from "../../gameSystems/AudioSystem";

import AppleTreeImage from '../../../assets/img/resources/tree/fruit_tree/apple.png';
import AppleEmptyImage from '../../../assets/img/resources/tree/fruit_tree/apple_empty.png';
import AppleImage from '../../../assets/img/apple.png';
import Axe1Image from '../../../assets/img/cursors/axe1.png';
import Axe1Sound from '../../../assets/sounds/axe/axe1.mp3';

type ClickOffsetVariant = { xMin: number; xMax: number; yMin: number; yMax: number };

/** Ресурс - фруктовое дерево (еда) */
export class FruitTree extends ResourceMined {
	static readonly imageHandler: ImageHandler = new ImageHandler();
	static readonly EDITOR_IMAGE_URL: string = AppleTreeImage;
	private static readonly images: HTMLImageElement[] = [];
	private static readonly imagesEmpty: HTMLImageElement[] = [];
	private static readonly cursorAxe: HTMLImageElement = new Image();
	private static readonly apple: HTMLImageElement = new Image();

	static readonly HEALTH_MAX: number = 1;

    readonly variant: number;

	private isCollected: boolean = false;
	private readonly clickOffset: ClickOffsetVariant = { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.8 };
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
			FruitTree.imageHandler.add(FruitTree.imagesEmpty).src = AppleEmptyImage;
			FruitTree.imageHandler.new(FruitTree.apple).src = AppleImage;
			FruitTree.imageHandler.new(FruitTree.cursorAxe).src = Axe1Image;
			AudioSystem.load(Axe1Sound);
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
			const offset = this.isCollected ? this.clickOffset : this.clickFruitOffset;
			return mouseX > this.width * offset.xMin && mouseX < this.width * offset.xMax &&
				mouseY > this.height * offset.yMin && mouseY < this.height * offset.yMax;
		}
		return result;
	}

	onClicked(damage: number, mouseX: number, mouseY: number): void {
		// 1) Harvest apple once
		if (!this.isCollected) {
			this.isCollected = true;
			// after collecting: show axe cursor for wood добыча
			this.cursorHover = FruitTree.cursorAxe;
			const emptyImage = FruitTree.imagesEmpty[this.variant];
			if (emptyImage) {
				this.image = emptyImage;
			}

			const amount = Math.max(1, Math.floor(damage));
			Gamer.apply('food', amount);
			Labels.createResourceLabel(mouseX, mouseY, 200, 50, 0, 50, 0, 0, `+ ${amount}`, FruitTree.apple);
			return;
		}

		// 2) After harvesting: chop like a normal Tree (drops Wood)
		AudioSystem.play(mouseX, Axe1Sound, 100, 1, true);
		Wood.init();
		const woodX = mouseX;
		const woodY = mouseY;
		const woodBottomY = this.y + this.height - this.height / 10;
		const wood = new Wood(woodX, woodY, woodBottomY, 1);
		wood.x = mouseX - wood.width / 2;
		Resources.AddResource(wood);
	}
}
Object.defineProperty(FruitTree, "name", { value: 'FruitTree', writable: false }); //fix production minification class names
