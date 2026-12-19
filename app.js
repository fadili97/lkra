/* Lkra — interface. Les données vivent dans le localStorage du navigateur. */
(function () {
  'use strict';
  var L = window.Lkra, CLE = 'lkra.v1', LIMITE_GRATUITE = 2;
  // À renseigner avant de vendre : prix affiché et numéro WhatsApp de commande (format 2126XXXXXXXX).
  var VENTE = { prix: '290 DH / an', whatsapp: '212667621566' };

  var etat = lire(), auj = aujourdHui(), pro = null, doc = null, cible = null, ouverts = {}, anneeBilan = +auj.slice(0, 4);
  var $ = function (id) { return document.getElementById(id); };

  function vide() { return { bailleur: {}, baux: [], licence: '', seq: 1, seqQuittance: 1 }; }
  function lire() {
    var e; try { e = JSON.parse(localStorage.getItem(CLE)); } catch (x) { /* données illisibles : on repart de zéro */ }
    return e && Array.isArray(e.baux) ? e : vide();
  }
  function sauver() { localStorage.setItem(CLE, JSON.stringify(etat)); }
  function aujourdHui() { var d = new Date(); return d.getFullYear() + '-' + L.pad(d.getMonth() + 1) + '-' + L.pad(d.getDate()); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('vu'); clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('vu'); }, 2400); }
  function ouvrir(id) { $(id).showModal(); }
  function trouver(id) { return etat.baux.find(function (b) { return b.id === +id; }); }
  function ligne(bail, m) { return L.echeancier(bail, auj).find(function (l) { return l.ym === m; }); }
  function deuxClics(b, action) {
    if (b.dataset.sur) { delete b.dataset.sur; return action(); }
    var texte = b.textContent; b.dataset.sur = '1'; b.textContent = 'Confirmer ?';
    setTimeout(function () { if (b.dataset.sur) { delete b.dataset.sur; b.textContent = texte; } }, 3000);
  }
  function numeroWhatsapp(t) {
    var n = String(t || '').replace(/\D/g, '');
    if (n.indexOf('00') === 0) n = n.slice(2);
    return n.length === 10 && n[0] === '0' ? '212' + n.slice(1) : n;
  }

  /* ---------- Affichage ---------- */
  function rendu() {
    document.body.classList.toggle('pro', !!pro);
    $('btnPro').textContent = pro ? 'Pro actif' : 'Passer en Pro';
    $('btnPro').classList.toggle('actif', !!pro);
    if (!etat.baux.length) {
      $('kpis').innerHTML = ''; $('bilan').innerHTML = '';
      $('baux').innerHTML = '<div class="vide"><h1>Vos loyers suivis. Vos quittances <em>en un clic</em>.</h1>' +
        '<p>Lkra remplace le carnet de quittances et le fichier Excel : qui a payé, qui est en retard, la quittance envoyée sur WhatsApp, la relance prête, et la hausse de loyer que la loi vous autorise.</p>' +
        '<div class="boutons"><button class="primaire" data-a="bail">+ Ajouter mon premier bail</button><button data-a="exemple">Voir un exemple</button></div>' +
        '<div class="etapes"><div><b>1 · Saisissez vos baux</b>Bien, locataire, loyer, jour de paiement.</div>' +
        '<div><b>2 · Encaissez</b>Un clic par loyer reçu, la quittance part sur WhatsApp ou en PDF.</div>' +
        '<div><b>3 · Relancez</b>Rappel, relance ferme, puis mise en demeure conforme à la loi 67-12.</div>' +
        '<div><b>4 · Révisez et déclarez</b>Date et plafond de la hausse légale, bilan annuel pour l\'impôt.</div></div></div>';
      return;
    }
    var s = L.synthese(etat.baux, auj);
    $('kpis').innerHTML =
      kpi('Attendu en ' + L.moisFr(L.ym(auj)), L.dh(s.attendu), etat.baux.length + (etat.baux.length > 1 ? ' baux' : ' bail')) +
      kpi('Encaissé ce mois', L.dh(s.encaisse), s.attendu ? Math.round(s.encaisse / s.attendu * 100) + ' % du mois' : '') +
      kpi('Loyers impayés', L.dh(s.impayes), s.enRetard ? s.enRetard + ' locataire' + (s.enRetard > 1 ? 's' : '') + ' en retard' : 'Aucun retard', s.impayes > 0);
    $('baux').innerHTML = etat.baux.map(carte).join('');
    renduBilan();
  }
  function kpi(titre, valeur, note, fort) { return '<div class="kpi' + (fort ? ' fort' : '') + '"><span>' + esc(titre) + '</span><b>' + esc(valeur) + '</b><small>' + esc(note) + '</small></div>'; }

  function carte(b) {
    var lignes = L.echeancier(b, auj).reverse(), retards = lignes.filter(function (l) { return l.statut === 'retard'; });
    var du = retards.reduce(function (t, l) { return t + l.reste; }, 0), r = L.revision(b, auj);
    var vues = ouverts[b.id] ? lignes : lignes.filter(function (l, i) { return i < 4 || l.statut !== 'paye'; });
    var loyer = b.loyers[b.loyers.length - 1].montant;
    return '<article class="bail"><header><div><h2>' + esc(b.bien) + ' — ' + esc(b.locataire) + '</h2><div class="resume">' +
      L.dh(loyer) + (b.charges ? ' + ' + L.dh(b.charges) + ' de charges' : '') + ' · le ' + (b.jour || 1) + ' du mois · ' +
      (b.fin ? 'parti le ' + L.fr(b.fin) : 'depuis le ' + L.fr(b.debut)) + ' · ' +
      (retards.length ? '<b>' + retards.length + ' mois impayé' + (retards.length > 1 ? 's' : '') + ' : ' + L.dh(du) + '</b>' : '<b class="ok">à jour</b>') +
      (b.fin ? '' : ' · <span class="hausse">' + (r.possible ? 'révision possible : jusqu\'à ' + L.dh(r.max) : 'révision possible le ' + L.fr(r.dateMin)) + '</span>') +
      '</div></div><div class="reglages">' +
      (retards.length ? '<button class="primaire" data-a="relancer" data-id="' + b.id + '">Relancer</button>' : '') +
      (b.fin ? '' : '<button data-a="reviser" data-id="' + b.id + '">Réviser</button>') +
      '<button data-a="modifier" data-id="' + b.id + '">Modifier</button></div></header>' +
      (lignes.length ? '<div class="defile"><table><thead><tr><th>Mois</th><th class="n">Dû</th><th class="n">Reçu</th><th>État</th><th></th></tr></thead><tbody>' +
        vues.map(function (l) { return rang(b, l); }).join('') + '</tbody></table></div>' +
        (vues.length < lignes.length || ouverts[b.id] ? '<div class="plus"><button class="lien" data-a="historique" data-id="' + b.id + '">' +
          (ouverts[b.id] ? 'Réduire' : 'Tout l\'historique (' + lignes.length + ' mois)') + '</button></div>' : '')
        : '<div class="plus sans">' + (b.debut > auj ? 'Le bail commence le ' + L.fr(b.debut) + '.' : 'Aucun mois suivi pour ce bail.') + '</div>') + '</article>';
  }
  function rang(b, l) {
    var cle = ' data-id="' + b.id + '" data-m="' + l.ym + '"';
    var etatL = l.statut === 'paye' ? '<span class="badge">Payé</span>' + (l.dernier ? ' <small>le ' + L.fr(l.dernier.date) + '</small>' : '')
      : l.statut === 'retard' ? '<span class="badge retard">' + (l.paye ? 'Partiel · ' : '') + l.retard + ' j de retard</span>'
      : '<span class="badge proche">' + (l.paye ? 'Partiel · ' : '') + 'Attendu le ' + L.fr(l.echeance) + '</span>';
    return '<tr><td>' + esc(L.moisFr(l.ym)) + '</td><td class="n">' + L.dh(l.du) + '</td><td class="n">' + (l.paye ? L.dh(l.paye) : '<span class="sans">—</span>') + '</td><td>' + etatL +
      '</td><td class="gestes">' + (l.paye ? '<button class="lien" data-a="annulerPaiement"' + cle + '>Annuler</button>' : '') +
      (l.paye ? '<button class="mini" data-a="quittance"' + cle + '>' + (l.reste ? 'Reçu' : 'Quittance') + '</button>' : '') +
      (l.reste ? '<button class="mini primaire" data-a="encaisser"' + cle + '>Encaisser</button>' : '') + '</td></tr>';
  }

  function renduBilan() {
    var premiere = Math.min.apply(null, etat.baux.map(function (b) { return +b.debut.slice(0, 4); })), courante = +auj.slice(0, 4), options = '';
    for (var a = courante; a >= Math.min(premiere, courante); a--) options += '<option' + (a === anneeBilan ? ' selected' : '') + '>' + a + '</option>';
    var t = L.bilan(etat.baux, anneeBilan, auj);
    $('bilan').innerHTML = '<header><h2>Bilan annuel — revenus fonciers</h2><select id="annee" aria-label="Année">' + options + '</select></header>' +
      '<article class="bail"><div class="defile"><table><thead><tr><th>Bien</th><th>Locataire</th><th class="n">Loyers de l\'année</th><th class="n">Encaissé</th></tr></thead><tbody>' +
      (t.lignes.map(function (x) { return '<tr><td>' + esc(x.bail.bien) + '</td><td>' + esc(x.bail.locataire) + '</td><td class="n">' + L.dh(x.brut) + '</td><td class="n">' + L.dh(x.encaisse) + '</td></tr>'; }).join('') ||
        '<tr><td colspan="4" class="sans">Aucun loyer sur ' + anneeBilan + '.</td></tr>') +
      '<tr class="total"><td colspan="2">Total</td><td class="n">' + L.dh(t.brut) + '</td><td class="n">' + L.dh(t.encaisse) + '</td></tr></tbody></table></div>' +
      '<div class="fiscal"><div><span>Revenu foncier brut (hors charges)</span><b>' + L.dh(t.brut) + '</b></div>' +
      '<div><span>Net imposable après abattement de ' + L.REGLES.abattement + ' %</span><b>' + L.dh(t.net) + '</b></div>' +
      '<div><span>Impôt estimé, si c\'est votre seul revenu <span class="etiquette">Pro</span></span><b>' + (pro ? L.dh(t.impot) : '<button class="lien" data-a="pro">Voir avec Pro</button>') + '</b></div></div></article>' +
      '<p class="aide">À déclarer avant le 1er mars ' + (anneeBilan + 1) + ' sur SIMPL-IR (tax.gov.ma). Si le locataire est une société, elle retient l\'impôt à la source : la retenue se déduit de l\'impôt estimé ici.</p>';
  }

  /* ---------- Bail ---------- */
  function formBail(b) {
    var f = $('formBail'); f.reset(); $('errBail').textContent = '';
    $('titreBail').textContent = b ? 'Modifier le bail' : 'Nouveau bail';
    $('btnSupprimer').hidden = !b; $('champFin').hidden = !b;
    f.loyer.disabled = !!(b && b.loyers.length > 1);
    if (b) {
      ['bien', 'usage', 'adresse', 'locataire', 'tel', 'cin', 'debut', 'jour', 'fin', 'suivi'].forEach(function (k) { f[k].value = b[k] == null ? '' : b[k]; });
      f.ref.value = b.id;
      f.loyer.value = b.loyers[b.loyers.length - 1].montant; f.charges.value = b.charges || ''; f.caution.value = b.caution || '';
    } else { f.debut.value = auj.slice(0, 8) + '01'; f.suivi.value = L.ym(auj); }
    ouvrir('dlgBail');
  }
  $('formBail').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, b = f.ref.value ? trouver(f.ref.value) : null, loyer = L.nombre(f.loyer.value), jour = Math.round(L.nombre(f.jour.value)) || 1;
    var err = !f.loyer.disabled && loyer <= 0 ? 'Indiquez le loyer mensuel.' : jour < 1 || jour > 31 ? 'Le jour de paiement va de 1 à 31.'
      : f.fin.value && f.fin.value < f.debut.value ? 'Le départ ne peut pas précéder le début du bail.'
      : f.suivi.value && !/^\d{4}-(0[1-9]|1[0-2])$/.test(f.suivi.value) ? 'Mois de suivi : format AAAA-MM, par exemple ' + L.ym(auj) + '.' : '';
    if (err) { $('errBail').textContent = err; return; }
    if (!b) { b = { id: etat.seq++, paiements: [], quittances: {}, loyers: [{ depuis: '', montant: loyer }] }; etat.baux.push(b); }
    ['bien', 'usage', 'adresse', 'locataire', 'tel', 'cin', 'debut', 'fin', 'suivi'].forEach(function (k) { b[k] = f[k].value.trim(); });
    b.jour = jour; b.charges = L.nombre(f.charges.value); b.caution = L.nombre(f.caution.value);
    b.loyers[0].depuis = L.ym(b.debut);
    if (b.loyers.length === 1) b.loyers[0].montant = loyer;
    sauver(); $('dlgBail').close(); rendu();
    if (b.caution > L.REGLES.cautionMaxMois * b.loyers[0].montant) toast('Attention : la caution dépasse deux mois de loyer (art. 20)');
  });

  /* ---------- Paiement ---------- */
  $('formPaiement').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, montant = L.nombre(f.montant.value), l = ligne(cible.bail, cible.m);
    if (montant <= 0 || montant > l.reste) { $('errPaiement').textContent = 'Le montant doit être compris entre 0 et ' + L.dh(l.reste) + '.'; return; }
    cible.bail.paiements.push({ ym: cible.m, montant: montant, date: f.date.value, mode: f.mode.value });
    sauver(); $('dlgPaiement').close(); rendu();
    actions.quittance(null, cible.bail, cible.m);
  });

  /* ---------- Documents (quittance, relance, lettre) ---------- */
  function montrer(d) {
    doc = d;
    $('titreDoc').textContent = d.titre;
    $('niveaux').hidden = !d.niveau;
    if (d.niveau) [].forEach.call($('niveaux').children, function (b) { b.classList.toggle('choisi', +b.dataset.n === d.niveau); });
    $('objetDoc').value = d.objet; $('texteDoc').value = d.texte; $('aideDoc').textContent = d.aide || '';
    $('btnWhatsapp').hidden = d.sansWhatsapp;
    if (!$('dlgDoc').open) ouvrir('dlgDoc');
  }
  function majRelance(bail, niveau) {
    var r = L.relance(bail, L.impayes(bail, auj), etat.bailleur, niveau, auj);
    montrer({ titre: 'Relancer ' + bail.locataire, niveau: niveau, bail: bail, objet: r.objet, texte: r.texte, sansWhatsapp: niveau === 3,
      aide: niveau === 3 ? 'Pour ouvrir la voie au tribunal, la mise en demeure doit être autorisée par le président du tribunal de première instance (loi 67-12, art. 23) puis notifiée au locataire. Ce courrier reprend les mentions exigées et sert de base à votre requête.'
        : 'Le texte est modifiable avant envoi.' });
  }
  function offrePro(message) {
    $('errPro').textContent = '';
    $('corpsPro').innerHTML = (message ? '<p class="erreur">' + esc(message) + '</p>' : '') + (pro
      ? '<div class="offre">Licence active pour <b>' + esc(pro.nom) + '</b>, valable jusqu\'au ' + L.fr(pro.exp) + '.</div>'
      : '<div class="offre"><span class="prix">' + esc(VENTE.prix) + '</span><ul><li>Baux et locataires illimités</li><li>Mise en demeure conforme à la loi 67-12</li>' +
        '<li>Lettre de révision du loyer</li><li>Impôt estimé sur vos revenus fonciers</li></ul>Moins qu\'une journée de loyer par an.' +
        (VENTE.whatsapp ? '<br><a target="_blank" rel="noopener" href="https://wa.me/' + esc(VENTE.whatsapp) + '?text=' + encodeURIComponent('Bonjour, je souhaite une licence Lkra Pro.') + '">Commander sur WhatsApp</a>' : '') + '</div>');
    ouvrir('dlgPro');
  }

  /* ---------- Révision ---------- */
  function controleRevision() {
    var f = $('formRevision'), r = L.revision(cible.bail, auj), m = L.nombre(f.montant.value), msg = [];
    if (m > r.max) msg.push('Au-delà du plafond légal de ' + r.taux + ' % (' + L.dh(r.max) + ').');
    if (f.effet.value && f.effet.value < r.dateMin) msg.push('Avant le ' + L.fr(r.dateMin) + ', la loi ne permet pas de hausse.');
    $('errRevision').textContent = msg.join('\n');
  }
  $('formRevision').addEventListener('input', controleRevision);
  $('formRevision').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, b = cible.bail, m = L.nombre(f.montant.value), depuis = L.ym(f.effet.value);
    if (m <= 0 || depuis <= b.loyers[b.loyers.length - 1].depuis) { $('errRevision').textContent = 'Indiquez un loyer et une date postérieure au dernier loyer fixé.'; return; }
    b.loyers.push({ depuis: depuis, montant: m });
    sauver(); $('dlgRevision').close(); rendu(); toast('Loyer porté à ' + L.dh(m) + ' dès ' + L.moisFr(depuis));
  });

  /* ---------- Licence Pro ---------- */
  function octets(b64u) { var bin = atob(b64u.replace(/-/g, '+').replace(/_/g, '/')), o = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }
  async function verifier(cle) {
    try {
      var p = String(cle || '').trim().split('.');
      if (p.length !== 3 || p[0] !== 'LK1') return null;
      var pub = await crypto.subtle.importKey('jwk', LKRA_CLE_PUBLIQUE, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      var ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, octets(p[2]), new TextEncoder().encode(p[1]));
      var d = ok && JSON.parse(new TextDecoder().decode(octets(p[1])));
      return d && d.exp >= aujourdHui() ? d : null;
    } catch (x) { return null; }
  }

  /* ---------- Actions ---------- */
  var actions = {
    fermer: function (b) { b.closest('dialog').close(); },
    bail: function () {
      if (!pro && etat.baux.length >= LIMITE_GRATUITE) return offrePro('La version gratuite suit ' + LIMITE_GRATUITE + ' baux. Passez en Pro pour en ajouter.');
      formBail(null);
    },
    modifier: function (b) { formBail(trouver(b.dataset.id)); },
    supprimerBail: function (b) {
      deuxClics(b, function () { var id = +$('formBail').ref.value; etat.baux = etat.baux.filter(function (x) { return x.id !== id; }); sauver(); $('dlgBail').close(); rendu(); });
    },
    historique: function (b) { ouverts[b.dataset.id] = !ouverts[b.dataset.id]; rendu(); },
    encaisser: function (b) {
      var bail = trouver(b.dataset.id), l = ligne(bail, b.dataset.m), f = $('formPaiement');
      cible = { bail: bail, m: l.ym }; f.reset(); $('errPaiement').textContent = '';
      $('titrePaiement').textContent = 'Encaisser ' + L.moisFr(l.ym) + ' — ' + bail.locataire;
      f.montant.value = l.reste; f.date.value = auj;
      ouvrir('dlgPaiement');
    },
    annulerPaiement: function (b) {
      deuxClics(b, function () {
        var bail = trouver(b.dataset.id), i = bail.paiements.map(function (p) { return p.ym; }).lastIndexOf(b.dataset.m);
        bail.paiements.splice(i, 1); sauver(); rendu();
      });
    },
    quittance: function (b, bail, m) {
      bail = bail || trouver(b.dataset.id); m = m || b.dataset.m;
      bail.quittances = bail.quittances || {};
      if (!bail.quittances[m]) { bail.quittances[m] = m.slice(0, 4) + '-' + ('00' + etat.seqQuittance++).slice(-3); sauver(); }
      var q = L.quittance(bail, ligne(bail, m), etat.bailleur, bail.quittances[m], auj);
      montrer({ titre: q.titre, bail: bail, objet: q.objet, texte: q.texte, whatsapp: q.whatsapp, centre: true,
        aide: etat.bailleur.nom ? 'WhatsApp envoie un accusé de réception court ; « Imprimer / PDF » produit la quittance complète.' : 'Renseignez « Mes infos » pour que votre nom figure sur la quittance.' });
    },
    relancer: function (b) { var bail = trouver(b.dataset.id); majRelance(bail, L.impayes(bail, auj).length > 1 ? 2 : 1); },
    niveau: function (b) {
      if (+b.dataset.n === 3 && !pro) return offrePro('La mise en demeure fait partie de Lkra Pro.');
      majRelance(doc.bail, +b.dataset.n);
    },
    reviser: function (b) {
      var bail = trouver(b.dataset.id), r = L.revision(bail, auj), f = $('formRevision'), prochain = L.decaleMois(L.ym(auj), 1) + '-01';
      cible = { bail: bail };
      $('infoRevision').innerHTML = 'Loyer actuel : <b>' + L.dh(r.actuel) + '</b>, fixé le ' + L.fr(r.base) + '.<br>' +
        (r.possible ? 'La révision est possible depuis le ' + L.fr(r.dateMin) + '.' : 'La loi 67-12 n\'autorise la révision qu\'après trois ans : à partir du <b>' + L.fr(r.dateMin) + '</b>.') +
        '<br>Plafond pour un usage ' + (bail.usage === 'professionnel' ? 'professionnel' : 'd\'habitation') + ' : +' + r.taux + ' %, soit <b>' + L.dh(r.max) + '</b>.';
      f.montant.value = r.max; f.effet.value = r.dateMin > prochain ? r.dateMin : prochain;
      controleRevision(); ouvrir('dlgRevision');
    },
    lettreRevision: function () {
      if (!pro) return offrePro('La lettre de révision fait partie de Lkra Pro.');
      var f = $('formRevision'), l = L.lettreRevision(cible.bail, etat.bailleur, L.nombre(f.montant.value), f.effet.value, auj);
      montrer({ titre: 'Lettre de révision — ' + cible.bail.locataire, bail: cible.bail, objet: l.objet, texte: l.texte, aide: 'Le texte est modifiable avant envoi.' });
    },
    copier: function () { navigator.clipboard.writeText($('texteDoc').value).then(function () { toast('Texte copié'); }); },
    whatsapp: function () {
      window.open('https://wa.me/' + numeroWhatsapp(doc.bail.tel) + '?text=' + encodeURIComponent(doc.whatsapp || $('texteDoc').value), '_blank', 'noopener');
    },
    imprimer: function () {
      var s = etat.bailleur;
      $('impression').innerHTML = '<div class="entete"><b>' + esc(s.nom || '') + '</b><br>' + esc([s.adresse, s.ville].filter(Boolean).join(', ')) +
        (s.tel ? '<br>Tél. ' + esc(s.tel) : '') + '</div>' +
        (doc.centre ? '<div class="titre">' + esc($('objetDoc').value) + '</div>'
          : '<div class="lieu">' + esc(s.ville ? s.ville + ', le ' : 'Le ') + L.fr(auj) + '</div><div class="dest">' + esc(doc.bail.locataire) + '<br>' + esc(doc.bail.adresse || '') + '</div>' +
            '<div class="objet">Objet : ' + esc($('objetDoc').value) + '</div>') +
        '<div class="corps">' + esc($('texteDoc').value) + '</div>';
      window.print();
    },
    bailleur: function () { var f = $('formBailleur'); f.reset(); Object.keys(etat.bailleur).forEach(function (k) { if (f[k]) f[k].value = etat.bailleur[k]; }); ouvrir('dlgBailleur'); },
    exporter: function () {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(etat, null, 1)], { type: 'application/json' }));
      a.download = 'lkra-sauvegarde-' + auj + '.json'; a.click(); URL.revokeObjectURL(a.href);
    },
    restaurer: function () { $('fichier').click(); },
    exemple: function () {
      // Mois comptés à rebours depuis le mois en cours : paye(3, 0, …) = loyers payés d'il y a 3 mois à ce mois-ci.
      var m = function (n) { return L.decaleMois(L.ym(auj), -n); }, paye = function (de, a, montant) {
        var p = []; for (var n = de; n >= a; n--) p.push({ ym: m(n), montant: montant, date: L.echeance(m(n), 4), mode: 'Virement' }); return p;
      };
      etat.bailleur = { nom: 'Fatima Zahra El Idrissi', ville: 'Casablanca', adresse: '8 rue Ibnou Sina, Maârif' };
      etat.baux = [
        { id: etat.seq++, bien: 'Appartement Maârif', adresse: '14 rue Al Moutanabbi, 3e étage, Casablanca', usage: 'habitation', locataire: 'Youssef Bennani', tel: '0600000000', cin: '', debut: m(40) + '-01', fin: '',
          jour: 5, charges: 300, caution: 13000, loyers: [{ depuis: m(40), montant: 6500 }], quittances: {}, paiements: paye(40, 0, 6800) },
        { id: etat.seq++, bien: 'Studio Hay Riad', adresse: 'Résidence Les Orangers, appt 12, Rabat', usage: 'habitation', locataire: 'Salma Tazi', tel: '0600000000', cin: '', debut: m(9) + '-01', fin: '',
          jour: 1, charges: 0, caution: 7000, loyers: [{ depuis: m(9), montant: 3500 }], quittances: {}, paiements: paye(9, 3, 3500).concat([{ ym: m(2), montant: 1500, date: L.echeance(m(2), 12), mode: 'Espèces' }]) }
      ];
      sauver(); rendu();
    },
    effacer: function (b) { deuxClics(b, function () { var licence = etat.licence; etat = vide(); etat.licence = licence; sauver(); rendu(); }); },
    pro: function () { offrePro(''); },
    activer: async function () {
      var cle = $('cleLicence').value, d = await verifier(cle);
      if (!d) { $('errPro').textContent = 'Clé invalide ou expirée.'; return; }
      pro = d; etat.licence = cle.trim(); sauver(); $('cleLicence').value = ''; $('dlgPro').close(); rendu(); toast('Lkra Pro activé');
    }
  };

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-a]');
    if (b && actions[b.dataset.a]) actions[b.dataset.a](b);
  });
  document.addEventListener('change', function (e) { if (e.target.id === 'annee') { anneeBilan = +e.target.value; renduBilan(); } });
  $('formBailleur').addEventListener('submit', function (e) {
    e.preventDefault();
    [].forEach.call(e.target.elements, function (c) { if (c.name) etat.bailleur[c.name] = c.value.trim(); });
    sauver(); $('dlgBailleur').close(); toast('Informations enregistrées');
  });
  $('fichier').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (!f) return;
    f.text().then(function (t) {
      var d = JSON.parse(t);
      if (!Array.isArray(d.baux)) throw new Error('format');
      etat = Object.assign(vide(), d); sauver(); $('dlgBailleur').close(); rendu(); toast('Sauvegarde restaurée');
    }).catch(function () { toast('Ce fichier n\'est pas une sauvegarde Lkra'); });
    e.target.value = '';
  });

  rendu();
  verifier(etat.licence).then(function (d) { if (d) { pro = d; rendu(); } });
})();
