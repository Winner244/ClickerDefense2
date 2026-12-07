import * as React from 'react';
import { connect } from 'react-redux';
import clsx from 'clsx';

import { ApplicationState } from '../../store';
import * as SettingsStore from '../../store/SettingsStore';

import { Heroes } from '../../../gameApp/units/heroes/Heroes';
import { Hero } from '../../../gameApp/units/heroes/Hero';
import { HERO_DEFS, HERO_TYPES, HERO_MAX_LEVEL, HeroStat, HeroType, heroLevelCost, heroStats } from '../../../gameApp/units/heroes/HeroTypes';
import { CreatureInfo } from '../../../gameApp/gamer/CreatureInfo';
import { Gamer } from '../../../gameApp/gamer/Gamer';

import woodImg from '../../../assets/img/resources/wood/wood1.png';
import foodImg from '../../../assets/img/resources/food/meat.png';
import statueImg from '../../../assets/img/units/heroes/statue.png';

import s from './HeroDialogs.module.scss';

type Props = SettingsStore.SettingsState;

type State = {
    hero: Hero | null;
};

/** Окна героя: выбор героя в начале игры, окно героя с прокачкой (ПКМ по герою), окно статуи погибшего героя с воскрешением */
class HeroDialogs extends React.Component<Props, State> {
    private static readonly REFRESH_MS: number = 250;

    state: State = { hero: null };

    private unsubscribes: (() => void)[] = [];
    private timer?: number;

    componentDidMount() {
        const update = () => this.setState({ hero: CreatureInfo.target instanceof Hero ? CreatureInfo.target : null });
        this.unsubscribes = [CreatureInfo.subscribe(update), Heroes.subscribe(() => this.forceUpdate())];
        this.timer = window.setInterval(() => (this.state.hero || Heroes.isStatueDialogOpen) && this.forceUpdate(), HeroDialogs.REFRESH_MS);
        update();
    }

    componentWillUnmount() {
        this.unsubscribes.forEach(u => u());
        window.clearInterval(this.timer);
    }

    private static format(value: number): string {
        return (Math.round(value * 10) / 10).toString();
    }

    private renderSelect() {
        const lang = this.props.language.Heroes;
        return (
            <div className={clsx(s.backdrop, 'noselect')}>
                <div className={clsx(s.dialog, s.dialog_select)}>
                    <div className={s.dialog__title}>{lang.SelectTitle}</div>
                    <div className={s.dialog__text}>{lang.SelectHint}</div>
                    <div className={s.select}>
                        {HERO_TYPES.map(type => (
                            <button key={type} className={s.select__card} onClick={() => Heroes.choose(type)}>
                                <img className={clsx(s.select__image, 'nodrag')} src={HERO_DEFS[type].image} alt={lang.Names[type]} />
                                <div className={s.select__name}>{lang.Names[type]}</div>
                                <div className={s.select__abilities}>{lang.Abilities[type]}</div>
                                <div className={s.select__description}>{lang.Descriptions[type]}</div>
                                <div className={s.select__choose}>{lang.ChooseButton}</div>
                            </button>
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    private statLabel(type: HeroType, stat: HeroStat): string {
        const lang = this.props.language.Heroes;
        return lang.Stats[stat] ?? lang.Skills[`${type}.${stat}`] ?? stat;
    }

    private renderHero(hero: Hero) {
        const lang = this.props.language.Heroes;
        const info = this.props.language.CreatureInfo;
        const close = () => CreatureInfo.close();
        return (
            <div className="noselect">
                <div className={s.backdrop} onMouseDown={e => e.target === e.currentTarget && close()}>
                    <div className={s.dialog}>
                        <button className={s.dialog__close} onClick={close} aria-label={lang.CloseLabel}>×</button>
                        <div className={s.dialog__body}>
                            <img className={clsx(s.dialog__image, 'nodrag')} src={hero.def.image} alt="" />
                            <div className={s.dialog__info}>
                                <div className={s.dialog__title}>{lang.Names[hero.type]}</div>
                                <div className={s.dialog__text}>{lang.Descriptions[hero.type]}</div>
                                <div className={s.dialog__stats}>
                                    <div className={s.dialog__stat}>
                                        {info.HealthLabel}: <b>{HeroDialogs.format(Math.max(0, hero.health))} / {HeroDialogs.format(hero.maxHealth)}</b>
                                    </div>
                                    <div className={s.dialog__stat}>
                                        {info.SpeedLabel}: <b>{HeroDialogs.format(hero.moveSpeed)}</b>
                                    </div>
                                    {hero.isFighter && (
                                        <div className={s.dialog__stat}>
                                            {info.AttackLabel}: <b>{HeroDialogs.format(hero.attackPerSecond)}</b>
                                        </div>
                                    )}
                                    {hero.defense > 0 && (
                                        <div className={s.dialog__stat}>
                                            {lang.DefenseLabel}: <b>{Math.round(hero.defense * 100)}%</b>
                                        </div>
                                    )}
                                    <div className={s.dialog__stat} title={lang.XpHint}>
                                        {lang.XpLabel}: <b className={s.dialog__xp}>{Math.floor(hero.xp)}</b>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div className={s.upgrades}>
                            {heroStats(hero.def).map(stat => {
                                const level = hero.levels[stat];
                                const isMax = level >= HERO_MAX_LEVEL;
                                const cost = heroLevelCost(level);
                                return (
                                    <div key={stat} className={s.upgrades__row}>
                                        <div className={s.upgrades__name}>{this.statLabel(hero.type, stat)}</div>
                                        <div className={s.upgrades__level}>{lang.LevelShort} {level}</div>
                                        <button
                                            className={s.upgrades__button}
                                            disabled={!Heroes.canUpgrade(stat)}
                                            onClick={() => Heroes.upgrade(stat)}
                                        >
                                            {isMax ? lang.MaxLevel : <>{lang.UpgradeButton} <span className={s.upgrades__cost}>({lang.XpCost.replace('{cost}', cost.toString())})</span></>}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    private renderStatue() {
        const lang = this.props.language.Heroes;
        const statue = Heroes.statue;
        if (!statue) {
            return null;
        }
        const close = () => Heroes.closeStatueDialog();
        const cost = Heroes.REVIVE_COST;
        const isDay = Heroes.isDay;
        const canAfford = Gamer.canAfford(cost);
        return (
            <div className="noselect">
                <div className={s.backdrop} onMouseDown={e => e.target === e.currentTarget && close()}>
                    <div className={s.dialog}>
                        <button className={s.dialog__close} onClick={close} aria-label={lang.CloseLabel}>×</button>
                        <div className={s.dialog__body}>
                            <div className={s.statue}>
                                <img className={clsx(s.statue__monument, 'nodrag')} src={statueImg} alt="" />
                                <img className={clsx(s.statue__hero, 'nodrag')} src={HERO_DEFS[statue.type].image} alt="" />
                            </div>
                            <div className={s.dialog__info}>
                                <div className={s.dialog__title}>{lang.StatueTitle}</div>
                                <div className={s.dialog__subtitle}>{lang.Names[statue.type]}</div>
                                <div className={s.dialog__text}>{lang.StatueText.replace('{name}', lang.Names[statue.type])}</div>
                                <div className={s.revive}>
                                    <div className={s.dialog__stat}>{lang.ReviveCostLabel}:</div>
                                    <div className={s.revive__cost}>
                                        <span className={clsx(s.revive__item, Gamer.foodCount.value < cost.food && s.revive__item_lack)}>
                                            <img src={foodImg} alt={this.props.language.TopHeader.FoodLabel} /> {cost.food}
                                        </span>
                                        <span className={clsx(s.revive__item, Gamer.woodCount.value < cost.wood && s.revive__item_lack)}>
                                            <img src={woodImg} alt={this.props.language.TopHeader.WoodLabel} /> {cost.wood}
                                        </span>
                                    </div>
                                    <button className={s.revive__button} disabled={!Heroes.canRevive} onClick={() => Heroes.revive()}>
                                        {lang.ReviveButton}
                                    </button>
                                    {!isDay && <div className={s.dialog__hint}>{lang.ReviveNightHint}</div>}
                                    {isDay && !canAfford && <div className={s.dialog__hint}>{lang.ReviveNoResources}</div>}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    render() {
        if (Heroes.needsChoice) {
            return this.renderSelect();
        }
        if (Heroes.isStatueDialogOpen) {
            return this.renderStatue();
        }
        const hero = this.state.hero;
        return hero && !hero.isDead ? this.renderHero(hero) : null;
    }
}

export default connect(
    (state: ApplicationState) => ({ ...state.settings }),
    SettingsStore.actionCreators
)(HeroDialogs);
