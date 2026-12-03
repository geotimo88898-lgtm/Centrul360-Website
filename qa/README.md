# qa: verificarea portalului înainte de publicare

Rulează asta înainte de fiecare publicare care atinge portalul (CSS sau JS de ecran):

```
node qa/seed.cjs                     # date false (nume lungi, sume mari), în qa/.data; și Content: Transit, Filmări, Cere content
node qa/server.cjs &                 # portalul local pe http://127.0.0.1:8787, fără rețea
node qa/overflow.cjs --quick         # 3 lățimi, temă închisă (câteva minute)
node qa/overflow.cjs                 # tot: 9 lățimi (360 ... 1920), închis și deschis
```

`overflow.cjs` deschide fiecare secțiune a fiecărui rol (admin, manager, recepție, cosmeticiană), sub-taburile și
sertarele principale, la telefon, tabletă și calculator, și listează ce iese din chenar: cutii care ies din cardul lor,
text tăiat fără „…”, pagină care se derulează în lateral. Iese cu codul 1 dacă găsește ceva; lista e în `qa/out/overflow.json`,
capturile în `qa/out/shots/`. Opțiuni: `--roles admin,manager`, `--tabs angajati,panou`, `--widths 360,1440`, `--themes dark`.

Regulile serverului (cifrele clinicii și cine vede ce), pe o copie proprie a datelor și alt port, deci merge lângă overflow:

```
node qa/api-checks.cjs               # neprezentări, consultații cu upsell, regula de 1.500, cine a plecat, costurile trimise,
                                     # mesaje fără răspuns, candidații, Activitate, euro, dimineața, erorile Meta, a doua citire,
                                     # comisionul din banii încasați și rambursările, cine vede ce și cine aude ce, perioadele
                                     # (zile exacte și „Tot timpul” peste tot), fișa clientei de oriunde: contact nou, plata ei
                                     # online, comenzile ei doar la admin (26), Content: Șterge din Transit, Cere content,
                                     # filmările și fișierele lor, „Merge tare” și topul de luni doar cu postările chiar
                                     # bune, epilarea laser care nu se mai postează, reel-ul zilnic (planul continuu pe 30
                                     # de zile, cazul din captura lui, stocul scurt de 5 și 6, de două ori pe zi la
                                     # TikTok, viteza, ștergerea a jumătate, cererea și notificarea de stoc, repostarea și
                                     # „Sari peste” pe o repostare), maximul pe rețea (3 pe zi la TikTok și YouTube, 2 la
                                     # Instagram și Facebook, o singură dată în setări) și producția în pauză (CT)
```

Iese cu codul 1 dacă o regulă nu se mai ține (`PORT=…`, `DATA=…` pentru altă copie; `DATA_KEEP=1` păstrează copia temporară).

Transit reclame (Admin → Transit reclame): seed-ul pune câteva reclame inventate care așteaptă „da”-ul (joburi cu `transit`,
în `qa/.data/qa-ads-jobs.json`), iar serverul de test nu ajunge niciodată la Meta: ce s-ar face (o reclamă, un video, un
buget, o oprire) se scrie în `qa/.data/qa-meta-calls.json`, cu id-uri inventate. `api-checks.cjs` verifică poarta (TR): fără
„da” nu se face nimic (nici reclamele M2 din cod), ce e respins nu se face niciodată, „da”-ul doar se notează și ceasul de
5 minute o face, o poză schimbată sub același nume revine la el, o reclamă refuzată nu le oprește pe celelalte, două rulări
odată fac o singură campanie, decide doar adminul, iar o privire pe listă nu oprește nicio notificare. Și: un video sau o
reclamă B2B urcate la o încercare de dinainte nu se refolosesc după „da”-ul pe varianta nouă, un „Înapoi” venit în timpul
unei rulări ține jobul deschis, un video pe care Meta nu-l termină se lasă după 3 zile, o rulare tăiată ține ceasul cel mult
5 minute, iar cardurile scrise înainte de 2.12 nu revin și nu sună din nou. Tot acolo: ce lasă pe Meta o rulare tăiată în
mijlocul publicării se ia o singură dată, doar dacă e varianta aprobată acum, chiar dacă altă reclamă a campaniei se face
înaintea ei; altfel se oprește la ceasul următor, și cât timp cardul lui încă așteaptă. Un B2B schimbat și aprobat din nou
primește formular, campanie și set noi (un formular lăsat de o rulare tăiată nu se ia pentru altă variantă), o schimbare
cerută pe o reclamă scoasă din job nu mai ține jobul deschis, iar raportul lui Claude spune ce e pe Meta la fel ca pagina lui.

Încărcările mari (fișierele din „Ce schimbăm?”, clipurile din Filmări, video-urile Academy) merg pe server ca pe Cloudflare:
`/vendor/blob-upload.js` e `cf/blob-upload-r2.js`, iar bucățile de 8 MB se scriu în folderul de date.

Cheile AI (Integrări → ElevenLabs și Kling AI) și proxy-ul uneltelor (`/api/ai-media`), fără server și fără rețea:

```
node qa/ai-media.cjs                 # salvare, test, ștergere; cheia niciodată într-un răspuns, în date ca text sau în jurnal;
                                     # doar sesiunea de admin sau un bilet sigilat ca /api/claude-report; limitele pe zi
```

Leadurile din formularele Facebook sună mereu (3.12), fără server și fără rețea:

```
node qa/lead-alert.cjs               # alerta pleacă imediat după salvare, înaintea automatizărilor; un lead rămas la jumătate
                                     # (cerere tăiată) e reluat de Meta sau de ceasul de minut (api/leads-tick.js) și sună o dată;
                                     # un lead scris la recepție care trimite apoi formularul sună și el
node qa/push-alert.cjs               # fiecare trimitere scrisă (dispozitive încercate și primite, răspunsul serviciului de push);
                                     # un dispozitiv aruncat (404/410) e refuzat ca „dead” și telefonul își face unul nou; portalul
                                     # își retrimite abonamentul la fiecare deschidere; cine primește alerta unui lead, pe clinică
```
