import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareGraph, buildVariants, hydratePuzzle } from '../scripts/build-schedule.mjs';

function tinyGraph() {
  const source = ['https://en.wikipedia.org/wiki/Example'];
  const players = [
    { id: 'A', name: 'Mystery Player', difficulty: 'hard', aliases: ['Mystery'], sources: source,
      birthplace: { name: 'Birth City', country: 'Example', lat: 40, lng: 10 } },
    { id: 'B', name: 'Alternative Player', difficulty: 'easy', sources: source },
    ...Array.from({ length: 15 }, (_, index) => ({ id: `C${index}`, name: `Teammate ${index}`,
      difficulty: 'medium', aliases: [], sources: source })),
  ];
  const edges = {
    A: Array.from({ length: 15 }, (_, index) => ({ id: `C${index}`, clubs: [{
      id: `club${index}`, name: `Club ${index}`, city: `City ${index}`, country: 'Example',
      lat: 40, lng: index, years: '2010–2012', sources: source,
    }] })),
  };
  return { players, edges, possibleEdges: {} };
}

test('variant generation is deterministic and supplies 21 fresh, pairwise-disjoint-on-return sets', () => {
  const graph = prepareGraph(tinyGraph());
  const variants = buildVariants('A', graph, 21, 'test-fixture');
  assert.ok(variants);
  assert.equal(variants.length, 21);
  assert.deepEqual(buildVariants('A', graph, 21, 'test-fixture'), variants);
  const signatures = new Set();
  for (const [version, clues] of variants.entries()) {
    assert.equal(clues.length, 5);
    assert.equal(new Set(clues).size, 5);
    const signature = [...clues].sort().join('|');
    assert.ok(!signatures.has(signature));
    signatures.add(signature);
    if (version) assert.ok(clues.every(clue => !variants[version - 1].includes(clue)));
    const common = [...graph.possible.get(clues[0])].filter(id =>
      graph.possible.get(clues[1]).has(id) && graph.possible.get(clues[2]).has(id));
    assert.deepEqual(common, ['A']);
  }
});

test('extension variants honor actual published history without modifying it', () => {
  const graph = prepareGraph(tinyGraph());
  const published = buildVariants('A', graph, 21, 'published-fixture');
  const history = {
    previous: [...published.at(-1)],
    seen: new Set(published.map(clues => [...clues].sort().join('|'))),
  };
  const originalPrevious = [...history.previous];
  const originalSeen = [...history.seen];
  const extension = buildVariants('A', graph, 5, 'append-fixture', history);
  assert.ok(extension);
  assert.equal(extension.length, 5);
  let previous = history.previous;
  const seen = new Set(history.seen);
  for (const clues of extension) {
    assert.ok(clues.every(id => !previous.includes(id)));
    const signature = [...clues].sort().join('|');
    assert.ok(!seen.has(signature));
    seen.add(signature);
    previous = clues;
  }
  assert.deepEqual(history.previous, originalPrevious);
  assert.deepEqual([...history.seen], originalSeen);
});

test('exhausting every five-clue combination returns failure rather than recycling a puzzle', () => {
  const graph = prepareGraph(tinyGraph());
  const ids = graph.edges.get('A').map(edge => edge.id);
  const seen = new Set();
  function combinations(selected, start) {
    if (selected.length === 5) { seen.add([...selected].sort().join('|')); return; }
    for (let index = start; index <= ids.length - (5 - selected.length); index += 1) {
      combinations([...selected, ids[index]], index + 1);
    }
  }
  combinations([], 0);
  assert.equal(seen.size, 3003);
  assert.equal(buildVariants('A', graph, 1, 'exhausted-fixture', { seen }), null);
});

test('conservative possible edges are undirected and prevent ambiguous opening triples', () => {
  const raw = tinyGraph();
  // B need not have a verified edge: uncertainty is enough to reject uniqueness.
  raw.possibleEdges.B = raw.edges.A.map(edge => edge.id);
  const graph = prepareGraph(raw);
  assert.equal(graph.possible.get('C0').has('B'), true);
  assert.equal(buildVariants('A', graph, 1, 'ambiguous-fixture'), null);
});

test('incomplete or invalidly located links cannot qualify a mystery player', () => {
  const raw = tinyGraph();
  raw.edges.A[0].clubs[0].lat = 100;
  raw.edges.A.push({ id: 'MISSING', clubs: [{ name: 'Unverified', city: 'City', lat: 40, lng: 0 }] });
  const graph = prepareGraph(raw);
  assert.equal(graph.edges.get('A').length, 14);
  assert.equal(buildVariants('A', graph, 21), null);
});

test('hydration preserves all verified alternative clubs, sources and canonical player IDs', () => {
  const raw = tinyGraph();
  raw.edges.A[0].clubs.push({ id: 'another-club', name: 'Another Club', city: 'Another City',
    country: 'Elsewhere', lat: -30, lng: 150, years: '2015–2016', sources: ['https://en.wikipedia.org/wiki/Another_Club'] });
  const graph = prepareGraph(raw);
  const row = ['A', 'C0', 'C1', 'C2', 'C3', 'C4'];
  const puzzle = hydratePuzzle(graph, '2026-12-03', 'hard', row);
  assert.equal(puzzle.id, '2026-12-03-hard-A');
  assert.equal(puzzle.answer.id, 'A');
  assert.equal(puzzle.answer.birthplace.name, 'Birth City');
  assert.equal(puzzle.clues.length, 5);
  assert.equal(puzzle.clues[0].clubs.length, 2);
  assert.equal(puzzle.clues[0].clubs[1].id, 'another-club');
  assert.deepEqual(puzzle.clues[0].clubs[1].sources, ['https://en.wikipedia.org/wiki/Another_Club']);
  assert.equal(puzzle.clues[0].evidenceBasis, 'documented_senior_club_overlap');
  assert.throws(() => hydratePuzzle(graph, '2026-12-03', 'hard', ['A', 'UNKNOWN']), /Missing verified edge/);
});
