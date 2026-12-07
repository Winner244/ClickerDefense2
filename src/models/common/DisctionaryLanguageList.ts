export type DisctionaryLanguageList = {  //values are stored in /assets/languages/*.ts
    PageTitle: string,
    Menu: {
        HeaderLabel: string,
        ContinueButtonLabel: string,
        SettingsButtonLabel: string,
        HelpButtonLabel: string,
        Settings: {
            HeaderLabel: string,
            BackButtonLabel: string,
            LanguageLabel: string,
            LanguageEnglishLabel: string,
            LanguageRussianLabel: string,
            SoundsVolumeLabel: string,
            ShowGameLogLabel: string
        },
        Help: {
            HeaderLabel: string,
            TextEscMenu: string,
            TextMoveCamera: string,
            TextInteract: string,
            TextSelectUnits: string,
            TextUnitOrders: string,
            TextUnitKeyControl: string,
            TextCreatureInfo: string,
            TextPause: string,
            TextRotateBuilding: string
        }
    },
    TopHeader: {
        MenuButtonLabel: string,
        PopulationLabel: string,
        WoodLabel: string,
        FoodLabel: string,
        StoneLabel: string,
        MapMoveHint: string,
        TimeToNight: string,
        TimeToMorning: string,
        TimePauseLabel: string,
        UndoOrderButton: string
    },
    GameLog: {
        Title: string,
        Collapse: string,
        Close: string,
        KillText: string,
        TameText: string,
        StarvedText: string,
        /** Кто (именительный падеж): ключи Villager, Wolf, TamedWolf, Hare, Deer, Player */
        Actors: { [key: string]: string },
        /** Кого (винительный падеж) */
        Victims: { [key: string]: string }
    },
    ActionsPanel: {
        BuildButtonLabel: string,
        ScienceButtonLabel: string,
        BuildMenuTitle: string,
        PlacingHint: string,
        PlacingRotateHint: string,
        NotEnoughResources: string,
        VillagerName: string,
        DeselectUnitLabel: string,
        IdleUnitsLabel: string,
        NightNoBuildHint: string,
        NightNoScienceHint: string,
        Buildings: { [key: string]: string },
        HerbalismEmptyHint: string,
        Plants: { Tree: string, FruitTree: string, Bush: string, BerryBush: string },
        ScienceMenuTitle: string,
        Researched: string,
        ResearchCelebration: string,
        Science: { [key: string]: { Name: string, Description: string } }
    },
    PlantInfo: {
        Descriptions: { Tree: string, FruitTree: string, Bush: string, BerryBush: string },
        LearnLabel: string,
        LearnedLabel: string,
        ForgetLabel: string,
        ForgetHint: string,
        NeedHerbalismHint: string
    },
    Heroes: {
        SelectTitle: string,
        SelectHint: string,
        ChooseButton: string,
        CloseLabel: string,
        /** Ключи — типы героев (healer, berserker, wizard, paladin, archer, dwarf, seraphim, darkElf) */
        Names: { [key: string]: string },
        Descriptions: { [key: string]: string },
        /** Короткое описание умений для карточки выбора */
        Abilities: { [key: string]: string },
        XpLabel: string,
        XpHint: string,
        DefenseLabel: string,
        LevelShort: string,
        UpgradeButton: string,
        XpCost: string,
        MaxLevel: string,
        /** attack, health, speed */
        Stats: { [key: string]: string },
        /** Умения: ключ «тип.skillN» (healer.skill1 ...) */
        Skills: { [key: string]: string },
        StatueTitle: string,
        StatueText: string,
        ReviveCostLabel: string,
        ReviveButton: string,
        ReviveNightHint: string,
        ReviveNoResources: string
    },
    CreatureInfo: {
        CloseLabel: string,
        HealthLabel: string,
        SpeedLabel: string,
        RunLabel: string,
        AttackLabel: string,
        FoodUseLabel: string,
        FoodUsePerMinute: string,
        TameHint: string,
        TameProgressLabel: string,
        TamedText: string,
        FollowLabel: string,
        Names: { [key: string]: string },
        Descriptions: { [key: string]: string }
    },
    BuildingDialog: {
        MoveLabel: string,
        DemolishLabel: string,
        ConfirmTitle: string,
        ConfirmText: string,
        RefundLabel: string,
        ConfirmYes: string,
        ConfirmNo: string,
        CloseLabel: string,
        Descriptions: { [key: string]: string }
    },
    BuildingsSettings: {
        HeaderLabel: string,
        SubtitleLabel: string,
        CostLabel: string,
        GivesLabel: string,
        WoodLabel: string,
        FoodLabel: string,
        StoneLabel: string,
        PopulationLabel: string,
        ResetLabel: string,
        BackLabel: string
    },
    EditMap: {
        HeaderLabel: string;
        SubtitleLabel: string;

        SectionResourcesTreesLabel: string;
        TreeLabel: string;
        FruitTreeLabel: string;
        FruitTreeShortLabel: string;
        SectionBushesLabel: string;
        BushLabel: string;
        BerryBushLabel: string;
        BerryBushShortLabel: string;
        SectionRocksLabel: string;
        RockLabel: string;


        SectionGroundLabel: string;
        /** Подписи типов поверхности в порядке Ground.TEXTURE_URLS */
        GroundTypeLabels: string[];
        GroundEraseLabel: string;
        BrushSizeLabel: string;

        SectionAnimalsLabel: string;
        SectionAnimalsDeerLabel: string;
        SectionAnimalsHareLabel: string;
        SectionAnimalsWolfLabel: string;


        SectionControlsLabel: string;
        SectionControlsHintsLabel: string;
        HintLine1: string;
        HintLine2: string;
        HintLine3: string;
        HintLine4: string;
        HintLine5: string;
        SaveButtonLabel: string;
        SavedStatusLabel: string;
    },
    DevPanel: {
        TitleLabel: string;
        HintLabel: string;
        DayTimeLabel: string;
    },
    Sandbox: {
        HeaderLabel: string;
        SubtitleLabel: string;
        SectionPlaceLabel: string;
        SectionBuildingsLabel: string;
        ClearBuildingsLabel: string;
        ResetSandboxLabel: string;
        SectionDayPhaseLabel: string;
        PhaseDayLabel: string;
        PhaseDuskLabel: string;
        PhaseNightLabel: string;
        PhaseDawnLabel: string;
        TimeSliderLabel: string;
        TimeRunningLabel: string;
        TimeSpeedLabel: string;
        LiveNightLabel: string;
        DeerLabel: string;
        HareLabel: string;
        SmokeSpiderLabel: string;
        WolfLabel: string;
        VillagerLabel: string;
        SectionSelectedLabel: string;
        NothingSelectedLabel: string;
        HealthLabel: string;
        StageLabel: string;
        ManualStageLabel: string;
        PositionLabel: string;
        DownedLabel: string;
        DeadLabel: string;
        TamedLabel: string;
        AiLabel: string;
        PosesLabel: string;
        /** Подписи поз: ключи из Animal.getPoses() */
        PoseLabels: { [pose: string]: string };
        DirectionLabel: string;
        /** Подписи кнопок направления по сетке 3×3 (центр пустой) */
        DirectionLabels: string[];
        ActionsLabel: string;
        ArrowHitLabel: string;
        MeleeHitLabel: string;
        HealLabel: string;
        KillLabel: string;
        TameLabel: string;
        StopLabel: string;
        RemoveLabel: string;
        SectionToolLabel: string;
        ToolControlLabel: string;
        ToolControlHint: string;
        ToolPlayerLabel: string;
        ToolPlayerHint: string;
        RunLabel: string;
        SectionTimeLabel: string;
        SpeedLabel: string;
        PauseLabel: string;
        ResumeLabel: string;
        StepLabel: string;
        SectionWorldLabel: string;
        ReloadMapLabel: string;
        ClearCreaturesLabel: string;
        SectionHintsLabel: string;
        HintLines: string[];
    }
}