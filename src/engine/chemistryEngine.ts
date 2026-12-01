import { REAGENTS } from '../data/chemistryData';
import { BeakerState, SimulationSnapshot, SolidVisualGroup } from '../types/chemistry';

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (c: number) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function lerpColor(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

const SHORT_REAGENT_NAMES: Record<string, string> = {
  water: 'Water',
  vinegar: 'Vinegar',
  oil: 'Cooking Oil',
  ethanol: 'Ethanol',
  honey: 'Honey',
  glycerin: 'Glycerin',
  lemon: 'Lemon Juice',
  limewater: 'Limewater',
  milk: 'Milk',
  cabbage: 'Cabbage Ind.',
  iodine: 'Iodine',
  red_dye: 'Red Dye',
  ink: 'Ink',
  salt: 'Salt',
  sugar: 'Sugar',
  sand: 'Sand',
  iron: 'Iron',
  bakingsoda: 'Baking Soda',
  coppersulfate: 'CuSO₄',
  cornstarch: 'Starch',
  effervescent: 'Fizz Tab',
};

export function buildMixtureDisplayName(
  items: Record<string, number>,
  fallbackTitle?: string
): string {
  const entries = Object.entries(items)
    .filter(([, count]) => count > 0)
    .map(([id]) => REAGENTS.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  if (entries.length === 0) return fallbackTitle || 'Empty Beaker';

  // Put liquids first so the bottle name highlights the mixed liquids
  const sorted = [...entries].sort((a, b) => {
    const aLiq = a.category === 'liquid' ? 0 : a.category === 'indicator' ? 1 : 2;
    const bLiq = b.category === 'liquid' ? 0 : b.category === 'indicator' ? 1 : 2;
    return aLiq - bLiq;
  });

  const parts = sorted.map((r) => SHORT_REAGENT_NAMES[r.id] ?? r.name);
  const joined =
    parts.length <= 3 ? parts.join(' + ') : `${parts.slice(0, 2).join(' + ')} +${parts.length - 2}`;

  if (
    !fallbackTitle ||
    fallbackTitle === 'Custom Lab Mixture' ||
    fallbackTitle === 'Dry Solid Mixture' ||
    fallbackTitle === 'Dissolving Solute...'
  ) {
    return entries.length === 1 ? parts[0] : `${joined} Mix`;
  }

  return fallbackTitle;
}

export function createInitialBeakerState(): BeakerState {
  return {
    items: {},
    temperature: 22,
    isHeating: false,
    isStirring: false,
    stirAmount: 0,
    evaporation: 0,
    dissolveProgress: {},
    precipitateSettled: 0,
    lastActionLabel: 'Ready for mixing',
    lastActionTime: Date.now(),
    chromatographyTested: false,
  };
}

export function createShowcaseBeakerState(): BeakerState {
  return {
    items: {
      honey: 1,
      glycerin: 1,
      water: 1,
      coppersulfate: 1,
      oil: 1,
    },
    temperature: 22,
    isHeating: false,
    isStirring: false,
    stirAmount: 1,
    evaporation: 0,
    dissolveProgress: { coppersulfate: 1 },
    precipitateSettled: 1,
    lastActionLabel: 'Showcase Density Tower',
    lastActionTime: Date.now(),
    chromatographyTested: false,
  };
}

export function stepBeakerSimulation(prev: BeakerState, dt: number): BeakerState {
  const nextItems = { ...prev.items };
  const nextDissolve = { ...prev.dissolveProgress };

  // Temperature dynamics
  let temp = prev.temperature;
  const targetTemp = prev.isHeating ? 100 : 22;
  const tempRate = prev.isHeating ? 16 : 6;
  if (temp < targetTemp) {
    temp = Math.min(targetTemp, temp + tempRate * dt);
  } else if (temp > targetTemp) {
    temp = Math.max(targetTemp, temp - tempRate * dt);
  }

  const hasEthanolOnly =
    (nextItems.ethanol ?? 0) > 0 &&
    (nextItems.water ?? 0) === 0 &&
    (nextItems.vinegar ?? 0) === 0 &&
    (nextItems.lemon ?? 0) === 0;

  const hasAqueous =
    (nextItems.water ?? 0) > 0 ||
    (nextItems.vinegar ?? 0) > 0 ||
    (nextItems.lemon ?? 0) > 0 ||
    (nextItems.limewater ?? 0) > 0 ||
    (nextItems.ethanol ?? 0) > 0 ||
    (nextItems.cabbage ?? 0) > 0 ||
    (nextItems.iodine ?? 0) > 0 ||
    (nextItems.milk ?? 0) > 0 ||
    (nextItems.red_dye ?? 0) > 0;

  // Evaporation when boiling (Ethanol boils at 78C, water at 94-100C)
  let evaporation = prev.evaporation;
  const boilPoint = hasEthanolOnly ? 78 : 94;
  if (hasAqueous && temp >= boilPoint && prev.isHeating) {
    const evapSpeed = hasEthanolOnly ? 0.24 : 0.16;
    evaporation = clamp(evaporation + dt * evapSpeed, 0, 1);
    if (evaporation >= 0.99) {
      delete nextItems.water;
      delete nextItems.vinegar;
      delete nextItems.lemon;
      delete nextItems.limewater;
      delete nextItems.ethanol;
      delete nextItems.cabbage;
      delete nextItems.iodine;
      delete nextItems.ink;
      delete nextItems.red_dye;
    }
  }

  // Stirring accumulation
  const stirAmount = prev.isStirring ? clamp(prev.stirAmount + dt * 0.55, 0, 1) : prev.stirAmount;

  // Dissolving kinetics for soluble solids when aqueous liquid is present
  const heatFactor = 1 + Math.max(0, (temp - 22) / 28);
  const stirFactor = prev.isStirring ? 3.2 : 0.45;
  const solubleIds = ['salt', 'sugar', 'bakingsoda', 'coppersulfate', 'effervescent'];
  if (hasAqueous && evaporation < 0.92) {
    for (const id of solubleIds) {
      if ((nextItems[id] ?? 0) > 0) {
        const curr = nextDissolve[id] ?? 0;
        const hasAcid = (nextItems.vinegar ?? 0) > 0 || (nextItems.lemon ?? 0) > 0;
        const speed =
          id === 'effervescent'
            ? 0.32
            : id === 'bakingsoda' && hasAcid
              ? 0.35
              : 0.16;
        nextDissolve[id] = clamp(curr + dt * speed * heatFactor * stirFactor, 0, 1);
      }
    }
  }

  const precipitateSettled = prev.isStirring
    ? clamp(prev.precipitateSettled - dt * 0.8, 0, 1)
    : clamp(prev.precipitateSettled + dt * 0.25, 0, 1);

  return {
    ...prev,
    items: nextItems,
    temperature: temp,
    stirAmount,
    evaporation,
    dissolveProgress: nextDissolve,
    precipitateSettled,
  };
}

export function evaluateBeakerSnapshot(state: BeakerState): SimulationSnapshot {
  const { items, temperature, isHeating, isStirring, stirAmount, evaporation, dissolveProgress } =
    state;
  const entries = Object.entries(items).filter(([, count]) => count > 0);

  if (entries.length === 0) {
    return {
      classification: 'Empty Vessel',
      isChemicalChange: false,
      title: 'Empty Laboratory Beaker',
      summary: 'Drag or tap liquids, powders, or crystals from the shelf into the 3D beaker.',
      observation: 'Clean dry borosilicate glass vessel at room temperature.',
      separationTip:
        'Try pouring Distilled Water, building a Honey–Water–Oil Density Tower, or reacting Vinegar + Baking Soda.',
      liquidLevel: 0,
      liquidColor: '#E0F2FE',
      liquidOpacity: 0.15,
      hasHoneyLayer: false,
      honeyLevel: 0,
      hasGlycerinLayer: false,
      glycerinLevel: 0,
      hasOilLayer: false,
      oilColor: '#F59E0B',
      oilEmulsified: false,
      vortexIntensity: 0,
      solidGroups: [],
      bubbleRate: 0,
      foamLevel: 0,
      steamRate: 0,
      precipitateColor: null,
      precipitateAmount: 0,
      crystalColor: null,
      crystalAmount: 0,
      phLevel: 7.0,
      discoveryId: null,
      beakerMood: 'idle',
    };
  }

  const countOf = (id: string) => items[id] ?? 0;
  const hasWater = countOf('water') > 0;
  const hasVinegar = countOf('vinegar') > 0;
  const hasLemon = countOf('lemon') > 0;
  const hasLimewater = countOf('limewater') > 0;
  const hasEthanol = countOf('ethanol') > 0;
  const hasRedDye = countOf('red_dye') > 0;
  const hasHoney = countOf('honey') > 0;
  const hasGlycerin = countOf('glycerin') > 0;
  const hasOil = countOf('oil') > 0;
  const hasSoap = countOf('soap') > 0;
  const hasMilk = countOf('milk') > 0;
  const hasCabbage = countOf('cabbage') > 0;
  const hasIodine = countOf('iodine') > 0;
  const hasInk = countOf('ink') > 0;
  const hasSalt = countOf('salt') > 0;
  const hasSugar = countOf('sugar') > 0;
  const hasSand = countOf('sand') > 0;
  const hasIron = countOf('iron') > 0;
  const hasBakingSoda = countOf('bakingsoda') > 0;
  const hasCopperSulfate = countOf('coppersulfate') > 0;
  const hasCornstarch = countOf('cornstarch') > 0;
  const hasEffervescent = countOf('effervescent') > 0;

  const hasAcidLiquid = hasVinegar || hasLemon;

  // Dense immiscible bottom layers (Honey & Glycerin)
  const honeyLevel = hasHoney ? clamp(countOf('honey') * 0.14, 0.12, 0.28) : 0;
  const glycerinLevel = hasGlycerin ? clamp(countOf('glycerin') * 0.14, 0.12, 0.26) : 0;

  const aqueousCount =
    countOf('water') +
    countOf('vinegar') +
    countOf('lemon') +
    countOf('limewater') +
    countOf('ethanol') * 0.85 +
    countOf('milk') * 0.75 +
    countOf('cabbage') * 0.45 +
    countOf('iodine') * 0.35 +
    countOf('soap') * 0.3 +
    countOf('ink') * 0.25 +
    countOf('red_dye') * 0.22;

  const rawLiquidLevel = clamp(aqueousCount * 0.16 * (1 - evaporation * 0.92), 0, 0.68);
  const hasAqueousLiquid = rawLiquidLevel > 0.04;

  // Estimate pH
  let ph = 7.0;
  if (hasVinegar) ph -= Math.min(4.2, countOf('vinegar') * 2.5);
  if (hasLemon) ph -= Math.min(4.6, countOf('lemon') * 2.8);
  if (hasLimewater) ph += Math.min(4.4, countOf('limewater') * 3.0);
  if (hasBakingSoda && hasAqueousLiquid) ph += Math.min(2.2, countOf('bakingsoda') * 1.4);
  if (hasSoap) ph += 0.9;
  if (hasCopperSulfate && hasAqueousLiquid) ph -= 0.7;
  ph = clamp(ph, 2.0, 11.8);

  // Base liquid appearance
  let liquidColor = '#0EA5E9';
  let liquidOpacity = 0.72;

  if (hasEthanol && !hasWater && !hasMilk) {
    liquidColor = '#22D3EE';
    liquidOpacity = 0.68;
  }
  if (hasLimewater && !hasWater && !hasMilk) {
    liquidColor = '#34D399';
    liquidOpacity = 0.74;
  }
  if (hasLemon && !hasWater && !hasMilk) {
    liquidColor = '#FACC15';
    liquidOpacity = 0.86;
  }
  if (hasVinegar && !hasWater && !hasMilk && !hasLemon) {
    liquidColor = '#FCD34D';
    liquidOpacity = 0.76;
  }
  if (hasMilk) {
    liquidColor = '#FFFFFF';
    liquidOpacity = 0.96;
  }

  if (hasCopperSulfate && hasAqueousLiquid) {
    const ratio = clamp((dissolveProgress.coppersulfate ?? 0) * 0.85 + 0.25, 0, 1);
    liquidColor = lerpColor(liquidColor, '#0369A1', ratio);
    liquidOpacity = Math.max(liquidOpacity, 0.86);
  }
  if (hasRedDye && hasAqueousLiquid) {
    liquidColor = lerpColor(liquidColor, '#DC2626', 0.9);
    liquidOpacity = Math.max(liquidOpacity, 0.88);
  }
  if (hasIodine && hasAqueousLiquid) {
    liquidColor = lerpColor(liquidColor, '#92400E', 0.82);
    liquidOpacity = Math.max(liquidOpacity, 0.88);
  }
  if (hasInk && hasAqueousLiquid) {
    liquidColor = lerpColor(liquidColor, '#0F172A', 0.92);
    liquidOpacity = Math.max(liquidOpacity, 0.94);
  }
  if (hasCabbage && hasAqueousLiquid) {
    let indicatorColor = '#7C3AED';
    if (ph < 5.5) indicatorColor = '#E11D48';
    else if (ph > 7.6) indicatorColor = '#059669';
    liquidColor = lerpColor(liquidColor, indicatorColor, 0.9);
    liquidOpacity = Math.max(liquidOpacity, 0.88);
  }

  // Chemical reactions & special states
  let bubbleRate = 0;
  let foamLevel = 0;
  let precipitateColor: string | null = null;
  let precipitateAmount = 0;
  let isChemicalChange = false;

  const hasCo2Reaction = (hasAcidLiquid && hasBakingSoda) || (hasEffervescent && hasAqueousLiquid);

  if (hasAcidLiquid && hasBakingSoda) {
    isChemicalChange = true;
    bubbleRate = 0.95;
    foamLevel = 0.85;
  }

  if (hasEffervescent && hasAqueousLiquid) {
    isChemicalChange = true;
    bubbleRate = Math.max(bubbleRate, 0.9);
    foamLevel = Math.max(foamLevel, 0.65);
    if (!hasCabbage && !hasRedDye) {
      liquidColor = lerpColor(liquidColor, '#FB923C', 0.45);
    }
  }

  if (hasLimewater && hasCo2Reaction) {
    isChemicalChange = true;
    liquidColor = '#F1F5F9';
    liquidOpacity = 0.88;
    precipitateColor = '#FFFFFF';
    precipitateAmount = Math.max(precipitateAmount, 0.72);
  }

  if (hasLimewater && hasCopperSulfate && hasAqueousLiquid) {
    isChemicalChange = true;
    precipitateColor = '#38BDF8';
    precipitateAmount = Math.max(precipitateAmount, 0.82);
    liquidColor = lerpColor(liquidColor, '#0EA5E9', 0.6);
    liquidOpacity = Math.max(liquidOpacity, 0.72);
  }

  if (hasCornstarch && hasIodine && hasAqueousLiquid) {
    isChemicalChange = true;
    liquidColor = '#1E1B4B';
    liquidOpacity = 0.92;
  }

  if (hasMilk && hasAcidLiquid) {
    isChemicalChange = true;
    precipitateColor = '#FEFCE8';
    precipitateAmount = 0.75;
    liquidColor = '#FEF9C3';
    liquidOpacity = 0.62;
  }

  if (hasCopperSulfate && hasBakingSoda && hasAqueousLiquid) {
    isChemicalChange = true;
    precipitateColor = '#2DD4BF';
    precipitateAmount = Math.max(precipitateAmount, 0.8);
    bubbleRate = Math.max(bubbleRate, 0.35);
    liquidColor = lerpColor(liquidColor, '#06B6D4', 0.55);
  }

  // Boiling bubbles & steam
  let steamRate = 0;
  const steamThreshold = hasEthanol && !hasWater ? 52 : 65;
  const boilThreshold = hasEthanol && !hasWater ? 76 : 92;
  if (hasAqueousLiquid && temperature > steamThreshold) {
    steamRate = clamp((temperature - steamThreshold) / 35, 0, 1);
  }
  if (hasAqueousLiquid && temperature >= boilThreshold && isHeating) {
    bubbleRate = Math.max(bubbleRate, 0.76);
  }

  // Oil layer & Emulsion
  const oilEmulsified = hasOil && hasAqueousLiquid && hasSoap && stirAmount > 0.35;
  const hasOilLayer = hasOil && hasAqueousLiquid && !oilEmulsified;
  const hasPureOilOnly = hasOil && !hasAqueousLiquid && !hasHoney && !hasGlycerin;

  if (oilEmulsified) {
    liquidColor = lerpColor(liquidColor, '#FBBF24', 0.72);
    liquidOpacity = Math.max(liquidOpacity, 0.92);
  } else if (hasSand && hasAqueousLiquid && isStirring) {
    liquidColor = lerpColor(liquidColor, '#B45309', 0.55);
    liquidOpacity = Math.max(liquidOpacity, 0.86);
  } else if (hasCornstarch && hasAqueousLiquid && !hasIodine) {
    liquidColor = lerpColor(liquidColor, '#F8FAFC', 0.78);
    liquidOpacity = Math.max(liquidOpacity, 0.88);
  }

  // Solid particle groups
  const solidGroups: SolidVisualGroup[] = [];
  for (const [id, count] of entries) {
    const def = REAGENTS.find((r) => r.id === id);
    if (!def || def.category !== 'solid') continue;
    const isSoluble = def.solubility === 'soluble' || def.solubility === 'reactive';
    const dissolvedRatio = hasAqueousLiquid && isSoluble ? (dissolveProgress[id] ?? 0) : 0;
    const visualCount = Math.min(48, count * 18);
    solidGroups.push({
      id: def.id,
      name: def.name,
      color: def.particleColorHex ?? def.colorHex,
      count: visualCount,
      dissolvedRatio,
      magnetic: Boolean(def.magnetic),
      settled: !isStirring && dissolvedRatio < 0.95,
    });
  }

  // Crystallization from evaporation
  let crystalAmount = 0;
  let crystalColor: string | null = null;
  if (evaporation > 0.72 && (hasSalt || hasSugar || hasCopperSulfate)) {
    crystalAmount = clamp((evaporation - 0.72) / 0.28, 0, 1);
    if (hasCopperSulfate) crystalColor = '#0EA5E9';
    else if (hasSugar) crystalColor = '#FEF3C7';
    else crystalColor = '#F8FAFC';
  }

  const layerCount =
    (hasHoney ? 1 : 0) +
    (hasGlycerin ? 1 : 0) +
    (hasAqueousLiquid ? 1 : 0) +
    (hasOil ? 1 : 0);

  let classification: SimulationSnapshot['classification'] = 'Homogeneous Solution';
  let title = 'Custom Lab Mixture';
  let summary = 'Observing particle interactions in real time.';
  let observation = 'Components are mixing inside the borosilicate beaker.';
  let equation: string | undefined;
  let separationTip = 'Use Stir, Heat, Filter, Magnet, or Separating Funnel to test separation.';
  let discoveryId: string | null = null;
  let beakerMood: SimulationSnapshot['beakerMood'] = 'curious';

  const hasInsolubleSolids = hasSand || hasIron || (hasCornstarch && !hasIodine);

  if (crystalAmount > 0.7 && !hasAqueousLiquid) {
    classification = 'Crystallized Residue';
    isChemicalChange = false;
    if (hasCopperSulfate) {
      title = 'Copper(II) Sulfate Crystals';
      summary = 'Evaporation drove off the water solvent, leaving pure azure copper(II) sulfate crystals.';
      observation = 'Geometric bright blue crystals line the dry beaker base.';
      equation = 'CuSO₄(aq) + Heat → CuSO₄·5H₂O(s) + H₂O(g)↑';
      discoveryId = 'disc_copper_crystals';
    } else {
      title = hasSalt ? 'Evaporated Salt Crystals' : 'Crystallized Solute Residue';
      summary = 'The water solvent boiled off as steam, recovering pure solid crystals.';
      observation = 'White crystalline solute residue sits at the bottom of the beaker.';
      equation = hasSalt ? 'NaCl(aq) + Heat → NaCl(s) + H₂O(g)↑' : undefined;
      discoveryId = hasSalt ? 'disc_evaporation_crystals' : null;
    }
    separationTip = 'Evaporation is complete—solute successfully recovered!';
    beakerMood = 'sparkle';
  } else if (hasLimewater && hasCo2Reaction) {
    classification = 'Chemical Reaction';
    title = 'Limewater Carbon Dioxide Test';
    summary = 'CO₂ bubbles reacted with clear limewater to precipitate insoluble white calcium carbonate.';
    observation = 'The clear limewater turns distinctly milky white while fizzing!';
    equation = 'Ca(OH)₂(aq) + CO₂(g) → CaCO₃(s)↓ + H₂O(l)';
    separationTip = 'Turning limewater milky confirms the presence of carbon dioxide gas.';
    discoveryId = 'disc_limewater_co2';
    beakerMood = 'sparkle';
  } else if (hasLimewater && hasCopperSulfate && hasAqueousLiquid) {
    classification = 'Chemical Reaction';
    title = 'Copper(II) Hydroxide Precipitate';
    summary = 'Alkaline limewater reacts with copper(II) sulfate to form a bright sky-blue solid precipitate.';
    observation = 'Fluffy blue copper(II) hydroxide clouds settle toward the floor.';
    equation = 'CuSO₄(aq) + Ca(OH)₂(aq) → Cu(OH)₂(s)↓ + CaSO₄';
    separationTip = 'Use the Filter Funnel to collect the blue precipitate on filter paper.';
    discoveryId = 'disc_copper_hydroxide';
    beakerMood = 'sparkle';
  } else if (hasAcidLiquid && hasBakingSoda) {
    classification = 'Chemical Reaction';
    title = hasLemon ? 'Citric Acid–Carbonate Effervescence' : 'Acid–Carbonate Effervescence';
    summary = 'Acid reacts chemically with baking soda to produce CO₂ gas bubbles and a new salt.';
    observation = 'Vigorous fizzing and foaming gas bubbles rise rapidly!';
    equation = 'NaHCO₃ + Acid → Salt + H₂O + CO₂(g)↑';
    separationTip = 'Chemical reactions form new substances—cannot be undone by simple filtration.';
    discoveryId = hasCabbage ? 'disc_ph_indicator' : 'disc_baking_soda_vinegar';
    beakerMood = 'fizzy';
  } else if (hasCopperSulfate && hasBakingSoda && hasAqueousLiquid) {
    classification = 'Chemical Reaction';
    title = 'Turquoise Copper Precipitate';
    summary = 'Copper(II) sulfate and sodium bicarbonate react in water to form an insoluble turquoise solid precipitate.';
    observation = 'Cloudy turquoise precipitate settles toward the bottom with gentle fizzing.';
    equation = '2CuSO₄(aq) + 2NaHCO₃(aq) → Cu₂(OH)₂CO₃(s)↓ + CO₂↑';
    separationTip = 'Use the Filter Funnel to separate the turquoise precipitate from the solution.';
    discoveryId = 'disc_copper_carbonate_precipitate';
    beakerMood = 'sparkle';
  } else if (hasCornstarch && hasIodine && hasAqueousLiquid) {
    classification = 'Chemical Reaction';
    title = 'Starch–Iodine Blue-Black Test';
    summary = 'Iodine molecules bind inside starch coils, creating an unmistakable deep blue-black complex.';
    observation = 'Liquid immediately shifts from amber/milky to deep blue-black.';
    equation = 'Starch (Amylose) + I₂ → Deep Blue-Black Complex';
    separationTip = 'Classic Science Ahead Book 8 indicator test for starch.';
    discoveryId = 'disc_starch_iodine';
    beakerMood = 'sparkle';
  } else if (hasMilk && hasAcidLiquid) {
    classification = 'Chemical Reaction';
    title = 'Acid Curdling of Milk';
    summary = 'Acid causes dissolved milk casein proteins to clump into solid white curds.';
    observation = 'Solid white curds precipitate and separate from pale yellow whey.';
    equation = 'Milk Casein + Acid → Solid Curds↓';
    separationTip = 'Use the Filter Funnel to separate the solid curds from the whey liquid.';
    discoveryId = 'disc_milk_curdling';
    beakerMood = 'curious';
  } else if (hasCabbage && hasAqueousLiquid && (hasAcidLiquid || hasLimewater || hasBakingSoda || hasSoap)) {
    classification = 'Chemical Reaction';
    title = ph < 6 ? 'Red Cabbage Indicator: Acidic (Pink-Red)' : 'Red Cabbage Indicator: Alkaline (Emerald-Teal)';
    summary =
      ph < 6
        ? 'Acids donate hydrogen ions that shift red cabbage anthocyanin from violet to vivid pink-red.'
        : 'Alkalis raise pH above 7, shifting red cabbage anthocyanin from violet to emerald-teal.';
    observation = `Solution pH is ${ph.toFixed(1)}, producing a sharp color change.`;
    equation = 'Anthocyanin + H⁺ / OH⁻ ⇌ Color Shift';
    separationTip = 'Try adding Lemon Juice, Vinegar, or Limewater to swing the pH color!';
    discoveryId = 'disc_ph_indicator';
    beakerMood = 'sparkle';
  } else if (hasEffervescent && hasAqueousLiquid) {
    classification = 'Chemical Reaction';
    title = 'Effervescent Tablet Reaction';
    summary = 'Water dissolves the dry acid and sodium bicarbonate in the tablet so they react to release CO₂ gas.';
    observation = 'Steady stream of carbon dioxide bubbles rises to the surface.';
    equation = 'NaHCO₃ + Citric Acid + H₂O → CO₂(g)↑ + Salt';
    separationTip = 'Chemical change produces a new gas that escapes into the air.';
    discoveryId = 'disc_effervescent_fizz';
    beakerMood = 'fizzy';
  } else if (oilEmulsified) {
    classification = 'Emulsified Mixture';
    title = 'Soap-Stabilized Oil Emulsion';
    summary = 'Dish soap acts as an emulsifier, coating tiny oil droplets so they remain suspended in water.';
    observation = 'Two separated layers merge into a cloudy, uniform pale emulsion.';
    equation = 'Oil + Water + Surfactant → Emulsion';
    separationTip = 'Without soap, oil and water rapidly separate back into two layers.';
    discoveryId = 'disc_emulsion_soap';
    beakerMood = 'happy';
  } else if (layerCount >= 3 || (hasHoney && (hasAqueousLiquid || hasOil || hasGlycerin))) {
    classification = 'Immiscible Layers';
    title = layerCount >= 3 ? `${layerCount}-Layer Liquid Density Tower` : 'Layered Density Mixture';
    summary = 'Dense liquids sink to the bottom (Honey 1.42 → Glycerin 1.26 → Water 1.00 → Oil 0.91 g/cm³).';
    observation = 'Distinct horizontal liquid layers stacked cleanly by density.';
    equation = 'Oil (0.91) / Water (1.00) / Glycerin (1.26) / Honey (1.42)';
    separationTip = 'Add Crimson Food Dye or Copper Sulfate to color the water layer sharply!';
    discoveryId = layerCount >= 3 ? 'disc_density_tower' : null;
    beakerMood = 'sparkle';
  } else if (hasOilLayer || (hasGlycerin && hasAqueousLiquid)) {
    classification = 'Immiscible Layers';
    title = hasOilLayer ? 'Immiscible Oil & Water Layers' : 'Glycerin & Aqueous Layers';
    summary = 'Immiscible liquids do not mix—they separate cleanly with the denser liquid underneath.';
    observation = 'Two distinct liquid layers with a sharp boundary meniscus.';
    equation = hasOilLayer ? 'Oil (0.91 g/cm³) / Water (1.00 g/cm³)' : 'Water (1.00) / Glycerin (1.26)';
    separationTip = hasOilLayer
      ? 'Use the Separating Funnel to drain the lower layer, or add Honey & Dish Soap!'
      : 'Add Golden Honey or Cooking Oil to build a 3-layer Density Tower!';
    discoveryId = hasOilLayer ? 'disc_oil_water_layers' : null;
    beakerMood = 'curious';
  } else if (!hasAqueousLiquid && !hasOil && !hasHoney && !hasGlycerin && hasIron && hasSand) {
    classification = 'Solid-Solid Mixture';
    title = 'Iron Filings & Sand Mixture';
    summary = 'Two insoluble solids physically mixed together—each keeps its own physical properties.';
    observation = 'Dark metallic iron specks are scattered among golden sand grains.';
    equation = 'Fe(s) + SiO₂(s)';
    separationTip = 'Use the Bar Magnet to attract and extract the magnetic iron filings!';
    discoveryId = 'disc_iron_sand_mix';
    beakerMood = 'curious';
  } else if (!hasAqueousLiquid && !hasPureOilOnly && !hasHoney && !hasGlycerin && entries.length === 1) {
    const solo = REAGENTS.find((r) => r.id === entries[0][0])!;
    classification = 'Pure Substance';
    title = `Pure ${solo.name}`;
    summary = solo.description;
    observation = `Only ${solo.name} (${solo.formula}) is currently inside the vessel.`;
    separationTip = 'Add a solvent like Distilled Water or another substance to form a mixture!';
    beakerMood = 'idle';
  } else if (!hasAqueousLiquid && !hasPureOilOnly && !hasHoney && !hasGlycerin && entries.length > 1) {
    classification = 'Solid-Solid Mixture';
    title = 'Dry Solid Mixture';
    summary = 'Solid particles sit side-by-side without dissolving or reacting until a solvent is added.';
    observation = 'Granular solid particles mixed physically at the bottom of the beaker.';
    separationTip = hasIron
      ? 'Use the Bar Magnet to remove Iron Filings, or add Water to dissolve soluble salts.'
      : 'Add Distilled Water to separate soluble crystals from insoluble solids.';
    beakerMood = 'curious';
  } else if (hasAqueousLiquid && hasSalt && hasSand) {
    classification = 'Heterogeneous Suspension';
    title = 'Salt, Sand & Water Mixture';
    summary = 'Salt dissolves in the water while insoluble sand forms a suspension at the bottom.';
    observation = 'Clear saltwater above with settled sand grains underneath.';
    equation = 'NaCl(aq) + SiO₂(s)';
    separationTip = 'Step 1: Filter out the sand. Step 2: Boil with Bunsen Burner to evaporate salt crystals!';
    discoveryId = 'disc_salt_sand_water';
    beakerMood = 'curious';
  } else if (hasAqueousLiquid && hasInsolubleSolids) {
    classification = 'Heterogeneous Suspension';
    title = hasSand ? 'Sand & Water Suspension' : hasIron ? 'Iron Filings in Water' : 'Cloudy Starch Suspension';
    summary = 'Insoluble solid particles remain suspended when stirred and settle to the bottom on standing.';
    observation = isStirring ? 'Particles swirl in a cloudy vortex!' : 'Solid sediment settles on the beaker floor.';
    equation = hasSand ? 'SiO₂(s) + H₂O(l) → Suspension' : undefined;
    separationTip = hasIron
      ? 'Use the Bar Magnet or Filter Funnel to extract the iron filings!'
      : 'Use the Filter Funnel to trap the solid residue and collect clear filtrate.';
    discoveryId = hasSand ? 'disc_sand_suspension' : null;
    beakerMood = 'curious';
  } else if (hasAqueousLiquid && (hasSalt || hasSugar || hasCopperSulfate || hasInk || hasRedDye)) {
    const allSolubleDissolved = solidGroups.every((g) => g.dissolvedRatio >= 0.88);
    if (allSolubleDissolved) {
      classification = 'Homogeneous Solution';
      if (hasCopperSulfate) {
        title = 'Copper(II) Sulfate Solution';
        summary = 'Copper(II) sulfate has dissolved completely into a transparent, vibrant blue solution.';
        observation = 'Uniform sky-blue solution with zero undissolved crystals.';
        equation = 'CuSO₄(s) + H₂O(l) → Cu²⁺(aq) + SO₄²⁻(aq)';
        discoveryId = 'disc_copper_solution';
      } else if (hasSalt) {
        title = 'Clear Saltwater Solution';
        summary = 'Salt is completely dissolved in water—every drop has the exact same composition.';
        observation = 'Crystal-clear liquid; salt particles are invisible and pass through filter paper.';
        equation = 'NaCl(s) + H₂O(l) → NaCl(aq)';
        discoveryId = 'disc_salt_solution';
      } else if (hasSugar) {
        title = 'Clear Sugar Solution';
        summary = 'Sugar molecules are uniformly dispersed throughout the water solvent.';
        observation = 'Transparent sweet solution with no sediment.';
        equation = 'C₁₂H₂₂O₁₁(s) + H₂O(l) → C₁₂H₂₂O₁₁(aq)';
        discoveryId = 'disc_sugar_solution';
      } else if (hasRedDye) {
        title = 'Crimson Aqueous Solution';
        summary = 'Red dye molecules diffuse uniformly throughout the aqueous solvent.';
        observation = 'Vibrant, crystal-clear crimson liquid.';
      } else {
        title = 'Diffused Ink Solution';
        summary = 'Water-soluble dye molecules diffuse evenly through the solvent.';
        observation = 'Uniformly tinted dark liquid.';
      }
      separationTip = 'Cannot be separated by filtration—use the Bunsen Burner to evaporate water and recover crystals!';
      beakerMood = 'happy';
    } else {
      classification = 'Homogeneous Solution';
      title = 'Dissolving Solute...';
      summary = 'Solute crystals are dissolving into the solvent. Stir or heat to speed up dissolving!';
      observation = 'Undissolved crystals sit at the bottom and shrink gradually.';
      separationTip = 'Activate the Glass Stirring Rod or Bunsen Burner to dissolve faster!';
      beakerMood = 'curious';
    }
  } else if (entries.length === 1 && (hasAqueousLiquid || hasPureOilOnly || hasHoney || hasGlycerin)) {
    const solo = REAGENTS.find((r) => r.id === entries[0][0])!;
    classification = 'Pure Substance';
    title = `Pure ${solo.name}`;
    summary = solo.description;
    observation = `${solo.name} (${solo.formula}) at ${Math.round(temperature)} °C.`;
    if (hasEthanol && isHeating && temperature >= 76) {
      discoveryId = 'disc_ethanol_evaporation';
      observation = 'Ethanol is rapidly boiling at 78 °C!';
    }
    separationTip = 'Add another liquid to compare density layers, or add a solute/indicator!';
    beakerMood = 'idle';
  }

  if (isHeating && temperature > 80 && beakerMood === 'idle') {
    beakerMood = 'hot';
  }

  if (title === 'Custom Lab Mixture' && entries.length > 0) {
    title = buildMixtureDisplayName(state.items, title);
  }

  return {
    classification,
    isChemicalChange,
    title,
    summary,
    observation,
    equation,
    separationTip,
    liquidLevel: rawLiquidLevel,
    liquidColor,
    liquidOpacity,
    hasHoneyLayer: hasHoney,
    honeyLevel,
    hasGlycerinLayer: hasGlycerin,
    glycerinLevel,
    hasOilLayer: hasOilLayer || hasPureOilOnly,
    oilColor: '#F59E0B',
    oilEmulsified,
    vortexIntensity:
      isStirring && (hasAqueousLiquid || hasHoney || hasGlycerin || hasOil) ? 1.0 : 0.0,
    solidGroups,
    bubbleRate,
    foamLevel,
    steamRate,
    precipitateColor,
    precipitateAmount,
    crystalColor,
    crystalAmount,
    phLevel: ph,
    discoveryId,
    beakerMood,
  };
}
