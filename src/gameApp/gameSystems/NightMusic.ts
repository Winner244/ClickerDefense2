import * as Tone from 'tone';

import {AudioSystem} from './AudioSystem';
import {DayNight} from './DayNight';

type Section = 'intro' | 'A' | 'B' | 'A2' | 'break' | 'B2';

/**
 * Ночная музыка: быстрый задорный трек (150 BPM, ре минор), синтезируется на лету через Tone.js.
 * Начинается в сумерках, плавно затихает на рассвете. Структура: вступление → A → B → A с арпеджио → брейк → B, дальше по кругу без вступления.
 */
export class NightMusic {
    static readonly BPM = 150;
    /** Громкость трека относительно звуков (0..1) */
    static readonly VOLUME = 0.4;
    static readonly FADE_IN_SEC = 4;
    static readonly FADE_OUT_SEC = 6;

    /** Порядок частей: [часть, тактов]. После первого прохода вступление пропускается */
    private static readonly SECTIONS: [Section, number][] = [['intro', 4], ['A', 8], ['B', 8], ['A2', 8], ['break', 4], ['B2', 8]];

    /** Аккорды по тактам (цикл 4 такта): Dm — Bb — C — A */
    private static readonly BASS_ROOTS = ['D2', 'A#1', 'C2', 'A1'];
    private static readonly CHORDS = [
        ['D4', 'F4', 'A4'],
        ['A#3', 'D4', 'F4'],
        ['C4', 'E4', 'G4'],
        ['A3', 'C#4', 'E4'],
    ];

    /** Мелодии: 16 шагов (шестнадцатые) на такт, '-' — пауза */
    private static readonly MELODY_A = [
        'D5 - F5 - A5 - F5 - D5 - E5 F5 - - A5 -',
        'A#5 - A5 - F5 - D5 - F5 - G5 A5 - - A#5 -',
        'C6 - A#5 - G5 - E5 - G5 - A5 A#5 - - C6 -',
        'A5 - - E5 - - C#5 - E5 - A5 - G5 - E5 -',
        'D5 - F5 - A5 - F5 - D5 - E5 F5 - - A5 -',
        'A#5 - A5 - F5 - D5 - F5 - G5 A5 - - A#5 -',
        'C6 - A#5 - G5 - E5 - G5 - A5 A#5 - C6 D6 -',
        'C#6 - A5 - E5 - C#5 - E5 F5 E5 D5 C#5 - - -',
    ].map(NightMusic.parse);
    private static readonly MELODY_B = [
        'A5 - A5 D6 - A5 - - F5 - G5 - A5 - - -',
        'D6 - D6 F6 - D6 - - A#5 - C6 - D6 - - -',
        'E6 - E6 G6 - E6 - - C6 - D6 - E6 - - -',
        'C#6 - E6 - A6 - E6 - C#6 - A5 - E5 - C#5 -',
        'A5 - A5 D6 - A5 - - F5 - G5 - A5 - D6 -',
        'D6 - D6 F6 - D6 - - A#5 - C6 - D6 - F6 -',
        'E6 - G6 - E6 - C6 - G5 - C6 - E6 - G6 -',
        'A6 - - - E6 - - - C#6 - - - A5 - - -',
    ].map(NightMusic.parse);

    private static _isBuilt = false;
    private static _isPlaying = false;
    private static _isPaused = false;
    private static _target = 0;
    private static _step = 0;
    private static _stopTimer: ReturnType<typeof setTimeout> | null = null;

    private static _master: Tone.Gain;
    private static _loop: Tone.Loop;
    private static _kick: Tone.MembraneSynth;
    private static _snare: Tone.NoiseSynth;
    private static _hat: Tone.NoiseSynth;
    private static _bass: Tone.MonoSynth;
    private static _lead: Tone.Synth;
    private static _arp: Tone.Synth;
    private static _stab: Tone.PolySynth;

    private static parse(bar: string): (string | null)[] {
        return bar.split(' ').map(x => x === '-' ? null : x);
    }

    /** Вызывать каждый кадр: включает музыку ночью и выключает днём */
    static logic(isAllowed: boolean): void {
        const isOn = isAllowed && DayNight.isNight && AudioSystem.isEnabled;
        const volume = isOn
            ? NightMusic.VOLUME * AudioSystem.soundVolume / 100 * AudioSystem.musicVolume / 100
            : 0;

        if (volume > 0 && !NightMusic._isPlaying) {
            NightMusic.start();
        }
        if (Math.abs(volume - NightMusic._target) > 0.001) {
            NightMusic.fadeTo(volume);
        }
    }

    /** Пауза игры (меню) */
    static pause(): void {
        if (NightMusic._isPlaying && !NightMusic._isPaused) {
            NightMusic._isPaused = true;
            Tone.Transport.pause();
        }
    }

    static resume(): void {
        if (NightMusic._isPaused) {
            NightMusic._isPaused = false;
            if (NightMusic._isPlaying) {
                Tone.Transport.start();
            }
        }
    }

    private static fadeTo(volume: number): void {
        const isUp = volume > NightMusic._target;
        NightMusic._target = volume;
        if (!NightMusic._isBuilt) {
            return;
        }
        const g = NightMusic._master.gain;
        g.cancelScheduledValues(Tone.now());
        g.setValueAtTime(g.value, Tone.now());
        g.linearRampToValueAtTime(volume, Tone.now() + (isUp ? NightMusic.FADE_IN_SEC : NightMusic.FADE_OUT_SEC));

        if (NightMusic._stopTimer) {
            clearTimeout(NightMusic._stopTimer);
            NightMusic._stopTimer = null;
        }
        if (volume <= 0) {
            NightMusic._stopTimer = setTimeout(() => NightMusic.stop(), NightMusic.FADE_OUT_SEC * 1000 + 200);
        }
    }

    private static start(): void {
        if (Tone.context.state !== 'running') {
            Tone.start().catch(() => {}); //до первого клика браузер не даёт звук — попробуем в следующих кадрах
            if ((Tone.context.state as string) !== 'running') {
                return;
            }
        }
        NightMusic.build();
        NightMusic._step = 0;
        NightMusic._target = 0;
        NightMusic._master.gain.value = 0;
        Tone.Transport.bpm.value = NightMusic.BPM;
        Tone.Transport.position = 0;
        NightMusic._loop.start(0);
        if (!NightMusic._isPaused) {
            Tone.Transport.start('+0.05');
        }
        NightMusic._isPlaying = true;
    }

    private static stop(): void {
        NightMusic._stopTimer = null;
        if (!NightMusic._isPlaying || NightMusic._target > 0) {
            return;
        }
        NightMusic._loop.stop();
        Tone.Transport.stop();
        NightMusic._isPlaying = false;
    }

    private static build(): void {
        if (NightMusic._isBuilt) {
            return;
        }
        NightMusic._isBuilt = true;

        const limiter = new Tone.Limiter(-3).toDestination();
        const comp = new Tone.Compressor({threshold: -18, ratio: 4, attack: 0.005, release: 0.1}).connect(limiter);
        NightMusic._master = new Tone.Gain(0).connect(comp);
        const master = NightMusic._master;

        NightMusic._kick = new Tone.MembraneSynth({
            pitchDecay: 0.03, octaves: 6,
            envelope: {attack: 0.001, decay: 0.28, sustain: 0, release: 0.05},
            volume: 0,
        }).connect(master);

        const snareFilter = new Tone.Filter(1800, 'bandpass').connect(master);
        NightMusic._snare = new Tone.NoiseSynth({
            noise: {type: 'white'},
            envelope: {attack: 0.001, decay: 0.14, sustain: 0},
            volume: -6,
        }).connect(snareFilter);

        const hatFilter = new Tone.Filter(8000, 'highpass').connect(master);
        NightMusic._hat = new Tone.NoiseSynth({
            noise: {type: 'white'},
            envelope: {attack: 0.001, decay: 0.035, sustain: 0},
            volume: -16,
        }).connect(hatFilter);

        NightMusic._bass = new Tone.MonoSynth({
            oscillator: {type: 'sawtooth'},
            filter: {Q: 3, type: 'lowpass'},
            envelope: {attack: 0.003, decay: 0.15, sustain: 0.3, release: 0.05},
            filterEnvelope: {attack: 0.002, decay: 0.12, sustain: 0.2, release: 0.1, baseFrequency: 180, octaves: 3},
            volume: -10,
        }).connect(master);

        const leadDelay = new Tone.FeedbackDelay({delayTime: '8n.', feedback: 0.25, wet: 0.22}).connect(master);
        NightMusic._lead = new Tone.Synth({
            oscillator: {type: 'pulse', width: 0.3} as any,
            envelope: {attack: 0.005, decay: 0.12, sustain: 0.35, release: 0.08},
            volume: -17,
        }).connect(leadDelay);

        const arpFilter = new Tone.Filter(3500, 'lowpass').connect(master);
        NightMusic._arp = new Tone.Synth({
            oscillator: {type: 'triangle'},
            envelope: {attack: 0.002, decay: 0.08, sustain: 0.1, release: 0.05},
            volume: -14,
        }).connect(arpFilter);

        const stabFilter = new Tone.Filter(2200, 'lowpass').connect(master);
        NightMusic._stab = new Tone.PolySynth(Tone.Synth, {
            oscillator: {type: 'square'},
            envelope: {attack: 0.003, decay: 0.09, sustain: 0, release: 0.04},
            volume: -22,
        }).connect(stabFilter);

        NightMusic._loop = new Tone.Loop(time => NightMusic.tick(time), '16n');
    }

    /** Часть трека и номер такта внутри неё по номеру такта от начала ночи */
    private static sectionAt(bar: number): {section: Section, barInSection: number, length: number} {
        const all = NightMusic.SECTIONS;
        const introBars = all[0][1];
        let b = bar;
        if (b >= introBars) {
            const cycle = all.slice(1).reduce((s, x) => s + x[1], 0);
            b = introBars + (b - introBars) % cycle;
        }
        for (const [section, length] of all) {
            if (b < length) {
                return {section, barInSection: b, length};
            }
            b -= length;
        }
        return {section: 'A', barInSection: 0, length: 8};
    }

    private static tick(time: number): void {
        const stepTotal = NightMusic._step++;
        const step = stepTotal % 16;
        const bar = Math.floor(stepTotal / 16);
        const {section, barInSection, length} = NightMusic.sectionAt(bar);
        const chordIndex = barInSection % 4;
        const root = NightMusic.BASS_ROOTS[chordIndex];
        const chord = NightMusic.CHORDS[chordIndex];
        const isLastBar = barInSection === length - 1;
        const isFill = isLastBar && step >= 12;

        // ударные
        if (section === 'break') {
            if (step === 0 || (step === 8 && barInSection < 2)) {
                NightMusic._kick.triggerAttackRelease('C1', '8n', time, 0.9);
            }
            if (step === 4 || step === 12) {
                NightMusic._snare.triggerAttackRelease('16n', time, 0.5);
            }
            if (isLastBar && step >= 8) {
                NightMusic._snare.triggerAttackRelease('32n', time, 0.3 + (step - 8) * 0.08); //нарастающая дробь перед возвратом
            }
        }
        else {
            const isFourOnFloor = section === 'B' || section === 'B2';
            const isKick = isFourOnFloor ? step % 4 === 0 : (step === 0 || step === 7 || step === 8 || step === 10);
            if (isKick && !(isFill && step > 12)) {
                NightMusic._kick.triggerAttackRelease('C1', '8n', time, 1);
            }
            if (section !== 'intro' || barInSection >= 2) {
                if (step === 4 || step === 12) {
                    NightMusic._snare.triggerAttackRelease('16n', time, 0.85);
                }
                if (isFill && step > 12) {
                    NightMusic._snare.triggerAttackRelease('32n', time, 0.6);
                }
            }
            const isHat = isFourOnFloor ? step % 2 === 0 : true;
            if (isHat && !isFill) {
                const accent = step % 4 === 2 ? 1 : 0.45;
                NightMusic._hat.triggerAttackRelease(isFourOnFloor && step % 4 === 2 ? '16n' : '32n', time, accent);
            }
        }

        // бас: прыгающие октавы восьмыми, в B — галоп шестнадцатыми
        if (section !== 'break' || barInSection >= 2) {
            const low = root;
            const high = Tone.Frequency(root).transpose(12).toNote();
            if (section === 'B' || section === 'B2') {
                const pattern = [low, null, low, high, low, null, low, high, low, null, low, high, low, high, low, high];
                const n = pattern[step];
                if (n) {
                    NightMusic._bass.triggerAttackRelease(n, '16n', time, 0.9);
                }
            }
            else if (step % 2 === 0) {
                NightMusic._bass.triggerAttackRelease(step % 4 === 0 ? low : high, '16n', time, step % 4 === 0 ? 1 : 0.75);
            }
        }

        // арпеджио по аккорду: в A2 и брейке
        if (section === 'A2' || section === 'break') {
            const arp = [chord[0], chord[1], chord[2], Tone.Frequency(chord[0]).transpose(12).toNote()];
            const up = Math.floor(step / 4) % 2 === 0;
            const note = arp[up ? step % 4 : 3 - step % 4];
            NightMusic._arp.triggerAttackRelease(Tone.Frequency(note).transpose(12).toNote(), '32n', time, 0.6);
        }

        // аккорды на слабые доли («ска»-стабы) в B
        if ((section === 'B' || section === 'B2') && step % 4 === 2) {
            NightMusic._stab.triggerAttackRelease(chord.map(x => Tone.Frequency(x).transpose(12).toNote()), '16n', time, 0.7);
        }

        // мелодия
        let melody: (string | null)[][] | null = null;
        if (section === 'A' || section === 'A2') {
            melody = NightMusic.MELODY_A;
        }
        else if (section === 'B' || section === 'B2') {
            melody = NightMusic.MELODY_B;
        }
        if (melody) {
            const note = melody[barInSection % melody.length][step];
            if (note) {
                NightMusic._lead.triggerAttackRelease(note, '16n', time, 0.8);
            }
        }
    }
}
