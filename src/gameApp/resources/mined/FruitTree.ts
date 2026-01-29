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
import takeSound from '../../../assets/sounds/take.mp3';

type ClickOffsetVariant = { xMin: number; xMax: number; yMin: number; yMax: number };

/** Ресурс - фруктовое дерево (еда) */
export class FruitTree extends ResourceMined {
	static readonly imageHandler: ImageHandler = new ImageHandler();
	static readonly EDITOR_IMAGE_URL: string = AppleTreeImage;
	private static readonly images: HTMLImageElement[] = [];
	private static readonly imagesEmpty: HTMLImageElement[] = [];
	private static readonly cursorAxe: HTMLImageElement = new Image();
	private static readonly apple: HTMLImageElement = new Image();
	private static readonly STORAGE_PREFIX: string = 'fruit_tree_next_apple_at:';

	static readonly HEALTH_MAX: number = 1;

    readonly variant: number;

	private isCollected: boolean = false;
	private regrowMsLeft: number | null = null;
	private readonly clickOffset: ClickOffsetVariant = { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.8 };
	private readonly clickFruitOffset: ClickOffsetVariant = { xMin: 0.1, xMax: 0.9, yMin: 0.05, yMax: 0.5 };
	private readonly storageKey: string;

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
		this.storageKey = FruitTree.buildStorageKey(this.x, this.y, this.variant);
		this.restoreRegrowFromStorage();
	}

	static init(): void {
		if (FruitTree.imageHandler.isEmpty) {
			FruitTree.imageHandler.add(FruitTree.images).src = AppleTreeImage;
			FruitTree.imageHandler.add(FruitTree.imagesEmpty).src = AppleEmptyImage;
			FruitTree.imageHandler.new(FruitTree.apple).src = AppleImage;
			FruitTree.imageHandler.new(FruitTree.cursorAxe).src = Axe1Image;
			AudioSystem.load(Axe1Sound);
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
			const offset = this.isCollected ? this.clickOffset : this.clickFruitOffset;
			return mouseX > this.width * offset.xMin && mouseX < this.width * offset.xMax &&
				mouseY > this.height * offset.yMin && mouseY < this.height * offset.yMax;
		}
		return result;
	}

	onClicked(damage: number, mouseX: number, mouseY: number): void {
		// 1) Harvest apple once
		if (!this.isCollected) {
			AudioSystem.play(mouseX, takeSound, 100, 1, true);
			this.isCollected = true;
			this.regrowMsLeft = FruitTree.getRandomRegrowMs();
			this.persistNextRegrowToStorage(this.regrowMsLeft);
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

	draw(drawsDiffMs: number): void {
		if (this.isCollected && this.regrowMsLeft !== null) {
			this.regrowMsLeft -= drawsDiffMs;
			if (this.regrowMsLeft <= 0) {
				this.regrowMsLeft = null;
				this.isCollected = false;
				this.cursorHover = Cursor.hand;
				this.clearNextRegrowFromStorage();
				const fullImage = FruitTree.images[this.variant];
				if (fullImage) {
					this.image = fullImage;
				}
			}
		}

		super.draw(drawsDiffMs);
	}

	private static getRandomRegrowMs(): number {
		// random 5-10 seconds
		return 5000 + Math.floor(Math.random() * (10000 - 5000 + 1));
	}

	private static buildStorageKey(x: number, y: number, variant: number): string {
		const rx = Math.round(x * 100) / 100;
		const ry = Math.round(y * 100) / 100;
		const rv = Math.round(variant);
		return `${FruitTree.STORAGE_PREFIX}${rx}|${ry}|${rv}`;
	}

	private restoreRegrowFromStorage(): void {
		try {
			const raw = localStorage.getItem(this.storageKey);
			if (!raw) {
				return;
			}
			const nextAt = Number(raw);
			if (!Number.isFinite(nextAt)) {
				localStorage.removeItem(this.storageKey);
				return;
			}

			const now = Date.now();
			if (nextAt <= now) {
				localStorage.removeItem(this.storageKey);
				return;
			}

			this.isCollected = true;
			this.regrowMsLeft = Math.max(1, nextAt - now);
			this.cursorHover = FruitTree.cursorAxe;
			const emptyImage = FruitTree.imagesEmpty[this.variant];
			if (emptyImage) {
				this.image = emptyImage;
			}
		}
		catch {
			// ignore storage errors (private mode / disabled storage)
		}
	}

	private persistNextRegrowToStorage(regrowMsLeft: number): void {
		try {
			const nextAt = Date.now() + Math.max(1, Math.floor(regrowMsLeft));
			localStorage.setItem(this.storageKey, String(nextAt));
		}
		catch {
			// ignore
		}
	}

	private clearNextRegrowFromStorage(): void {
		try {
			localStorage.removeItem(this.storageKey);
		}
		catch {
			// ignore
		}
	}
}
Object.defineProperty(FruitTree, "name", { value: 'FruitTree', writable: false }); //fix production minification class names
