const MIN_SEA_TILES = 60;
const MAX_ISLAND_FRACTION = .09;
export const SEA_LEVEL = .22;

// Store the water and island labels per terrain tile. Longitude wraps at the map seam.
export function mapOceanTerrain(water, width, height) {
  if (!water) return null;
  const length = width * height;
  const wet = Uint8Array.from(water, (level) => Number(level >= SEA_LEVEL));
  if (wet.reduce((sum, tile) => sum + tile, 0) < MIN_SEA_TILES) return null;
  const component = new Uint16Array(length);
  const sea = new Uint16Array(length);
  const island = new Uint16Array(length);
  const shores = new Map();

  function visitNeighbors(index, visit) {
    const x = index % width;
    const row = index - x;
    visit(row + (x + width - 1) % width);
    visit(row + (x + 1) % width);
    if (index >= width) visit(index - width);
    if (index + width < length) visit(index + width);
  }

  function collect(start) {
    const id = start + 1;
    const tiles = [start];
    component[start] = id;
    for (let cursor = 0; cursor < tiles.length; cursor++) {
      visitNeighbors(tiles[cursor], (neighbor) => {
        if (component[neighbor] || wet[neighbor] !== wet[start]) return;
        component[neighbor] = id;
        tiles.push(neighbor);
      });
    }
    return tiles;
  }

  for (let i = 0; i < length; i++) {
    if (!wet[i] || component[i]) continue;
    const tiles = collect(i);
    if (tiles.length >= MIN_SEA_TILES) for (const tile of tiles) sea[tile] = i + 1;
  }
  for (let i = 0; i < length; i++) {
    if (wet[i] || component[i]) continue;
    const tiles = collect(i);
    if (tiles.length > length * MAX_ISLAND_FRACTION || tiles.some((tile) => tile < width || tile >= length - width)) continue;
    const coast = new Set();
    for (const tile of tiles) visitNeighbors(tile, (neighbor) => {
      if (sea[neighbor]) coast.add(neighbor);
    });
    if (!coast.size) continue;
    const id = i + 1;
    for (const tile of tiles) island[tile] = id;
    shores.set(id, [...coast].map((tile) => ({ x: (tile % width) / (width - 1),
      y: Math.floor(tile / width) / (height - 1) })));
  }
  return { island, shores };
}
