# Puzzle data and evidence

This starter bank contains 21 authored puzzles: seven easy, seven medium, and seven hard. Every puzzle has five clue players, an opening career context, a sourced answer birthplace, and sourced representative place coordinates. The 86 search options are the union of answers and clue players. They are not a complete catalogue of footballers.

The source audit was performed on 2 December 2026. The player career tables, birthplaces, and place coordinates were read from the linked English Wikipedia articles. Club-location pages were also checked. Two name ambiguities were resolved explicitly: the Uruguayan Luis Suárez and Nani the footballer. No Transfermarkt dataset or paid API was used.

## Relationship rule

`documented_senior_club_overlap` means that the answer and clue player had overlapping senior first-team careers at a listed club. It does **not** claim an audited competitive match in which both appeared. The individual biographies are evidence for club membership, not proof of simultaneous on-pitch minutes. Do not present these records as a comprehensive match-appearance database or grade arbitrary guesses with per-teammate yes/no indicators.

Years are conservative, selected overlap periods. Loans away are excluded where relevant. Multiple known shared clubs are included—for example Nani and Robin van Persie at Manchester United and Fenerbahçe; Malouda and Drogba at Guingamp and Chelsea; Griezmann and Suárez at Barcelona and Atlético Madrid. The list is not an exhaustive record of all periods of overlap.

The final audit corrected temporal traps, including Di María and Buffon sharing PSG but not Juventus, and Di María’s overlap with Messi ending in 2022. Silva’s Valencia overlap with Villa begins in 2006 after Silva’s Celta loan.

## Opening context and ambiguity

The `context` field must be visible from the start. The first three player clues alone can admit other footballers. For example, Tevez and Patrice Evra both link Noble, Pirlo and Vidić; the forward context separates them. Xabi Alonso and Emre Can both link Gerrard, Cristiano Ronaldo and Lahm; the 2017 retirement context separates them. The contexts deliberately use career facts rather than birthplace or nationality.

The answers and context were editorially checked. There has been no exhaustive uniqueness search across every professional footballer. The application should grade the intended answer only and allow a user to report a plausible alternative.

## Geography

Coordinates are representative settlement coordinates from the linked place articles, not exact birth hospitals or stadium coordinates. Birthplace countries use modern geographical labels, so Zadar is labelled Croatia. Gama is the administrative region in Brazil’s Federal District, not a substitute coordinate for central Brasília.

European club pins use familiar city-level locations, such as London for Arsenal and Chelsea and Manchester for Manchester United. The two MLS cases use the municipality of the home ground during the stated period: Harrison for New York Red Bulls, and Fort Lauderdale for Inter Miami in 2024–2025. The latter is historical, not a claim about Miami’s current stadium. The club source arrays include official club pages supporting those two cases.

## Rotation and maintenance

Seven entries per difficulty produce a repeating seven-day cycle if the application indexes the bank by day. This is a finite curated starter set, not live Wikipedia ingestion. Updating the daily date does not fetch new puzzles. Expand the bank through the same source and ambiguity review before promising a longer non-repeating run.

Each answer, clue, birthplace and club record includes source URLs. Preserve them in the reveal/source interface. Facts were paraphrased into original short contexts; no player photographs, club crests or Wikipedia prose excerpts are bundled. Attribute Wikipedia contributors, link the sources, and preserve applicable CC BY-SA 4.0 attribution if reusing protected text or adaptations.

License reference: https://creativecommons.org/licenses/by-sa/4.0/
