import {ResourceMined} from "./ResourceMined";
import {Resources} from "../Resources";
import {Stone} from "../collected/Stone";

import {Gamer} from "../../gamer/Gamer";

import {ImageHandler} from "../../ImageHandler";
import {AudioSystem} from "../../gameSystems/AudioSystem";

import Rock1Image from '../../../assets/img/resources/rock/rock1.png';
import Rock2Image from '../../../assets/img/resources/rock/rock2.png';
import Rock3Image from '../../../assets/img/resources/rock/rock3.png';
import Rock4Image from '../../../assets/img/resources/rock/rock4.png';
import Rock5Image from '../../../assets/img/resources/rock/rock5.png';
import Rock6Image from '../../../assets/img/resources/rock/rock6.png';
import Rock7Image from '../../../assets/img/resources/rock/rock7.png';
import Rock8Image from '../../../assets/img/resources/rock/rock8.png';
import Rock9Image from '../../../assets/img/resources/rock/rock9.png';
import Rock10Image from '../../../assets/img/resources/rock/rock10.png';
import Rock11Image from '../../../assets/img/resources/rock/rock11.png';
import Rock12Image from '../../../assets/img/resources/rock/rock12.png';
import Rock13Image from '../../../assets/img/resources/rock/rock13.png';
import Rock14Image from '../../../assets/img/resources/rock/rock14.png';

import PickaxeImage from '../../../assets/img/cursors/pickaxe.png';

import Pickaxe1Sound from '../../../assets/sounds/pickaxe/pickaxe1.mp3';
import Pickaxe2Sound from '../../../assets/sounds/pickaxe/pickaxe2.mp3';
import Pickaxe3Sound from '../../../assets/sounds/pickaxe/pickaxe3.mp3';

const PICKAXE_SOUNDS: string[] = [Pickaxe1Sound, Pickaxe2Sound, Pickaxe3Sound];

/// Ресурс - камень (скала, валун, груда булыжников): кликами или жителем откалываются куски камня
export class Rock extends ResourceMined{
	static readonly imageHandler: ImageHandler = new ImageHandler();
	static readonly EDITOR_VARIANT_IMAGE_URLS: string[] = [
		Rock1Image,
		Rock2Image,
		Rock3Image,
		Rock4Image,
		Rock5Image,
		Rock6Image,
		Rock7Image,
		Rock8Image,
		Rock9Image,
		Rock10Image,
		Rock11Image,
		Rock12Image,
		Rock13Image,
		Rock14Image,
	];

	static readonly cursorPickaxe: HTMLImageElement = new Image();

	private static readonly images: HTMLImageElement[] = [];

	static readonly HEALTH_MAX: number = 100;

	readonly variant: number;

	private stoneClicksProgress: number = 0;

	private static normalizeVariant(variant: number): number {
		return Math.abs(Math.floor(variant)) % Rock.EDITOR_VARIANT_IMAGE_URLS.length;
	}

	static getEditorImage(variant: number): HTMLImageElement | null {
		return Rock.images[Rock.normalizeVariant(variant)] ?? null;
	}

	constructor(x: number, y: number, variant: number = 0){
		super(
			x,
			y,
			Rock.HEALTH_MAX,
			Rock.name,
			Rock.images[Rock.normalizeVariant(variant)] ?? new Image(),
			Rock.imageHandler,
			0,
			0,
		);
		this.variant = Rock.normalizeVariant(variant);
		this.cursorHover = Rock.cursorPickaxe;
	}

	static init(): void{
		if(Rock.imageHandler.isEmpty){
			Rock.EDITOR_VARIANT_IMAGE_URLS.forEach(url => Rock.imageHandler.add(Rock.images).src = url);
			Rock.imageHandler.new(Rock.cursorPickaxe).src = PickaxeImage;
			PICKAXE_SOUNDS.forEach(sound => AudioSystem.load(sound));
			Stone.init();
		}
	}

	static playHitSound(x: number, y: number): void{
		const sound = PICKAXE_SOUNDS[Math.floor(Math.random() * PICKAXE_SOUNDS.length)];
		AudioSystem.playAt(x, y, sound, 100, 1, true);
	}

	onClicked(damage: number, mouseX: number, mouseY: number): void{
		Rock.playHitSound(mouseX, mouseY);

		const required = Math.max(1, Math.floor(Gamer.stoneClicksRequired));
		this.stoneClicksProgress = Math.min(required, this.stoneClicksProgress + 1);

		if(this.stoneClicksProgress >= required){
			this.stoneClicksProgress = 0;
			this.spawnStone(mouseX, mouseY);
		}
	}

	/** От камня откалывается кусок (падает от точки удара на землю перед камнем) */
	spawnStone(fromX: number, fromY: number): Stone {
		Stone.init();
		const bottomY = this.y + this.height + 6;
		const stone = new Stone(fromX, fromY, bottomY);
		stone.x = fromX - stone.width / 2;
		stone.sortY = this.y + this.height + 1; // перед своим камнем
		Resources.AddResource(stone);
		return stone;
	}

	/** Точка у основания камня (житель встаёт сбоку) */
	get trunkBaseX(): number {
		return this.x + this.width / 2;
	}

	get trunkBaseY(): number {
		return this.y + this.height * 0.95;
	}

	/** На сколько от середины встаёт житель, чтобы бить по боку камня */
	get workOffsetX(): number {
		return this.width * 0.3;
	}

	/** Непроходимое основание: камни сверху под 45° — почти весь силуэт, кроме верхней части (за неё можно зайти) */
	get obstacleRect(): { left: number; top: number; right: number; bottom: number } {
		const w = this.width * 0.8;
		const left = this.x + (this.width - w) / 2;
		return { left, top: this.y + this.height * 0.35, right: left + w, bottom: this.y + this.height * 0.92 };
	}

	getCursorProgress(): { current: number; max: number; color?: string; borderColor?: string; backgroundColor?: string } | null {
		const required = Math.max(1, Math.floor(Gamer.stoneClicksRequired));
		if(this.stoneClicksProgress <= 0){
			return null;
		}
		return {
			current: this.stoneClicksProgress,
			max: required,
			color: '#c9c9c9',
			borderColor: '#2b2b2b',
			backgroundColor: 'rgba(0,0,0,0.35)',
		};
	}

	drawHealth(): void{
		//здоровье камня не показываем (не разрушается)
	}
}
Object.defineProperty(Rock, "name", { value: 'Rock', writable: false }); //fix production minification class names
