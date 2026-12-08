import {Draw} from './Draw';
import {AudioSystem} from './AudioSystem';
import {NightMusic} from './NightMusic';
import {AnimationsSystem} from './AnimationsSystem';
import {Camera} from './Camera';

import {Labels} from '../labels/Labels';

import {Mouse} from '../gamer/Mouse';
import {Keypad} from '../gamer/Keypad';
import {Cursor} from '../gamer/Cursor';
import {Gamer} from '../gamer/Gamer';

import {Resources} from '../resources/Resources';
import {MapStorage} from '../resources/MapStorage';
import { Planting } from '../resources/Planting';
import {MapEditor} from './MapEditor';
import {Occlusion} from './Occlusion';
import {Sandbox} from './Sandbox';
import {Lighting} from './Lighting';

import {Menu} from '../../reactApp/components/Menu/Menu';
import { Animal } from '../animals/Animal';
import { Animals } from '../animals/Animals';
import { AnimalsStorage } from '../animals/AnimalsStorage';
import { Hare } from '../animals/Hare';
import { SmokeSpiders } from '../animals/SmokeSpiders';
import { Wolf } from '../animals/Wolf';
import { Ground } from '../floor/Ground';
import { Trails } from '../floor/Trails';
import { SmokeSpider } from '../animals/SmokeSpider';
import { Buildings } from '../buildings/Buildings';
import { Building } from '../buildings/Building';
import { ResourceCollected } from '../resources/collected/ResourceCollected';
import { Units } from '../units/Units';
import { Villager } from '../units/Villager';
import { Arrows } from '../units/Arrows';
import { CreatureInfo } from '../gamer/CreatureInfo';
import { Heroes } from '../units/heroes/Heroes';
import { PlantInfo } from '../gamer/PlantInfo';
import { TabSync } from './TabSync';
import { GameClock } from './GameClock';
import { TestMode } from './TestMode';



/** Система управления игрой - единичный статичный экземпляр */
export class Game {

	static isPaused: boolean = false;
	/** Пауза времени (пробел): мир стоит, но можно выделять жителей и отдавать приказы */
	static isTimePaused: boolean = false;
	private static _timePauseListeners = new Set<(isPaused: boolean) => void>();
	static isWasInit: boolean = false; //инициализация уже была?

	static lastDrawTime: number = 0; //время последней отрисовки (нужно для высчита drawsDiffMs)

	static isBlockMouseLogic: boolean = false; //if user's mouse enter to interface buttons (menu/shop/nextWave)

	private static _primaryImages: HTMLImageElement[] = [];  // изображения (кроме курсоров) загрузку которых нужно дождаться перед началом игры
	/** ЛКМ нажата с курсором-луком/мечом или на жителе/волке — карту до отпускания не двигаем */
	private static isPanBlockedByCursor: boolean = false;
	private static wasLeftDown: boolean = false;
	private static _animationId: number = 0; //техническая переменная для браузера

	/**
	 * Вкладка песочницы или редактора карты: у неё свой мир. Сохранение игры она не читает и не пишет,
	 * в синхронизации вкладок (TabSync) не участвует — иначе усыпляет открытую рядом игру и подменяет её состояние
	 */
	static isOwnWorldTab: boolean = false;

	/** Инициализация игры */
	static init(canvas: HTMLCanvasElement, backgroundCanvas: HTMLCanvasElement | null = null, isLoadResources: boolean = true, isOwnWorldTab: boolean = false): void{
		Game.isWasInit = true;
		Game.isOwnWorldTab = isOwnWorldTab;
		Game.isPaused = true;
		Game.setTimePaused(false);
		Game.isBlockMouseLogic = false;
		Game.lastDrawTime = 0;

		Cursor.init();
		Cursor.setCursor(Cursor.default);

		Draw.init(canvas, backgroundCanvas);
		Lighting.init();
		Camera.reset();
		Camera.loadSavedView(); // вернуться туда, где смотрели перед закрытием/обновлением вкладки
		Camera.isSaveViewEnabled = !isOwnWorldTab; // песочница и редактор не сдвигают сохранённый вид игры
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
			if (!isOwnWorldTab) { //мир песочницы/редактора загружает сама страница
				MapStorage.loadSavedToResources();
				Planting.loadSaved(); //деревья и кусты, посаженные игроком
				Game.spawnDemoHares();
				Game.spawnDemoWolf();
				AnimalsStorage.loadSaved(); //место и здоровье зверей из прошлой игры (вместо зверей с карты)
				Buildings.loadSaved();
				Units.loadSaved();
				Trails.loadSaved();
			}
			else {
				Trails.reset(); //у песочницы и редактора свои тропинки, не сохраняются
			}
			Menu.loadSelectSound();
			
			this._primaryImages = [];
            //TODO: механизм загрузки карты

			// игра открыта в нескольких вкладках: логика идёт только в активной, спящие при переключении перечитывают сохранение.
			// Песочница и редактор в этом не участвуют: они всегда активны и сохраняют только своё
			if (!isOwnWorldTab && !TestMode.isActive) { //тест живёт в памяти, другие вкладки не трогает
				TabSync.init(Game.saveState, Game.reloadState);
				window.removeEventListener('storage', Game.onStorage);
				window.addEventListener('storage', Game.onStorage);
			}
		}

		document.removeEventListener('keydown', Game.onKeyDown);
		document.addEventListener('keydown', Game.onKeyDown);

		if(this._animationId === 0 && this._primaryImages.length){
			Game.requestFrame();
		}
	}

	/**
	 * Запросить следующий кадр игрового цикла. Цикл всегда один: прежний запрос отменяется,
	 * иначе после pause/continue или повторного init (React StrictMode, смена страниц) крутятся два цикла —
	 * время мира идёт вдвое быстрее (еда тратится, юниты ходят быстрее)
	 */
	private static requestFrame(): void {
		if (Game._animationId) {
			window.cancelAnimationFrame(Game._animationId);
		}
		Game._animationId = window.requestAnimationFrame(Game.go);
	}

	private static _mapReloadTimer: number = 0;

	/**
	 * В редакторе карты (в другой вкладке) сохранили карту: звери в игре сбрасываются на карту (AnimalsStorage.reset),
	 * поэтому открытая игра перечитывает мир — иначе её очередное сохранение вернуло бы старых зверей
	 */
	private static onStorage(event: StorageEvent): void {
		if (event.storageArea !== window.localStorage || !MapStorage.isSavedMapKey(event.key)) {
			return;
		}
		window.clearTimeout(Game._mapReloadTimer); //карта и поверхность пишутся подряд — перечитываем один раз
		Game._mapReloadTimer = window.setTimeout(() => {
			Units.save(); //жители — свои, свежие (зверей не сохраняем: их сбросил редактор)
			Game.reloadState();
		}, 0);
	}

	/** Записать в localStorage всё, что сохраняется периодически (перед тем как вкладка уснёт) */
	private static saveState(): void {
		Units.save();
		AnimalsStorage.save();
		Trails.save();
	}

	/** Перечитать состояние игры из localStorage (пока вкладка спала, играли в другой) */
	static reloadState(): void {
		if (MapEditor.isActive || Sandbox.isActive || Game.isOwnWorldTab) {
			return; // редактор и песочница работают со своим миром
		}
		Buildings.select(null);
		Buildings.init();
		Units.init();
		Labels.init();
		Resources.clear();
		Animals.init();
		AnimalsStorage.init();
		MapStorage.loadSavedToResources();
		Planting.loadSaved();
		Game.spawnDemoHares();
		Game.spawnDemoWolf();
		AnimalsStorage.loadSaved();
		Buildings.loadSaved();
		Units.loadSaved();
		Trails.loadSaved();
		Game.lastDrawTime = 0;
		if (Game.isPaused) {
			Game.drawAll(0, 0);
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
		Game._animationId = 0; //этот кадр уже наступил
		if(Game.isPaused){
			return;
		}

		//проверка что все изображения загружены - иначе будет краш хрома
		if(Game._primaryImages.some(x => !x.complete)){
			Game.requestFrame();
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
		if (!Sandbox.isActive && !MapEditor.isActive) {
			Units.updateCameraKeys(); //при выделении WASD ведут юнитов, а не камеру
		}
		// в игре ЛКМ, нажатая с курсором-луком или мечом (прицел на зверя/монстра) или на жителе/домашнем волке (выбор), карту не двигает — это удар, а не перетаскивание;
		// курсор берём в момент нажатия и держим запрет до отпускания. В редакторе карты — как раньше
		if (!Mouse.isLeftDown) {
			if (Game.isPanBlockedByCursor && Mouse.isLeftUp) {
				Mouse.isLeftClick = true; //карта не двигалась — отпускание засчитываем кликом при любом сдвиге мыши
			}
			Game.isPanBlockedByCursor = false;
		}
		else if (!Game.wasLeftDown) {
			Game.isPanBlockedByCursor = !MapEditor.isActive
				&& (Cursor.customCursor === Cursor.bow || Cursor.customCursor === Cursor.sword || Game.isUnitUnderMouse());
		}
		Game.wasLeftDown = Mouse.isLeftDown;
		// в игре сдвиг мыши до GAME_CLICK_THRESHOLD — ещё клик, карта не двигается; в редакторе карты прежние пороги
		const clickThreshold = MapEditor.isActive ? Mouse.DRAG_THRESHOLD : Mouse.GAME_CLICK_THRESHOLD;
		Mouse.leftClickThreshold = clickThreshold;
		Camera.update(drawsDiffMs, Game.isPaused, Game.isBlockMouseLogic, MapEditor.isDraggingObject || Game.isPanBlockedByCursor, true, MapEditor.isActive,
			MapEditor.isActive ? Camera.PAN_THRESHOLD : clickThreshold);
		if (Sandbox.isActive) {
			drawsDiffMs = Sandbox.scaleTime(drawsDiffMs); //скорость/пауза времени песочницы (камера — по реальному)
		}
		else if (Game.isTimePaused && !MapEditor.isActive) {
			drawsDiffMs = 0; //пауза на пробел: время мира стоит, камера и мышь работают
		}
		GameClock.advance(drawsDiffMs);
		if (TabSync.isActive || MapEditor.isActive || Sandbox.isActive) {
			Game.mouseLogic(drawsDiffMs); //логика обработки мыши
		}
		else {
			Game.resetMouseClicks(); // спящая вкладка: клики не обрабатываем
		}
		Mouse.isLeftUp = false;
		
		Labels.logic(drawsDiffMs);
		Lighting.logic(drawsDiffMs, !Sandbox.isActive, MapEditor.isActive); //в игре день и ночь сменяются сами
		NightMusic.logic(!MapEditor.isActive && (TabSync.isActive || Sandbox.isActive)); //ночью играет музыка (в спящей вкладке — нет)

		AnimationsSystem.logic();

		// In Map Editor we keep rendering, but avoid applying gameplay logic.
		// Спящая вкладка (игра открыта и в другой) логику не считает — ждёт переключения на себя.
		if (Sandbox.isActive) {
			Resources.logic(drawsDiffMs);
			if (Sandbox.isLiveNight) {
				SmokeSpiders.logic(drawsDiffMs); //«Живая ночь» — ночью приходят дымные пауки
			}
			Animals.logic(drawsDiffMs, Resources.allCollected, Resources.allMined);
			Units.logic(drawsDiffMs);
			Buildings.logic(drawsDiffMs);
			Trails.logic(drawsDiffMs, Game.trailWalkers());
			Sandbox.logic(drawsDiffMs);
		}
		else if (!MapEditor.isActive && TabSync.isActive) {
			Resources.logic(drawsDiffMs);
			SmokeSpiders.logic(drawsDiffMs); //ночью приходят дымные пауки
			Animals.logic(drawsDiffMs, Resources.allCollected, Resources.allMined);
			AnimalsStorage.logic(drawsDiffMs);
			Units.logic(drawsDiffMs);
			Buildings.logic(drawsDiffMs);
			Units.keyControl(drawsDiffMs, !Game.isPaused && !Game.isTimePaused);
			Trails.logic(drawsDiffMs, Game.trailWalkers());
			CreatureInfo.logic();
		}

        Cursor.logic(drawsDiffMs);

		//FPS.counting();

		Game.drawAll(millisecondsFromStart, drawsDiffMs);

		Game.requestFrame();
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
			? Draw.getPickAlpha(screenX, screenY) //pixel alpha
			: 0;
		let isHoverFound = alpha > 200; //если какой-либо объект находится под курсором (минимум 179 - затемнение фона)

		if(MapEditor.isActive){
			MapEditor.handleMouse(worldX, worldY);
			Game.resetMouseClicks();
			return;
		}

		if(Sandbox.isActive){
			Sandbox.handleMouse(worldX, worldY, Mouse.isLeftClick, Mouse.isRightClick);
			Game.resetMouseClicks();
			return;
		}

		// в игре ЛКМ-клик засчитывается при отпускании без сдвига (зажатая ЛКМ двигает карту)
		const isClick = Mouse.isLeftClick;

		// открыто окно строения или существа — игра не реагирует на мышь, курсор обычный
		if(Buildings.selected || CreatureInfo.target || PlantInfo.target || Heroes.isStatueDialogOpen || Heroes.needsChoice){
			Cursor.setCursor(Cursor.default);
			Game.resetMouseClicks();
			return;
		}

		// пауза на пробел: только окна информации, приказы жителям и движение карты — стройка и клики по миру не работают
		if(!Game.isTimePaused && Buildings.handleMouse(worldX, worldY, isClick, Mouse.isRightClick)){
			Cursor.setCursor(Cursor.default);
			Game.resetMouseClicks();
			return;
		}

		// ПКМ-клик по жителю или животному — окно информации о нём, по строению — окно строения
		if(Mouse.isRightClick){
			const creature = Units.getAt(worldX, worldY) ?? Animals.getAt(worldX, worldY);
			if(creature){
				CreatureInfo.open(creature);
				Game.resetMouseClicks();
				return;
			}
			const rightClicked = Game.getBuildingUnderCursor(worldX, worldY);
			if(rightClicked){
				Buildings.select(rightClicked);
				Game.resetMouseClicks();
				return;
			}
			const plantClicked = Resources.getPlantAt(worldX, worldY);
			const plantType = plantClicked && Planting.typeOf(plantClicked);
			if(plantType){
				PlantInfo.open(plantType);
				Game.resetMouseClicks();
				return;
			}
		}

		// ПКМ-клик по пустому месту снимает выделение жителей
		if(Mouse.isRightClick && Units.hasSelection){
			Units.select(null);
			Game.resetMouseClicks();
			return;
		}

		// рамка выделения жителей: Ctrl + зажатая ЛКМ
		if(Mouse.isCtrlLeftPress){
			Units.startBox();
		}
		if(Units.handleBox()){
			Game.resetMouseClicks();
			return;
		}

		// статуя погибшего героя: клик — окно воскрешения
		if(Heroes.handleMouse(worldX, worldY, isClick)){
			Game.resetMouseClicks();
			return;
		}

		// жители: выделение и приказы
		if(Units.handleMouse(worldX, worldY, isClick)){
			Game.resetMouseClicks();
			return;
		}

		// окно строения открывается только по ПКМ; повреждённое после ночи — молоток: ЛКМ-клик чинит.
		// Строение (если поверх него не дерево, стоящее ближе к камере) перекрывает клики по тому, что за ним
		const building = Game.getBuildingUnderCursor(worldX, worldY);
		if(!Game.isTimePaused && Buildings.playerRepairMouse(building, worldX, worldY, isClick)){
			Game.resetMouseClicks();
			return;
		}
		if(building){
			Cursor.setCursor(Cursor.default);
			Game.resetMouseClicks();
			return;
		}

        let isCursorChanged = Game.isTimePaused;

		if(!isCursorChanged){
			isCursorChanged = Animals.mouseLogic(worldX, worldY, isClick);
		}

		if(!isCursorChanged){
			isCursorChanged = Resources.mouseLogic(worldX, worldY, isClick, isHoverFound);
		}

		if(!isCursorChanged || Game.isTimePaused){
			Cursor.setCursor(Cursor.default);
		}

		Game.resetMouseClicks();
	}

	/** Сброс одноразовых событий мыши после обработки кадра */
	/** Строение под курсором, если поверх него не дерево, стоящее ближе к камере */
	private static getBuildingUnderCursor(worldX: number, worldY: number){
		const building = Buildings.getBuildingAt(worldX, worldY);
		if(!building || Resources.allMined.some(r =>
			r.y + r.height > building.footprint.bottom
			&& worldX > r.x && worldX < r.x + r.width && worldY > r.y && worldY < r.y + r.height
			&& r.containsPoint(worldX - r.x, worldY - r.y))){
			return null;
		}
		return building;
	}

	/** Под курсором житель или домашний волк (нажатие на него — выбор, а не перетаскивание карты) */
	private static isUnitUnderMouse(): boolean {
		const worldX = Camera.screenToWorldX(Mouse.canvasX);
		const worldY = Camera.screenToWorldY(Mouse.canvasY);
		if (!Number.isFinite(worldX) || !Number.isFinite(worldY)) {
			return false;
		}
		return !!Units.getAt(worldX, worldY) || !!Units.getPetAt(worldX, worldY);
	}

	private static resetMouseClicks(): void {
		Mouse.isClick = false;
		Mouse.isRightClick = false;
		Mouse.isLeftClick = false;
		Mouse.isCtrlLeftPress = false;
	}

	private static onKeyDown(event: KeyboardEvent) : void{
		if(Sandbox.isActive){
			return; // клавиши песочницы обрабатывает Sandbox (меню по Esc не открываем)
		}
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

		if(PlantInfo.target && !Game.isPaused && (key === 'Escape' || key === 'Esc' || code === 'Escape')){
			PlantInfo.close();
			Keypad.isEnter = false;
			return;
		}

		if(CreatureInfo.target && !Game.isPaused && (key === 'Escape' || key === 'Esc' || code === 'Escape')){
			CreatureInfo.close();
			Keypad.isEnter = false;
			return;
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

		// R при постройке — повернуть частокол (code — работает и в русской раскладке)
		if(code === 'KeyR' && Buildings.isPlacing && !Game.isPaused && !Game.isTyping(event)){
			Buildings.rotatePlacing();
			Keypad.isEnter = false;
			return;
		}

		if(code === 'Space' && !MapEditor.isActive && !Game.isPaused && !Game.isTyping(event)){
			event.preventDefault(); // не нажимать кнопку в фокусе и не прокручивать страницу
			if(!event.repeat){
				Game.setTimePaused(!Game.isTimePaused);
			}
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

	private static isTyping(event: KeyboardEvent): boolean {
		const t = event.target as HTMLElement | null;
		return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
	}

	/** Включить/выключить паузу времени (пробел) */
	static setTimePaused(isPaused: boolean): void {
		if (Game.isTimePaused === isPaused) {
			return;
		}
		Game.isTimePaused = isPaused;
		Game._timePauseListeners.forEach(listener => listener(isPaused));
	}

	static subscribeTimePause(listener: (isPaused: boolean) => void): () => void {
		Game._timePauseListeners.add(listener);
		listener(Game.isTimePaused);
		return () => { Game._timePauseListeners.delete(listener); };
	}

	/** Кто вытаптывает тропинки: живые жители на земле и звери (дымные пауки парят — не топчут) */
	private static trailWalkers(): Array<{ key: object; footX: number; footY: number; weight: number }> {
		const walkers: Array<{ key: object; footX: number; footY: number; weight: number }> = [];
		Units.villagers.forEach(v => {
			if (!v.isDead && !v.isOnTower) {
				walkers.push({ key: v, footX: v.footX, footY: v.footY, weight: 1 });
			}
		});
		Animals.all.forEach(a => {
			if (!a.isDead && !a.isDowned && !a.isRemoved && !(a instanceof SmokeSpider)) {
				walkers.push({ key: a, footX: a.footX, footY: a.footY, weight: a instanceof Hare ? 0.4 : 1 });
			}
		});
		return walkers;
	}

	/** Ключ сортировки по глубине: у строений — низ основания, у остальных — низ картинки */
	private static depthY(obj: { y: number; height: number }): number {
		if (obj instanceof Building) return obj.sortY;
		if (obj instanceof Villager) return obj.sortY; //на вышке — перед вышкой
		if (obj instanceof ResourceCollected && obj.sortY !== null) return obj.sortY;
		return obj.y + obj.height;
	}

	private static drawAll(millisecondsFromStart: number, drawsDiffMs: number) : void{
		// Background layer (поверхность земли)
		Draw.clearBackground();
		if (Draw.backgroundCtx) {
			Ground.drawBackground(Draw.backgroundCtx);
			Ground.draw(Draw.backgroundCtx); // в экранных координатах
			if (!MapEditor.isActive) {
				Trails.draw(Draw.backgroundCtx); //вытоптанные тропинки — часть земли
			}
		}

		Draw.clear(); //очищаем холст
		const isLit = Lighting.isActive;

		Camera.beginWorld();
		Lighting.beginCapture(); //объекты мира пишут и карты нормалей
		// Draw all world objects (resources + animals) in one Y-sorted list
		const worldObjects = [
			...Resources.allMined,
			...Animals.all,
			...(MapEditor.isActive ? [] : Buildings.all), // в редакторе карты строения не показываем
			...(MapEditor.isActive ? [] : Units.villagers),
			...(MapEditor.isActive ? [] : Heroes.worldObjects), //статуя погибшего героя
		];
		const occluders = [...Resources.allMined, ...(MapEditor.isActive ? [] : Buildings.all)];
		const movers = [...Animals.all, ...(MapEditor.isActive ? [] : Units.villagers.filter(v => !v.isOnTower))]; //стрелок на вышке её не просвечивает
		Occlusion.update(occluders, movers, drawsDiffMs);
		if (!MapEditor.isActive) {
			Buildings.drawGrounds(); //поля — на земле, под всеми
		}
		if (Sandbox.isActive) {
			Sandbox.drawGround();
		}
		if (!MapEditor.isActive) {
			Units.drawOrdersGround(millisecondsFromStart);
		}
		// туши лежат на земле — рисуем их до всех остальных объектов, чтобы живые (и тот, кто ест) были поверх
		const isCarcass = (obj: object) => obj instanceof Animal && obj.isDowned;
		worldObjects
			.filter(isCarcass)
			.sort((a, b) => Game.depthY(a) - Game.depthY(b))
			.forEach(obj => Occlusion.drawWithAlpha(obj, () => obj.draw(drawsDiffMs)));
		if (!MapEditor.isActive) {
			Units.drawCorpses(); //тела погибших жителей лежат на земле
		}
		// собираемые ресурсы (мясо, брёвна, ноша) лежат на земле — всегда под животными и жителями
		// брёвна из дерева сортируются вместе с объектами мира по глубине своего дерева
		const sortedCollected = Resources.allCollected.filter(obj => obj.sortY !== null);
		Resources.allCollected.filter(obj => obj.sortY === null).forEach(obj => obj.draw(drawsDiffMs));
		[...worldObjects, ...sortedCollected]
			.filter(obj => !isCarcass(obj))
			.sort((a, b) => Game.depthY(a) - Game.depthY(b))
			.forEach(obj => Occlusion.drawWithAlpha(obj, () => obj.draw(drawsDiffMs)));
		if(!MapEditor.isActive){
			Arrows.draw();
		}
		Lighting.endCapture();
		Camera.endWorld();

		if (isLit) {
			// ночь: освещённый кадр — в WebGL-холст под основным; основной холст остаётся под интерфейс
			Lighting.render();
			Draw.savePickLayer();
			Draw.clear();
		}
		else {
			Lighting.hide();
			Draw.dropPickLayer();
		}

		// интерфейс в мире (не освещается)
		Camera.beginWorld();
		AnimationsSystem.draw(drawsDiffMs); //вспышки (взрыв энергии) светятся сами — ночью не затемняются
		if(!MapEditor.isActive){
			Heroes.drawOverlay(); //заклинания героев, сияние статуи, вспышка воскрешения
			Units.drawOrdersArrows(millisecondsFromStart);
			Buildings.drawPlacement();
			// радиус стрельбы вышки: окно вышки (ПКМ), выделенная в песочнице или вышка под курсором при постройке
			const ghost = Buildings.placingGhost;
			const picked = Sandbox.isActive ? Sandbox.selectedBuilding : Buildings.selected; //в песочнице — своё выделение
			const tower = picked?.type.watchtower ? picked
				: ghost?.type.watchtower ? ghost.type.create(ghost.col, ghost.row) : null;
			if (tower) {
				Villager.drawTowerRange(tower);
			}
		}
		Labels.draw();
		MapEditor.draw();
		if (Sandbox.isActive) {
			Sandbox.drawOverlay();
		}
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
		NightMusic.pause();
	}

	/** Продолжить игру */
	static continue() : void{
		if(!Game.isWasInit){
			return;
		}

		if(Game.isPaused){
			AudioSystem.resumeSounds();
			NightMusic.resume();
		}

		Game.isPaused = false;
		Game.lastDrawTime = 0;
		Camera.setInputState(false, false);
		if(!Game._animationId){
			Game.requestFrame();
		}
		Mouse.isClick = false;
		Game.isBlockMouseLogic = false;
	}
}