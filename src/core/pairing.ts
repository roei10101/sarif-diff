interface Node<T> {
  item: T;
  position: number;
  older: boolean;
  prev: Node<T> | undefined;
  next: Node<T> | undefined;
  paired: boolean;
}

interface Pair<T> {
  left: Node<T>;
  right: Node<T>;
  distance: number;
}

/**
 * Pairs the items of two lists by position, always taking the closest pair
 * that is left, and returns [older, newer] tuples.
 *
 * The closest pair is always adjacent once both lists are merged in order of
 * position: an item between the two would be closer to one of them. So only
 * neighbours have to be compared, which keeps this at O(n log n) for the
 * thousands of identical findings that generated code can produce.
 */
export function pairClosest<T>(
  older: readonly T[],
  newer: readonly T[],
  positionOf: (item: T) => number,
  limit: number,
): [T, T][] {
  const node = (item: T, isOlder: boolean): Node<T> => ({
    item,
    position: positionOf(item),
    older: isOlder,
    prev: undefined,
    next: undefined,
    paired: false,
  });
  const nodes = [
    ...older.map((item) => node(item, true)),
    ...newer.map((item) => node(item, false)),
  ].sort((a, b) => a.position - b.position);

  const queue = new PairQueue<T>();
  const consider = (left: Node<T> | undefined, right: Node<T> | undefined) => {
    if (left === undefined || right === undefined || left.older === right.older) return;
    const distance = right.position - left.position;
    if (distance <= limit) queue.push({ left, right, distance });
  };
  nodes.forEach((current, i) => {
    current.prev = nodes[i - 1];
    current.next = nodes[i + 1];
    consider(current.prev, current);
  });

  const pairs: [T, T][] = [];
  for (let pair = queue.pop(); pair !== undefined; pair = queue.pop()) {
    const { left, right } = pair;
    if (left.paired || right.paired) continue;
    left.paired = right.paired = true;
    pairs.push(left.older ? [left.item, right.item] : [right.item, left.item]);
    if (left.prev !== undefined) left.prev.next = right.next;
    if (right.next !== undefined) right.next.prev = left.prev;
    consider(left.prev, right.next);
  }
  return pairs;
}

/** A binary min-heap ordered by distance, then by position in the file. */
class PairQueue<T> {
  readonly #heap: Pair<T>[] = [];

  push(pair: Pair<T>): void {
    const heap = this.#heap;
    let i = heap.push(pair) - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.#swapIfLess(i, parent)) break;
      i = parent;
    }
  }

  pop(): Pair<T> | undefined {
    const heap = this.#heap;
    const top = heap[0];
    const last = heap.pop();
    if (top === undefined || last === undefined || heap.length === 0) return top;
    heap[0] = last;
    for (let i = 0; ;) {
      const [l, r] = [2 * i + 1, 2 * i + 2];
      const child = r < heap.length && this.#less(r, l) ? r : l;
      if (child >= heap.length || !this.#swapIfLess(child, i)) return top;
      i = child;
    }
  }

  #less(a: number, b: number): boolean {
    const [x, y] = [this.#heap[a], this.#heap[b]];
    if (x === undefined || y === undefined) return false;
    return x.distance === y.distance ? x.left.position < y.left.position : x.distance < y.distance;
  }

  #swapIfLess(a: number, b: number): boolean {
    const [x, y] = [this.#heap[a], this.#heap[b]];
    if (x === undefined || y === undefined || !this.#less(a, b)) return false;
    this.#heap[a] = y;
    this.#heap[b] = x;
    return true;
  }
}
