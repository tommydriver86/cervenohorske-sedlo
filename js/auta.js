// Parametry vozů. Hmotnost, výkon a moment vycházejí z udávaných hodnot výrobců (zaokrouhleno),
// rozvor, rozchod a poloměry kol jsou změřené z modelů.
// rychlosti = km/h na jednotlivé stupně při otáčkách omezovače.
export const AUTA = [
  {
    id: 'm3', sklo: ['Merged_materials'], znacka: 'BMW', jmeno: 'M3 G80', pohon: 'Zadní', vykon: 375, moment: 650, hmotnost: 1730,
    predek: 0.52, vpredu: 0, volnobeh: 900, omezovac: 7200, turbo: true,
    rychlosti: [56, 88, 124, 160, 202, 250, 300, 340],
    grip: 1.14, pritlak: 0.25, odpor: 0.42, teziste: 0.48, zamek: 900, valce: 6,
    rozvor: 2.857, rozchod: [1.62, 1.60], kolo: [0.334, 0.338], delka: 4.8, sirka: 1.9,
    popis: 'Nejochotnější k driftu: dlouhý rozvor, pohon vzadu a moment odspodu.',
  },
  {
    id: 'e36', znacka: 'BMW', jmeno: 'M3 E36 3.2 Evo', pohon: 'Zadní', vykon: 236, moment: 350, hmotnost: 1460,
    predek: 0.51, vpredu: 0, volnobeh: 850, omezovac: 7600, turbo: false,
    rychlosti: [62, 102, 145, 188, 230, 272],
    grip: 1.14, pritlak: 0.45, odpor: 0.40, teziste: 0.47, zamek: 800, valce: 6,
    rozvor: 2.70, rozchod: [1.422, 1.444], kolo: [0.318, 0.318], delka: 4.44, sirka: 1.82, svetla: 0.74,
    popis: 'Legenda z devadesátek: atmosférický řadový šestiválec 3,2 l, závodní křídlo a polep. Lehká záď jde do smyku čistě plynem.',
  },
  {
    id: 'b120', znacka: 'BMW', jmeno: '120i F20 M2 CS', pohon: 'Zadní', vykon: 331, moment: 550, hmotnost: 1520,
    predek: 0.52, vpredu: 0, volnobeh: 900, omezovac: 7600, turbo: true,
    rychlosti: [60, 104, 158, 208, 254, 300],
    grip: 1.15, pritlak: 0.25, odpor: 0.40, teziste: 0.48, zamek: 850, valce: 6,
    rozvor: 2.69, rozchod: [1.53, 1.54], kolo: [0.313, 0.313], delka: 4.39, sirka: 1.8,
    popis: 'Přestavba s motorem z M2 CS. Krátký rozvor a 450 koní vzadu: plyn dávkuj opatrně.',
  },
  {
    id: 'gt3t', znacka: 'Porsche', jmeno: '911 GT3 Touring', pohon: 'Zadní', vykon: 375, moment: 450, hmotnost: 1420,
    predek: 0.40, vpredu: 0, volnobeh: 950, omezovac: 9000, turbo: false,
    rychlosti: [78, 122, 168, 214, 262, 315],
    grip: 1.27, pritlak: 0.7, odpor: 0.48, teziste: 0.44, zamek: 750, valce: 6,
    rozvor: 2.457, rozchod: [1.60, 1.55], kolo: [0.339, 0.356], delka: 4.57, sirka: 1.86,
    popis: 'GT3 bez velkého křídla. Méně přítlaku než RS, záď je živější.',
  },
  {
    id: 'gt4', znacka: 'Porsche', jmeno: '718 Cayman GT4 RS', pohon: 'Zadní', vykon: 368, moment: 450, hmotnost: 1415,
    predek: 0.44, vpredu: 0, volnobeh: 950, omezovac: 9000, turbo: false,
    rychlosti: [73, 112, 150, 190, 232, 275, 305],
    grip: 1.25, pritlak: 0.9, odpor: 0.5, teziste: 0.44, zamek: 700, valce: 6,
    rozvor: 2.471, rozchod: [1.52, 1.49], kolo: [0.327, 0.333], delka: 4.45, sirka: 1.82,
    popis: 'Motor uprostřed, vytáčí se k 9 000. Přesný v každé serpentině.',
  },
  {
    id: 'gt3', znacka: 'Porsche', jmeno: '911 GT3 RS', pohon: 'Zadní', vykon: 386, moment: 465, hmotnost: 1450,
    predek: 0.40, vpredu: 0, volnobeh: 950, omezovac: 9000, turbo: false,
    rychlosti: [75, 115, 150, 187, 224, 262, 298],
    grip: 1.32, pritlak: 2.2, odpor: 0.62, teziste: 0.44, zamek: 800, valce: 6,
    rozvor: 2.455, rozchod: [1.56, 1.54], kolo: [0.365, 0.385], delka: 4.57, sirka: 1.9,
    popis: 'Okruhové pneumatiky a obrovský přítlak. Nejrychlejší na čas.',
  },
  {
    id: 'r8', kokpit: [0.39, 0.93, 0.22], znacka: 'Audi', jmeno: 'R8 Spyder V10', pohon: 'Všechna čtyři', vykon: 456, moment: 580, hmotnost: 1720,
    predek: 0.43, vpredu: 0.28, volnobeh: 950, omezovac: 8700, turbo: false,
    rychlosti: [66, 102, 142, 186, 236, 285, 330],
    grip: 1.18, pritlak: 0.6, odpor: 0.45, teziste: 0.45, zamek: 800, valce: 10,
    rozvor: 2.65, rozchod: [1.63, 1.62], kolo: [0.335, 0.35], delka: 4.42, sirka: 1.94,
    popis: 'Atmosférický desetiválec a quattro. Z vracečky vyrazí jako první.',
  },
  {
    id: 'm5', sklo: ['Glass'], znacka: 'BMW', jmeno: 'M5 G90', pohon: 'Všechna čtyři', vykon: 535, moment: 1000, hmotnost: 2435,
    predek: 0.50, vpredu: 0.22, volnobeh: 800, omezovac: 7200, turbo: true,
    rychlosti: [56, 90, 128, 168, 210, 258, 305, 350],
    grip: 1.12, pritlak: 0.3, odpor: 0.46, teziste: 0.5, zamek: 1200, valce: 8,
    rozvor: 3.008, rozchod: [1.67, 1.67], kolo: [0.355, 0.355], delka: 5.1, sirka: 1.97,
    popis: 'Nejsilnější a nejtěžší. Na rovinkách letí, do serpentin brzdi brzy.',
  },
  {
    id: 'm135', znacka: 'BMW', jmeno: 'M135i F20 S55', pohon: 'Zadní', vykon: 302, moment: 550, hmotnost: 1560,
    predek: 0.53, vpredu: 0, volnobeh: 900, omezovac: 7600, turbo: true,
    rychlosti: [60, 104, 158, 208, 254, 300],
    grip: 1.15, pritlak: 0.25, odpor: 0.40, teziste: 0.48, zamek: 850, valce: 6,
    rozvor: 2.693, rozchod: [1.50, 1.50], kolo: [0.316, 0.316], delka: 4.35, sirka: 1.77,
    popis: 'Pětidveřová jednička s motorem z M2 Competition a brzdami AP Racing.',
  },
  {
    id: 'm240', znacka: 'BMW', jmeno: 'M240i xDrive G42', pohon: 'Všechna čtyři', vykon: 275, moment: 500, hmotnost: 1690,
    predek: 0.53, vpredu: 0.35, volnobeh: 750, omezovac: 7000, turbo: true,
    rychlosti: [55, 86, 128, 160, 209, 250, 290, 330],
    grip: 1.12, pritlak: 0.25, odpor: 0.40, teziste: 0.49, zamek: 700, valce: 6,
    rozvor: 2.73, rozchod: [1.53, 1.54], kolo: [0.334, 0.334], delka: 4.55, sirka: 1.84,
    popis: 'Kompaktní kupé s xDrive. Ze serpentin vyrazí jistě, v Driftu jde síla hlavně dozadu.',
  },
  {
    id: 'm440', znacka: 'BMW', jmeno: 'M440i xDrive G22', pohon: 'Všechna čtyři', vykon: 275, moment: 500, hmotnost: 1740,
    predek: 0.52, vpredu: 0.35, volnobeh: 750, omezovac: 7000, turbo: true,
    rychlosti: [55, 86, 128, 160, 209, 250, 290, 330],
    grip: 1.12, pritlak: 0.25, odpor: 0.42, teziste: 0.49, zamek: 700, valce: 6,
    rozvor: 2.854, rozchod: [1.56, 1.56], kolo: [0.337, 0.337], delka: 4.77, sirka: 1.85,
    popis: 'Delší a klidnější kupé. Dlouhý rozvor drží drift stabilně.',
  },
  {
    id: 'golf', znacka: 'Volkswagen', jmeno: 'Golf GTI 7.5', pohon: 'Přední', vykon: 169, moment: 350, hmotnost: 1350,
    predek: 0.61, vpredu: 1, volnobeh: 800, omezovac: 6500, turbo: true,
    rychlosti: [55, 92, 138, 180, 218, 250],
    grip: 1.05, pritlak: 0.1, odpor: 0.37, teziste: 0.5, zamek: 250, valce: 4,
    rozvor: 2.631, rozchod: [1.55, 1.55], kolo: [0.317, 0.317], delka: 4.27, sirka: 1.8,
    popis: 'Facelift 7.5 s 230 koňmi. Pohon vpředu, zadek se utrhne jen ruční brzdou nebo ubráním plynu v zatáčce.',
  },
  {
    id: 'titus', znacka: 'Tatra', jmeno: 'Titus 6×6', pohon: 'Všech šest', vykon: 324, moment: 1800, hmotnost: 19000,
    predek: 0.333, vpredu: 0.34, volnobeh: 650, omezovac: 2300, turbo: true,
    rychlosti: [15, 26, 42, 62, 85, 110],
    grip: 0.85, pritlak: 0, odpor: 3.2, teziste: 1.5, zamek: 6000, valce: 6,
    rozvor: 3.78, rozchod: [2.05, 2.05], kolo: [0.705, 0.705], delka: 7.9, sirka: 2.55,
    drift: false, kamera: 1.9, oci: [2.75, 2.35], kokpit: [0.55, 2.6, 2.0], svetla: 1.1,
    popis: 'Obrněný transportér, 19 tun a šest kol. Do serpentin brzdi hodně brzy.',
  },
];

export const POCASI = [
  { id: 'leto', jmeno: 'Léto', popis: 'suchý asfalt', grip: 1 },
  { id: 'podzim', jmeno: 'Podzim', popis: 'mokrá silnice', grip: 0.74 },
  { id: 'zima', jmeno: 'Zima', popis: 'sníh na silnici', grip: 0.46 },
];

// uhel = od jakého smyku (rad) začne asistent krotit plyn a otáčení vozu, tlum = jak silně
export const ASISTENTI = [
  { id: 'drift', jmeno: 'Drift', popis: 'ABS a pomoc s kontrem', kontra: 0.85, abs: true, tc: false, esp: 0.6, uhel: 0.55, tlum: 9, vpredu: 0.3 },
  // Na čas: o 12 % víc gripu (sportovní pneumatiky), ve smyku ztratí jen 7 % přilnavosti, silnější stabilizace
  { id: 'zavod', jmeno: 'Na čas', popis: 'Víc gripu, ABS, trakce, stabilita', kontra: 0.85, abs: true, tc: true, esp: 1, uhel: 0.1, tlum: 8, grip: 1.12, pad: 0.07 },
  { id: 'vypnuto', jmeno: 'Vypnuto', popis: 'všechno je na tobě', kontra: 0.45, abs: false, tc: false, esp: 0 },
];
