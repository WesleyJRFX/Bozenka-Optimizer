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
- **Styl odpowiedzi caveman** i **reguły kodu ponytail** w skróconej wersji. Cały tekst Bożenki w prompcie kosztuje około **940 tokenów na zapytanie**, zamiast około 2500 dla oryginalnych zestawów reguł. Przy ponytail ustawionym na `off` jego reguły w ogóle nie są wysyłane.

### Mniej wyjścia narzędzi w kontekście
- Długie wyjście Bash, Grep, Glob i MCP jest zwijane. Pełny tekst trafia do `/tmp/bozenka-*.txt`, więc Claude dalej może go przeczytać, gdy trzeba.
- Wyjście testów, buildu i lintera jest ucinane do błędów i podsumowania.
- Pliki ponad 400 linii najpierw zwracają spis. Claude czyta potem tylko potrzebny zakres.
- Niezmieniony plik nie jest czytany drugi raz.

### Zablokowane marnotrawstwo
- Żadnego czytania lock files, plików binarnych, `node_modules`, `dist` ani `build`.
- Żadnych ogromnych odczytów bez zakresu linii, żadnego `find /` ani gołego `grep -r`.
- Respektuje `.claudeignore`.
- Wyłapuje odpytywanie przez `sleep` i pętle błędów (to samo nieudane wywołanie raz za razem).
- Skill, który jest już wczytany, nie wczytuje się drugi raz.
- Subagenty Explore działają na Haiku.

### Cache i kontekst
- Powiadomienia, gdy cache promptu zaraz wygaśnie albo został pominięty.
- Reguły kompakcji: zostają decyzje, ścieżki, działające komendy, otwarte błędy i twoje ostatnie polecenia; wypada surowe wyjście i porzucone próby.
- Ostrzeżenie, gdy `CLAUDE.md` albo `AGENTS.md` robi się za duży.

### Reguły kodu, egzekwowane
- Edycje, które dodają komentarze w kodzie albo zaślepki (`... rest of code`, `not implemented`, `TODO: implement`), są odrzucane.
- Bylejakość wraca jako uwaga z poprawką: pusty `catch`, `any`, podwójne rzutowania, hurtowe wyciszanie ostrzeżeń, zapomniane logi debugowe, emoji w kodzie, opakowania `Manager`/`Helper`, zbędne rzutowania.
- Tura, która zmieniła kod bez uruchomienia testów albo sprawdzenia typów, dostaje przypomnienie.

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
- Claude Code z obsługą wtyczek
- Node.js dla serwera Playwright (`brew install node` na macOS)

W Claude Code:

```
/plugin marketplace add WesleyJRFX/Bozenka-Optimizer
/plugin install bozenka@bozenka-optimizer
```

Uruchom Claude Code ponownie. Bożenka pojawi się nad promptem.

> [!NOTE]
> Dołączony `.mcp.json` uruchamia Playwright przez `/opt/homebrew/bin/npx` (Homebrew na Apple Silicon). Na Linuksie, Windowsie albo Macu z Intelem zmień tę ścieżkę na swoje `npx`.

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

**Ścieżki poza zasięgiem.** Wpisz je do pliku `.claudeignore` w katalogu projektu, wzorcami jak w gitignore (`*`, `**`, `/` na końcu).

## Podziękowania

Bożenka zawiera albo odtwarza pracę tych projektów. Ich licencje są w [`plugins/bozenka/licenses`](plugins/bozenka/licenses).

| Projekt | Licencja | Do czego |
| --- | --- | --- |
| [caveman](https://github.com/JuliusBrussee/caveman), JuliusBrussee | Apache-2.0 | Styl odpowiedzi i skille caveman, skrócone |
| [ponytail](https://github.com/DietrichGebert/ponytail), DietrichGebert | MIT | Reguły kodu, skrócone |
| [token-optimizer](https://github.com/alexgreensh/token-optimizer), alexgreensh | pomysły, napisane od nowa | Zwijanie wyjścia, pomijanie powtórnych odczytów, pętle błędów, reguły kompakcji |
| [claude-token-optimizer](https://github.com/nadimtuhin/claude-token-optimizer), nadimtuhin | MIT | Blokady odczytu i wyszukiwania |
| [elephant-goldfish-model](https://github.com/google/elephant-goldfish-model), Google | Apache-2.0 | Skille, agenty i zasoby EGM; zmieniona tylko przestrzeń nazw agentów `egm:` na `bozenka:` |
| [unslop](https://github.com/heydamir/unslop), Damir Sokolovsky | CC BY 4.0 | Skill `unslop`, bez zmian |
