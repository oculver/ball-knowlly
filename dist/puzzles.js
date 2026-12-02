// Curated historical facts. Source audit: 2026-12-02.
// These links establish overlapping senior club careers, not a match-by-match
// proof that both players entered the same competitive fixture. See data-README.md.
const wiki = title => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`;
const slug = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const cities = {
  funchal: ['Funchal', 'Portugal', 32.650, -16.917, 'Funchal'],
  rosario: ['Rosario', 'Argentina', -32.95750, -60.63944, 'Rosario, Santa Fe'],
  lesulis: ['Les Ulis', 'France', 48.6822, 2.1698, 'Les Ulis'],
  malmo: ['Malmö', 'Sweden', 55.60482333, 13.0050694, 'Malmö'],
  salto: ['Salto', 'Uruguay', -31.38333, -57.95000, 'Salto, Uruguay'],
  warsaw: ['Warsaw', 'Poland', 52.23000, 21.01111, 'Warsaw'],
  nagrig: ['Nagrig', 'Egypt', 30.97250, 30.86694, 'Nagrig'],
  zadar: ['Zadar', 'Croatia', 44.11417, 15.22750, 'Zadar'],
  douala: ['Douala', 'Cameroon', 4.050, 9.700, 'Douala'],
  arenys: ['Arenys de Mar', 'Spain', 41.58194, 2.55028, 'Arenys de Mar'],
  tolosa: ['Tolosa', 'Spain', 43.133, -2.083, 'Tolosa, Gipuzkoa'],
  arguineguin: ['Arguineguín', 'Spain', 27.76222, -15.68361, 'Arguineguín'],
  fuenlabrada: ['Fuenlabrada', 'Spain', 40.28333, -3.80000, 'Fuenlabrada'],
  rotterdam: ['Rotterdam', 'Netherlands', 51.92, 4.48, 'Rotterdam'],
  abidjan: ['Abidjan', 'Ivory Coast', 5.317, -4.033, 'Abidjan'],
  portoalegre: ['Porto Alegre', 'Brazil', -30.03306, -51.23000, 'Porto Alegre'],
  bedum: ['Bedum', 'Netherlands', 53.300, 6.600, 'Bedum'],
  ciudadela: ['Ciudadela', 'Argentina', -34.633, -58.533, 'Ciudadela, Buenos Aires'],
  tocopilla: ['Tocopilla', 'Chile', -22.0889, -70.1958, 'Tocopilla'],
  gama: ['Gama', 'Brazil', -16.01944, -48.06694, 'Gama, Federal District'],
  manchester: ['Manchester', 'England', 53.47944, -2.24528, 'Manchester'],
  madrid: ['Madrid', 'Spain', 40.4169, -3.7033, 'Madrid'],
  turin: ['Turin', 'Italy', 45.07917, 7.67611, 'Turin'],
  barcelona: ['Barcelona', 'Spain', 41.38278, 2.17694, 'Barcelona'],
  paris: ['Paris', 'France', 48.8567, 2.3522, 'Paris'],
  london: ['London', 'England', 51.50722, -0.12750, 'London'],
  monaco: ['Monaco', 'Monaco', 43.73111, 7.42000, 'Monaco'],
  harrison: ['Harrison', 'United States', 40.742978, -74.152911, 'Harrison, New Jersey'],
  milan: ['Milan', 'Italy', 45.46694, 9.19000, 'Milan'],
  liverpool: ['Liverpool', 'England', 53.4072, -2.9917, 'Liverpool'],
  munich: ['Munich', 'Germany', 48.13750, 11.57500, 'Munich'],
  dortmund: ['Dortmund', 'Germany', 51.51389, 7.46528, 'Dortmund'],
  rome: ['Rome', 'Italy', 41.89333, 12.48278, 'Rome'],
  valencia: ['Valencia', 'Spain', 39.47000, -0.37639, 'Valencia'],
  sansebastian: ['San Sebastián', 'Spain', 43.32139, -1.98556, 'San Sebastián'],
  istanbul: ['Istanbul', 'Turkey', 41.01361, 28.95500, 'Istanbul'],
  guingamp: ['Guingamp', 'France', 48.5633, -3.15, 'Guingamp'],
  shanghai: ['Shanghai', 'China', 31.23250, 121.46917, 'Shanghai'],
  eindhoven: ['Eindhoven', 'Netherlands', 51.433, 5.483, 'Eindhoven'],
  lisbon: ['Lisbon', 'Portugal', 38.72528, -9.15000, 'Lisbon'],
  udine: ['Udine', 'Italy', 46.067, 13.233, 'Udine'],
  fortlauderdale: ['Fort Lauderdale', 'United States', 26.14111, -80.14444, 'Fort Lauderdale, Florida'],
};

const clubs = {
  united: ['Manchester United', 'manchester', 'Manchester United F.C.'],
  real: ['Real Madrid', 'madrid', 'Real Madrid CF'],
  juventus: ['Juventus', 'turin', 'Juventus FC'],
  barca: ['Barcelona', 'barcelona', 'FC Barcelona'],
  psg: ['Paris Saint-Germain', 'paris', 'Paris Saint-Germain F.C.'],
  arsenal: ['Arsenal', 'london', 'Arsenal F.C.'],
  monaco: ['Monaco', 'monaco', 'AS Monaco FC'],
  redbulls: ['New York Red Bulls', 'harrison', 'New York Red Bulls'],
  milan: ['AC Milan', 'milan', 'AC Milan'],
  liverpool: ['Liverpool', 'liverpool', 'Liverpool F.C.'],
  atletico: ['Atlético Madrid', 'madrid', 'Atlético Madrid'],
  bayern: ['Bayern Munich', 'munich', 'FC Bayern Munich'],
  dortmund: ['Borussia Dortmund', 'dortmund', 'Borussia Dortmund'],
  roma: ['Roma', 'rome', 'AS Roma'],
  chelsea: ['Chelsea', 'london', 'Chelsea F.C.'],
  spurs: ['Tottenham Hotspur', 'london', 'Tottenham Hotspur F.C.'],
  inter: ['Inter Milan', 'milan', 'Inter Milan'],
  everton: ['Everton', 'liverpool', 'Everton F.C.'],
  valencia: ['Valencia', 'valencia', 'Valencia CF'],
  city: ['Manchester City', 'manchester', 'Manchester City F.C.'],
  sociedad: ['Real Sociedad', 'sansebastian', 'Real Sociedad'],
  fenerbahce: ['Fenerbahçe', 'istanbul', 'Fenerbahçe S.K. (football)'],
  feyenoord: ['Feyenoord', 'rotterdam', 'Feyenoord'],
  guingamp: ['Guingamp', 'guingamp', 'En Avant Guingamp'],
  galatasaray: ['Galatasaray', 'istanbul', 'Galatasaray S.K. (football)'],
  shanghai: ['Shanghai Shenhua', 'shanghai', 'Shanghai Shenhua F.C.'],
  psv: ['PSV Eindhoven', 'eindhoven', 'PSV Eindhoven'],
  benfica: ['Benfica', 'lisbon', 'S.L. Benfica'],
  westham: ['West Ham United', 'london', 'West Ham United F.C.'],
  udinese: ['Udinese', 'udine', 'Udinese Calcio'],
  miami: ['Inter Miami', 'fortlauderdale', 'Inter Miami CF'],
};

const people = {};
function person(name, title = name, aliases = []) {
  const id = slug(name);
  people[id] = { id, name, aliases, sources: [wiki(title)] };
  return id;
}
const p = {
  ronaldo: person('Cristiano Ronaldo', 'Cristiano Ronaldo', ['Cristiano', 'CR7']),
  messi: person('Lionel Messi', 'Lionel Messi', ['Leo Messi', 'Messi']),
  henry: person('Thierry Henry'),
  ibra: person('Zlatan Ibrahimović', 'Zlatan Ibrahimović', ['Zlatan', 'Ibrahimovic']),
  suarez: person('Luis Suárez', 'Luis Suárez (Uruguayan footballer)', ['Luis Suarez']),
  lewa: person('Robert Lewandowski', 'Robert Lewandowski', ['Lewandowski']),
  salah: person('Mohamed Salah', 'Mohamed Salah', ['Mo Salah', 'Salah']),
  modric: person('Luka Modrić', 'Luka Modrić', ['Luka Modric']),
  etoo: person("Samuel Eto'o", "Samuel Eto'o", ['Etoo', "Eto'o"]),
  cesc: person('Cesc Fàbregas', 'Cesc Fàbregas', ['Cesc Fabregas', 'Francesc Fabregas']),
  xabi: person('Xabi Alonso', 'Xabi Alonso', ['Xabier Alonso']),
  silva: person('David Silva'),
  torres: person('Fernando Torres'),
  rvp: person('Robin van Persie', 'Robin van Persie', ['Van Persie', 'RVP']),
  drogba: person('Didier Drogba'),
  ronaldinho: person('Ronaldinho', 'Ronaldinho', ['Ronaldo de Assis Moreira']),
  robben: person('Arjen Robben'),
  dimaria: person('Ángel Di María', 'Ángel Di María', ['Angel Di Maria', 'Di Maria']),
  tevez: person('Carlos Tevez', 'Carlos Tevez', ['Carlos Tévez']),
  alexis: person('Alexis Sánchez', 'Alexis Sánchez', ['Alexis Sanchez', 'Alexis']),
  kaka: person('Kaká', 'Kaká', ['Kaka', 'Ricardo Kaka']),
  rooney: person('Wayne Rooney'), benzema: person('Karim Benzema'), dybala: person('Paulo Dybala'),
  bale: person('Gareth Bale'), marcelo: person('Marcelo', 'Marcelo Vieira', ['Marcelo Vieira']),
  mbappe: person('Kylian Mbappé'), rakitic: person('Ivan Rakitić'), neymar: person('Neymar', 'Neymar', ['Neymar Jr']),
  iniesta: person('Andrés Iniesta'), bergkamp: person('Dennis Bergkamp'), trezeguet: person('David Trezeguet'),
  pires: person('Robert Pires'), cahill: person('Tim Cahill'), pogba: person('Paul Pogba'),
  cavani: person('Edinson Cavani'), robinho: person('Robinho'), gerrard: person('Steven Gerrard'),
  griezmann: person('Antoine Griezmann'), coutinho: person('Philippe Coutinho'),
  koke: person('Koke', 'Koke (footballer, born 1992)', ['Jorge Resurrección']),
  reus: person('Marco Reus'), muller: person('Thomas Müller'), gavi: person('Gavi', 'Gavi (footballer)'),
  neuer: person('Manuel Neuer'), aubameyang: person('Pierre-Emerick Aubameyang', 'Pierre-Emerick Aubameyang', ['Aubameyang']),
  dzeko: person('Edin Džeko'), hazard: person('Eden Hazard'), henderson: person('Jordan Henderson'),
  alisson: person('Alisson Becker', 'Alisson Becker', ['Alisson']), mane: person('Sadio Mané'),
  vdv: person('Rafael van der Vaart'), lampard: person('Frank Lampard'), sneijder: person('Wesley Sneijder'),
  lukaku: person('Romelu Lukaku'), giroud: person('Olivier Giroud'), lahm: person('Philipp Lahm'),
  villa: person('David Villa'), aguero: person('Sergio Agüero', 'Sergio Agüero', ['Kun Aguero', 'Sergio Aguero']),
  oyarzabal: person('Mikel Oyarzabal'), debruyne: person('Kevin De Bruyne', 'Kevin De Bruyne', ['KDB']),
  yaya: person('Yaya Touré'), honda: person('Keisuke Honda'), nani: person('Nani', 'Nani (footballer)'),
  kuyt: person('Dirk Kuyt'), walcott: person('Theo Walcott'), malouda: person('Florent Malouda'),
  anelka: person('Nicolas Anelka'), pochettino: person('Mauricio Pochettino'), pato: person('Alexandre Pato'),
  deco: person('Deco'), terry: person('John Terry'), ribery: person('Franck Ribéry'),
  vanbommel: person('Mark van Bommel'), huntelaar: person('Klaas-Jan Huntelaar'), aimar: person('Pablo Aimar'),
  buffon: person('Gianluigi Buffon'), noble: person('Mark Noble'), pirlo: person('Andrea Pirlo'),
  vidic: person('Nemanja Vidić'), dinatale: person('Antonio Di Natale'), ramsey: person('Aaron Ramsey'),
  ozil: person('Mesut Özil'), shevchenko: person('Andriy Shevchenko'), inzaghi: person('Filippo Inzaghi'),
  beckham: person('David Beckham'),
};

function link(playerKey, ...stints) {
  const player = people[p[playerKey]];
  return {
    id: player.id, name: player.name,
    clubs: stints.map(([clubKey, years]) => {
      const [name, cityKey, title] = clubs[clubKey];
      const [city, country, lat, lng, cityTitle] = cities[cityKey];
      const sources = [wiki(title), wiki(cityTitle)];
      if (clubKey === 'miami') sources.push('https://www.intermiamicf.com/club/facilities/imcfstadium');
      if (clubKey === 'redbulls') sources.push('https://www.newyorkredbulls.com/news/match-preview-new-york-vs-colorado-march-15-2014');
      return { id: clubKey, name, city, country, lat, lng, years, sources };
    }),
    sources: [...player.sources],
    evidenceBasis: 'documented_senior_club_overlap',
    evidenceNote: 'Senior club careers overlap in the listed periods. This record has not been checked against a particular shared competitive match.',
  };
}

function puzzle(difficulty, key, cityKey, context, clues) {
  const player = people[p[key]];
  const [name, country, lat, lng, title] = cities[cityKey];
  return {
    id: `${difficulty}-${player.id}`, difficulty, context,
    answer: { ...player, birthplace: { name, country, lat, lng, sources: [wiki(title)] }, sources: [...player.sources, wiki(title)] },
    clues: clues.map(clue => ({ ...clue, sources: [...player.sources, ...clue.sources] })),
    reviewedAt: '2026-12-02',
  };
}

export const puzzles = [
  puzzle('easy', 'ronaldo', 'funchal', 'A forward who played for Manchester United in two separate spells.', [
    link('rooney', ['united', '2004–2009']), link('benzema', ['real', '2009–2018']),
    link('dybala', ['juventus', '2018–2021']), link('bale', ['real', '2013–2018']), link('marcelo', ['real', '2009–2018']),
  ]),
  puzzle('easy', 'messi', 'rosario', 'A forward who spent 2004–2021 in Barcelona’s senior team.', [
    link('suarez', ['barca', '2014–2020'], ['miami', '2024–2025']), link('mbappe', ['psg', '2021–2023']),
    link('rakitic', ['barca', '2014–2020']), link('neymar', ['barca', '2013–2017'], ['psg', '2021–2023']),
    link('iniesta', ['barca', '2004–2018']),
  ]),
  puzzle('easy', 'henry', 'lesulis', 'A forward who had a second, loan spell at Arsenal in 2012.', [
    link('bergkamp', ['arsenal', '1999–2006']), link('messi', ['barca', '2007–2010']),
    link('trezeguet', ['monaco', '1995–1999']), link('pires', ['arsenal', '2000–2006']), link('cahill', ['redbulls', '2012–2014']),
  ]),
  puzzle('easy', 'ibra', 'malmo', 'A striker whose career also included Ajax and LA Galaxy.', [
    link('pogba', ['united', '2016–2018']), link('messi', ['barca', '2009–2010']), link('cavani', ['psg', '2013–2016']),
    link('ronaldinho', ['milan', '2010–2011']), link('robinho', ['milan', '2010–2012']),
  ]),
  puzzle('easy', 'suarez', 'salto', 'A centre-forward whose senior career also included Groningen and Ajax.', [
    link('gerrard', ['liverpool', '2011–2014']), link('messi', ['barca', '2014–2020'], ['miami', '2024–2025']),
    link('griezmann', ['barca', '2019–2020'], ['atletico', '2021–2022']),
    link('coutinho', ['liverpool', '2013–2014'], ['barca', '2018–2019']), link('koke', ['atletico', '2020–2022']),
  ]),
  puzzle('easy', 'lewa', 'warsaw', 'A striker who moved from Borussia Dortmund to Bayern Munich in 2014.', [
    link('reus', ['dortmund', '2012–2014']), link('muller', ['bayern', '2014–2022']), link('gavi', ['barca', '2022–2025']),
    link('neuer', ['bayern', '2014–2022']), link('aubameyang', ['dortmund', '2013–2014'], ['barca', '2022']),
  ]),
  puzzle('easy', 'salah', 'nagrig', 'A winger whose career included Basel before Chelsea.', [
    link('dzeko', ['roma', '2015–2017']), link('hazard', ['chelsea', '2014–2015']), link('henderson', ['liverpool', '2017–2023']),
    link('alisson', ['roma', '2016–2017'], ['liverpool', '2018–2025']), link('mane', ['liverpool', '2017–2022']),
  ]),
  puzzle('medium', 'modric', 'zadar', 'A central midfielder who joined Real Madrid from Tottenham in 2012.', [
    link('bale', ['spurs', '2008–2012'], ['real', '2013–2020; 2021–2022']), link('vdv', ['spurs', '2010–2012']),
    link('benzema', ['real', '2012–2023']), link('ronaldo', ['real', '2012–2018']), link('marcelo', ['real', '2012–2022']),
  ]),
  puzzle('medium', 'etoo', 'douala', 'A striker who played for Mallorca before Barcelona.', [
    link('lampard', ['chelsea', '2013–2014']), link('sneijder', ['inter', '2009–2011']), link('messi', ['barca', '2004–2009']),
    link('lukaku', ['everton', '2014–2015']), link('ronaldinho', ['barca', '2004–2008']),
  ]),
  puzzle('medium', 'cesc', 'arenys', 'A central midfielder whose senior club career began at Arsenal in 2003.', [
    link('henry', ['arsenal', '2003–2007']), link('messi', ['barca', '2011–2014']), link('hazard', ['chelsea', '2014–2019']),
    link('iniesta', ['barca', '2011–2014']), link('giroud', ['chelsea', '2018–2019']),
  ]),
  puzzle('medium', 'xabi', 'tolosa', 'A midfielder who retired as a player at Bayern Munich in 2017.', [
    link('gerrard', ['liverpool', '2004–2009']), link('ronaldo', ['real', '2009–2014']), link('lahm', ['bayern', '2014–2017']),
    link('torres', ['liverpool', '2007–2009']), link('modric', ['real', '2012–2014']),
  ]),
  puzzle('medium', 'silva', 'arguineguin', 'An attacking midfielder who spent a decade at Manchester City, from 2010.', [
    link('villa', ['valencia', '2006–2010']), link('aguero', ['city', '2011–2020']), link('oyarzabal', ['sociedad', '2020–2023']),
    link('debruyne', ['city', '2015–2020']), link('yaya', ['city', '2010–2018']),
  ]),
  puzzle('medium', 'torres', 'fuenlabrada', 'A striker whose first senior club was Atlético Madrid.', [
    link('gerrard', ['liverpool', '2007–2011']), link('lampard', ['chelsea', '2011–2014']), link('koke', ['atletico', '2015–2018']),
    link('griezmann', ['atletico', '2015–2018']), link('honda', ['milan', '2014']),
  ]),
  puzzle('medium', 'rvp', 'rotterdam', 'A striker who moved directly from Arsenal to Manchester United in 2012.', [
    link('bergkamp', ['arsenal', '2004–2006']), link('rooney', ['united', '2012–2015']),
    link('nani', ['united', '2012–2014'], ['fenerbahce', '2015–2016']), link('kuyt', ['feyenoord', '2003–2004']),
    link('walcott', ['arsenal', '2006–2012']),
  ]),
  puzzle('hard', 'drogba', 'abidjan', 'A striker whose senior career began at Le Mans and ended at Phoenix Rising.', [
    link('malouda', ['guingamp', '2002–2003'], ['chelsea', '2007–2012']), link('sneijder', ['galatasaray', '2013–2014']),
    link('lampard', ['chelsea', '2004–2012']), link('hazard', ['chelsea', '2014–2015']),
    link('anelka', ['chelsea', '2008–2011'], ['shanghai', '2012']),
  ]),
  puzzle('hard', 'ronaldinho', 'portoalegre', 'An attacking midfielder and winger whose senior career began at Grêmio.', [
    link('pochettino', ['psg', '2001–2003']), link('pato', ['milan', '2008–2011']), link('deco', ['barca', '2004–2008']),
    link('messi', ['barca', '2004–2008']), link('ibra', ['milan', '2010–2011']),
  ]),
  puzzle('hard', 'robben', 'bedum', 'A winger who began and ended his senior playing career at Groningen.', [
    link('terry', ['chelsea', '2004–2007']), link('sneijder', ['real', '2007–2009']), link('ribery', ['bayern', '2009–2019']),
    link('vanbommel', ['psv', '2002–2004'], ['bayern', '2009–2011']),
    link('huntelaar', ['psv', '2002'], ['real', '2009']),
  ]),
  puzzle('hard', 'dimaria', 'rosario', 'A winger whose first senior club was Rosario Central.', [
    link('aimar', ['benfica', '2008–2010']), link('rooney', ['united', '2014–2015']), link('buffon', ['psg', '2018–2019']),
    link('ronaldo', ['real', '2010–2014']), link('messi', ['psg', '2021–2022']),
  ]),
  puzzle('hard', 'tevez', 'ciudadela', 'A forward who also played for Boca Juniors and Corinthians.', [
    link('noble', ['westham', '2006–2007']), link('pirlo', ['juventus', '2013–2015']), link('vidic', ['united', '2007–2009']),
    link('aguero', ['city', '2011–2013']), link('rooney', ['united', '2007–2009']),
  ]),
  puzzle('hard', 'alexis', 'tocopilla', 'A forward whose senior career began at Cobreloa.', [
    link('dinatale', ['udinese', '2008–2011']), link('ramsey', ['arsenal', '2014–2018']),
    link('lukaku', ['united', '2018–2019'], ['inter', '2019–2021']), link('messi', ['barca', '2011–2014']),
    link('ozil', ['arsenal', '2014–2018']),
  ]),
  puzzle('hard', 'kaka', 'gama', 'An attacking midfielder whose senior career began at São Paulo.', [
    link('shevchenko', ['milan', '2003–2006; 2008–2009']), link('ozil', ['real', '2010–2013']),
    link('robinho', ['milan', '2013–2014']), link('inzaghi', ['milan', '2003–2009']), link('beckham', ['milan', '2009']),
  ]),
];

// Search choices do not imply a complete football database or a verified
// teammate graph for arbitrary guesses. Only each puzzle's answer is graded.
export const playerOptions = Object.values(people).sort((a, b) => a.name.localeCompare(b.name));

export const dataNotes = {
  title: 'Curated starter collection',
  puzzleCount: 21,
  perDifficulty: 7,
  reviewedAt: '2026-12-02',
  evidenceBasis: 'documented_senior_club_overlap',
  relationshipRule: 'The mystery player and each clue player had overlapping senior careers at a listed club. Individual shared match appearances have not been exhaustively verified.',
  coordinateRule: 'Pins use the named place’s representative Wikipedia coordinate, not a stadium, street address or exact birth location. Inter Miami uses its Fort Lauderdale home during the cited 2024–2025 period.',
  periodRule: 'Years are selected historical overlap periods, not exhaustive career records; loans away are excluded where relevant.',
  rotationRule: 'Seven puzzles per difficulty form a finite, repeating daily rotation.',
  attribution: 'Facts checked against linked English Wikipedia player and place articles. Wikipedia contributors; CC BY-SA 4.0 where applicable.',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
};
