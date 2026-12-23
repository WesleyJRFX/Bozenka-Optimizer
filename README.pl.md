<p align="center"><img src="assets/banner.pl.svg" width="100%" alt="Bożenka Optimizer"></p>

<p align="center"><a href="README.md">English</a> · <b>Polski</b></p>

**Wtyczka do Claude Code, która cały czas oszczędza tokeny.** Wysyła krótsze prompty, nie wpuszcza do kontekstu długiego wyjścia narzędzi, blokuje marnujące odczyty i pilnuje, żeby kod pisany przez Claude był czysty. Bożenka, animowana pikselowa babcia, siedzi w pasku nad promptem i pokazuje, co się dzieje.

## Po co

Długa sesja Claude Code marnuje tokeny zawsze w tych samych miejscach: rozwlekłe odpowiedzi, pełne logi testów, ponowne czytanie całych plików, przeszukiwanie `node_modules`, ta sama nieudana komenda w kółko. Bożenka ucina każdą z tych rzeczy tam, gdzie powstaje, w hookach, więc nie musisz o tym pamiętać.

## Pasek stanu

<p align="center"><img src="assets/band.svg" width="100%" alt="Pasek Bożenki: kontekst, cache, limity, zaoszczędzone tokeny, poziom reguł kodu"></p>

Jednym rzutem oka widzisz:

- zapełnienie kontekstu
- ile zostało do wygaśnięcia cache promptu
- limit 5-godzinny i tygodniowy
- ile tokenów już zaoszczędzono
- poziom reguł kodu (`off`, `lite`, `full`, `ultra`): przełączasz go jednym kliknięciem, a wybór zostaje między sesjami

Poza Bożenki zmienia się z tym, co robi Claude:

<table>
  <tr>
    <td align="center"><img src="assets/poses/idle.svg" width="156" alt="spokój"><br><sub>spokój</sub></td>
    <td align="center"><img src="assets/poses/thinking.svg" width="156" alt="myśli"><br><sub>myśli</sub></td>
    <td align="center"><img src="assets/poses/reading.svg" width="156" alt="czyta pliki"><br><sub>czyta pliki</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="assets/poses/browsing.svg" width="156" alt="przegląda sieć"><br><sub>przegląda sieć</sub></td>
    <td align="center"><img src="assets/poses/knitting.svg" width="156" alt="dzierga: komendy i edycje"><br><sub>dzierga: komendy i edycje</sub></td>
    <td align="center"><img src="assets/poses/sweeping.svg" width="156" alt="zamiata: kompresja wyjścia"><br><sub>zamiata: kompresja wyjścia</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="assets/poses/worried.svg" width="156" alt="martwi się: pełny kontekst"><br><sub>martwi się: pełny kontekst</sub></td>
    <td align="center"><img src="assets/poses/angry.svg" width="156" alt="złości się: zablokowane marnotrawstwo"><br><sub>złości się: zablokowane marnotrawstwo</sub></td>
    <td align="center"><img src="assets/poses/happy.svg" width="156" alt="cieszy się: tura skończona"><br><sub>cieszy się: tura skończona</sub></td>
  </tr>
</table>

## Co robi

### Krótsze prompty
- **Styl odpowiedzi caveman** i **reguły kodu ponytail** w skróconej wersji. Cały tekst Bożenki w prompcie kosztuje około **1300 tokenów na zapytanie**, zamiast około 3300 dla oryginalnych zestawów reguł. Przy ponytail ustawionym na `off` jego reguły w ogóle nie są wysyłane.

### Mniejszy początek każdego zapytania
- Rzadko potrzebne narzędzia czekają za ToolSearch, a Claude wczytuje je, gdy są potrzebne: Workflow, Artifact i podobne wbudowane, PowerShell tam, gdzie jest Bash, oraz narzędzia serwerów podłączonych przez aplikację desktopową albo claude.ai. Serwery, które sam skonfigurowałeś, zostają tak, jak je ustawiłeś.
- Lista czekających narzędzi jest pogrupowana według serwera, więc każda nazwa kosztuje mniej.
- Subagenty dostają krótszą listę skilli: zostaje każda nazwa, opis jest ucinany do około 120 znaków, a jego zasady („nie używaj do…”, „tylko gdy…”) zostają. Główna rozmowa ma pełną listę.
- Zysk rośnie z liczbą narzędzi: około 25 000 tokenów mniej w każdym zapytaniu w sesji desktopowej z wieloma serwerami, około 5000 w gołym terminalu, a z włączonym narzędziem PowerShell w obu przypadkach o około 4000 więcej. Wczytanie czekającego narzędzia kosztuje Claude jeden dodatkowy krok.

### Mniej wyjścia narzędzi w kontekście
- Długie wyjście Bash, PowerShell, Grep, Glob i MCP jest zwijane. Pełny tekst trafia do `/tmp/bozenka-*.txt` (na Windowsie `C:/tmp`), więc Claude dalej może go przeczytać, gdy trzeba.
- Wyjście testów, buildu i lintera jest ucinane do błędów i podsumowania.
- Pliki z kodem ponad 60 KB i 600 linii najpierw zwracają spis. Claude czyta potem tylko potrzebny zakres.
- `CLAUDE.md` z podfolderu ponad 24 000 znaków trafia do Claude jako początek i spis reszty z numerami linii. Sam plik na dysku się nie zmienia.
- Niezmieniony plik nie jest czytany drugi raz.

### Zablokowane marnotrawstwo
- Żadnego czytania lock files, plików binarnych, `node_modules`, `dist` ani `build`.
- Żadnych ogromnych odczytów tekstu bez zakresu linii (obrazki i PDF-y przechodzą), żadnego `find /` ani gołego `grep -r`.
- Respektuje `.claudeignore`.
- Wyłapuje odpytywanie przez `sleep` i pętle błędów (to samo nieudane wywołanie raz za razem).
- Skill, który jest już wczytany, nie wczytuje się drugi raz.
- Subagenty Explore działają na Haiku.

### Cache i kontekst
- Powiadomienia, gdy cache promptu zaraz wygaśnie albo został pominięty.
- Reguły kompakcji: zostają decyzje, ścieżki, działające komendy, otwarte błędy i twoje ostatnie polecenia; wypada surowe wyjście i porzucone próby.
- Ostrzeżenie, gdy `CLAUDE.md` albo `AGENTS.md` robi się za duży.
- Powiadomienie od 200 tys. tokenów rozmowy i potem co 100 tys.: każdy krok czyta całość od nowa, więc nowy temat jest tańszy w nowej rozmowie. Od 400 tys. podpowiada też `/compact`. Nie kosztuje tokenów.
- Podpowiedź przy zapełnianiu kontekstu: od 50% Claude skraca odpowiedzi i wyjście, od 75% proponuje `/compact`, od 90% kończy bieżący krok.
- Przycisk `kompakt` na pasku ustawia, jak duża może urosnąć rozmowa, zanim Claude Code ją skompaktuje: `300k` albo `auto`. Niższego progu nie ma celowo: po kompakcji Claude czyta pliki od nowa, więc w sesji z wieloma narzędziami limit 200k kosztuje więcej, a nie mniej. Przycisk uruchamia `/autocompact`, więc wybór zapisuje Claude Code dla bieżącego modelu i zostaje on po usunięciu wtyczki; cofa go `/autocompact auto`. Kompaktowanie rusza około 30 tys. tokenów przed limitem.

### Reguły kodu, egzekwowane
- Edycje, które dodają komentarze w kodzie albo zaślepki (`... rest of code`, `not implemented`, `TODO: implement`), są odrzucane. Nowy plik ponad 2000 znaków z komentarzami zostaje zapisany, a Claude dostaje listę linii do usunięcia, żeby nie wysyłać całości drugi raz. Pliki tymczasowe poza repozytorium git są zwolnione.
- Bylejakość wraca jako uwaga z poprawką: pusty `catch`, `any`, podwójne rzutowania, hurtowe wyciszanie ostrzeżeń, zapomniane logi debugowe, emoji w kodzie, opakowania `Manager`/`Helper`, zbędne rzutowania.

## Skille i agenty

| Komenda | Do czego |
| --- | --- |
| `/bozenka:egm-brainstorm`, `/bozenka:egm-draft`, `/bozenka:egm-review` | Dokumenty projektowe w modelu Elephant-Goldfish: burza mózgów, szkic, potem przegląd przez panel agentów-recenzentów |
| `bozenka:unslop` | Zamienia interfejs, który wygląda na zrobiony przez AI, w zaprojektowany |
| `bozenka:surgical-patch` | Naprawia błąd w najwęższym miejscu, z dowodem na brak regresji |
| `bozenka:safe-refactor` | Przebudowuje kod bez zmiany działania |
| `bozenka:verify-and-stop` | Sprawdza, czy skończona praca spełnia warunki, bez rozszerzania zakresu |
| `bozenka:investigate-first` | Diagnozuje niejasne błędy przed jakąkolwiek edycją |
| `bozenka:caveman-commit` | Krótkie wiadomości commitów w stylu Conventional Commits |

W zestawie jest też serwer MCP **Playwright** do pracy z przeglądarką. Serwer MCP filesystem jest pominięty celowo: w Claude Code dubluje wbudowane Read, Write i Glob i omijałby zabezpieczenia Bożenki.

## Instalacja

Wymagania:
- Claude Code z obsługą wtyczek; licznik cache działa od wersji 2.1.335 (starsze pokazują `–`)
- Node.js dla serwera Playwright (`brew install node` na macOS)

W Claude Code:

```
/plugin marketplace add WesleyJRFX/Bozenka-Optimizer
/plugin install bozenka@bozenka-optimizer
```

Uruchom Claude Code ponownie. Bożenka pojawi się nad promptem.

> [!NOTE]
> Dołączony `.mcp.json` uruchamia Playwright przez `npx`, więc potrzebny jest Node.js dostępny w `PATH`.

## Użycie

Nic nie trzeba ustawiać. Bożenka działa przy każdym zapytaniu.

**Poziom reguł kodu.** Kliknij `off`, `lite`, `full` albo `ultra` w pasku albo napisz w wiadomości `Ponytail level: lite`.

| Poziom | Co robi Claude |
| --- | --- |
| `lite` | Robi to, o co prosisz, i podaje mniejszą opcję |
| `full` | Trzyma się pełnych reguł |
| `ultra` | Dodatkowo kwestionuje części, których potrzeba nie uzasadnia |
| `off` | Reguły kodu nie są wysyłane |

**Wstrzymanie wszystkiego** (reguły, blokady, kompresja):

```bash
touch /tmp/bozenka-pause
```

Wznowienie:

```bash
rm /tmp/bozenka-pause
```

Na Windowsie plik to `C:\tmp\bozenka-pause`; w PowerShellu:

```powershell
New-Item -Force C:\tmp\bozenka-pause
Remove-Item C:\tmp\bozenka-pause
```

**Ścieżki poza zasięgiem.** Wpisz je do pliku `.claudeignore` w katalogu projektu, wzorcami jak w gitignore (`*`, `**`, `/` na końcu).
