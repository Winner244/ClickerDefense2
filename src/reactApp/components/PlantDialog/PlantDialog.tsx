import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { PlantInfo } from '../../../gameApp/gamer/PlantInfo';
import { Planting, PlantType } from '../../../gameApp/resources/Planting';
import { Science } from '../../../gameApp/gameSystems/Science';
import { AudioSystem } from '../../../gameApp/gameSystems/AudioSystem';


import s from '../CreatureDialog/CreatureDialog.module.scss';
import p from './PlantDialog.module.scss';

type Props = SettingsStore.SettingsState;

/** Картинка растения, улетающая в кнопку «Строительство» (экранные координаты) */
type Fly = { src: string; from: DOMRect; to: DOMRect; isStarted: boolean; id: number };

type State = {
    target: PlantType | null;
    /** Только что изучено: окно показывает поощрение, затем растение улетает в меню строительства */
    learned: PlantType | null;
    fly: Fly | null;
};

/** Окно дерева/куста (ПКМ по растению): описание, «Изучить» / «Забыть» */
class PlantDialog extends React.Component<Props, State> {
    state: State = { target: PlantInfo.target, learned: null, fly: null };

    /** Сколько держится поощрение в окне до полёта и сколько длится полёт */
    private static readonly LEARNED_MS: number = 1300;
    private static readonly FLY_MS: number = 700;

    private timers: number[] = [];

    private imageRef = React.createRef<HTMLImageElement>();

    private unsubscribe: (() => void)[] = [];

    componentDidMount() {
        this.unsubscribe = [
            PlantInfo.subscribe(() => this.setState({ target: PlantInfo.target, learned: null })),
            Planting.subscribeKnown(() => this.forceUpdate()),
            Science.subscribe(() => this.forceUpdate()),
        ];
    }

    componentWillUnmount() {
        this.unsubscribe.forEach(u => u());
        this.timers.forEach(t => window.clearTimeout(t));
    }

    private close = () => PlantInfo.close();

    private learn(type: PlantType) {
        Planting.learn(type);
        AudioSystem.playChime();
        this.timers.forEach(t => window.clearTimeout(t));
        this.setState({ learned: type });
        this.timers = [window.setTimeout(() => this.flyToBuildMenu(type), PlantDialog.LEARNED_MS)];
    }

    /** Растение улетает из окна в кнопку «Строительство» (там его теперь можно сажать), кнопка подпрыгивает */
    private flyToBuildMenu(type: PlantType) {
        const image = this.imageRef.current;
        const button = document.querySelector<HTMLElement>('[data-action="build"]');
        if (this.state.learned !== type) {
            return;
        }
        const from = image?.getBoundingClientRect(); //до закрытия окна: у убранной картинки размеры нулевые
        this.close();
        if (!from || !button) {
            return;
        }
        const id = (this.state.fly?.id ?? 0) + 1;
        this.setState({ fly: { src: type.imageUrl, from, to: button.getBoundingClientRect(), isStarted: false, id } });
        // старт перехода — со следующего кадра, иначе браузер не увидит начальное положение
        requestAnimationFrame(() => requestAnimationFrame(() => this.setState(prev => prev.fly?.id === id ? { fly: { ...prev.fly, isStarted: true } } : null)));
        this.timers.push(window.setTimeout(() => {
            this.setState(prev => prev.fly?.id === id ? { fly: null } : null);
            button.animate([
                { transform: 'scale(1)' },
                { transform: 'scale(1.25)', filter: 'brightness(1.6)' },
                { transform: 'scale(1)' },
            ], { duration: 400, easing: 'ease-out' });
        }, PlantDialog.FLY_MS));
    }

    private renderFly(fly: Fly) {
        const size = 48;
        const rect = fly.isStarted ? fly.to : fly.from;
        const scale = fly.isStarted ? size / Math.max(fly.from.width, 1) * 0.6 : 1;
        const style: React.CSSProperties = {
            left: rect.left + rect.width / 2 - fly.from.width / 2,
            top: rect.top + rect.height / 2 - fly.from.height / 2,
            width: fly.from.width,
            height: fly.from.height,
            transform: `scale(${scale})`,
            opacity: fly.isStarted ? 0.3 : 1,
            transitionDuration: `${PlantDialog.FLY_MS}ms`,
        };
        return <img key={fly.id} className={clsx(p.fly, 'nodrag')} src={fly.src} alt="" aria-hidden="true" style={style} />;
    }

    private forget(type: PlantType) {
        Planting.forget(type);
        this.close();
    }

    private renderAction(type: PlantType) {
        const lang = this.props.language.PlantInfo;
        if (!Science.has('herbalism')) {
            return <div className={clsx(s.dialog__text, s.dialog__hint)}>{lang.NeedHerbalismHint}</div>;
        }
        if (this.state.learned === type) {
            return <div className={clsx(s.dialog__text, p.learned)}>{lang.LearnedLabel}</div>;
        }
        if (Planting.isKnown(type)) {
            return (
                <button className={s.dialog__textButton} title={lang.ForgetHint} onClick={() => this.forget(type)}>
                    {lang.ForgetLabel}
                </button>
            );
        }
        return (
            <button className={s.dialog__textButton} onClick={() => this.learn(type)}>
                {lang.LearnLabel}
            </button>
        );
    }

    render() {
        const target = this.state.target;
        const fly = this.state.fly && this.renderFly(this.state.fly);
        if (!target) {
            return fly;
        }
        const isLearned = this.state.learned === target;
        const lang = this.props.language.PlantInfo;
        const nameKey = Planting.nameKey(target);

        return (
            <div className="noselect">
                {fly}
                <div className={s.backdrop} onMouseDown={e => e.target === e.currentTarget && this.close()}>
                    <div className={s.dialog}>
                        <button className={s.dialog__close} onClick={this.close} aria-label={this.props.language.CreatureInfo.CloseLabel}>×</button>
                        <div className={s.dialog__body}>
                            <div className={clsx(p.imageWrap, isLearned && p.imageWrap_learned)}>
                                {isLearned && <div className={p.glow} aria-hidden="true" />}
                                <img ref={this.imageRef} className={clsx(s.dialog__image, p.image, 'nodrag')} src={target.imageUrl} alt="" />
                                {isLearned && (
                                    <div className={p.sparks} aria-hidden="true">
                                        {Array.from({ length: 10 }, (_, i) => (
                                            <span key={i} className={p.spark} style={{ '--angle': `${i * 36}deg`, animationDelay: `${(i % 3) * 0.07}s` } as React.CSSProperties} />
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div className={s.dialog__info}>
                                <div className={s.dialog__title}>{this.props.language.ActionsPanel.Plants[nameKey]}</div>
                                <div className={s.dialog__text}>{lang.Descriptions[nameKey]}</div>
                            </div>
                        </div>
                        <div className={s.dialog__tame}>{this.renderAction(target)}</div>
                    </div>
                </div>
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(PlantDialog);
