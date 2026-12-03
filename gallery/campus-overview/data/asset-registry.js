// Static asset registry for all 130 campus textures and reference photographs.
// Bundler behavior (tools/build.mjs):
//   - Target A (dist/web/): external-assets plugin rewrites imports to clean "./assets/..." URL strings
//   - Target B (dist/portable/campus-overview.html (alias campus.html)): esbuild dataurl loader inlines every image for offline single-file HTML
import asset_sports_0 from '../assets/sports/screen.jpg';
import asset_sports_1 from '../assets/sports/redWindow.jpg';
import asset_sports_2 from '../assets/sports/whiteWindow.jpg';
import asset_sports_3 from '../assets/sports/glazed.jpg';
import asset_sports_4 from '../assets/sports/lowerPane.jpg';
import asset_sports_5 from '../assets/sports/bark.jpg';
import asset_sports_6 from '../assets/sports/stone.jpg';
import asset_sports_7 from '../assets/sports/treeCrown.png';
import asset_sports_8 from '../assets/sports/wallArt1.png';
import asset_sports_9 from '../assets/sports/wallArt2.png';
import asset_courtyard_10 from '../assets/courtyard/pennants.jpg';
import asset_courtyard_11 from '../assets/courtyard/union.jpg';
import asset_courtyard_12 from '../assets/courtyard/science.jpg';
import asset_courtyard_13 from '../assets/courtyard/collage.jpg';
import asset_courtyard_14 from '../assets/courtyard/directory.jpg';
import asset_courtyard_15 from '../assets/courtyard/exit.jpg';
import asset_courtyard_16 from '../assets/courtyard/photoBoard.jpg';
import asset_courtyard_17 from '../assets/courtyard/notices.jpg';
import asset_courtyard_18 from '../assets/courtyard/deck.jpg';
import asset_courtyard_19 from '../assets/courtyard/fireCase.jpg';
import asset_courtyard_20 from '../assets/courtyard/fireLower.jpg';
import asset_courtyard_21 from '../assets/courtyard/chemistry.jpg';
import asset_courtyard_22 from '../assets/courtyard/chemTitle.jpg';
import asset_courtyard_23 from '../assets/courtyard/chemPics.jpg';
import asset_courtyard_24 from '../assets/courtyard/woodgrain.jpg';
import asset_courtyard_25 from '../assets/courtyard/floorTile.jpg';
import asset_courtyard_26 from '../assets/courtyard/film.webp';
import asset_courtyard_27 from '../assets/courtyard/night.jpg';
import asset_gate_28 from '../assets/gate/bannerL.jpg';
import asset_gate_29 from '../assets/gate/bannerR.jpg';
import asset_gate_30 from '../assets/gate/led.jpg';
import asset_gate_31 from '../assets/gate/inscription.png';
import asset_gate_32 from '../assets/gate/pane0.jpg';
import asset_gate_33 from '../assets/gate/pane1.jpg';
import asset_gate_34 from '../assets/gate/pane2.jpg';
import asset_gate_35 from '../assets/gate/pane3.jpg';
import asset_gate_36 from '../assets/gate/pane4.jpg';
import asset_gate_37 from '../assets/gate/pane5.jpg';
import asset_gate_38 from '../assets/gate/upperGallery.jpg';
import asset_gate_39 from '../assets/gate/leaves.jpg';
import asset_gate_40 from '../assets/gate/limestone.jpg';
import asset_gate_41 from '../assets/gate/skyline.jpg';
import asset_gate_42 from '../assets/gate/oakVeneer.jpg';
import asset_gate_43 from '../assets/gate/academic.jpg';
import asset_gate_44 from '../assets/gate/education.jpg';
import asset_gate_45 from '../assets/gate/campusLife.jpg';
import asset_gate_46 from '../assets/gate/cas.jpg';
import asset_gate_47 from '../assets/gate/majorEvents.jpg';
import asset_gate_48 from '../assets/gate/global1.jpg';
import asset_gate_49 from '../assets/gate/global2.jpg';
import asset_gate_50 from '../assets/gate/service.jpg';
import asset_gate_51 from '../assets/gate/notice.jpg';
import asset_gate_52 from '../assets/gate/stars.jpg';
import asset_gate_53 from '../assets/gate/anniversaryBase.jpg';
import asset_gate_54 from '../assets/gate/labGuide.jpg';
import asset_gate_55 from '../assets/gate/entryLogo.jpg';
import asset_gate_56 from '../assets/gate/award1.jpg';
import asset_gate_57 from '../assets/gate/award2.jpg';
import asset_gate_58 from '../assets/gate/award3.jpg';
import asset_gate_59 from '../assets/gate/award4.jpg';
import asset_gate_60 from '../assets/gate/curvePane0.jpg';
import asset_gate_61 from '../assets/gate/curvePane1.jpg';
import asset_gate_62 from '../assets/gate/curvePane2.jpg';
import asset_references_63 from '../assets/references/ref-00-elevation.jpg';
import asset_references_64 from '../assets/references/ref-01-hoops.jpg';
import asset_references_65 from '../assets/references/ref-02-canopy.jpg';
import asset_references_66 from '../assets/references/ref-03-cross.jpg';
import asset_references_67 from '../assets/references/ref-04-volley.jpg';
import asset_references_68 from '../assets/references/ref-05-bend.jpg';
import asset_references_69 from '../assets/references/ref-06-screen.jpg';
import asset_references_70 from '../assets/references/ref-07-threshold.jpg';
import asset_references_71 from '../assets/references/ref-08-deck.jpg';
import asset_references_72 from '../assets/references/ref-09-palms.jpg';
import asset_references_73 from '../assets/references/ref-10-gallery.jpg';
import asset_references_74 from '../assets/references/ref-11-passage.jpg';
import asset_references_75 from '../assets/references/ref-12-inside.jpg';
import asset_references_76 from '../assets/references/ref-13-gate_athreshold.jpg';
import asset_references_77 from '../assets/references/ref-14-gate_awide.jpg';
import asset_references_78 from '../assets/references/ref-15-gate_ahonor.jpg';
import asset_references_79 from '../assets/references/ref-16-gate_aacademic.jpg';
import asset_references_80 from '../assets/references/ref-17-gate_afarleft.jpg';
import asset_references_81 from '../assets/references/ref-18-gate_afarright.jpg';
import asset_references_82 from '../assets/references/ref-19-gate_ascreen.jpg';
import asset_references_83 from '../assets/references/ref-20-gate_amini.jpg';
import asset_references_84 from '../assets/references/ref-21-gate_dhall.jpg';
import asset_references_85 from '../assets/references/ref-22-gate_dbooks.jpg';
import asset_references_86 from '../assets/references/ref-23-gate_dheart.jpg';
import asset_references_87 from '../assets/references/ref-24-gate_dback.jpg';
import asset_references_88 from '../assets/references/ref-25-gate_dright.jpg';
import asset_references_89 from '../assets/references/ref-26-gate_facade.jpg';
import asset_references_90 from '../assets/references/ref-27-gate_link.jpg';
import asset_references_91 from '../assets/references/ref-28-gate_lawn.jpg';
import asset_references_92 from '../assets/references/ref-29-gate_path.jpg';
import asset_references_93 from '../assets/references/ref-30-gate_facade.jpg';
import asset_references_94 from '../assets/references/ref-31-gate_gate.jpg';
import asset_references_95 from '../assets/references/ref-32-gate_axis.jpg';
import asset_references_96 from '../assets/references/ref-33-gate_rock.jpg';
import asset_references_97 from '../assets/references/ref-34-gate_corner.jpg';
import asset_references_98 from '../assets/references/ref-35-gate_dwide.jpg';
import asset_references_99 from '../assets/references/ref-36-gate_truss.jpg';
import asset_references_100 from '../assets/references/ref-37-gate_doors.jpg';
import asset_references_101 from '../assets/references/ref-38-gate_dkioskoutside.jpg';
import asset_references_102 from '../assets/references/ref-39-gardenphoto1.jpg';
import asset_references_103 from '../assets/references/ref-40-gardenphoto2.jpg';
import asset_references_104 from '../assets/references/ref-41-gardenphoto3.jpg';
import asset_references_105 from '../assets/references/ref-42-gardenphoto4.jpg';
import asset_references_106 from '../assets/references/ref-43-gardenphoto5.jpg';
import asset_references_107 from '../assets/references/ref-44-gardenphoto6.jpg';
import asset_references_108 from '../assets/references/ref-45-gardenphoto7.jpg';
import asset_references_109 from '../assets/references/ref-46-gardenphoto8.jpg';
import asset_references_110 from '../assets/references/ref-47-gardenphoto9.jpg';
import asset_references_111 from '../assets/references/ref-48-gardenphoto10.jpg';
import asset_references_112 from '../assets/references/ref-49-gardenphoto11.jpg';
import asset_references_113 from '../assets/references/ref-50-gardenphoto12.jpg';
import asset_references_114 from '../assets/references/ref-51-gardenphoto13.jpg';
import asset_references_115 from '../assets/references/ref-52-gardenphoto14.jpg';
import asset_references_116 from '../assets/references/ref-53-gardenphoto15.jpg';
import asset_references_117 from '../assets/references/ref-54-gardenphoto16.jpg';
import asset_references_118 from '../assets/references/ref-55-gardenphoto17.jpg';
import asset_references_119 from '../assets/references/ref-56-gardenphoto18.jpg';
import asset_references_120 from '../assets/references/ref-57-gardenphoto19.jpg';
import asset_references_121 from '../assets/references/ref-58-gardenphoto20.jpg';
import asset_references_122 from '../assets/references/ref-59-gardenphoto21.jpg';
import asset_references_123 from '../assets/references/ref-60-gardenphoto22.jpg';
import asset_references_124 from '../assets/references/ref-61-gardenphoto23.jpg';
import asset_references_125 from '../assets/references/ref-62-gardenphoto24.jpg';
import asset_references_126 from '../assets/references/ref-63-gardenphoto25.jpg';
import asset_references_127 from '../assets/references/ref-64-gardenphoto26.jpg';
import asset_references_128 from '../assets/references/ref-65-gardenphoto27.jpg';
import asset_references_129 from '../assets/references/ref-66-gardenphoto28.jpg';

export const sportsSurfaces = {
  "screen": asset_sports_0,
  "redWindow": asset_sports_1,
  "whiteWindow": asset_sports_2,
  "glazed": asset_sports_3,
  "lowerPane": asset_sports_4,
  "bark": asset_sports_5,
  "stone": asset_sports_6,
  "treeCrown": asset_sports_7,
  "wallArt1": asset_sports_8,
  "wallArt2": asset_sports_9,
};

export const courtyardTextures = {
  "pennants": asset_courtyard_10,
  "union": asset_courtyard_11,
  "science": asset_courtyard_12,
  "collage": asset_courtyard_13,
  "directory": asset_courtyard_14,
  "exit": asset_courtyard_15,
  "photoBoard": asset_courtyard_16,
  "notices": asset_courtyard_17,
  "deck": asset_courtyard_18,
  "fireCase": asset_courtyard_19,
  "fireLower": asset_courtyard_20,
  "chemistry": asset_courtyard_21,
  "chemTitle": asset_courtyard_22,
  "chemPics": asset_courtyard_23,
  "woodgrain": asset_courtyard_24,
  "floorTile": asset_courtyard_25,
  "film": asset_courtyard_26,
  "night": asset_courtyard_27,
};

export const gateTextures = {
  "bannerL": asset_gate_28,
  "bannerR": asset_gate_29,
  "led": asset_gate_30,
  "inscription": asset_gate_31,
  "pane0": asset_gate_32,
  "pane1": asset_gate_33,
  "pane2": asset_gate_34,
  "pane3": asset_gate_35,
  "pane4": asset_gate_36,
  "pane5": asset_gate_37,
  "upperGallery": asset_gate_38,
  "leaves": asset_gate_39,
  "limestone": asset_gate_40,
  "skyline": asset_gate_41,
  "oakVeneer": asset_gate_42,
  "academic": asset_gate_43,
  "education": asset_gate_44,
  "campusLife": asset_gate_45,
  "cas": asset_gate_46,
  "majorEvents": asset_gate_47,
  "global1": asset_gate_48,
  "global2": asset_gate_49,
  "service": asset_gate_50,
  "notice": asset_gate_51,
  "stars": asset_gate_52,
  "anniversaryBase": asset_gate_53,
  "labGuide": asset_gate_54,
  "entryLogo": asset_gate_55,
  "award1": asset_gate_56,
  "award2": asset_gate_57,
  "award3": asset_gate_58,
  "award4": asset_gate_59,
  "curvePane0": asset_gate_60,
  "curvePane1": asset_gate_61,
  "curvePane2": asset_gate_62,
};

export const referenceImageByPath = {
  "assets/references/ref-00-elevation.jpg": asset_references_63,
  "assets/references/ref-01-hoops.jpg": asset_references_64,
  "assets/references/ref-02-canopy.jpg": asset_references_65,
  "assets/references/ref-03-cross.jpg": asset_references_66,
  "assets/references/ref-04-volley.jpg": asset_references_67,
  "assets/references/ref-05-bend.jpg": asset_references_68,
  "assets/references/ref-06-screen.jpg": asset_references_69,
  "assets/references/ref-07-threshold.jpg": asset_references_70,
  "assets/references/ref-08-deck.jpg": asset_references_71,
  "assets/references/ref-09-palms.jpg": asset_references_72,
  "assets/references/ref-10-gallery.jpg": asset_references_73,
  "assets/references/ref-11-passage.jpg": asset_references_74,
  "assets/references/ref-12-inside.jpg": asset_references_75,
  "assets/references/ref-13-gate_athreshold.jpg": asset_references_76,
  "assets/references/ref-14-gate_awide.jpg": asset_references_77,
  "assets/references/ref-15-gate_ahonor.jpg": asset_references_78,
  "assets/references/ref-16-gate_aacademic.jpg": asset_references_79,
  "assets/references/ref-17-gate_afarleft.jpg": asset_references_80,
  "assets/references/ref-18-gate_afarright.jpg": asset_references_81,
  "assets/references/ref-19-gate_ascreen.jpg": asset_references_82,
  "assets/references/ref-20-gate_amini.jpg": asset_references_83,
  "assets/references/ref-21-gate_dhall.jpg": asset_references_84,
  "assets/references/ref-22-gate_dbooks.jpg": asset_references_85,
  "assets/references/ref-23-gate_dheart.jpg": asset_references_86,
  "assets/references/ref-24-gate_dback.jpg": asset_references_87,
  "assets/references/ref-25-gate_dright.jpg": asset_references_88,
  "assets/references/ref-26-gate_facade.jpg": asset_references_89,
  "assets/references/ref-27-gate_link.jpg": asset_references_90,
  "assets/references/ref-28-gate_lawn.jpg": asset_references_91,
  "assets/references/ref-29-gate_path.jpg": asset_references_92,
  "assets/references/ref-30-gate_facade.jpg": asset_references_93,
  "assets/references/ref-31-gate_gate.jpg": asset_references_94,
  "assets/references/ref-32-gate_axis.jpg": asset_references_95,
  "assets/references/ref-33-gate_rock.jpg": asset_references_96,
  "assets/references/ref-34-gate_corner.jpg": asset_references_97,
  "assets/references/ref-35-gate_dwide.jpg": asset_references_98,
  "assets/references/ref-36-gate_truss.jpg": asset_references_99,
  "assets/references/ref-37-gate_doors.jpg": asset_references_100,
  "assets/references/ref-38-gate_dkioskoutside.jpg": asset_references_101,
  "assets/references/ref-39-gardenphoto1.jpg": asset_references_102,
  "assets/references/ref-40-gardenphoto2.jpg": asset_references_103,
  "assets/references/ref-41-gardenphoto3.jpg": asset_references_104,
  "assets/references/ref-42-gardenphoto4.jpg": asset_references_105,
  "assets/references/ref-43-gardenphoto5.jpg": asset_references_106,
  "assets/references/ref-44-gardenphoto6.jpg": asset_references_107,
  "assets/references/ref-45-gardenphoto7.jpg": asset_references_108,
  "assets/references/ref-46-gardenphoto8.jpg": asset_references_109,
  "assets/references/ref-47-gardenphoto9.jpg": asset_references_110,
  "assets/references/ref-48-gardenphoto10.jpg": asset_references_111,
  "assets/references/ref-49-gardenphoto11.jpg": asset_references_112,
  "assets/references/ref-50-gardenphoto12.jpg": asset_references_113,
  "assets/references/ref-51-gardenphoto13.jpg": asset_references_114,
  "assets/references/ref-52-gardenphoto14.jpg": asset_references_115,
  "assets/references/ref-53-gardenphoto15.jpg": asset_references_116,
  "assets/references/ref-54-gardenphoto16.jpg": asset_references_117,
  "assets/references/ref-55-gardenphoto17.jpg": asset_references_118,
  "assets/references/ref-56-gardenphoto18.jpg": asset_references_119,
  "assets/references/ref-57-gardenphoto19.jpg": asset_references_120,
  "assets/references/ref-58-gardenphoto20.jpg": asset_references_121,
  "assets/references/ref-59-gardenphoto21.jpg": asset_references_122,
  "assets/references/ref-60-gardenphoto22.jpg": asset_references_123,
  "assets/references/ref-61-gardenphoto23.jpg": asset_references_124,
  "assets/references/ref-62-gardenphoto24.jpg": asset_references_125,
  "assets/references/ref-63-gardenphoto25.jpg": asset_references_126,
  "assets/references/ref-64-gardenphoto26.jpg": asset_references_127,
  "assets/references/ref-65-gardenphoto27.jpg": asset_references_128,
  "assets/references/ref-66-gardenphoto28.jpg": asset_references_129,
};
