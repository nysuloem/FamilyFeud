const { randomInt } = require('node:crypto');
const ERAS = Object.freeze({
  dawson: Object.freeze({ name: 'Richard Dawson', period: '1970s', voice: 'onyx', fastMoneyJackpot: 10000 }),
  harvey: Object.freeze({ name: 'Steve Harvey', period: 'modern', voice: 'echo', fastMoneyJackpot: 20000 }),
  combs: Object.freeze({ name: 'Ray Combs', period: 'late 1980s and early 1990s', voice: 'ash', fastMoneyJackpot: 10000 }),
  canada: Object.freeze({ name: 'Gerry Dee', period: 'modern Canadian', voice: 'echo', fastMoneyJackpot: 10000 })
});
function chooseEra(draw = randomInt) { const names = Object.keys(ERAS); return names[draw(names.length)]; }
module.exports = { ERAS, chooseEra };

