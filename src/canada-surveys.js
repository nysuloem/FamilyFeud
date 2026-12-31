// Original synthetic home-game survey estimates, not real polling.
const make = (question, words, scores) => ({question,answers:words.split('|').map((entry,i)=>{
  const [text,...aliases]=entry.split('~');return {text:text.toUpperCase(),points:scores[i],aliases:[text,...aliases]};
})});
const distributions={7:[29,22,17,12,9,7,4],6:[32,24,17,12,9,6],5:[34,25,18,13,10],4:[40,29,19,12],1:[61]};
function q(question,words){return make(formatCanadianQuestion(question),words,distributions[words.split('|').length]);}
function game(id,rounds,suddenDeath,fastMoney){return {id,source:'Original synthetic Canadian home-game surveys',rounds,suddenDeath,fastMoney};}
const canadaSeeds=[
game('canada-original-001',[
q('Name something Canadians keep in the car during a snowy winter.','Snow brush~ice scraper~brush|Winter boots~boots|Blanket|Shovel|Gloves~mittens|Jumper cables~booster cables|Road salt~salt~sand'),
q('Name a food you might order at a Canadian chip truck.','Poutine~fries with gravy and cheese|Fries~chips|Hot dog~hotdog|Hamburger~burger|Onion rings|Fish and chips~fish'),
q('Name something you might see at a Canadian cottage.','Lake~water|Canoe~kayak|Dock|Campfire~fire pit|Mosquitoes~bugs'),
q('Name a reason a Canadian might wear a toque.','Cold weather~winter~cold|Playing hockey~hockey|Bad hair day~messy hair|Fashion~style')
],q('Name something you associate with a five-cent coin.','Beaver'),[
q('Name a Canadian comfort food you crave on a cold day.','Poutine|Soup~stew|Mac and cheese~macaroni|Tourtiere~meat pie|Chili'),
q('Name something you bring to an outdoor hockey rink.','Skates~ice skates|Hockey stick~stick|Puck|Helmet|Gloves~mittens'),
q('Name a place in Canada someone might visit to see mountains.','Banff|Jasper|Whistler|Lake Louise|Canmore'),
q('Name something Canadians do on Canada Day.','Fireworks|Barbecue~bbq|Parade|Wear red~wear red and white|Have a picnic~picnic'),
q('Name a topping Canadians put on pancakes.','Maple syrup~syrup|Butter|Berries~fruit|Whipped cream|Chocolate chips')
]),
game('canada-original-002',[
q('Name something people buy for Thanksgiving dinner.','Turkey|Potatoes~mashed potatoes|Pumpkin pie|Stuffing~dressing|Cranberries~cranberry sauce|Gravy|Squash'),
q('Name a city in Canada where you would take a visiting relative.','Toronto|Vancouver|Montreal|Ottawa|Quebec City|Calgary'),
q('Name an activity at a Canadian winter festival.','Ice skating~skating|Sledding~tobogganing|Ice sculptures|Snowshoeing|Skiing'),
q('Name something Canadians complain about during spring.','Slush~melting snow|Potholes|Rain|Allergies~pollen')
],q('Name a flavour associated with a sugar shack.','Maple~maple syrup'),[
q('Name a Canadian coin people might find in a coat pocket.','Loonie~one dollar|Toonie~two dollars|Quarter~25 cents|Dime~10 cents|Nickel~5 cents'),
q('Name a snack you might take on a long Canadian road trip.','Chips~potato chips|Coffee|Chocolate|Donuts~doughnuts|Granola bar'),
q('Name something a Canadian gardener protects from frost.','Tomatoes|Flowers|Peppers|Herbs|Lettuce'),
q('Name a Canadian animal you would not want in your campsite.','Bear|Moose|Raccoon|Skunk|Wolf'),
q('Name something people wear to cheer for Canada at the Olympics.','Jersey|Red shirt~red clothing|Maple leaf pin~pin|Scarf|Hat~cap')
]),
game('canada-original-003',[
q('Name something sold at a Canadian fall fair.','Pie|Apple cider~cider|Caramel apples|Crafts|Popcorn|Jam|Pumpkins'),
q('Name an item Canadians take on a summer lake trip.','Sunscreen|Swimsuit~bathing suit|Towel|Life jacket~pfd|Cooler|Bug spray~insect repellent'),
q('Name something Canadians associate with their neighbourhood skating rink.','Hockey|Skates|Zamboni|Hot chocolate|Snow'),
q('Name something you do before a big snowstorm.','Buy groceries~food|Shovel|Fill gas tank~gas|Charge phone~charging')
],q('Name a food sold at a Canadian sugar shack besides pancakes.','Maple taffy~taffy'),[
q('Name a Canadian province people associate with seafood.','Nova Scotia|Newfoundland|British Columbia~BC|Prince Edward Island~PEI|New Brunswick'),
q('Name something you pack for a hike in a national park.','Water|Bear spray|Snacks|Map~trail map|Rain jacket'),
q('Name a popular filling for a Canadian butter tart variation.','Raisins|Pecans|Walnuts|Chocolate|Maple'),
q('Name a gift a Canadian might bring to a cottage host.','Wine|Flowers|Dessert|Snacks|Coffee'),
q('Name something that reminds Canadians of the first snowfall.','Snowflakes|Winter coats|Snowmen|Christmas|Slippery roads')
]),
game('canada-2026-12-31-01',[
q('Name something you see at a backyard rink.','Hockey net~net~goal|Skates~ice skates|Hockey sticks~sticks|Puck~hockey puck|Snowbanks~piles of snow|Floodlights~lights|Shovel~snow shovel'),
q('Name something you would eat with a bowl of split pea soup.','Bread~roll~crusty bread|Crackers~saltines|Ham~sliced ham|Sandwich~grilled cheese|Salad~side salad|Biscuits~biscuit'),
q('Name a reason you might be late getting home from the cottage.','Traffic~traffic jam|Car trouble~flat tire|Bad weather~storm|Stopped for food~dinner stop|Packing up~cleaning up'),
q('Name something people do when the last float passes at a holiday parade.','Head home~leave|Wave~wave goodbye|Take pictures~photos|Clap~cheer~applaud')
],q('Name something you order at a coffee shop on a cold walk.','Coffee~double-double~double double'),[
q('Name something you put in a lunch bag before a day of skiing.','Sandwich~sub|Granola bar~energy bar|Water~water bottle|Apple~fruit|Trail mix~nuts and raisins'),
q('Name a place you might see a moose.','Forest~woods|Highway~side of the road|Lake~near a lake|Marsh~wetland|Zoo~wildlife park'),
q('Name something people buy at a roadside farm stand in August.','Corn~sweet corn|Peaches~peach|Tomatoes~tomato|Blueberries~berries|Jam~preserves'),
q('Name something that freezes overnight on the porch.','Water~water glass|Pet bowl~dog bowl|Wet boots~boots|Pumpkin~jack-o-lantern|Pop~soda'),
q('Name something you might find in a box of assorted doughnuts.','Glazed doughnut~glazed|Chocolate doughnut~chocolate glazed|Jelly doughnut~jelly-filled|Apple fritter~fritter|Plain doughnut~old fashioned')
]),
game('canada-2026-12-31-02',[
q('Name something beside the door when everyone comes in from the snow.','Wet boots~snow boots|Coats~jackets|Mittens~gloves|Toques~hats|Puddle~melted snow|Doormat~boot mat|Scarves~scarf'),
q('Name something you might spend money on at a curling club.','Drinks~beer~pop|Membership~dues|Broom~curling broom|Shoes~curling shoes|Lessons~curling class|Food~snacks'),
q('Name something you see from a ferry deck.','Water~ocean|Other boats~ships|Seagulls~gulls|Shoreline~land|Islands~an island'),
q('Name something people eat with maple taffy at a sugar shack.','Pancakes~flapjacks|Baked beans~beans|Sausage~sausages|Eggs~scrambled eggs')
],q('Name something people chase after it blows away on an outdoor patio.','Napkin~paper napkin~serviette'),[
q('Name something you might leave behind in a warming hut.','Mittens~gloves|Toque~hat|Water bottle~bottle|Scarf~neck warmer|Thermos~travel mug'),
q('Name an animal you might spot on a paddle around the lake.','Duck~ducks|Loon~loons|Beaver~beavers|Turtle~turtles|Heron~blue heron'),
q('Name a sound you hear through the window after a snowfall.','Snowplow~plow|Shovel scraping~shovelling|Snowblower~blower|Kids playing~children outside|Wind~howling wind'),
q('Name something someone might put on a plate of fries besides gravy.','Ketchup~catsup|Cheese curds~curds|Salt~sea salt|Vinegar~malt vinegar|Mayonnaise~mayo'),
q('Name something you might buy for someone who just moved to a colder city.','Winter coat~parka|Winter boots~warm boots|Toque~knit hat|Mittens~gloves|Scarf~winter scarf')
]),
game('canada-2026-12-31-03',[
q('Name something people bring when they go tobogganing.','Toboggan~sled~crazy carpet|Warm boots~boots|Mittens~gloves|Snow pants~ski pants|Toque~hat|Hot chocolate~hot cocoa|Helmet~protective helmet'),
q('Name something families do while the power is out in an ice storm.','Light candles~candles|Play board games~games|Use flashlights~flashlight|Bundle up~use blankets|Check their phones~text|Start a fire~use the fireplace'),
q('Name something you hear at a lacrosse game.','Cheering~crowd noise|Whistle~referee whistle|Sticks clacking~sticks hitting|Coach shouting~coach yelling|Music~arena music'),
q('Name something someone might order from a bakery in Quebec.','Croissant~butter croissant|Baguette~French bread|Chocolate pastry~pain au chocolat~chocolatine|Éclair~eclair'),
],q('Name something people rush to bring inside when they hear thunder.','Laundry~clothes off the line~washing'),[
q('Name something you might see beside a trail in the Rockies.','Mountains~peaks|Pine trees~evergreens|Wildflowers~flowers|Wildlife~animals|A creek~stream'),
q('Name a food people bring to a potluck after a hockey tournament.','Pizza~pizza slices|Chili~pot of chili|Sandwiches~subs|Cookies~baked cookies|Chips~potato chips'),
q('Name something a kid might buy with a toonie.','Candy~sweets|Gum~bubble gum|Chips~potato chips|Sticker~stickers|Juice~juice box'),
q('Name something people tie to the roof of a car before a camping trip.','Canoe~canoes|Kayak~kayaks|Bicycle~bike|Cargo box~roof box|Tent~camping tent'),
q('Name something people drink with dessert after a long winter dinner.','Coffee~decaf|Tea~black tea|Milk~glass of milk|Hot chocolate~hot cocoa|Wine~dessert wine')
])
];
const featuredCanadaIds = canadaSeeds.filter(game=>game.id.startsWith('canada-2026-12-31-')).map(game=>game.id);
const hasCanadianLabel = question => /\bCanadians?\b/i.test(question);

// Older queued surveys can already contain the country label. Remove it
// from the prompt while preserving the host intro and the original answer board.
function formatCanadianQuestion(question){
  return question
    .replace(/\ba Canadian national park hike\b/gi, 'a hike in a national park')
    .replace(/\ban? Canadian (city|province|territory|national park)\b/gi, 'a $1 in Canada')
    .replace(/\ba Canadian(?= (would|might|has|does|could|can|should|wouldn't|mightn't|wears|brings?|says))\b/gi, 'someone')
    .replace(/^Canadians\b/i, 'People')
    .replace(/\bCanadians\b/gi, 'people')
    .replace(/\ba Canadian (?=[aeiou])/gi, article=>article[0]==='A'?'An ':'an ')
    .replace(/\bCanadian\s+/gi, '')
    .replace(/\bCanadian\b/gi, 'associated with life in Canada');
}
module.exports={canadaSeeds,featuredCanadaIds,hasCanadianLabel,formatCanadianQuestion};
