import { generateGrid } from '../rules.js';

// Original layouts retained from the uniqueness search. Expert has 23 clues;
// Master has 20–21. Storing the layouts avoids a search during play.
const EXPERT = [
  [8, '000300000008401000006000000030060040100008502000203001000910024000004800200000050'],
  [9, '601000000702000400059060000000020800034059000000001009000030060000800005970000040'],
  [21, '090013002005000000400000090000090570001000000300070000020000304060302001007008009'],
  [23, '450390060060050080009040001000000000000060000800030509000007000205000700001400002'],
  [26, '000000090021004000740002000002000040680000001000030087904080030000006028000700000'],
  [34, '000000098103062000080005100007300009609000000040000200200008017006100000000006000'],
];
const MASTER = [
  [432, '610090000000000000008000073036000000000508000000000640900000000500024010807009005'],
  [1003, '000009070003007120000800000007040000000503004091000000000002005806000000000000048'],
  [2429, '802900000100060302000000000048000790000036000070000000000000000600000079090350100'],
  [2868, '000070000007005906280000000005000007100030005300000080000204000050600100030009000'],
  [2888, '000290360070000000001003040400006000000040025000100000790000000000008007000010402'],
  [3203, '010900000800700020000000600000006800005430002003002009000100040106008000000000070'],
];

function shuffle(items, rand) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/** Relabel digits and permute bands, rows, stacks, and columns without changing the constraints. */
export function advancedPuzzle(difficulty, rand) {
  const choices = difficulty === 'expert' ? EXPERT : MASTER;
  const [origin, clues] = choices[Math.floor(rand() * choices.length)];
  const spans = () => shuffle([0, 1, 2], rand).flatMap((group) => shuffle([0, 1, 2], rand).map((offset) => group * 3 + offset));
  const rows = spans(), columns = spans();
  const digits = [0, ...shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rand)];
  const transpose = rand() < 0.5;
  const order = rows.flatMap((row) => columns.map((column) => transpose ? column * 9 + row : row * 9 + column));
  const solved = generateGrid(origin);
  return { grid: order.map((i) => digits[solved[i]]), board: order.map((i) => digits[Number(clues[i])]) };
}
