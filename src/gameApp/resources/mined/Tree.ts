import {ResourceMined} from "./ResourceMined";
import {Resources} from "../Resources";
import {Wood} from "../collected/Wood";

import {Gamer} from "../../gamer/Gamer";

import {ImageHandler} from "../../ImageHandler";
import {AudioSystem} from "../../gameSystems/AudioSystem";


import Tree1Image from '../../../assets/img/resources/tree/tree1.png';  
import Tree2Image from '../../../assets/img/resources/tree/tree2.png';  
import Tree3Image from '../../../assets/img/resources/tree/tree3.png';  
import Tree4Image from '../../../assets/img/resources/tree/tree4.png';  
import Tree5Image from '../../../assets/img/resources/tree/tree5.png';  
import Tree6Image from '../../../assets/img/resources/tree/tree6.png';  
import Tree7Image from '../../../assets/img/resources/tree/tree7.png'; 
import Tree8Image from '../../../assets/img/resources/tree/tree8.png'; 
import Tree9Image from '../../../assets/img/resources/tree/restored_b_01.png';
import Tree10Image from '../../../assets/img/resources/tree/restored_b_03.png';
import Tree11Image from '../../../assets/img/resources/tree/restored_b_04.png';
import Tree12Image from '../../../assets/img/resources/tree/restored_b_05.png';
import Tree13Image from '../../../assets/img/resources/tree/restored_b_07.png';

import Axe1Image from '../../../assets/img/cursors/axe1.png';  

import Axe1Sound from '../../../assets/sounds/axe/axe1.mp3';  

type ClickOffsetVariant = { xMin: number; xMax: number; yMin: number; yMax: number };

/// Ресурс - дерево
export class Tree extends ResourceMined{
	static readonly imageHandler: ImageHandler = new ImageHandler();
    static readonly WOOD_FALL_LOWER_PX: number = 40; //брёвна падают ниже (низ дерева подрезан)
    static readonly EDITOR_VARIANT_IMAGE_URLS: string[] = [
        Tree1Image,
        Tree2Image,
        Tree3Image,
        Tree4Image,
        Tree5Image,
        Tree6Image,
        Tree7Image,
        Tree8Image,
        Tree9Image,
        Tree10Image,
        Tree11Image,
        Tree12Image,
        Tree13Image,
    ];

    static readonly cursorAxe: HTMLImageElement = new Image();

	private static readonly images: HTMLImageElement[] = []; //разные деревья

    readonly variant: number;

	static readonly HEALTH_MAX: number = 100;

    private woodClicksProgress: number = 0;

    clickOffset: ClickOffsetVariant = { xMin: 0, xMax: 0, yMin: 0, yMax: 0 };
	static readonly CLICK_OFFSET_VARIANT: { [key: number]: ClickOffsetVariant } = {
        0: { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.95 },
        1: { xMin: 0.4, xMax: 0.6, yMin: 0.45, yMax: 0.95 },
        2: { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.95 },
        3: { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.95 },
        4: { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.95 },
        5: { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.95 },
        6: { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.95 },
        7: { xMin: 0.4, xMax: 0.6, yMin: 0.5, yMax: 0.95 },
        8: { xMin: 0.42, xMax: 0.58, yMin: 0.55, yMax: 0.95 },
        9: { xMin: 0.4, xMax: 0.54, yMin: 0.55, yMax: 0.95 },
        10: { xMin: 0.43, xMax: 0.56, yMin: 0.7, yMax: 0.95 },
        11: { xMin: 0.4, xMax: 0.54, yMin: 0.6, yMax: 0.95 },
        12: { xMin: 0.43, xMax: 0.56, yMin: 0.65, yMax: 0.95 },
    };

    private static normalizeVariantByLength(variant: number, length: number): number {
        return Math.abs(Math.floor(variant)) % Math.max(1, length);
    }

    static getEditorImage(variant: number): HTMLImageElement | null {
        if (!Tree.images.length) {
            return null;
        }
        const safeVariant = Tree.normalizeVariantByLength(variant, Tree.images.length);
        return Tree.images[safeVariant % Tree.images.length] ?? null;
    }

    constructor(
        x: number,
        y: number,
        variant: number = 0,
        options?: {
            healthMax?: number;
            name?: string;
            image?: HTMLImageElement;
            imageHandler?: ImageHandler;
            clickOffset?: ClickOffsetVariant;
            cursorHover?: HTMLImageElement | string | null;
            variantModulo?: number;
        },
    ){
        super(
            x,
            y,
			options?.healthMax ?? Tree.HEALTH_MAX,
            options?.name ?? Tree.name,
            options?.image ?? (
				Tree.images.length
					? Tree.images[Tree.normalizeVariantByLength(variant, Tree.images.length) % Tree.images.length]
					: new Image()
			),
            options?.imageHandler ?? Tree.imageHandler,
            0,
            0,
        );

		const variantModulo = Math.max(1, Math.floor(options?.variantModulo ?? Tree.images.length));
		const safeVariant = Tree.normalizeVariantByLength(variant, variantModulo);

        this.cursorHover = (options?.cursorHover ?? Tree.cursorAxe);
        this.clickOffset = options?.clickOffset ?? (Tree.CLICK_OFFSET_VARIANT[safeVariant] ?? this.clickOffset);
        this.variant = safeVariant;
	}

	static init(): void{
		if(Tree.imageHandler.isEmpty){
			Tree.imageHandler.add(Tree.images).src = Tree1Image;
			Tree.imageHandler.add(Tree.images).src = Tree2Image;
			Tree.imageHandler.add(Tree.images).src = Tree3Image;
			Tree.imageHandler.add(Tree.images).src = Tree4Image;
			Tree.imageHandler.add(Tree.images).src = Tree5Image;
			Tree.imageHandler.add(Tree.images).src = Tree6Image;
			Tree.imageHandler.add(Tree.images).src = Tree7Image;
			Tree.imageHandler.add(Tree.images).src = Tree8Image;
			Tree.imageHandler.add(Tree.images).src = Tree9Image;
			Tree.imageHandler.add(Tree.images).src = Tree10Image;
			Tree.imageHandler.add(Tree.images).src = Tree11Image;
			Tree.imageHandler.add(Tree.images).src = Tree12Image;
			Tree.imageHandler.add(Tree.images).src = Tree13Image;
			Tree.imageHandler.new(Tree.cursorAxe).src = Axe1Image;
			AudioSystem.load(Axe1Sound);
		}
	}

    containsPoint(mouseX: number, mouseY: number): boolean{
        var result = super.containsPoint(mouseX, mouseY);

        if (result){
            return mouseX > this.width * this.clickOffset.xMin && mouseX < this.width * this.clickOffset.xMax &&
                   mouseY > this.height * this.clickOffset.yMin && mouseY < this.height * this.clickOffset.yMax;
        }

        return result;
    }


    onClicked(damage: number, mouseX: number, mouseY: number): void{
		AudioSystem.playAt(mouseX, mouseY, Axe1Sound, 100, 1, true);

        const required = Math.max(1, Math.floor(Gamer.wooodClicksRequired));
        this.woodClicksProgress = Math.min(required, this.woodClicksProgress + 1);

        if(this.woodClicksProgress >= required){
            this.woodClicksProgress = 0;

            this.spawnWood(mouseX, mouseY);
        }
    }

    /** Из дерева выпадает бревно (падает от точки удара на землю у ствола) */
    spawnWood(fromX: number, fromY: number): Wood {
        Wood.init();
        const woodBottomY = this.y + this.height - this.height / 10 + Tree.WOOD_FALL_LOWER_PX;
        const wood = new Wood(fromX, fromY, woodBottomY, 1);
        wood.x = fromX - wood.width / 2;
        wood.sortY = Math.max(woodBottomY, this.y + this.height + 1); // перед своим деревом, но за животными/жителями перед ним
        Resources.AddResource(wood);
        return wood;
    }

    /** Точка у основания ствола (ноги дровосека встают рядом) */
    get trunkBaseX(): number {
        return this.x + this.width * (this.clickOffset.xMin + this.clickOffset.xMax) / 2;
    }

    /** На сколько от ствола встаёт дровосек */
    get workOffsetX(): number {
        return this.width * 0.08;
    }

    get trunkBaseY(): number {
        return this.y + this.height * this.clickOffset.yMax;
    }

    /** Размер непроходимого основания дерева (px), от середины нижнего края картинки */
    static readonly OBSTACLE_WIDTH = 100;
    static readonly OBSTACLE_HEIGHT = 50;

    get obstacleRect(): { left: number; top: number; right: number; bottom: number } {
        const centerX = this.x + this.width / 2;
        const bottom = this.y + this.height;
        return {
            left: centerX - Tree.OBSTACLE_WIDTH / 2,
            top: bottom - Tree.OBSTACLE_HEIGHT,
            right: centerX + Tree.OBSTACLE_WIDTH / 2,
            bottom,
        };
    }

    getCursorProgress(): { current: number; max: number; color?: string; borderColor?: string; backgroundColor?: string } | null {
        const required = Math.max(1, Math.floor(Gamer.wooodClicksRequired));
        if(this.woodClicksProgress <= 0){
            return null;
        }
        return {
            current: this.woodClicksProgress,
            max: required,
            color: '#0bff2a',
            borderColor: '#053000',
            backgroundColor: 'rgba(0,0,0,0.35)',
        };
    }

    drawHealth(): void{
        super.drawHealthBase(this.x + 10, this.y - 2, this.width - 10, "#0b5503", "#053000");
    }
}
Object.defineProperty(Tree, "name", { value: 'Tree', writable: false }); //fix production minification class names