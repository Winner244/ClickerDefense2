import * as Tone from 'tone';

import {Draw} from "./Draw";
import {Camera} from "./Camera";

import {Helper} from "../helpers/Helper";

import AudioIIRFilter from "../../models/AudioIIRFilter";

/** Система управления звуком - единичный статичный класс */
export class AudioSystem{
	public static soundVolume: number = 100; //общий уровень звука эффектов (0 - min, 100 - max)
	public static musicVolume: number = 100; //общий уровень звука фоновой музыки (0 - min, 100 - max)

	private static _clampPercent(value: number): number {
		if (!Number.isFinite(value)) {
			return 100;
		}
		return Math.max(0, Math.min(100, value));
	}

	// Tone.Player.volume is in decibels, so convert from percent (linear amplitude).
	private static _percentToDecibels(percent: number, minDb: number = -60): number {
		const clamped = AudioSystem._clampPercent(percent);
		if (clamped <= 0) {
			return minDb;
		}
		return Math.max(minDb, 20 * Math.log10(clamped / 100));
	}

	private static _isEnabled: boolean = sessionStorage.getItem('AudioSystem.isEnabled') != 'false'; //включена/отключена система?
	public static set isEnabled(value: boolean){
		this._isEnabled = value;
		sessionStorage.setItem('AudioSystem.isEnabled', value + ''); 
	}
	public static get isEnabled(): boolean{
		return this._isEnabled && !document.hidden; 
	}

	public static iirFilters = {
		low: new AudioIIRFilter(
			[0.0042681742, 0.0025363483, 0.0042681742], 
			[1.0317185917, -1.9999273033, 0.9682814083])
	}

	private static readonly _context = new AudioContext();
	private static readonly _buffers: any = {};
	private static readonly _waveForms: OscillatorType[] = ['sine', 'square', 'sawtooth', 'triangle'];
	private static readonly _iirFiltersBuilded = Object.values(AudioSystem.iirFilters).map(x => AudioSystem._context.createIIRFilter(x.feedforward, x.feedback));

	private static _soundsForPause: Tone.Player[] = [];

	public static load(pathToAudioFile: string): Promise<AudioBuffer> {
		return this._load(pathToAudioFile);
	}

	private static _load(pathToAudioFile: string): Promise<AudioBuffer> {
		return new Promise((done, fail) => {
			var buffer = AudioSystem._buffers[pathToAudioFile];
			if(buffer){
				done(buffer);
				return;
			}
		
			//load audio file
			var request = new XMLHttpRequest();
			request.open('GET', pathToAudioFile, true); 
			request.responseType = 'arraybuffer';
			request.onload = function() {
				AudioSystem._context.decodeAudioData(request.response, 
					function(buffer) {
						AudioSystem._buffers[pathToAudioFile] = buffer;
						done(buffer);
					}, 
					function(err) { 
						console.error('error of decoding audio file: ' + pathToAudioFile, err); 
						fail(err);
					});
			};
			request.onerror = function(err){
				console.error('error of loading audio file: ' + pathToAudioFile, err); 
				fail(err);
			};
			request.send();
		});
	}


	public static playRandomV(x: number, arrayPathesToAudioFiles: string[], volume: number, isMusic: boolean = false, speed: number = 1, isUseBiquadFilterRandom = false): void {
		if (!AudioSystem.isEnabled){
			return;
		}

		const i = Helper.getRandom(0, arrayPathesToAudioFiles.length - 1);
		AudioSystem.play(x, arrayPathesToAudioFiles[i], volume, speed, isUseBiquadFilterRandom, isMusic ? true : false, 0, 0, isMusic);
	}
	public static playRandom(x: number, arrayPathesToAudioFiles: string[], volumes: number[], isMusic: boolean = false, speed: number = 1, isUseBiquadFilterRandom = false): void {
		if (!AudioSystem.isEnabled){
			return;
		}

		const i = Helper.getRandom(0, arrayPathesToAudioFiles.length - 1);
		AudioSystem.play(x, arrayPathesToAudioFiles[i], volumes[i], speed, isUseBiquadFilterRandom, isMusic ? true : false, 0, 0, isMusic);
	}

	public static playMusic(
		pathToAudioFile: string,
		volume: number = 100, 
		delayStartingSeconds: number = 0): Promise<Tone.Player|null>
	{
		return this.play(-1, pathToAudioFile, volume, 1, false, true, delayStartingSeconds, 0, true);
	}

	/** Сколько px за краем экрана звук затухает от 50% до 0% */
	static readonly OFFSCREEN_FADE_PX: number = 100;

	/**
	 * Множитель громкости (0..1) по положению источника на экране:
	 * центр экрана — 1, край экрана — 0.5, за экраном линейно гаснет до 0 за OFFSCREEN_FADE_PX.
	 */
	static getSpatialFactor(screenX: number, screenY: number): number {
		const w = Draw.canvas?.width || 0;
		const h = Draw.canvas?.height || 0;
		if (w <= 0 || h <= 0 || !Number.isFinite(screenX) || !Number.isFinite(screenY)) {
			return 1;
		}

		const outX = Math.max(0, -screenX, screenX - w);
		const outY = Math.max(0, -screenY, screenY - h);
		if (outX > 0 || outY > 0) {
			const outside = Math.hypot(outX, outY);
			return Math.max(0, 0.5 * (1 - outside / AudioSystem.OFFSCREEN_FADE_PX));
		}

		const halfW = w / 2;
		const halfH = h / 2;
		const d = Math.max(Math.abs(screenX - halfW) / halfW, Math.abs(screenY - halfH) / halfH); //0 — центр, 1 — край
		return 1 - 0.5 * d;
	}

	/** Звук из точки мира: громкость зависит от удалённости от центра экрана, панорама — от положения по X */
	public static playAt(
		worldX: number,
		worldY: number,
		pathToAudioFile: string,
		volume: number = 100,
		speed: number = 1,
		isUseBiquadFilterRandom = false): Promise<Tone.Player|null>
	{
		const z = Camera.zoom;
		const screenX = (worldX - Camera.x) * z;
		const screenY = (worldY - Camera.y) * z;
		const factor = AudioSystem.getSpatialFactor(screenX, screenY);
		if (factor <= 0) {
			return Promise.resolve(null);
		}
		return AudioSystem.play(screenX, pathToAudioFile, volume * factor, speed, isUseBiquadFilterRandom);
	}

	public static play(
		x: number,
		pathToAudioFile: string, 
		volume: number = 100,
		speed: number = 1, 
		isUseBiquadFilterRandom = false, 
		isUseAutoPauseAndResume: boolean = false, 
		delayStartingSeconds: number = 0, 
		offsetStartingSeconds: number = 0,
		isMusic: boolean = false,
		isCycling: boolean = false,
		stopCallback: (source: Tone.Player) => boolean = () => true): Promise<Tone.Player|null>
	{
		if (!AudioSystem.isEnabled){
			return new Promise(done => done(null));
		}

		const volumeSettingsPercent = isMusic
			? AudioSystem.musicVolume
			: AudioSystem.soundVolume;

		const finalVolumePercent = AudioSystem._clampPercent(volume) * AudioSystem._clampPercent(volumeSettingsPercent) / 100;

		return this._load(pathToAudioFile)
			.then(buffer => AudioSystem._play(x, buffer, finalVolumePercent, speed, isUseBiquadFilterRandom, delayStartingSeconds, offsetStartingSeconds))
			.then(source => {
				if(!source){
					return null;
				}

				if(isCycling){
					source.autostart = true;
					(<any>source).isCycling = true;
				}

				if(isUseAutoPauseAndResume){
					(<any>source).startedAt = this._context.currentTime + delayStartingSeconds;
					this._soundsForPause.push(source);
					source.onstop = () => {
						var isContinue = stopCallback(source);
						if(isCycling && source.autostart && isContinue){
							source.start(delayStartingSeconds, offsetStartingSeconds);
						}
						else{
							this._soundsForPause = this._soundsForPause.filter(x => x != source);
						}
					};
				}
				else if(isCycling){
					source.onstop = () => {
						var isContinue = stopCallback(source);
						if(source.autostart && isContinue){
							source.start(delayStartingSeconds, offsetStartingSeconds);
						}
					};
				}

				return source;
			});
	}

	private static _play(
		x: number, 
		buffer: AudioBuffer, 
		volumePercent: number, 
		speed: number, 
		isUseBiquadFilterRandom = false, 
		delayStartingSeconds: number = 0, 
		offsetSeconds: number = 0) : Tone.Player
	{
		const context = this._context;

		let pannerValue = x == -1
			? 0
			: Math.min(1, Math.max(-1, x / Draw.canvas.width * 2 - 1));
		if (!Number.isFinite(pannerValue)) {
			pannerValue = 0;
		}

		
		const sourceTone = new Tone.Player(buffer);
		const gainValue = AudioSystem._clampPercent(volumePercent) / 100;
		const gain = new Tone.Gain(Number.isFinite(gainValue) ? gainValue : 1);
		const panner = new Tone.Panner(pannerValue);
		
		if(isUseBiquadFilterRandom) {
			const biquadFilter = this._getRandomBiquadFilter(context);
			const option = {
				frequency: biquadFilter.frequency.value,
				Q: biquadFilter.Q.value,
				type:  biquadFilter.type,
				gain: biquadFilter.gain.value,
			};
			//const distortion = new Tone.Distortion(0.5);
			//sourceTone.chain(new Tone.BiquadFilter(option), distortion, Tone.Destination);
			sourceTone.chain(new Tone.BiquadFilter(option), gain, panner, Tone.Destination);
		}
		else{
			sourceTone.chain(gain, panner, Tone.Destination);
		}

		sourceTone.playbackRate = Math.max(0.1, speed);
		// Volume is controlled via the Gain node (linear 0..1)
		sourceTone.start("+" + delayStartingSeconds, offsetSeconds); 
		return sourceTone;
	}

	private static _getRandomBiquadFilter(context: AudioContext){
		const biquadFilter = context.createBiquadFilter();
		const types: BiquadFilterType[] = ["allpass", "highpass", "highshelf", "lowpass", "lowshelf", "notch", "peaking"];

		let frequency = 0;
		let gain = 0;
		let q = 0;

		//почти незаметная для уха рандомизация звука
		let type: BiquadFilterType = types[Helper.getRandom(0, types.length - 1)];
		switch(type){
			case 'lowpass':
				frequency = Helper.getRandom(12000, 24000);
				q = Helper.getRandom(0, 15);
				break;

			case 'highpass':
				frequency = Helper.getRandom(0, 125);
				q = Helper.getRandom(0, 15);
				break;

			case 'lowshelf':
				frequency = Helper.getRandom(1000, 24000);
				gain = Helper.getRandom(0, 4);
				break;

			case 'highshelf':
				frequency = Helper.getRandom(5000, 24000);
				gain = Helper.getRandom(0, 10);
				break;

			case 'peaking':
				frequency = Helper.getRandom(12000, 24000);
				q = Helper.getRandom(1000, 2500);
				gain = Helper.getRandom(0, 10);
				break;

			case 'notch':
				frequency = Helper.getRandom(1000, 24000);
				q = Helper.getRandom(1, 200);
				break;

			case 'allpass':
				frequency = Helper.getRandom(1000, 24000);
				q = Helper.getRandom(1, 2000);
				break;
		}

		biquadFilter.type = type;
		biquadFilter.frequency.setValueAtTime(frequency, context.currentTime);
		biquadFilter.gain.setValueAtTime(gain, context.currentTime);
		biquadFilter.Q.setValueAtTime(q, context.currentTime);

		return biquadFilter;
	}



	/** Победные фанфары (синтез): восходящее арпеджио и аккорд с переливом — например, после изучения науки */
	public static playFanfare(volume: number = 100): void {
		if (!AudioSystem.isEnabled){
			return;
		}
		const gainValue = (AudioSystem._clampPercent(volume) / 100) * (AudioSystem._clampPercent(AudioSystem.soundVolume) / 100);
		if (gainValue <= 0) {
			return;
		}
		void Tone.start();
		const gain = new Tone.Gain(gainValue * 0.5).toDestination();
		const reverb = new Tone.Reverb({ decay: 2.2, wet: 0.3 }).connect(gain);
		const brass = new Tone.PolySynth(Tone.Synth, {
			oscillator: { type: 'fatsawtooth', count: 3, spread: 18 } as any,
			envelope: { attack: 0.02, decay: 0.15, sustain: 0.5, release: 0.6 },
			volume: -14,
		}).connect(reverb);
		const bell = new Tone.PolySynth(Tone.Synth, {
			oscillator: { type: 'triangle' },
			envelope: { attack: 0.005, decay: 0.4, sustain: 0, release: 0.5 },
			volume: -10,
		}).connect(reverb);

		const t = Tone.now() + 0.03;
		// та-та-та-таам: G4 C5 E5 → аккорд C5-E5-G5-C6
		[['G4', 0], ['C5', 0.13], ['E5', 0.26]].forEach(([note, dt]) => brass.triggerAttackRelease(note as string, 0.12, t + (dt as number)));
		brass.triggerAttackRelease(['C5', 'E5', 'G5', 'C6'], 0.9, t + 0.39);
		// перелив колокольчиков поверх аккорда
		['C6', 'E6', 'G6', 'C7', 'E7', 'G7'].forEach((note, i) => bell.triggerAttackRelease(note, 0.25, t + 0.45 + i * 0.07));

		window.setTimeout(() => {
			brass.dispose();
			bell.dispose();
			reverb.dispose();
			gain.dispose();
		}, 4000);
	}

	/** Короткий перелив колокольчиков (синтез) — небольшое открытие, например изучено растение */
	public static playChime(volume: number = 100): void {
		if (!AudioSystem.isEnabled){
			return;
		}
		const gainValue = (AudioSystem._clampPercent(volume) / 100) * (AudioSystem._clampPercent(AudioSystem.soundVolume) / 100);
		if (gainValue <= 0) {
			return;
		}
		void Tone.start();
		const gain = new Tone.Gain(gainValue * 0.5).toDestination();
		const reverb = new Tone.Reverb({ decay: 1.8, wet: 0.35 }).connect(gain);
		const bell = new Tone.PolySynth(Tone.FMSynth, {
			harmonicity: 3,
			modulationIndex: 6,
			envelope: { attack: 0.003, decay: 0.5, sustain: 0, release: 0.6 },
			modulationEnvelope: { attack: 0.003, decay: 0.3, sustain: 0, release: 0.4 },
			volume: -12,
		}).connect(reverb);

		const t = Tone.now() + 0.02;
		['E6', 'G6', 'B6', 'E7'].forEach((note, i) => bell.triggerAttackRelease(note, 0.3, t + i * 0.08));
		bell.triggerAttackRelease(['B6', 'E7'], 0.6, t + 0.4);

		window.setTimeout(() => {
			bell.dispose();
			reverb.dispose();
			gain.dispose();
		}, 3000);
	}

	public static playRandomTone(x: number, volume: number, minFrequency: number = 0, maxFrequency: number = 10000, IIRFilter: AudioIIRFilter|null = null){
		if (!AudioSystem.isEnabled){
			return;
		}
		
		const iirFilterBuilded = this._getBuildedIIRFilter(IIRFilter);
		const context = this._context;
		const oscillator = context.createOscillator();

		const gainNode = context.createGain();
		gainNode.gain.value = (AudioSystem._clampPercent(volume) / 100) * (AudioSystem._clampPercent(AudioSystem.soundVolume) / 100);
		gainNode.gain.exponentialRampToValueAtTime(0.00001, context.currentTime + 1); 

		const pannerNode = context.createStereoPanner();
		pannerNode.pan.value = x == -1 
			? 0 
			: x / Draw.canvas.width * 2 - 1;

		if(iirFilterBuilded){
			oscillator.connect(gainNode).connect(pannerNode).connect(iirFilterBuilded).connect(context.destination);
		}
		else{
			oscillator.connect(gainNode).connect(pannerNode).connect(context.destination);
		}
		
		oscillator.type = this._waveForms[Helper.getRandom(0, this._waveForms.length - 1)];   
		oscillator.frequency.value = minFrequency + Math.random() * maxFrequency;
		oscillator.start(0); 
		if(iirFilterBuilded){
			oscillator.onended = () => oscillator.disconnect(iirFilterBuilded)
		} 
	}

	private static _getBuildedIIRFilter(IIRFilter: AudioIIRFilter|null = null){
		if(!IIRFilter){
			return null;
		}

		const index = Object.values(this.iirFilters).findIndex(x => x.id == IIRFilter.id);
		const iirFilterBuilded = this._iirFiltersBuilded[index];
		return iirFilterBuilded;
	}



	public static pauseSounds(){
		this._soundsForPause.forEach(x => {
			(<any>x).pausedAt = this._context.currentTime;
			(<any>x).delayLeftSec = Math.max(0, (<any>x).startedAt - this._context.currentTime);
			(<any>x).onstop2 = x.onstop;
			x.onstop = () => {};
			x.autostart = false;
			x.stop(0);
		});
	}

	
	public static resumeSounds(){
		if (!AudioSystem.isEnabled){
			this._soundsForPause = [];
			return;
		}

		this._soundsForPause.forEach(x => {
			var pausedAt = (<any>x).pausedAt || 0;
			var startedAt = (<any>x).startedAt || 0;
			var delayLeftSec = (<any>x).delayLeftSec || 0;

			var isCycling = (<any>x).isCycling || false;
			if(isCycling){
				x.autostart = true;
			}

			var offsetSec = delayLeftSec > 0 ? 0 : (pausedAt - startedAt);
			if(offsetSec < 0){ //develop hot reload code
				console.error('AudioSystem.resumeSounds: offsetSec < 0', pausedAt, startedAt);
				return;
			}

			x.start(delayLeftSec, offsetSec);
			x.onstop = (<any>x).onstop2;
		});
	}
}

