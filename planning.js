/* Fun Padel : générateur de planning à partenaires tournants (utilisé par la page admin).
   Chaque tour, on fait jouer en priorité ceux qui ont le moins joué (puis ceux qui se reposent depuis le plus longtemps),
   puis on forme les équipes en évitant de rejouer avec le même partenaire et en variant les adversaires.
   Plusieurs plannings complets sont essayés et le meilleur est gardé.
   Mode mixte : chaque équipe est composée d'un homme et d'une femme (genres = ["H", "F", …], un par joueur). */
(function (root) {
  "use strict";

  function rng(seed) {   // générateur pseudo-aléatoire reproductible (mulberry32)
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const compter = genres => {
    let h = 0, f = 0;
    for (const g of genres || []) { if (g === "H") h++; else if (g === "F") f++; }
    return { h, f };
  };

  // Matchs joués en même temps : 4 joueurs par terrain (en mixte : 2 hommes et 2 femmes)
  function matchsParTour(n, terrains, genres) {
    if (genres) { const { h, f } = compter(genres); return Math.max(0, Math.min(terrains, Math.floor(h / 2), Math.floor(f / 2))); }
    return Math.max(0, Math.min(terrains, Math.floor(n / 4)));
  }

  function repartir(places, n) {
    if (!n) return { bas: 0, haut: 0, nbHaut: 0 };
    const bas = Math.floor(places / n), nbHaut = places - bas * n;
    return { bas, haut: nbHaut ? bas + 1 : bas, nbHaut };
  }

  // Répartition attendue : combien de joueurs feront combien de matchs (en mixte : par sexe, dans .H et .F)
  function apercu(n, terrains, tours, genres) {
    const k = matchsParTour(n, terrains, genres);
    if (!k) return { k: 0, total: 0, bas: 0, haut: 0, nbHaut: 0 };
    if (genres) {
      const { h, f } = compter(genres);
      return { k, total: k * tours, mixte: true, H: { n: h, ...repartir(2 * k * tours, h) }, F: { n: f, ...repartir(2 * k * tours, f) } };
    }
    return { k, total: k * tours, ...repartir(k * 4 * tours, n) };
  }

  // Nombre de tours pour que chacun joue au moins « cible » matchs
  function toursPour(n, terrains, cible, genres) {
    const k = matchsParTour(n, terrains, genres);
    if (!k) return 0;
    if (genres) { const { h, f } = compter(genres); return Math.ceil((Math.max(h, f) * cible) / (2 * k)); }
    return Math.ceil((n * cible) / (4 * k));
  }

  function essai(n, terrains, tours, rand, iterParTour, genres) {
    const mixte = !!genres;
    const k = matchsParTour(n, terrains, genres);
    const tous = Array.from({ length: n }, (_, i) => i);
    const hommes = mixte ? tous.filter(i => genres[i] === "H") : null, femmes = mixte ? tous.filter(i => genres[i] === "F") : null;
    const jeux = new Array(n).fill(0), dernier = new Array(n).fill(-1);
    const part = Array.from({ length: n }, () => new Array(n).fill(0));
    const adv = Array.from({ length: n }, () => new Array(n).fill(0));
    const matchs = [];
    const melanger = l => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };

    const coutMatch = (a1, a2, b1, b2) =>
      1000 * (part[a1][a2] + part[b1][b2]) +
      10 * (adv[a1][b1] * adv[a1][b1] + adv[a1][b2] * adv[a1][b2] + adv[a2][b1] * adv[a2][b1] + adv[a2][b2] * adv[a2][b2]) +
      (adv[a1][b1] + adv[a1][b2] + adv[a2][b1] + adv[a2][b2]);
    const coutPlace = (s, m) => coutMatch(s[4 * m], s[4 * m + 1], s[4 * m + 2], s[4 * m + 3]);

    for (let t = 0; t < tours; t++) {
      // 1. Qui joue : ceux qui ont le moins joué, puis ceux qui attendent depuis le plus longtemps
      const bruit = Array.from({ length: n }, () => rand());
      const prioritaires = l => l.slice().sort((x, y) => jeux[x] - jeux[y] || dernier[x] - dernier[y] || bruit[x] - bruit[y]);
      let s;
      if (mixte) {
        // Places 4m et 4m+2 : hommes ; 4m+1 et 4m+3 : femmes. Équipe A = (4m, 4m+1), équipe B = (4m+2, 4m+3).
        const h = melanger(prioritaires(hommes).slice(0, 2 * k)), f = melanger(prioritaires(femmes).slice(0, 2 * k));
        s = [];
        for (let m = 0; m < k; m++) s.push(h[2 * m], f[2 * m], h[2 * m + 1], f[2 * m + 1]);
      } else s = melanger(prioritaires(tous).slice(0, 4 * k));

      // 2. Composition des équipes : échanges successifs tant que ça n'empire pas
      //    (en mixte, on n'échange qu'un homme avec un homme, une femme avec une femme)
      const couts = Array.from({ length: k }, (_, m) => coutPlace(s, m));
      for (let it = 0; it < iterParTour; it++) {
        const i = Math.floor(rand() * 4 * k);
        const j = mixte ? 2 * Math.floor(rand() * 2 * k) + (i & 1) : Math.floor(rand() * 4 * k);
        const mi = i >> 2, mj = j >> 2;
        if (i === j) continue;
        // échanger deux joueurs de la même équipe ne change rien
        if (mi === mj && ((i & 2) === (j & 2))) continue;
        const avant = couts[mi] + (mi === mj ? 0 : couts[mj]);
        [s[i], s[j]] = [s[j], s[i]];
        const ci = coutPlace(s, mi), cj = mi === mj ? 0 : coutPlace(s, mj);
        if (ci + cj <= avant) { couts[mi] = ci; if (mi !== mj) couts[mj] = cj; }
        else [s[i], s[j]] = [s[j], s[i]];
      }

      // 3. Enregistrement du tour
      for (let m = 0; m < k; m++) {
        const [a1, a2, b1, b2] = s.slice(4 * m, 4 * m + 4);
        part[a1][a2]++; part[a2][a1]++; part[b1][b2]++; part[b2][b1]++;
        for (const x of [a1, a2]) for (const y of [b1, b2]) { adv[x][y]++; adv[y][x]++; }
        for (const x of [a1, a2, b1, b2]) { jeux[x]++; dernier[x] = t; }
        matchs.push([t + 1, m + 1, a1, a2, b1, b2]);
      }
    }
    return matchs;
  }

  const etendue = l => {
    const min = l.length ? Math.min(...l) : 0, max = l.length ? Math.max(...l) : 0, repartition = {};
    l.forEach(j => { repartition[j] = (repartition[j] || 0) + 1; });
    return { min, max, repartition };
  };

  // Qualité d'un planning (aussi utilisé pour afficher les indicateurs dans l'admin)
  function analyser(n, matchs, genres) {
    const jeux = new Array(n).fill(0);
    const part = new Map(), adv = new Map(), cle = (x, y) => x < y ? x * 1000 + y : y * 1000 + x;
    const add = (map, x, y) => map.set(cle(x, y), (map.get(cle(x, y)) || 0) + 1);
    const parTour = new Map();
    let nonMixtes = 0;
    for (const [t, , a1, a2, b1, b2] of matchs) {
      add(part, a1, a2); add(part, b1, b2);
      if (genres && (genres[a1] === genres[a2] || genres[b1] === genres[b2])) nonMixtes++;
      for (const x of [a1, a2]) for (const y of [b1, b2]) add(adv, x, y);
      for (const x of [a1, a2, b1, b2]) { jeux[x]++; if (!parTour.has(t)) parTour.set(t, new Set()); parTour.get(t).add(x); }
    }
    let partRep = 0, advRep = 0, advMax = 0;
    part.forEach(v => { if (v > 1) partRep += v - 1; });
    adv.forEach(v => { if (v > 1) advRep += v - 1; advMax = Math.max(advMax, v); });
    // repos le plus long entre deux matchs d'un même joueur
    const tours = [...parTour.keys()].sort((a, b) => a - b);
    let attenteMax = 0;
    for (let p = 0; p < n; p++) {
      const joues = tours.filter(t => parTour.get(t).has(p));
      for (let i = 1; i < joues.length; i++) attenteMax = Math.max(attenteMax, joues[i] - joues[i - 1] - 1);
    }
    const tout = etendue(jeux);
    const a = { jeux, ...tout, ecart: tout.max - tout.min, partenairesRepetes: partRep, adversairesRepetes: advRep, adversairesMax: advMax, attenteMax };
    if (genres) {
      // En mixte, l'équilibre se juge à l'intérieur de chaque sexe (si 8 hommes et 10 femmes, les hommes jouent forcément plus)
      a.mixte = true; a.nonMixtes = nonMixtes;
      a.H = etendue(jeux.filter((_, i) => genres[i] === "H"));
      a.F = etendue(jeux.filter((_, i) => genres[i] === "F"));
      a.ecart = (a.H.max - a.H.min) + (a.F.max - a.F.min);
    }
    return a;
  }

  function note(a) { return (a.nonMixtes || 0) * 1e9 + a.partenairesRepetes * 1e6 + a.ecart * 1e5 + a.adversairesRepetes * 100 + a.adversairesMax * 10 + a.attenteMax; }

  // n joueurs, terrains, tours (+ genres en mixte) ; renvoie { matchs: [[tour, terrain, A1, A2, B1, B2], …], analyse, graine }
  function generer({ joueurs: n, terrains, tours, graine, essais, genres }) {
    if (genres) {
      if (genres.length !== n || genres.some(g => g !== "H" && g !== "F")) throw new Error("Indiquez homme ou femme pour chaque joueur.");
      const { h, f } = compter(genres);
      if (h < 2 || f < 2) throw new Error("Un tournoi mixte demande au moins 2 hommes et 2 femmes.");
    } else if (n < 4) throw new Error("Il faut au moins 4 joueurs.");
    if (terrains < 1 || tours < 1) throw new Error("Il faut au moins 1 terrain et 1 tour.");
    const k = matchsParTour(n, terrains, genres);
    const seed = graine == null ? Math.floor(Math.random() * 2 ** 31) : graine;
    const rand = rng(seed);
    const nbEssais = essais || Math.max(8, Math.min(60, Math.round(60000 / (tours * k * 4 * k + 1))));
    const iter = 250 * k + 200;
    let meilleur = null, meilleureNote = Infinity, meilleureAnalyse = null;
    for (let e = 0; e < nbEssais; e++) {
      const m = essai(n, terrains, tours, rand, iter, genres), a = analyser(n, m, genres), s = note(a);
      if (s < meilleureNote) { meilleur = m; meilleureNote = s; meilleureAnalyse = a; }
      if (s === 0) break;
    }
    return { matchs: meilleur, analyse: meilleureAnalyse, graine: seed };
  }

  /* ---------- Sexe deviné d'après le prénom (l'organisateur peut corriger) ---------- */
  const F_NOMS = "marie anne sophie julie claire camille lea manon chloe emma ines sarah sara laura pauline celine nathalie isabelle sandrine valerie stephanie christine catherine sylvie veronique caroline emilie aurelie audrey elodie melanie virginie delphine karine carine laetitia lætitia florence helene agnes beatrice brigitte chantal monique nicole francoise jacqueline martine danielle corinne patricia sabrina sabrine jessica jennifer vanessa alexandra alexia alice amandine anais charlotte clara clemence elise eloise eva fanny gabrielle jade juliette justine louise lucie lola louna maeva margaux margot marion mathilde morgane oceane romane zoe lina mila rose anna nina ambre agathe apolline capucine constance diane eleonore heloise iris jeanne josephine laure lise lou maelle maud noemie olivia penelope salome victoire victoria marine mylene nadia nadine myriam yasmine yasmina fatima aicha leila samia sonia priya anjali pooja puja kavita sunita deepa reshma nisha neha shalini anita geeta sita radha meena rekha asha usha emily amy kate katie lucy hannah megan rachel rebecca linda susan karen lisa nancy mary elizabeth michelle kim ashley amanda melissa heather tiffany samantha natasha tanya svetlana olga elena irina anastasia ekaterina maria carla paola giulia francesca chiara silvia lucia carmen isabel ana sofia sophie sophia valentina gaelle gwen gwenaelle solene oriane ophelie estelle axelle annabelle cecile coralie cindy elsa emeline enora flora gaby jasmine jessie julia kelly laurence lydie magali manuela marina marjorie melodie mireille muriel nadege nelly odile pascale patricia perrine rachel rachelle regine sabine severine sylviane tatiana typhaine vera yvette yvonne zara aurore armelle ariane angelique angela anaelle annie berenice blandine celia charline christelle clarisse colette daphne denise edith eleanor elisa elisabeth emeline evelyne fabienne gisele ginette huguette ingrid jocelyne josiane judith liliane lorraine lucile ludivine madeleine marianne marlene marthe michele nathalie noelle paule renee roselyne simone suzanne therese viviane wendy".split(" ");
  const H_NOMS = "pierre paul jean jacques michel philippe alain patrick nicolas christophe christian daniel eric frederic laurent olivier pascal thierry stephane sebastien julien thomas alexandre antoine arnaud benoit bruno cedric damien david didier emmanuel fabien fabrice francois franck gilles guillaume herve jerome jeremy jeremie joel jonathan kevin lionel loic ludovic marc mathieu matthieu maxime mickael michael quentin raphael regis remi romain sylvain vincent xavier yann yannick yves adrien alexis anthony aurelien baptiste benjamin bertrand charles clement cyril cyrille denis dimitri florian gael gaetan geoffrey georges gerard gregory hugo jules louis lucas luc luca mael martin mathis mattheo nathan noah leo liam adam gabriel arthur ethan tom theo timothee tristan valentin victor william enzo robin roger rene henri andre bernard claude serge marcel robert roland guy hubert john james richard joseph christopher mark steven steve andrew brian george edward peter simon ben benny mike jack harry oliver raj rajesh ravi vikash vikas vikram anil sanjay sunil ashok vijay arvind deepak rahul amit rohan nikhil prakash suresh ramesh kumar dev yash karan arjun mohamed mohammed mohammad ahmed ali karim mehdi yassine youssef omar hassan rachid samir nabil sofiane bilal amine ilyes rayan marco giovanni carlos juan miguel pablo diego javier alejandro sergio ivan igor sergei dmitri alexei vladimir nikolai hans klaus stefan jan lars sven erik axel bastien boris brice cesar cyprien dorian edouard elliot emile etienne evan felix fernand florent gaspard gauthier gilbert greg hector jason jordan joris jose kylian killian leon leonard lilian loris lucien malo marius matteo maximilien medhi mehdy morgan nicolas noel norbert pascal patrice philip raoul raymond reda remy ricardo rodolphe ronan ruben sacha samuel sam simeon stanislas teddy thibault thibaut tony ugo vianney wilfried yohan yoann zachary".split(" ");
  const TABLE = new Map();
  F_NOMS.forEach(p => TABLE.set(p, "F")); H_NOMS.forEach(p => TABLE.set(p, "H"));
  const replier = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  // Renvoie "H", "F" ou "" (inconnu)
  function devinerGenre(nom) {
    const premier = replier(nom).trim().split(/[\s.]+/)[0] || "";
    const parties = premier.split("-").filter(Boolean);
    for (const p of [premier, ...parties]) if (TABLE.has(p)) return TABLE.get(p);
    const p = parties[0] || "";
    if (p.length < 3) return "";
    if (/(ette|elle|ine|ienne|ise|ie|ee|ence|ance|anne|a)$/.test(p)) return "F";
    if (/(o|us|ard|ert|ric|ien|ck|an|el|in)$/.test(p)) return "H";
    return "";
  }

  root.FunPadelPlanning = { generer, analyser, apercu, toursPour, matchsParTour, devinerGenre };
  if (typeof module !== "undefined") module.exports = root.FunPadelPlanning;
})(typeof window !== "undefined" ? window : globalThis);
