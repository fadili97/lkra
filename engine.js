/* Lkra — calculs et textes (sans DOM, testable avec node tests/engine.test.js). */
(function (racine) {
  'use strict';

  // Règles reprises de la loi n° 67-12 (baux d'habitation et professionnels) et du CGI.
  var REGLES = {
    revisionAnnees: 3,                                   // loi 67-12, art. 32
    tauxRevision: { habitation: 8, professionnel: 10 },  // art. 34
    delaiMiseEnDemeure: 15,                              // art. 25
    cautionMaxMois: 2,                                   // art. 20
    abattement: 40,                                      // CGI, art. 64-II
    bareme: [[40000, 0], [60000, 10], [80000, 20], [100000, 30], [180000, 34], [Infinity, 37]]
  };
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  /* ---------- Dates (chaînes AAAA-MM-JJ, mois AAAA-MM) ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parties(iso) { var p = iso.split('-'); return [+p[0], +p[1], +(p[2] || 1)]; }
  function ym(iso) { return iso.slice(0, 7); }
  function decaleMois(m, n) { var p = parties(m), t = p[0] * 12 + p[1] - 1 + n; return Math.floor(t / 12) + '-' + pad(t % 12 + 1); }
  function joursDansMois(m) { var p = parties(m); return new Date(Date.UTC(p[0], p[1], 0)).getUTCDate(); }
  function echeance(m, jour) { return m + '-' + pad(Math.min(jour, joursDansMois(m))); }
  function jours(a, b) { var x = parties(a), y = parties(b); return Math.round((Date.UTC(y[0], y[1] - 1, y[2]) - Date.UTC(x[0], x[1] - 1, x[2])) / 864e5); }
  function fr(iso) { var p = iso.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
  function moisFr(m) { var p = parties(m); return MOIS[p[1] - 1] + ' ' + p[0]; }
  function deMois(m) { var t = moisFr(m); return (/^[ao]/.test(t) ? 'd\'' : 'de ') + t; }   // « d'octobre », « de mars »

  /* ---------- Montants ---------- */
  function arrondi(n) { return Math.round(n * 100) / 100; }
  function nombre(s) { var n = parseFloat(String(s == null ? '' : s).replace(/[\s ]/g, '').replace(',', '.')); return isFinite(n) ? n : 0; }
  function dh(n) {
    var c = Math.round(Math.abs(n) * 100), e = String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+$)/g, ' '), d = c % 100;
    return (n < 0 ? '-' : '') + e + (d ? ',' + pad(d) : '') + ' DH';
  }
  var U = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
  var D = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
  function sous100(n) {
    if (n < 20) return U[n];
    var d = Math.floor(n / 10), u = n % 10;
    if (d === 7 || d === 9) return D[d] + (d === 7 && u === 1 ? ' et ' : '-') + U[10 + u];
    if (u === 0) return D[d] + (d === 8 ? 's' : '');
    return D[d] + (u === 1 && d < 8 ? ' et un' : '-' + U[u]);
  }
  function sous1000(n) {
    var c = Math.floor(n / 100), r = n % 100, t = c === 0 ? '' : c === 1 ? 'cent' : U[c] + ' cent' + (r ? '' : 's');
    return t + (r ? (t ? ' ' : '') + sous100(r) : '');
  }
  function entierEnLettres(n) {
    if (n === 0) return 'zéro';
    var m = Math.floor(n / 1e6), k = Math.floor(n % 1e6 / 1000), r = n % 1000, p = [];
    if (m) p.push(sous1000(m) + ' million' + (m > 1 ? 's' : ''));
    if (k) p.push(k === 1 ? 'mille' : sous1000(k).replace(/(cent|vingt)s$/, '$1') + ' mille');
    if (r) p.push(sous1000(r));
    return p.join(' ');
  }
  function enLettres(montant) {
    var c = Math.round(montant * 100), e = Math.floor(c / 100), d = c % 100;
    return entierEnLettres(e) + ' dirham' + (e > 1 ? 's' : '') + (d ? ' et ' + entierEnLettres(d) + ' centime' + (d > 1 ? 's' : '') : '');
  }

  /* ---------- Loyers ---------- */
  // bail.loyers = [{ depuis: 'AAAA-MM', montant }] trié par date ; le dernier dont « depuis » ≤ mois s'applique.
  function loyerDuMois(bail, m) {
    var montant = bail.loyers[0].montant;
    bail.loyers.forEach(function (l) { if (l.depuis <= m) montant = l.montant; });
    return montant;
  }

  // Une ligne par mois, jusqu'au mois en cours (ou au départ du locataire). Le suivi commence au mois « bail.suivi » :
  // les mois antérieurs sont tenus pour réglés et n'apparaissent qu'avec tout = true (bilan annuel).
  function echeancier(bail, auj, tout) {
    var fin = bail.fin && ym(bail.fin) < ym(auj) ? ym(bail.fin) : ym(auj), lignes = [];
    for (var m = ym(bail.debut); m <= fin; m = decaleMois(m, 1)) {
      var loyer = loyerDuMois(bail, m), charges = bail.charges || 0, du = loyer + charges, paye = 0, dernier = null, avant = !!bail.suivi && m < bail.suivi;
      if (avant && !tout) continue;
      if (avant) paye = du;
      bail.paiements.forEach(function (p) { if (p.ym === m) { paye += p.montant; if (!dernier || p.date >= dernier.date) dernier = p; } });
      var reste = Math.max(0, arrondi(du - paye)), ech = echeance(m, bail.jour || 1);
      if (ech < bail.debut) ech = bail.debut;
      var retard = reste > 0 && auj > ech;
      lignes.push({ ym: m, loyer: loyer, charges: charges, du: du, paye: arrondi(paye), reste: reste, echeance: ech, dernier: dernier,
        statut: reste <= 0 ? 'paye' : retard ? 'retard' : 'attente', retard: retard ? jours(ech, auj) : 0 });
    }
    return lignes;
  }

  function impayes(bail, auj) { return echeancier(bail, auj).filter(function (l) { return l.statut === 'retard'; }); }

  function synthese(baux, auj) {
    var s = { attendu: 0, encaisse: 0, impayes: 0, enRetard: 0 }, m = ym(auj);
    baux.forEach(function (b) {
      var retard = false;
      echeancier(b, auj).forEach(function (l) {
        if (l.ym === m) { s.attendu += l.du; s.encaisse += l.paye; }
        if (l.statut === 'retard') { s.impayes += l.reste; retard = true; }
      });
      if (retard) s.enRetard++;
    });
    return s;
  }

  // Révision : pas avant 3 ans après le début du bail ou la dernière révision, plafonnée à 8 % (habitation) ou 10 % (professionnel).
  function revision(bail, auj) {
    var d = bail.loyers[bail.loyers.length - 1], base = bail.loyers.length > 1 ? d.depuis + '-01' : bail.debut, p = parties(base);
    var dateMin = echeance((p[0] + REGLES.revisionAnnees) + '-' + pad(p[1]), p[2]), taux = REGLES.tauxRevision[bail.usage] || REGLES.tauxRevision.habitation;
    return { base: base, dateMin: dateMin, taux: taux, actuel: d.montant, max: Math.floor(d.montant * (1 + taux / 100)), possible: auj >= dateMin };
  }

  /* ---------- Bilan annuel (revenus fonciers) ---------- */
  function ir(net) {
    var impot = 0, bas = 0;
    REGLES.bareme.forEach(function (t) { if (net > bas) impot += (Math.min(net, t[0]) - bas) * t[1] / 100; bas = t[0]; });
    return Math.round(impot);
  }
  function bilan(baux, annee, auj) {
    var t = { brut: 0, encaisse: 0, lignes: [] };
    baux.forEach(function (b) {
      var brut = 0, enc = 0;
      echeancier(b, auj, true).forEach(function (l) { if (l.ym.slice(0, 4) === String(annee)) { brut += l.loyer; enc += l.paye; } });
      if (brut || enc) { t.lignes.push({ bail: b, brut: brut, encaisse: enc }); t.brut += brut; t.encaisse += enc; }
    });
    t.net = arrondi(t.brut * (1 - REGLES.abattement / 100));
    t.impot = ir(t.net);
    return t;
  }

  /* ---------- Textes ---------- */
  function signature(b) { return b.nom || 'Le bailleur'; }
  function listeMois(lignes) { return lignes.map(function (l) { return moisFr(l.ym); }).join(', '); }
  function total(lignes) { return lignes.reduce(function (s, l) { return s + l.reste; }, 0); }
  function detail(lignes) { return lignes.map(function (l) { return '  - ' + moisFr(l.ym) + ' : ' + dh(l.reste) + (l.paye ? ' (reste dû, ' + dh(l.paye) + ' déjà versés)' : ''); }).join('\n'); }

  // Quittance si le mois est soldé, simple reçu sinon.
  function quittance(bail, ligne, bailleur, numero, auj) {
    var solde = ligne.reste <= 0, p = ligne.dernier, lieu = bail.adresse || bail.bien;
    var corps = 'Je soussigné(e) ' + signature(bailleur) + (bailleur.cin ? ', CIN n° ' + bailleur.cin : '') + ', bailleur du local situé ' + lieu +
      ', reconnais avoir reçu de ' + bail.locataire + (bail.cin ? ', CIN n° ' + bail.cin : '') + ', la somme de ' + dh(ligne.paye) + ' (' + enLettres(ligne.paye) + ')' +
      (solde ? ' en paiement du loyer' + (ligne.charges ? ' et des charges' : '') + ' du mois ' + deMois(ligne.ym) + ', et lui en donne quittance, sous réserve de tous mes droits.'
        : ' à valoir sur le loyer du mois ' + deMois(ligne.ym) + '. Il reste dû ' + dh(ligne.reste) + ' pour ce mois.') +
      '\n\nLoyer : ' + dh(ligne.loyer) + (ligne.charges ? '\nCharges : ' + dh(ligne.charges) : '') + '\nTotal du mois : ' + dh(ligne.du) + '\nReçu : ' + dh(ligne.paye) +
      (p ? '\nDernier paiement : le ' + fr(p.date) + (p.mode ? ', ' + p.mode.toLowerCase() : '') : '') +
      '\n\nFait' + (bailleur.ville ? ' à ' + bailleur.ville : '') + ', le ' + fr(auj) + '.\n\n' + signature(bailleur);
    return {
      titre: (solde ? 'Quittance de loyer' : 'Reçu de paiement') + ' n° ' + numero,
      objet: (solde ? 'Quittance de loyer' : 'Reçu de paiement partiel') + ' n° ' + numero + ' — ' + moisFr(ligne.ym),
      texte: corps,
      whatsapp: 'Bonjour ' + bail.locataire + ',\nJ\'ai bien reçu ' + dh(ligne.paye) + ' pour le loyer ' + deMois(ligne.ym) + (solde ? '' : ' (reste dû : ' + dh(ligne.reste) + ')') +
        '. ' + (solde ? 'Quittance' : 'Reçu') + ' n° ' + numero + '.\nMerci.\n' + signature(bailleur)
    };
  }

  // niveau 1 : rappel courtois · 2 : relance ferme · 3 : mise en demeure (mentions de l'art. 24 de la loi 67-12)
  function relance(bail, lignes, bailleur, niveau, auj) {
    var t = total(lignes), n = lignes.length, lieu = bail.adresse || bail.bien, rib = bailleur.rib ? '\nRIB : ' + bailleur.rib : '';
    if (niveau === 1) return { objet: 'Rappel de loyer', texte:
      'Bonjour ' + bail.locataire + ',\n\nSauf erreur de ma part, le loyer ' + deMois(lignes[0].ym) + (n > 1 ? ', ' + listeMois(lignes.slice(1)) : '') + ' (' + dh(t) + ') ne m\'est pas encore parvenu.\n' +
      'Merci de le régler dès que possible, ou de me dire s\'il y a une difficulté.' + rib + '\n\nBien cordialement,\n' + signature(bailleur) };
    if (niveau === 2) return { objet: 'Relance — loyers impayés : ' + dh(t), texte:
      'Bonjour ' + bail.locataire + ',\n\nMalgré mon précédent rappel, ' + (n > 1 ? n + ' mois de loyer restent impayés' : 'le loyer reste impayé') + ' pour le local situé ' + lieu + ' :\n' + detail(lignes) +
      '\n\nTotal dû : ' + dh(t) + '.\n\nJe vous demande de régulariser sous 8 jours. À défaut, j\'engagerai la procédure de recouvrement prévue par la loi n° 67-12 (mise en demeure autorisée par le président du tribunal de première instance).' +
      rib + '\n\n' + signature(bailleur) };
    return { objet: 'Mise en demeure de payer les loyers — ' + dh(t), texte:
      'Bailleur : ' + signature(bailleur) + (bailleur.adresse ? ', demeurant ' + bailleur.adresse + (bailleur.ville ? ', ' + bailleur.ville : '') : '') +
      '\nLocataire : ' + bail.locataire + (bail.cin ? ', CIN n° ' + bail.cin : '') +
      '\nLocal loué : ' + lieu + '\nLoyer mensuel : ' + dh(lignes[n - 1].loyer) + (lignes[n - 1].charges ? ' + charges ' + dh(lignes[n - 1].charges) : '') +
      '\n\nMadame, Monsieur,\n\nVous restez redevable des loyers et charges suivants :\n' + detail(lignes) +
      '\n\nSoit un total de ' + dh(t) + ' (' + enLettres(t) + '), pour la période ' + deMois(lignes[0].ym) + (n > 1 ? ' à ' + moisFr(lignes[n - 1].ym) : '') + '.' +
      '\n\nJe vous mets en demeure de régler cette somme dans un délai de ' + REGLES.delaiMiseEnDemeure + ' jours à compter de la réception de la présente, conformément aux articles 22 et suivants de la loi n° 67-12.' +
      '\n\nÀ défaut de paiement dans ce délai, je demanderai au président du tribunal de première instance de valider la mise en demeure et d\'ordonner le paiement, sans préjudice de la résiliation du bail.' +
      rib + '\n\nFait' + (bailleur.ville ? ' à ' + bailleur.ville : '') + ', le ' + fr(auj) + '.\n\n' + signature(bailleur) };
  }

  function lettreRevision(bail, bailleur, nouveau, effet, auj) {
    var r = revision(bail, auj), hausse = arrondi((nouveau / r.actuel - 1) * 100);
    return { objet: 'Révision du loyer à compter du ' + fr(effet), texte:
      'Bonjour ' + bail.locataire + ',\n\nLe loyer du local situé ' + (bail.adresse || bail.bien) + ' n\'a pas été révisé depuis le ' + fr(r.base) + ', soit plus de trois ans.\n\n' +
      'Conformément aux articles 32 et 34 de la loi n° 67-12, je vous propose de le porter de ' + dh(r.actuel) + ' à ' + dh(nouveau) + ' par mois à compter du ' + fr(effet) +
      ', soit une hausse de ' + String(hausse).replace('.', ',') + ' % (plafond légal : ' + r.taux + ' %).\n\nJe vous remercie de me confirmer votre accord par écrit.\n\n' +
      'Fait' + (bailleur.ville ? ' à ' + bailleur.ville : '') + ', le ' + fr(auj) + '.\n\n' + signature(bailleur) };
  }

  var api = { REGLES: REGLES, pad: pad, ym: ym, decaleMois: decaleMois, echeance: echeance, jours: jours, fr: fr, moisFr: moisFr, nombre: nombre, dh: dh, enLettres: enLettres,
    loyerDuMois: loyerDuMois, echeancier: echeancier, impayes: impayes, synthese: synthese, revision: revision, ir: ir, bilan: bilan,
    quittance: quittance, relance: relance, lettreRevision: lettreRevision };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else racine.Lkra = api;
})(this);
