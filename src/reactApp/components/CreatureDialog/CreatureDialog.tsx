import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { CreatureInfo, CreatureInfoTarget } from '../../../gameApp/gamer/CreatureInfo';
import { Villager } from '../../../gameApp/units/Villager';
import { Wolf } from '../../../gameApp/animals/Wolf';
import { Hare } from '../../../gameApp/animals/Hare';
import { Deer } from '../../../gameApp/animals/Deer';

import villagerImg from '../../../assets/img/units/villager/villager_front.png';

import s from './CreatureDialog.module.scss';

type Props = SettingsStore.SettingsState;

/** Лист жителя [стоит, шаг, шаг] — в окне показываем только первый кадр */
const villagerSheet = new Image();
villagerSheet.src = villagerImg;

type State = {
    target: CreatureInfoTarget | null;
};

/** Окно информации о жителе или животном (ПКМ): название, описание, здоровье, скорость, урон */
class CreatureDialog extends React.Component<Props, State> {
    /** Как часто обновлять показатели (здоровье меняется в бою) */
    private static readonly REFRESH_MS: number = 250;

    state: State = { target: CreatureInfo.target };

    private unsubscribe?: () => void;
    private timer?: number;

    componentDidMount() {
        this.unsubscribe = CreatureInfo.subscribe(() => this.setState({ target: CreatureInfo.target }));
        this.timer = window.setInterval(() => this.state.target && this.forceUpdate(), CreatureDialog.REFRESH_MS);
    }

    componentWillUnmount() {
        this.unsubscribe?.();
        window.clearInterval(this.timer);
    }

    private close = () => CreatureInfo.close();

    private static typeKey(target: CreatureInfoTarget): string {
        if (target instanceof Villager) {
            return 'Villager';
        }
        if (target instanceof Wolf) {
            return 'Wolf';
        }
        if (target instanceof Hare) {
            return 'Hare';
        }
        if (target instanceof Deer) {
            return 'Deer';
        }
        return '';
    }

    /** Первый кадр листа жителя: картинка выше рамки на ширину кадра, лишние кадры обрезаны */
    private renderVillagerImage() {
        const h = 150;
        const isReady = villagerSheet.complete && villagerSheet.naturalHeight > 0;
        const frameW = isReady ? villagerSheet.naturalWidth / Villager.SHEET_FRAMES * h / villagerSheet.naturalHeight : 0;
        return (
            <div className={s.dialog__image}>
                <div
                    className={s.dialog__sheetFrame}
                    style={{ width: frameW, height: h, backgroundImage: `url(${villagerImg})`, backgroundSize: `auto ${h}px` }}
                />
            </div>
        );
    }

    private static imageUrl(target: CreatureInfoTarget): string {
        if (target instanceof Wolf) {
            return Wolf.EDITOR_IMAGE_URL;
        }
        if (target instanceof Hare) {
            return Hare.EDITOR_IMAGE_URL;
        }
        if (target instanceof Deer) {
            return Deer.EDITOR_IMAGE_URL;
        }
        return '';
    }

    private static format(value: number): string {
        return (Math.round(value * 10) / 10).toString();
    }

    private renderWolfTaming(wolf: Wolf) {
        const lang = this.props.language.CreatureInfo;
        if (wolf.isTamed) {
            return (
                <div className={s.dialog__tame}>
                    <div className={s.dialog__text}>{lang.TamedText}</div>
                    {wolf.petMode === 'stay' && !wolf.isDowned && (
                        <button className={s.dialog__textButton} onClick={() => wolf.commandFollow()}>
                            {lang.FollowLabel}
                        </button>
                    )}
                </div>
            );
        }
        return (
            <div className={s.dialog__tame}>
                <div className={clsx(s.dialog__text, s.dialog__hint)}>{lang.TameHint}</div>
                {wolf.tameProgress > 0 && (
                    <div className={s.dialog__stat}>
                        {lang.TameProgressLabel}: <b>{wolf.tameProgress} / {Wolf.TAME_FEEDINGS}</b>
                        <div className={s.dialog__tameBar}>
                            <div className={s.dialog__tameFill} style={{ width: `${wolf.tameProgress / Wolf.TAME_FEEDINGS * 100}%` }} />
                        </div>
                    </div>
                )}
            </div>
        );
    }

    render() {
        const target = this.state.target;
        if (!target) {
            return null;
        }

        const lang = this.props.language.CreatureInfo;
        const key = CreatureDialog.typeKey(target);
        const health = Math.max(0, target.health);
        const healthMax = target instanceof Villager ? Villager.HEALTH_MAX : target.healthMax;
        const speed = target instanceof Villager ? Villager.SPEED : (target instanceof Wolf && target.isTamed ? Wolf.PET_WALK_SPEED : target.walkSpeed);
        const runSpeed = target instanceof Villager ? null : target.fleeSpeed;
        const attack = target instanceof Villager ? Villager.attackPerSecond : target.attackPerSecond;

        return (
            <div className="noselect">
                <div className={s.backdrop} onMouseDown={e => e.target === e.currentTarget && this.close()}>
                    <div className={s.dialog}>
                        <button className={s.dialog__close} onClick={this.close} aria-label={lang.CloseLabel}>×</button>
                        <div className={s.dialog__body}>
                            {target instanceof Villager
                                ? this.renderVillagerImage()
                                : <img className={clsx(s.dialog__image, 'nodrag')} src={CreatureDialog.imageUrl(target)} alt="" />}
                            <div className={s.dialog__info}>
                                <div className={s.dialog__title}>{lang.Names[key] ?? key}</div>
                                <div className={s.dialog__text}>{lang.Descriptions[key] ?? ''}</div>
                                <div className={s.dialog__stats}>
                                    <div className={s.dialog__stat}>
                                        {lang.HealthLabel}: <b>{CreatureDialog.format(health)} / {CreatureDialog.format(healthMax)}</b>
                                    </div>
                                    <div className={s.dialog__stat}>
                                        {lang.SpeedLabel}: <b>{CreatureDialog.format(speed)}</b>
                                        {runSpeed !== null && runSpeed !== speed && <> ({lang.RunLabel} <b>{CreatureDialog.format(runSpeed)}</b>)</>}
                                    </div>
                                    <div className={s.dialog__stat}>
                                        {lang.AttackLabel}: <b>{CreatureDialog.format(attack)}</b>
                                    </div>
                                </div>
                            </div>
                        </div>
                        {target instanceof Wolf && this.renderWolfTaming(target)}
                    </div>
                </div>
            </div>
        );
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(CreatureDialog);
