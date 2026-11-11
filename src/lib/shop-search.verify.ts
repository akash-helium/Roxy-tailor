import { shopSearchScore, ticketNumber } from './shop-search';

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

assert(ticketNumber('OR-200') === 200, 'OR-200');
assert(ticketNumber('or200') === 200, 'or200');
assert(ticketNumber('200') === 200, '200');
assert(ticketNumber('OR-1200') === 1200, 'OR-1200');

const or200 = { orderCode: 'OR-200', name: 'Furkan', phone: '9897137146', pieceCodes: ['CL-801'] };
const or720 = { orderCode: 'OR-720', name: 'Amina', phone: '9123456789', pieceCodes: ['CL-900'] };
const or1200 = { orderCode: 'OR-1200', name: 'Imran', phone: '9000000200', pieceCodes: ['CL-200'] };
const named = { orderCode: 'OR-412', name: 'Noshad', phone: '9876500200', pieceCodes: ['CL-110'] };

assert(shopSearchScore(or200, '200') === 1, '200 hits OR-200 first');
assert(shopSearchScore(or720, '200') == null, '200 does not hit OR-720');
assert(shopSearchScore(or1200, '200') === 3, '200 hits CL-200 as piece, not OR-1200');
assert(shopSearchScore(or1200, '1200') === 1, '1200 hits OR-1200');
assert(shopSearchScore(named, '200') == null, '200 does not hit phone containing 200');

assert(shopSearchScore(named, 'nosh') === 12, 'name prefix');
assert(shopSearchScore(or200, 'furkan') === 10, 'exact name');
assert(shopSearchScore(or720, 'furkan') == null, 'name miss');

assert(shopSearchScore(or200, '9897137146') === 20, 'full mobile');
assert(shopSearchScore(or200, '37146') === 22, 'last digits of mobile');
assert(shopSearchScore(or200, '98971') === 24, 'mobile prefix');

const ranked = [or720, or1200, or200, named]
  .map((row) => ({ row, score: shopSearchScore(row, '200') }))
  .filter((item) => item.score != null)
  .sort((a, b) => a.score! - b.score!);

assert(ranked[0]?.row.orderCode === 'OR-200', 'OR-200 ranks above CL-200 on OR-1200');
assert(ranked.every((item) => item.row.orderCode !== 'OR-720'), '720 stays out');

console.log('shop-search cases ok');
