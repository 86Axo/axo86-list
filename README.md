# Lista Axo86

Nowa strona z listą anime. W sieci ma własnego Workera i własną bazę D1, oba o nazwie `axo86-list`. Stara strona i jej baza są osobno.

- `npm start` buduje stronę i uruchamia ją pod <http://localhost:8787>.
- Panel jest pod <http://localhost:8787/admin>. Na tym komputerze wchodzi się bez GitHuba (plik `.dev.vars`), w sieci tylko z konta podanego w `wrangler.jsonc`.
- `npm test` sprawdza import, oceny, filtry, wyszukiwarkę, logowanie i zapisy w panelu, a `npm run check` typy.
- Nowy eksport z OglądajAnime wgrywasz w panelu, w „Add and import”. Polecenie `npm run import` służy do pierwszego zapełnienia bazy.
- `npm run db` dodaje do bazy nowe tabele po zmianach w `migrations/`.
- Baza na tym komputerze i baza w sieci są osobne: zmiana w jednej nie pojawia się w drugiej.
- Publikacja: `npm run build`, potem `npx wrangler deploy`. Jeśli doszła migracja, najpierw `npx wrangler d1 migrations apply axo86-list --remote`.
- Logowanie w sieci: aplikacja OAuth na GitHubie z adresem powrotu `<adres strony>/api/callback`, jej numer w `GITHUB_CLIENT_ID` w `wrangler.jsonc`, a hasło przez `npx wrangler secret put GITHUB_CLIENT_SECRET`.
- Pusta baza: najpierw `npm run db`, potem import z `--save --notes ../pliki/annotations.json --entries ../pliki/entries.json`.

`shared/` to zasady ocen, CSV, filtry, wyszukiwarka, losowanie i statystyki, `src/` strona, `worker/` serwer, `migrations/` baza, `tools/` import.
Malowidło po bokach to w `public/media/` obraz `.webp` i film `.mp4` o tej samej nazwie: `-s` na telefon, bez dopisku na zwykły ekran, `-l` na duży i gęsty.
Nowy folder w `public/` trzeba dopisać do `run_worker_first` w `wrangler.jsonc` (pilnuje tego test).
Tytuł, którego import nie rozpozna, dopisz do `tools/known.json` z numerem z MyAnimeList.
