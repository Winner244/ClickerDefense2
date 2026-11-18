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
            SoundsVolumeLabel: string
        },
        Help: {
            HeaderLabel: string,
            TextEscMenu: string,
            TextMoveCamera: string,
            TextInteract: string
        }
    },
    TopHeader: {
        MenuButtonLabel: string,
        PopulationLabel: string,
        WoodLabel: string,
        FoodLabel: string,
        MapMoveHint: string
    },
    ActionsPanel: {
        BuildButtonLabel: string,
        ScienceButtonLabel: string,
        BuildMenuTitle: string,
        PlacingHint: string,
        NotEnoughResources: string,
        VillagerName: string,
        DeselectUnitLabel: string,
        Buildings: { [key: string]: string }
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
        GrassLabel: string;

        SectionFloorLabel: string;
        SectionFloorGrassLabel: string;

        SectionGroundLabel: string;
        GroundGrassLabel: string;
        GroundGrassDarkLabel: string;
        GroundGrassDryLabel: string;
        GroundDirtLabel: string;
        BrushSizeLabel: string;
        GenerateGroundButtonLabel: string;

        SectionAnimalsLabel: string;
        SectionAnimalsDeerLabel: string;
        SectionAnimalsHareLabel: string;
        SectionAnimalsWolfLabel: string;

        AnimalCreatingRadiusLabel: string;

        SectionControlsLabel: string;
        SectionControlsHintsLabel: string;
        HintLine1: string;
        HintLine2: string;
        HintLine3: string;
        HintLine4: string;
        HintLine5: string;
        SaveButtonLabel: string;
        SavedStatusLabel: string;
    }
}