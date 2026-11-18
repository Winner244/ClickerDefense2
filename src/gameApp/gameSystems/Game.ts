import {Draw} from './Draw';
import {AudioSystem} from './AudioSystem';
import {AnimationsSystem} from './AnimationsSystem';
import {Camera} from './Camera';

import {Labels} from '../labels/Labels';

import {Mouse} from '../gamer/Mouse';
import {Keypad} from '../gamer/Keypad';
import {Cursor} from '../gamer/Cursor';
import {Gamer} from '../gamer/Gamer';

import {Resources} from '../resources/Resources';
import {MapStorage} from '../resources/MapStorage';
import {MapEditor} from './MapEditor';
import {Occlusion} from './Occlusion';

import {Menu} from '../../reactApp/components/Menu/Menu';
import { Animals } from '../animals/Animals';
import { AnimalsStorage } from '../animals/AnimalsStorage';
import { Hare } from '../animals/Hare';
import { Wolf } from '../animals/Wolf';
import { Floor } from '../floor/Floor';
import { Ground } from '../floor/Ground';
import { Buildings } from '../buildings/Buildings';
import { Units } from '../units/Units';
import { Arrows } from '../units/Arrows';



/** Система управления игрой - единичный статичный экземпляр */
export class Game {

	static isPaused: boolean = false;
	static isWasInit: boolean = false; //инициализация уже была?

	static lastDrawTime: number = 0; //время последней отрисовки (нужно для высчита drawsDiffMs)

	static isBlockMouseLogic: boolean = false; //if user's mouse enter to interface buttons (menu/shop/nextWave)

	private static _primaryImages: HTMLImageElement[] = [];  // изображения (кроме курсоров) загрузку которых нужно дождаться перед началом игры
	private static _animationId: number = 0; //техническая переменная для браузера

	/** Инициализация игры */
	static init(canvas: HTMLCanvasElement, backgroundCanvas: HTMLCanvasElement | null = null, isLoadResources: boolean = true): void{
		Game.isWasInit = true;
		Game.isPaused = true;
		Game.isBlockMouseLogic = false;
		Game.lastDrawTime = 0;

		Cursor.init();
		Cursor.setCursor(Cursor.default);

		Draw.init(canvas, backgroundCanvas);
		Camera.reset();
		Camera.init(Draw.canvas);
		Camera.setInputState(Game.isPaused, Game.isBlockMouseLogic);
		Mouse.init();
		Gamer.init();
		Labels.init();
		Buildings.init();
		Units.init();
		Animals.init();
		AnimalsStorage.init();

		if(isLoadResources){
			MapStorage.loadSavedToResources();
			Game.spawnDemoHares();
			Game.spawnDemoWolf();
			AnimalsStorage.loadSaved(); //место и здоровье зверей из прошлой игры (вместо зверей с карты)
			Buildings.loadSaved();
			Units.loadSaved();
			Menu.loadSelectSound();
			
			this._primaryImages = [];
            //TODO: механизм загрузки карты
		}

		document.removeEventListener('keydown', Game.onKeyDown);
		document.addEventListener('keydown', Game.onKeyDown);

		if(this._animationId === 0 && this._primaryImages.length){
			this._animationId = window.requestAnimationFrame(Game.go.bind(this));
		}
	}

	/** основной цикл игры */
	/** Временно: подселяем зайцев, если на карте их нет — чтобы посмотреть анимации */
	private static spawnDemoHares(): void {
		if (Animals.all.some(a => a instanceof Hare)) {
			return;
		}
		Hare.init();
		const anchor = Animals.all[0] ?? Resources.allMined[0];
		const baseX = anchor ? anchor.x + 150 : 500;
		const baseY = anchor ? anchor.y + 100 : 350;
		[[0, 0], [160, -60], [-120, 90], [80, 150]].forEach(([dx, dy]) => Animals.add(new Hare(baseX + dx, baseY + dy)));
	}

	/** Временно: подселяем волка неподалёку от зайцев, если на карте волков нет */
	private static spawnDemoWolf(): void {
		if (Animals.all.some(a => a instanceof Wolf)) {
			return;
		}
		Wolf.init();
		const hare = Animals.all.find(a => a instanceof Hare);
		const baseX = hare ? hare.x + 550 : 1000;
		const baseY = hare ? hare.y - 50 : 300;
		Animals.add(new Wolf(baseX, baseY));
	}

	private static go(millisecondsFromStart: number) : void{
		if(Game.isPaused){
			this._animationId = 0;
			return;
		}

		//проверка что все изображения загружены - иначе будет краш хрома
		if(this._primaryImages.some(x => !x.complete)){
			this._animationId = window.requestAnimationFrame(Game.go.bind(this));
			return;
		}

		if(!Game.lastDrawTime){
			Game.lastDrawTime = millisecondsFromStart - 10;
		}

		let drawsDiffMs = millisecondsFromStart - Game.lastDrawTime; //сколько времени прошло с прошлой прорисовки
		if(drawsDiffMs > 100) { //защита от долгого отсутствия
			drawsDiffMs = 100;
		}

		///** logics **//
		Camera.update(drawsDiffMs, Game.isPaused, Game.isBlockMouseLogic, MapEditor.isDraggingObject, MapEditor.isActive);
		Game.mouseLogic(drawsDiffMs); //логика обработки мыши
		Mouse.isLeftUp = false;
		
		Labels.logic(drawsDiffMs);

		AnimationsSystem.logic();

		// In Map Editor we keep rendering, but avoid applying gameplay logic.
		if (!MapEditor.isActive) {
			Resources.logic(drawsDiffMs);
			Animals.logic(drawsDiffMs, Resources.allCollected, Resources.allMined);
			AnimalsStorage.logic(drawsDiffMs);
			Units.logic(drawsDiffMs);
		}

        Cursor.logic(drawsDiffMs);

		//FPS.counting();

		Game.drawAll(millisecondsFromStart, drawsDiffMs);

        window.requestAnimationFrame(Game.go.bind(this));
	}

	private static mouseLogic(drawsDiffMs: number) : void {
		if((Game.isBlockMouseLogic || !Mouse.x || !Mouse.y) && !MapEditor.isActive){
			return;
		}

		// reset cursor overlays (will be re-set by hovered objects)
		Cursor.clearCursorProgress();

		//при изменении размера canvas, мы должны масштабировать координаты мыши
		const screenX = Mouse.canvasX;
		const screenY = Mouse.canvasY;
		const worldX = Camera.screenToWorldX(screenX);
		const worldY = Camera.screenToWorldY(screenY);
		// пока канвас не размечен (clientWidth = 0), координаты мыши — NaN, а getImageData с NaN роняет игровой цикл
		let alpha = Number.isFinite(screenX) && Number.isFinite(screenY)
			? Draw.ctx.getImageData(screenX, screenY, 1, 1).data[3] //pixel alpha
			: 0;
		let isHoverFound = alpha > 200; //если какой-либо объект находится под курсором (минимум 179 - затемнение фона)

		if(MapEditor.isActive){
			MapEditor.handleMouse(worldX, worldY);
			Mouse.isClick = false;
			Mouse.isRightClick = false;
			return;
		}

		// открыто окно строения — игра не реагирует на мышь, курсор обычный
		if(Buildings.selected){
			Cursor.setCursor(Cursor.default);
			Mouse.isClick = false;
			Mouse.isRightClick = false;
			return;
		}

		if(Buildings.handleMouse(worldX, worldY, Mouse.isClick, Mouse.isRightClick)){
			Cursor.setCursor(Cursor.default);
			Mouse.isClick = false;
			Mouse.isRightClick = false;
			return;
		}

		// рамка выделения жителей (ЛКМ зажата на пустом месте)
		if(Units.handleBox()){
			Mouse.isClick = false;
			Mouse.isRightClick = false;
			return;
		}

		// жители: выделение и приказы
		if(Units.handleMouse(worldX, worldY, Mouse.isClick, Mouse.isRightClick)){
			Mouse.isClick = false;
			Mouse.isRightClick = false;
			return;
		}

		// клик по строению открывает его окно (если поверх него не дерево, стоящее ближе к камере)
		const building = Buildings.getBuildingAt(worldX, worldY);
		if(building && !Resources.allMined.some(r =>
			r.y + r.height > building.footprint.bottom
			&& worldX > r.x && worldX < r.x + r.width && worldY > r.y && worldY < r.y + r.height
			&& r.containsPoint(worldX - r.x, worldY - r.y))){
			Cursor.setPointer();
			if(Mouse.isClick){
				Buildings.select(building);
			}
			Mouse.isClick = false;
			Mouse.isRightClick = false;
			return;
		}

        let isCursorChanged = false;

		if(!isCursorChanged){
			isCursorChanged = Animals.mouseLogic(worldX, worldY, Mouse.isClick, isHoverFound);
		}

		if(!isCursorChanged){
			isCursorChanged = Resources.mouseLogic(worldX, worldY, Mouse.isClick, isHoverFound);
		}

		if(!isCursorChanged){
			Cursor.setCursor(Cursor.default);
			if(Mouse.isClick){
				Units.startBox(); //ЛКМ на пустом месте — начинаем рамку выделения жителей
			}
		}

		Mouse.isClick = false;
		Mouse.isRightClick = false;
	}

	private static onKeyDown(event: KeyboardEvent) : void{
		Keypad.isEnter = true;
		const key = event.key;
		const code = event.code;

		if(MapEditor.isActive){
			switch(true){
				case key === 'Escape' || key === 'Esc' || code === 'Escape':
					if (MapEditor.handleEscape()) {
						Keypad.isEnter = false;
						return;
					}
					break;
				case key === 'Delete' || key === 'Del' || code === 'Delete':
					MapEditor.handleDelete();
					Keypad.isEnter = false;
					return;
				// code, а не key — чтобы работало и в русской раскладке
				case (event.ctrlKey || event.metaKey) && !event.shiftKey && code === 'KeyZ':
					event.preventDefault();
					MapEditor.undo();
					Keypad.isEnter = false;
					return;
			}
		}

		if(Buildings.selected && !Game.isPaused && (key === 'Escape' || key === 'Esc' || code === 'Escape')){
			Buildings.select(null);
			Keypad.isEnter = false;
			return;
		}

		if(Units.hasSelection && !Game.isPaused && (key === 'Escape' || key === 'Esc' || code === 'Escape')){
			Units.select(null);
			Keypad.isEnter = false;
			return;
		}

		if(Buildings.isPlacing && !Game.isPaused && (key === 'Escape' || key === 'Esc' || code === 'Escape')){
			Buildings.cancelPlacing();
			Keypad.isEnter = false;
			return;
		}

		switch(true){
			case key === 'Escape' || key === 'Esc' || code === 'Escape':
				if(!Game.isPaused){
					Game.pause();
				}
				else{
					Game.continue();
					Menu.hide();
				}
			break;
		}
		Keypad.isEnter = false;
	}

	private static drawAll(millisecondsFromStart: number, drawsDiffMs: number) : void{
		// Background layer (floor/grass)
		Draw.clearBackground();
		if (Draw.backgroundCtx) {
			// фон → декали под поверхностью → поверхность земли → декали над поверхностью
			Ground.drawBackground(Draw.backgroundCtx);
			Camera.beginWorldFor(Draw.backgroundCtx);
			Floor.draw(Draw.backgroundCtx, true);
			Camera.endWorldFor(Draw.backgroundCtx);
			Ground.draw(Draw.backgroundCtx); // в экранных координатах
			Camera.beginWorldFor(Draw.backgroundCtx);
			Floor.draw(Draw.backgroundCtx, false);
			Camera.endWorldFor(Draw.backgroundCtx);
		}

		Draw.clear(); //очищаем холст

		Camera.beginWorld();
		// Draw all world objects (resources + animals) in one Y-sorted list
		const worldObjects = [
			...Resources.allMined,
			...Animals.all,
			...(MapEditor.isActive ? [] : Buildings.all), // в редакторе карты строения не показываем
			...(MapEditor.isActive ? [] : Units.villagers),
		];
		const occluders = [...Resources.allMined, ...(MapEditor.isActive ? [] : Buildings.all)];
		const movers = [...Animals.all, ...(MapEditor.isActive ? [] : Units.villagers)];
		Occlusion.update(occluders, movers, drawsDiffMs);
		worldObjects
			.sort((a, b) => (a.y + a.height) - (b.y + b.height))
			.forEach(obj => Occlusion.drawWithAlpha(obj, () => obj.draw(drawsDiffMs)));
		Resources.allCollected.forEach(obj => obj.draw(drawsDiffMs));
		if(!MapEditor.isActive){
			Arrows.draw();
		}
		AnimationsSystem.draw(drawsDiffMs);
		if (!MapEditor.isActive) {
			Buildings.drawPlacement();
		}
		Labels.draw();
		MapEditor.draw();
		Camera.endWorld();

        if (!MapEditor.isActive) {
            Units.drawBox();
        }
        Cursor.draw(drawsDiffMs);
	
		if (Game.isPaused){
			Draw.drawBlackout(); //затемняем фон
		}
        
        Draw.drawBackgroundBlackout();

		Game.lastDrawTime = millisecondsFromStart;
	}

	
	/** Поставить игру на паузу */
	static pause() : void{
		if(!Game.isWasInit || Game.isPaused){
			return;
		}

		Cursor.setCursor(Cursor.default);
		Game.isBlockMouseLogic = true;
		Camera.setInputState(true, true);
		cancelAnimationFrame(this._animationId);
		this._animationId = 0;
		Game.isPaused = true;
		Menu.show();
		Game.drawAll(0, 0);
		AudioSystem.pauseSounds();
	}

	/** Продолжить игру */
	static continue() : void{
		if(!Game.isWasInit){
			return;
		}

		if(Game.isPaused){
			AudioSystem.resumeSounds();
		}

		Game.isPaused = false;
		Game.lastDrawTime = 0;
		Camera.setInputState(false, false);
		if(!this._animationId)
		this._animationId = window.requestAnimationFrame(Game.go.bind(this));
		Mouse.isClick = false;
		Game.isBlockMouseLogic = false;
	}
}