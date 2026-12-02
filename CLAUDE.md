# Centrul360: site, portal (admin) și api

## Găzduire: doar Cloudflare (decizia proprietarului, 7.11)
- Totul rulează pe Cloudflare: un singur Worker (`wrangler.jsonc`, `cf/worker.js`, build `cf/build.mjs`), fișierele în R2.
- **Vercel nu se mai folosește deloc.** Nu publica, nu configura și nu verifica nimic pe Vercel (`vercel.json` și `middleware.js` au rămas doar pentru că Workerul le citește).
- A publica = push pe `main` (Cloudflare Workers Builds). Verificarea: scrii `date +%s` în `deploy-mark.txt`, push, apoi aștepți să apară la https://www.centrul360.com/deploy-mark.txt sau https://admin.centrul360.com/deploy-mark.txt.
- Ceasul automatizărilor e Cron-ul Workerului (`"17 * * * *"`, `cf/worker.js` scheduled): automatizările în fiecare oră, creativele la 05 UTC, raportul la 19 UTC. Ultima rulare: https://admin.centrul360.com/api/clock-status . Workflow-ul de pe GitHub rămâne doar pentru pornire manuală.

## Reguli
- **Simplu, mai presus de orice (George, 2.12):** „faci lucrurile mult mai complicate decât sunt; totul poate fi mult mai simplu și mult mai ușor de navigat peste tot”. Pe site, în admin (Content inclus), oriunde: doar elementele cu un scop clar, un singur drum evident, un titlu și atât; dintr-o listă se ajunge dintr-o atingere unde trebuie (o persoană → contactul ei cu tot istoricul); acțiunile pe mai multe deodată la îndemână. Între deștept și simplu, simplu.
- Proprietarul scrie în română: răspunsuri în română, scurt, fără liniuțe lungi (em sau en dash), nicăieri.
- Fără formalități în admin (regula lui, 16.11): textele pe care le citește echipa nu spun „proprietarul”, „managerul”, „de manager” sau alte titluri țepene. Scurt și firesc: „Bonus”, „Trimite”, „Cere corectarea”, „Se aprobă din Condică”, „după ce se trec costurile lunii”. Nici „George” sau alt nume nu se folosește ca să spui cui să se adreseze cineva (a repetat-o pe 16.11); un prenume apare doar ca fapt, de ex. „corectat de Ana”.
- Înainte de fiecare publicare cu schimbări de interfață: `node qa/overflow.cjs --quick` (vezi `qa/README.md`) trebuie să iasă curat; nimic nu iese din chenar, pe niciun ecran (cererea lui, 16.11).
- Mișcare cu sens de loc (lecția lui, 16.11, „Tap. Don't cut. Carry.”), pe site, în admin și în reels: ce atingi devine ecranul următor (cardul crește în pagină), înapoi se întoarce exact în locul de unde a plecat, meniurile și ferestrele se deschid din butonul lor. Fără tăieturi seci între ecrane fără legătură.
- Repo public: fără nume de cliente, telefoane, cifre de business sau chei în cod, commituri sau loguri.
- Doar date reale (recenzii, rezultate înainte/după, prețuri din Admin → Oferte). Nimic inventat.
- Site-ul nou e live din 7.11. Sursele sunt în `v2/src/` (vezi `v2/README.md`): `python3 v2/build.py` face previzualizarea la /v2, iar `python3 v2/swap.py --apply` scrie paginile live, doar după „da”-ul proprietarului pe previzualizare.

## Reclamele Meta (regula proprietarului, 8.11)
- Ai acces și control deplin la reclamele Meta ale Centrul360, prin admin, doar pe pagina Centrul360 și pe campaniile ei: în contul „centru pls” (act_4502494523405059), campaniile care nu încep cu ARANCA sau BRAZI (ale celorlalte afaceri din același cont; Summitlane are contul lui).
- Când proprietarul spune că vrea o reclamă, alegeți împreună creativele, apoi o publici singur, fără alte aprobări.
- **Regula lui George (19.11): Claude se ocupă integral de reclamele Centrul360.** Monitorizează zilnic (cost pe lead pe termen scurt, programări, cliente); tot timpul rulează doar reclame câștigătoare; calendarul fiecărei clinici se umple la ținta lui (100% + neprezentarea, cu programul cosmeticienelor, `api/lead-health?fill=`); oprește singur ce aduce leaduri scumpe, pornește și publică singur ce e câștigător sau reciclat, iar când nu mai are ce recicla face creative noi câștigătoare. Fără spații libere în calendar. Schimbările de campanii merg prin joburi în `api/_lib/ads-once.js`; o întrebare pentru George merge ca notificare „ADS ACTION NEEDED” (`/api/ads-publish` POST `{action:'notify', text}`).
- **Transit reclame (George, 2.12): reclamele NOI trec întâi pe la el.** „La Ad Engine o parte de Transit, ca la Content… cum le aprob eu, le urci imediat pe Meta.” O reclamă nouă = job în `api/_lib/ads-once.js` cu `transit: true` și un `why` de un rând (pașii, sus în `api/_lib/ads-transit.js`); apare în Admin → Transit reclame, el o aprobă, o respinge sau cere o schimbare, și pleacă pe Meta doar ce a aprobat el. Bugetele, oprirea celor scumpe și repornirea câștigătoarelor rămân ale tale, ca până acum. Nu scoți niciodată `transit` de pe un job care așteaptă. Notificările lui de aprobare tac noaptea (22:00-07:30).

